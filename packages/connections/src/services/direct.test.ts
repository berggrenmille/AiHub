import { it } from "node:test";
import assert from "node:assert/strict";
import { nativeServices } from "@aihub/shared";
import { DirectAccounts } from "./direct.ts";
import { CredentialVault, unprotectedKey } from "./credentials.ts";

function testVault() {
  const values = new Map<string, string>();
  const get = (k: string) => values.get(k) ?? null;
  const set = (k: string, v: string) => values.set(k, v);
  const vault = new CredentialVault({ getCredential: get, setCredential: set, getSetting: get, setSetting: set,
    deleteCredential: k => values.delete(k), clearCredentials: () => values.clear() }, unprotectedKey());
  return vault;
}

it("binds direct read access to a single-use PKCE callback and drops credentials on removal", async () => {
  const vault = testVault();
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

for (const id of ["microsoftMail", "googleCalendar", "gmail"] as const) {
  it(`${id} restricts reads to the registered resource and refreshes once across concurrent requests`, async () => {
    const vault = testVault();
    const e = { kind: "remote_mcp", native: id, url: nativeServices[id].url, server: "b" } as const;
    await vault.write("integration:b", { clientId: "example", clientSecret: "private", refresh: "refresh-test" });
    let exchanges = 0;
    let reads = 0;
    const client = new DirectAccounts(vault, "http://127.0.0.1:7420/oauth/callback", async (input, init) => {
      if (init?.method === "POST") {
        exchanges++;
        assert.equal(new URLSearchParams(String(init.body)).get("grant_type"), "refresh_token");
        return Response.json({ access_token: "mock", expires_in: 3600 });
      }
      reads++;
      const url = new URL(String(input));
      assert.equal(url.host, new URL(e.url).host);
      assert.equal(init?.redirect, "error");
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer mock");
      if (id === "gmail") {
        if (url.pathname.endsWith("/messages")) return Response.json({ messages: [{ id: "abc" }] });
        assert.equal(url.searchParams.get("format"), "metadata");
        return Response.json({ id: "abc" });
      }
      if (id === "microsoftMail") assert.match(url.pathname, /mailFolders\/inbox/);
      else assert.ok(url.searchParams.has("timeMin"));
      return Response.json({ [id === "googleCalendar" ? "items" : "value"]: [{ id: "abc" }] });
    });
    const check = () => client.call(e, id === "googleCalendar" ? "list_events" : "list_messages", { start: "2026-01-01", end: "2026-01-02" });
    const [result] = await Promise.all([check(),check()]);
    assert.equal(exchanges, 1);
    assert.deepEqual(result.structured.records, [{ id: "abc" }]);
    assert.equal(reads, id === "gmail" ? 4 : 2);
    client.forget(e);
  });
}
