import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Store } from "@aihub/core/store/store";
import { CredentialVault, KeyLostError, unprotectedKey } from "@aihub/connections/services/credentials";
import { chooseProtector, KEY_SERVICE, keychainProtector, libsecretProtector, onPath, platformProtector, type RunTool } from "./key-stores.ts";

const KEY = Buffer.from("0123456789abcdef0123456789abcdef");

/** A keychain or keyring in memory, behind the same command lines the real tools take. */
function fakeTools(options: { broken?: boolean } = {}) {
  const items = new Map<string, string>();
  const calls: Array<{ command: string; args: string[]; input: string }> = [];
  const run: RunTool = async (command, args, input) => {
    calls.push({ command, args, input });
    if (options.broken) return { code: 2, stdout: "", stderr: "Cannot autolaunch D-Bus without X11 $DISPLAY\n" };
    if (command.endsWith("security")) {
      if (args[0] === "-i") {
        const [, account, secret] = /-a (\S+) .* -w (\S+)\n$/.exec(input) ?? [];
        items.set(account!, secret!);
        return { code: 0, stdout: "", stderr: "" };
      }
      const secret = items.get(args[args.indexOf("-a") + 1]!);
      return secret === undefined
        ? { code: 44, stdout: "", stderr: "security: SecKeychainSearchCopyNext: The specified item could not be found in the keychain.\n" }
        : { code: 0, stdout: `${secret}\n`, stderr: "" };
    }
    const account = args[args.indexOf("account") + 1]!;
    if (args[0] === "store") {
      items.set(account, input);
      return { code: 0, stdout: "", stderr: "" };
    }
    const secret = items.get(account);
    return secret === undefined ? { code: 1, stdout: "", stderr: "" } : { code: 0, stdout: secret, stderr: "" };
  };
  return { run, items, calls };
}

