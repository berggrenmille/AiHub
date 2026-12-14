import { it } from "node:test";
import assert from "node:assert/strict";
import { nativeServices } from "@aihub/shared";
import { DirectAccounts } from "./direct.ts";
import { CredentialVault, unprotectedKey } from "./credentials.ts";

it("binds direct read access to a single-use PKCE callback and drops credentials on removal", async () => {
  const values = new Map<string, string>();
  const get = (k: string) => values.get(k) ?? null;
  const set = (k: string, v: string) => values.set(k, v);
  const vault = new CredentialVault({ getCredential: get, setCredential: set, getSetting: get, setSetting: set,
    deleteCredential: k => values.delete(k), clearCredentials: () => values.clear() }, unprotectedKey());
  const e = { kind: "remote_mcp", native: "outlook", url: nativeServices.outlook.url, server: "a" } as const;
  const calls: string[] = [];
  const client = new DirectAccounts(vault, "http://127.0.0.1:7420/oauth/callback", async (input, init) => {
    calls.push(String(input));
    if (init?.method === "POST") {
      assert.ok(new URLSearchParams(String(init.body)).has("code_verifier"));
      return Response.json({ access_token: "mock", expires_in: 3600 });
    }
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer mock");
    return Response.json({ value: [{ id: "evt" }] });
  });
  await vault.write("integration:a", { clientId: "example" });
  assert.equal((await client.inspect(e)).signedIn, false);
  const { url, done } = await client.signIn(e);
  const params = new URL(url).searchParams;
  assert.equal(params.get("scope"), "Calendars.ReadBasic offline_access");
  assert.ok(params.get("code_challenge"));
  const callback = { state: params.get("state")!, code: "synthetic" };
  assert.equal((await client.finish(callback)).ok, true);
  assert.ok((await done).ok);
  assert.equal((await client.finish(callback)).ok, false);
  assert.ok((await client.inspect(e)).signedIn);
  await assert.rejects(client.call(e, "send", {}));
  await assert.rejects(client.call(e, "list_events", { start: "invalid" }));
  const r = await client.call(e, "list_events", { start: "2026-01-01", end: "2026-01-02" });
  assert.deepEqual(r.structured.records, [{ id: "evt" }]);
  assert.ok(calls[1]?.startsWith(e.url + "?"));
  client.forget(e);
  assert.equal((await client.inspect(e)).signedIn, false);
  assert.equal(calls.length, 2);
});
