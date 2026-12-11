import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { accessSync, constants } from "node:fs";
import { delimiter, join } from "node:path";
import { dpapiProtector, KeyLostError, PLAIN_PREFIX, unprotectedKey, type KeyProtector } from "@aihub/connections/services/credentials";

// The operating system's own store for the vault's key (services/credentials.ts), one per platform:
//
// - Windows: DPAPI, as 1.0 has always sealed it. Its path and format don't change, so existing
//   vaults keep opening.
// - macOS: the login Keychain, through Apple's own `security` tool.
// - Linux: the Secret Service (GNOME Keyring, KWallet) through libsecret's `secret-tool`, when it is
//   installed; otherwise the key stays next to the data, as before.
//
// Both tools ship with the system or its keyring, need no native module in AiHub, and work the same
// under Node and Electron. keytar is archived; the maintained native bindings would have to be
// rebuilt for each Electron version and signed with the app. The key never goes on a command line:
// `security -i` and `secret-tool store` read it from stdin.
//
// On macOS and Linux the key itself lives in the store, under an account name made for this vault.
// The database holds only that name, so a copy of it opens nowhere the store doesn't hold the key,
// and two offices on one computer never share or overwrite each other's key.

/** The service the key is kept under, in Keychain Access and in Seahorse. */
export const KEY_SERVICE = "Kontor";
const KEY_LABEL = "Kontor credential key";
const KEYCHAIN_PREFIX = "keychain:";
const LIBSECRET_PREFIX = "libsecret:";
/** `security` exits with this when the item isn't in the keychain (errSecItemNotFound). */
const KEYCHAIN_NOT_FOUND = 44;
const ACCOUNT = /^vault-[0-9a-f]{32}$/;

export interface ToolResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs a system tool with input on stdin. Tests pass a fake. */
export type RunTool = (command: string, args: string[], input: string) => Promise<ToolResult>;

/** The vault's key in the macOS login Keychain. */
export function keychainProtector(run: RunTool = runTool, security = "/usr/bin/security"): KeyProtector {
  return storeProtector({
    name: "macOS Keychain",
    prefix: KEYCHAIN_PREFIX,
    async get(account) {
      const result = await run(security, ["find-generic-password", "-s", KEY_SERVICE, "-a", account, "-w"], "");
      if (result.code === KEYCHAIN_NOT_FOUND) return null;
      if (result.code !== 0) throw new Error(`the Keychain didn't answer: ${firstLine(result)}`);
      return result.stdout.trim();
    },
    async set(account, secret) {
      // Interactive mode reads the command from stdin, so the key never shows in the process list.
      const command = `add-generic-password -U -s ${KEY_SERVICE} -a ${account} -l "${KEY_LABEL}" -w ${secret}\n`;
      const result = await run(security, ["-i"], command);
      if (result.code !== 0) throw new Error(`the Keychain didn't keep the key: ${firstLine(result)}`);
    },
  });
}

/** The vault's key in the Secret Service, through libsecret's `secret-tool`. */
export function libsecretProtector(run: RunTool = runTool, secretTool = "secret-tool"): KeyProtector {
  return storeProtector({
    name: "Secret Service (libsecret)",
    prefix: LIBSECRET_PREFIX,
    async get(account) {
      const result = await run(secretTool, ["lookup", "service", KEY_SERVICE, "account", account], "");
      if (result.code === 0 && result.stdout.trim()) return result.stdout.trim();
      // Not found is a quiet exit 1; a keyring that can't be reached says why on stderr.
      if (result.code === 1 && !result.stderr.trim()) return null;
      throw new Error(`the Secret Service didn't answer: ${firstLine(result)}`);
    },
    async set(account, secret) {
      const result = await run(secretTool, ["store", `--label=${KEY_LABEL}`, "service", KEY_SERVICE, "account", account], secret);
      if (result.code !== 0) throw new Error(`the Secret Service didn't keep the key: ${firstLine(result)}`);
    },
  });
}

interface SecretStore {
  name: string;
  prefix: string;
  /** The secret kept for an account, or null when there is none. Throws when the store can't be asked now. */
  get(account: string): Promise<string | null>;
  set(account: string, secret: string): Promise<void>;
}

function storeProtector(store: SecretStore): KeyProtector {
  return {
    name: store.name,
    async protect(key) {
      const account = `vault-${randomBytes(16).toString("hex")}`;
      const secret = key.toString("base64");
      await store.set(account, secret);
      // Read it back: a store that only seemed to keep it would lose every sign-in at the next start.
      if ((await store.get(account)) !== secret) throw new Error(`${store.name} didn't keep the key`);
      return `${store.prefix}${account}`;
    },
    async unprotect(sealed) {
      // Kept in the clear by an earlier AiHub, before it used the store: it opens, and is sealed again.
      if (sealed.startsWith(PLAIN_PREFIX)) return unprotectedKey().unprotect(sealed);
      if (!sealed.startsWith(store.prefix)) throw new KeyLostError(`it was sealed by another system's key store`);
      const account = sealed.slice(store.prefix.length);
      if (!ACCOUNT.test(account)) throw new KeyLostError("the key's name is not one Kontor made");
      const secret = await store.get(account);
      if (secret === null) throw new KeyLostError(`${store.name} has no key for this database`);
      return Buffer.from(secret, "base64");
    },
    outdated: (sealed) => sealed.startsWith(PLAIN_PREFIX),
  };
}

export interface ProtectorChoice {
  platform: NodeJS.Platform;
  /** Whether libsecret's `secret-tool` is installed. Asked only on Linux. */
  hasSecretTool: () => boolean;
}

/** Which store seals the vault's key on this system. */
export function chooseProtector(choice: ProtectorChoice): "dpapi" | "keychain" | "libsecret" | "none" {
  switch (choice.platform) {
    case "win32":
      return "dpapi";
    case "darwin":
      return "keychain";
    case "linux":
      return choice.hasSecretTool() ? "libsecret" : "none";
    default:
      return "none";
  }
}

/** The key protector for this system. */
export function platformProtector(choice: ProtectorChoice = { platform: process.platform, hasSecretTool: () => onPath("secret-tool") }): KeyProtector {
  switch (chooseProtector(choice)) {
    case "dpapi":
      return dpapiProtector();
    case "keychain":
      return keychainProtector();
    case "libsecret":
      return libsecretProtector();
    case "none":
      return unprotectedKey();
  }
}

/** Whether a program is on the PATH. */
export function onPath(program: string, path = process.env.PATH ?? ""): boolean {
  return path
    .split(delimiter)
    .filter(Boolean)
    .some((dir) => {
      try {
        accessSync(join(dir, program), constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
}

function firstLine(result: ToolResult): string {
  return result.stderr.trim().split(/\r?\n/)[0] || `exit code ${result.code}`;
}

function runTool(command: string, args: string[], input: string): Promise<ToolResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${command} took too long to answer`));
    }, 30_000);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(input);
  });
}