describe("Choosing what seals the vault's key", () => {
  it("keeps DPAPI on Windows, uses the Keychain on macOS, and libsecret on Linux when it is installed", () => {
    let asked = 0;
    const secretTool = (installed: boolean) => () => (asked++, installed);
    assert.equal(chooseProtector({ platform: "win32", hasSecretTool: secretTool(true) }), "dpapi");
    assert.equal(chooseProtector({ platform: "darwin", hasSecretTool: secretTool(true) }), "keychain");
    assert.equal(asked, 0, "only Linux looks for secret-tool");
    assert.equal(chooseProtector({ platform: "linux", hasSecretTool: secretTool(true) }), "libsecret");
    assert.equal(chooseProtector({ platform: "linux", hasSecretTool: secretTool(false) }), "none");
    assert.equal(chooseProtector({ platform: "freebsd", hasSecretTool: secretTool(true) }), "none");
  });

  it("names the protector it picked", () => {
    assert.equal(platformProtector({ platform: "win32", hasSecretTool: () => false }).name, "Windows (DPAPI)");
    assert.equal(platformProtector({ platform: "darwin", hasSecretTool: () => false }).name, "macOS Keychain");
    assert.equal(platformProtector({ platform: "linux", hasSecretTool: () => true }).name, "Secret Service (libsecret)");
    assert.equal(platformProtector({ platform: "linux", hasSecretTool: () => false }).name, "none (no system key store)");
  });

  it("finds a program on the PATH", () => {
    const dir = mkdtempSync(join(tmpdir(), "aihub-path-"));
    try {
      writeFileSync(join(dir, "secret-tool"), "#!/bin/sh\n", { mode: 0o755 });
      assert.equal(onPath("secret-tool", dir), true);
      assert.equal(onPath("secret-tool", join(dir, "missing")), false);
      assert.equal(onPath("secret-tool", ""), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

for (const [name, make, command] of [
  ["the macOS Keychain", keychainProtector, "security"],
  ["libsecret", libsecretProtector, "secret-tool"],
] as const) {
  describe(`The key in ${name}`, () => {
    it("is kept in the store, with only its name in the database, and never on a command line", async () => {
      const tools = fakeTools();
      const protector = make(tools.run);
      const sealed = await protector.protect(KEY);
      assert.match(sealed, /^(keychain|libsecret):vault-[0-9a-f]{32}$/);
      assert.ok(!sealed.includes(KEY.toString("base64")));
      assert.deepEqual([...tools.items.values()], [KEY.toString("base64")]);
      for (const call of tools.calls) {
        assert.ok(call.command.endsWith(command));
        assert.ok(!call.args.join(" ").includes(KEY.toString("base64")), "the key goes on stdin");
        if (call.args[0] !== "-i") assert.ok(call.args.includes(KEY_SERVICE));
      }
      assert.deepEqual(await protector.unprotect(sealed), KEY);
      assert.equal(protector.outdated?.(sealed), false);
    });

    it("gives each vault its own name, so two offices never overwrite each other's key", async () => {
      const tools = fakeTools();
      const protector = make(tools.run);
      const other = Buffer.alloc(32, 7);
      const [first, second] = [await protector.protect(KEY), await protector.protect(other)];
      assert.notEqual(first, second);
      assert.deepEqual(await protector.unprotect(first), KEY);
      assert.deepEqual(await protector.unprotect(second), other);
    });

    it("calls a key the store doesn't hold lost, and a store that can't be reached only busy", async () => {
      const tools = fakeTools();
      const sealed = await make(tools.run).protect(KEY);
      tools.items.clear();
      await assert.rejects(make(tools.run).unprotect(sealed), KeyLostError);
      await assert.rejects(make(tools.run).unprotect("AQAAANCMnd8BFdERjHoAwE"), KeyLostError, "a DPAPI blob from Windows");
      await assert.rejects(make(tools.run).unprotect(`${sealed.split(":")[0]}:../../etc`), KeyLostError);

      const broken = fakeTools({ broken: true });
      await assert.rejects(make(broken.run).unprotect(sealed), (error: Error) => !(error instanceof KeyLostError));
      await assert.rejects(make(broken.run).protect(KEY), (error: Error) => !(error instanceof KeyLostError));
    });

    it("refuses to hand out a key the store only seemed to keep", async () => {
      const tools = fakeTools();
      const forgetful: RunTool = async (cmd, args, input) => {
        const result = await tools.run(cmd, args, input);
        tools.items.clear();
        return result;
      };
      await assert.rejects(make(forgetful).protect(KEY), /didn't keep the key/);
    });

    it("opens a key an earlier AiHub kept in the clear, and the vault seals it in the store", async () => {
      const store = new Store(":memory:");
      await new CredentialVault(store, unprotectedKey()).write("mcp:mail", { token: "kept" });
      assert.match(store.getSetting("credential_key")!, /^plain:/);

      const tools = fakeTools();
      const vault = new CredentialVault(store, make(tools.run));
      assert.deepEqual(await vault.read("mcp:mail"), { token: "kept" });
      assert.match(store.getSetting("credential_key")!, /^(keychain|libsecret):vault-/);
      assert.deepEqual(await new CredentialVault(store, make(tools.run)).read("mcp:mail"), { token: "kept" }, "and it opens from the store next time");
    });

    it("keeps using a clear key when the store can't take it yet", async () => {
      const store = new Store(":memory:");
      await new CredentialVault(store, unprotectedKey()).write("mcp:mail", { token: "kept" });
      const warn = console.warn;
      console.warn = () => {};
      try {
        assert.deepEqual(await new CredentialVault(store, make(fakeTools({ broken: true }).run)).read("mcp:mail"), { token: "kept" });
      } finally {
        console.warn = warn;
      }
      assert.match(store.getSetting("credential_key")!, /^plain:/);
    });
  });
}

describe("A key kept in the clear", () => {
  it("leaves sign-ins alone when the key store that holds the key can't be reached", async () => {
    await assert.rejects(unprotectedKey().unprotect("libsecret:vault-00000000000000000000000000000000"), (error: Error) => !(error instanceof KeyLostError));
    await assert.rejects(unprotectedKey().unprotect("AQAAANCMnd8BFdERjHoAwE"), KeyLostError);
  });
});
