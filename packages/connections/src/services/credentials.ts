import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { powershellArgs, powershellPath } from "../windows/powershell.ts";

// Sign-ins AiHub keeps for services itself (DESIGN.md › Connectors and capabilities). Each one is
// sealed with AES-256-GCM under one key, bound to its name, and the key is sealed by the operating
// system for the operator's account: DPAPI on Windows, the Keychain on macOS, libsecret on Linux
// (apps/daemon/src/platform/key-stores.ts picks one). A copy of the database opens on no other account or computer,
// and nothing here is ever logged.

/** Seals and opens the vault's key. */
export interface KeyProtector {
  /** What protects the key, for the log. */
  readonly name: string;
  protect(key: Buffer): Promise<string>;
  /** Throws KeyLostError when the key can never be opened here, any other error when it can't be opened now. */
  unprotect(sealed: string): Promise<Buffer>;
  /** True when a key this opens should be sealed again, such as one kept in the clear before a key store was used. */
  outdated?(sealed: string): boolean;
}

/** The sealed key belongs to another Windows account or PC, so what it sealed is gone for good. */
export class KeyLostError extends Error {}

/**
 * Where the vault keeps what it seals: the store's credentials and settings tables. The office's
 * Store (@aihub/core) is one; it is declared here so connections don't depend on core.
 */
export interface CredentialStore {
  getCredential(name: string): string | null;
  setCredential(name: string, sealed: string): void;
  deleteCredential(name: string): void;
  clearCredentials(): void;
  getSetting(key: string): string | null;
  setSetting(key: string, value: string): void;
}

const KEY_SETTING = "credential_key";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class CredentialVault {
  private key: Promise<Buffer> | null = null;

  constructor(
    private readonly store: CredentialStore,
    private readonly protector: KeyProtector,
  ) {}

  /** What is kept under a name, or null. Something that no longer opens is dropped. */
  async read<T>(name: string): Promise<T | null> {
    const sealed = this.store.getCredential(name);
    if (!sealed) return null;
    const key = await this.loadKey();
    try {
      return JSON.parse(open(key, name, sealed)) as T;
    } catch {
      this.store.deleteCredential(name);
      return null;
    }
  }

  async write(name: string, value: unknown): Promise<void> {
    const key = await this.loadKey();
    this.store.setCredential(name, seal(key, name, JSON.stringify(value)));
  }

  delete(name: string) {
    this.store.deleteCredential(name);
  }

  private loadKey(): Promise<Buffer> {
    this.key ??= this.openKey().catch((error: unknown) => {
      // The key store may only have been busy: the next read tries again.
      this.key = null;
      throw error;
    });
    return this.key;
  }

  private async openKey(): Promise<Buffer> {
    const sealed = this.store.getSetting(KEY_SETTING);
    if (sealed) {
      try {
        const key = await this.protector.unprotect(sealed);
        if (this.protector.outdated?.(sealed)) await this.reseal(key);
        return key;
      } catch (error) {
        if (!(error instanceof KeyLostError)) throw error;
        console.warn(`The key for saved sign-ins doesn't open for this account (${error.message}), so services need signing in again.`);
        this.store.clearCredentials();
      }
    }
    const key = randomBytes(32);
    this.store.setSetting(KEY_SETTING, await this.protector.protect(key));
    return key;
  }

  /** Seals a key that opened the old way under the protector's own. Failing only waits for the next start. */
  private async reseal(key: Buffer) {
    try {
      this.store.setSetting(KEY_SETTING, await this.protector.protect(key));
    } catch (error) {
      console.warn(`The key for saved sign-ins stays as it was for now: ${(error as Error).message}`);
    }
  }
}

function seal(key: Buffer, name: string, text: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  // The name is authenticated too, so a sealed value can't be moved to another name.
  cipher.setAAD(Buffer.from(name, "utf8"));
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

function open(key: Buffer, name: string, sealed: string): string {
  const bytes = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, IV_BYTES));
  decipher.setAAD(Buffer.from(name, "utf8"));
  decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
}

// Protectors ------------------------------------------------------------------------------------

/** What DPAPI's caller adds, so a blob sealed for something else on the account doesn't open as AiHub's key. */
const ENTROPY = "AiHub credential key";
/** Exit code for data DPAPI refuses to open: sealed on another account or PC. */
const LOST_EXIT = 3;

/** The key sealed by Windows for the operator's account, through Windows PowerShell. */
export function dpapiProtector(): KeyProtector {
  return {
    name: "Windows (DPAPI)",
    protect: async (key) => runDpapi("Protect", key.toString("base64")),
    unprotect: async (sealed) => Buffer.from(await runDpapi("Unprotect", sealed), "base64"),
  };
}

/** How a key kept in the clear starts, as `unprotectedKey` writes it. */
export const PLAIN_PREFIX = "plain:";

/**
 * Where the system has no key store AiHub can reach, such as Linux without libsecret, the key sits
 * next to what it seals. It keeps sign-ins out of plain sight, not away from someone who has the database.
 */
export function unprotectedKey(): KeyProtector {
  return {
    name: "none (no system key store)",
    protect: async (key) => `${PLAIN_PREFIX}${key.toString("base64")}`,
    unprotect: async (sealed) => {
      if (sealed.startsWith(PLAIN_PREFIX)) return Buffer.from(sealed.slice(PLAIN_PREFIX.length), "base64");
      // A key store that is missing now may come back, such as libsecret after a reinstall: keep the sign-ins.
      const store = /^(keychain|libsecret):/.exec(sealed)?.[1];
      if (store) throw new Error(`the key is kept by ${store}, which can't be reached`);
      throw new KeyLostError("it was sealed by Windows");
    },
  };
}

/** Runs one DPAPI call, with the data on stdin so it never shows in a command line. */
function runDpapi(method: "Protect" | "Unprotect", input: string): Promise<string> {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    // Loading an assembly reports progress, which comes out on stderr as CLIXML.
    "$ProgressPreference = 'SilentlyContinue'",
    "Add-Type -AssemblyName System.Security",
    "$data = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())",
    `$entropy = [Text.Encoding]::UTF8.GetBytes('${ENTROPY}')`,
    `try { $out = [Security.Cryptography.ProtectedData]::${method}($data, $entropy, 'CurrentUser') }`,
    `catch [Security.Cryptography.CryptographicException] { [Console]::Error.Write($_.Exception.Message); exit ${LOST_EXIT} }`,
    "[Console]::Out.Write([Convert]::ToBase64String($out))",
  ].join("\n");
  return new Promise((resolve, reject) => {
    const child = spawn(powershellPath(), powershellArgs(script), { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Windows took too long to open the key for saved sign-ins"));
    }, 30_000);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 && stdout.trim()) return resolve(stdout.trim());
      const why = stderr.trim().split(/\r?\n/)[0] || `exit code ${code}`;
      reject(code === LOST_EXIT ? new KeyLostError(why) : new Error(`Windows couldn't ${method.toLowerCase()} the key for saved sign-ins: ${why}`));
    });
    child.stdin.end(input);
  });
}
