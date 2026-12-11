import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Store } from "../store/store.ts";
import { CredentialVault, dpapiProtector, KeyLostError } from "@aihub/connections/services/credentials";
import { testProtector } from "@aihub/connections/services/mcp-test-servers";

describe("The credential vault", () => {
  it("seals what it keeps under one key, which opens once per start", async () => {
    const store = new Store(":memory:");
    const protector = testProtector();
    await new CredentialVault(store, protector).write("mcp:mail", { access_token: "at-secret", refresh_token: "rt-secret" });
    const sealed = store.getCredential("mcp:mail")!;
    assert.ok(sealed);
    assert.ok(!sealed.includes("secret"), "nothing is kept in the clear");
    assert.ok(!Buffer.from(sealed, "base64").toString("utf8").includes("secret"));

    const restarted = new CredentialVault(store, protector);
    assert.deepEqual(await restarted.read("mcp:mail"), { access_token: "at-secret", refresh_token: "rt-secret" });
    assert.deepEqual(await restarted.read("mcp:mail"), { access_token: "at-secret", refresh_token: "rt-secret" });
    assert.equal(protector.opened, 1);
    assert.equal(await restarted.read("mcp:other"), null);
    restarted.delete("mcp:mail");
    assert.equal(await restarted.read("mcp:mail"), null);
  });

  it("binds each sealed value to its name, so one moved to another name doesn't open", async () => {
    const store = new Store(":memory:");
    const vault = new CredentialVault(store, testProtector());
    await vault.write("mcp:work", { token: "work" });
    store.setCredential("mcp:home", store.getCredential("mcp:work")!);
    assert.equal(await vault.read("mcp:home"), null);
    assert.equal(store.getCredential("mcp:home"), null, "what doesn't open is dropped");
    assert.deepEqual(await vault.read("mcp:work"), { token: "work" });
  });

  it("drops every sign-in when its key belongs to another account, but keeps them when Windows is only busy", async () => {
    const store = new Store(":memory:");
    await new CredentialVault(store, testProtector()).write("mcp:mail", { token: "kept" });

    const busy = testProtector();
    busy.busy = true;
    const vault = new CredentialVault(store, busy);
    await assert.rejects(vault.read("mcp:mail"), /PowerShell didn't start/);
    assert.ok(store.getCredential("mcp:mail"), "a busy Windows loses nothing");
    busy.busy = false;
    assert.deepEqual(await vault.read("mcp:mail"), { token: "kept" }, "and the next read tries again");

    const elsewhere = testProtector();
    elsewhere.lost = true;
    const moved = new CredentialVault(store, elsewhere);
    const warn = console.warn;
    console.warn = () => {};
    try {
      assert.equal(await moved.read("mcp:mail"), null);
    } finally {
      console.warn = warn;
    }
    assert.equal(store.getCredential("mcp:mail"), null);
    await moved.write("mcp:mail", { token: "new" });
    elsewhere.lost = false;
    assert.deepEqual(await new CredentialVault(store, elsewhere).read("mcp:mail"), { token: "new" }, "under a new key");
  });

  it("has Windows seal the key for the operator's account", { skip: process.platform !== "win32" && "DPAPI is Windows only" }, async () => {
    const protector = dpapiProtector();
    const key = Buffer.from("0123456789abcdef0123456789abcdef");
    const sealed = await protector.protect(key);
    assert.ok(!Buffer.from(sealed, "base64").includes(key));
    assert.deepEqual(await protector.unprotect(sealed), key);
    await assert.rejects(protector.unprotect(Buffer.from("not sealed by this account").toString("base64")), KeyLostError);
  });
});
