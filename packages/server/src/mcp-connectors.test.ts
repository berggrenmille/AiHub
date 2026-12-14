import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, afterEach, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";
import { Office } from "@aihub/core/office";
import { FakeConnectors } from "@aihub/runtimes/fake-connectors";
import { FakeRuntime } from "@aihub/runtimes/fake-runtime";
import type { ServiceEndpoint } from "@aihub/runtimes/types";
import { buildServer, SIGN_IN_CALLBACK } from "./server.ts";
import { Store } from "@aihub/core/store/store";
import { OfficeConnectors } from "@aihub/connections/services/connectors";
import { CredentialVault } from "@aihub/connections/services/credentials";
import { McpConnectors } from "@aihub/connections/services/mcp-connectors";
import { followSignIn, startMailService, STDIO_SERVER, testProtector, type TestMailService } from "@aihub/connections/services/mcp-test-servers";

const REDIRECT = "http://127.0.0.1:7420/oauth/callback";
const open: Array<{ close(): Promise<void> }> = [];
const folders: string[] = [];

afterEach(async () => {
  await Promise.allSettled(open.splice(0).map((thing) => thing.close()));
});
after(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function connectors(store = new Store(":memory:"), options: { redirectUrl?: string; signInMs?: number } = {}) {
  const made = new McpConnectors({
    vault: new CredentialVault(store, testProtector()),
    redirectUrl: options.redirectUrl ?? REDIRECT,
    version: "test",
    timeouts: { connectMs: 10_000, signInMs: options.signInMs },
  });
  open.push(made);
  return made;
}

async function mail(options: Parameters<typeof startMailService>[0]): Promise<{ service: TestMailService; endpoint: ServiceEndpoint }> {
  const service = await startMailService(options);
  open.push(service);
  return { service, endpoint: { kind: "remote_mcp", server: "aihub_mail_abc123", url: service.url } };
}

function local(...args: string[]): ServiceEndpoint {
  return { kind: "local_mcp", server: "aihub_notes_def456", command: process.execPath, args: [STDIO_SERVER, ...args] };
}

async function signedIn(made: McpConnectors, endpoint: ServiceEndpoint) {
  const { url, done } = await made.signIn(endpoint);
  const finished = await made.finishSignIn(await followSignIn(url));
  assert.equal(finished.ok, true, finished.error ?? "");
  assert.deepEqual(await done, { ok: true, error: null });
}

describe("AiHub's own MCP client", () => {
  it("starts a program on this PC in an empty folder, without AiHub's environment, and again after it stops", async () => {
    const folder = mkdtempSync(join(tmpdir(), "aihub-mcp-test-"));
    folders.push(folder);
    const starts = join(folder, "starts.txt");
    const endpoint = local(starts);
    process.env.AIHUB_TEST_SECRET = "the daemon's own";
    try {
      const made = connectors();
      const found = await made.inspect(endpoint);
      assert.equal(found.error, null);
      assert.equal(found.signedIn, null, "a program on this PC needs no sign-in");
      assert.deepEqual(
        found.tools.map((tool) => [tool.name, tool.annotations]),
        [
          ["count_notes", { readOnlyHint: true }],
          ["where_am_i", null],
          ["fail", null],
          ["stop", null],
        ],
      );

      const where = JSON.parse((await made.call(endpoint, "where_am_i", {})).text) as { cwd: string; secret: string | null };
      assert.equal(where.secret, null, "AiHub's environment stays with AiHub");
      assert.match(basename(where.cwd), /^aihub-service-/);
      assert.deepEqual(readdirSync(where.cwd), []);

      assert.deepEqual(await made.call(endpoint, "fail", {}), { ok: false, text: "The notes folder is locked.", structured: null });
      const unknown = await made.call(endpoint, "nothing_here", {});
      assert.equal(unknown.ok, false);
      assert.match(unknown.text, /Unknown tool: nothing_here/);

      await assert.rejects(made.call(endpoint, "stop", {}));
      assert.deepEqual(await made.call(endpoint, "count_notes", {}), { ok: true, text: "3 notes", structured: null });
      assert.equal(readFileSync(starts, "utf8").trim().split("\n").length, 2, "started again for the next call");
    } finally {
      delete process.env.AIHUB_TEST_SECRET;
    }
  });

  it("says why a program on this PC didn't start", async () => {
    const made = connectors();
    const missing = await made.inspect({ kind: "local_mcp", server: "aihub_gone_000000", command: "aihub-no-such-program", args: [] });
    assert.match(missing.error ?? "", /aihub-no-such-program isn't installed on this PC, or isn't on its PATH/);
    const folder = mkdtempSync(join(tmpdir(), "aihub-mcp-test-"));
    folders.push(folder);
    const failing = await made.inspect(local(join(folder, "starts.txt"), "--fail-to-start"));
    assert.match(failing.error ?? "", /stopped as it started\. It said: Error: no API key given\. Set NOTES_API_KEY\.$/);
  });

  it("reaches a server at an address that asks for no sign-in, and says it needs none", async () => {
    const { endpoint } = await mail({ signIn: false });
    const made = connectors();
    const found = await made.inspect(endpoint);
    assert.deepEqual([found.signedIn, found.error, found.tools.length], [null, null, 3]);
    const listed = await made.call(endpoint, "list_messages", { limit: 1 });
    assert.equal(listed.ok, true);
    assert.deepEqual(listed.structured, { messages: [{ id: "m-101", subject: "Budget sign-off needed by Friday", from: "cfo@example.com", to: "work@example.com" }] });
    await assert.rejects(made.signIn(endpoint), /doesn't ask for a sign-in/);
  });

  it("signs in through the operator's browser, keeps the sign-in sealed, and calls as the account signed in", async () => {
    const { service, endpoint } = await mail({ signIn: true, scopes: ["mail.read", "mail.send"] });
    const store = new Store(":memory:");
    const made = connectors(store);
    assert.deepEqual(await made.inspect(endpoint), { signedIn: false, tools: [], accounts: [], error: null });

    service.signInAs("home@example.com");
    const { url, done } = await made.signIn(endpoint);
    const address = new URL(url);
    assert.equal(address.searchParams.get("redirect_uri"), REDIRECT);
    assert.equal(address.searchParams.get("scope"), "mail.read mail.send", "the access the server asked for");
    const back = await followSignIn(url);
    const finished = await made.finishSignIn(back);
    assert.deepEqual(finished, { ok: true, error: null, endpoint });
    assert.deepEqual(await done, { ok: true, error: null });
    assert.deepEqual(await made.finishSignIn(back), {
      ok: false,
      error: "AiHub didn't start this sign-in, or it has run out. Start it again from the service's card.",
      endpoint: null,
    });

    const found = await made.inspect(endpoint);
    assert.deepEqual([found.signedIn, found.tools.map((tool) => tool.name)], [true, ["list_messages", "send_message", "tidy_inbox"]]);
    const listed = await made.call(endpoint, "list_messages", {});
    assert.deepEqual(listed.structured, { messages: [{ id: "m-201", subject: "Your library loan is due Thursday", from: "library@example.org", to: "home@example.com" }] });
    assert.deepEqual(await made.call(endpoint, "tidy_inbox", {}), { ok: true, text: "Tidied 0 messages.", structured: null });

    const sealed = store.getCredential("mcp:aihub_mail_abc123")!;
    assert.ok(sealed && !/at-|rt-|home@example/.test(Buffer.from(sealed, "base64").toString("utf8")), "the sign-in is sealed");

    // After a restart, the kept sign-in still works.
    const restarted = connectors(store);
    assert.equal((await restarted.call(endpoint, "send_message", { to: "anna@example.com", subject: "Hello" })).ok, true);
    assert.deepEqual(service.sent, [{ from: "home@example.com", to: "anna@example.com", subject: "Hello" }]);
  });

  it("refreshes a token that ran out once, however many calls need it", async () => {
    const { service, endpoint } = await mail({ signIn: true, tokenLifetimeSeconds: 1 });
    const made = connectors();
    await signedIn(made, endpoint);
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    const answers = await Promise.all([1, 2, 3].map(() => made.call(endpoint, "list_messages", { limit: 1 })));
    assert.deepEqual(
      answers.map((answer) => answer.ok),
      [true, true, true],
    );
    assert.equal(service.refreshes(), 1, "one refresh, which every call waited for");
  });

  it("finds a sign-in gone when the service revokes it, and a sign-in the operator turns down", async () => {
    const { service, endpoint } = await mail({ signIn: true });
    const made = connectors();
    await signedIn(made, endpoint);
    service.revokeAll();
    await assert.rejects(made.call(endpoint, "list_messages", {}), /Unauthorized/);
    assert.equal((await made.inspect(endpoint)).signedIn, false);

    const { url, done } = await made.signIn(endpoint);
    const state = new URL(url).searchParams.get("state")!;
    const turnedDown = await made.finishSignIn({ state, error: "access_denied", error_description: "The operator said no." });
    assert.deepEqual([turnedDown.ok, turnedDown.error], [false, "The operator said no."]);
    assert.deepEqual(await done, { ok: false, error: "The operator said no." });
  });

  it("gives up on a sign-in nobody finishes, and a newer one takes an older one's place", async () => {
    const { endpoint } = await mail({ signIn: true });
    const made = connectors(new Store(":memory:"), { signInMs: 50 });
    assert.deepEqual(await (await made.signIn(endpoint)).done, { ok: false, error: "It wasn't finished in time." });

    const patient = connectors();
    const first = await patient.signIn(endpoint);
    const second = await patient.signIn(endpoint);
    assert.deepEqual(await first.done, { ok: false, error: "A newer sign-in took its place." });
    assert.equal((await patient.finishSignIn(await followSignIn(second.url))).ok, true);
  });

  it("registers again when AiHub's address changes, and forgets a removed service's sign-in", async () => {
    const { service, endpoint } = await mail({ signIn: true });
    const store = new Store(":memory:");
    await signedIn(connectors(store), endpoint);
    const moved = connectors(store, { redirectUrl: "http://127.0.0.1:7999/oauth/callback" });
    await signedIn(moved, endpoint);
    assert.deepEqual(service.registrations, [[REDIRECT], ["http://127.0.0.1:7999/oauth/callback"]]);

    await moved.forget(endpoint);
    assert.equal(store.getCredential("mcp:aihub_mail_abc123"), null);
    assert.equal((await moved.inspect(endpoint)).signedIn, false);
  });
});

describe("The office's connectors", () => {
  it("reach ChatGPT apps through Codex and MCP servers through AiHub's own client", async () => {
    const codex = new FakeConnectors();
    const made = connectors();
    const routed = new OfficeConnectors({ apps: codex, mcp: made });
    assert.equal((await routed.apps()).length, 2);
    assert.equal((await routed.inspect({ kind: "app", appId: "connector_fake_notes" })).tools.length, 1);
    const folder = mkdtempSync(join(tmpdir(), "aihub-mcp-test-"));
    folders.push(folder);
    assert.equal((await routed.call(local(join(folder, "starts.txt")), "count_notes", {})).text, "3 notes");
    assert.deepEqual(codex.calls, [], "Codex never sees an MCP server");

    const withoutCodex = new OfficeConnectors({ apps: null, mcp: made });
    await assert.rejects(withoutCodex.apps(), /reached through Codex, which this office doesn't run/);
  });

  it("finish a sign-in at the daemon's callback, with no AiHub token, once", async () => {
    const { endpoint } = await mail({ signIn: true });
    const store = new Store(":memory:");
    const port = 7431;
    const made = connectors(store, { redirectUrl: `http://127.0.0.1:${port}${SIGN_IN_CALLBACK}` });
    const office = new Office({ store, runtime: new FakeRuntime(), connectors: new OfficeConnectors({ apps: null, mcp: made }) });
    const config = endpoint.kind === "remote_mcp" ? endpoint : null;
    const record = store.createService({ name: "Work mail", config: config!, status: "signed_out" });
    const app: FastifyInstance = await buildServer({ office, version: "test", token: "t".repeat(43), port, logger: false });
    open.push(app);

    const { url } = await office.services.signIn(record.id);
    const back = new URLSearchParams(await followSignIn(url)).toString();
    const page = await app.inject({ url: `${SIGN_IN_CALLBACK}?${back}`, headers: { host: `127.0.0.1:${port}` } });
    assert.equal(page.statusCode, 200);
    assert.match(page.headers["content-type"] as string, /text\/html/);
    assert.match(page.body, /<h1>Signed in to Work mail<\/h1>/);
    assert.doesNotMatch(page.body, /<script/);
    for (let tries = 0; store.getService(record.id)!.status !== "connected" && tries < 100; tries++) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(store.getService(record.id)!.status, "connected");

    const again = await app.inject({ url: `${SIGN_IN_CALLBACK}?${back}`, headers: { host: `127.0.0.1:${port}` } });
    assert.equal(again.statusCode, 400);
    assert.match(again.body, /The sign-in didn&#39;t finish/);
    const forged = await app.inject({ url: `${SIGN_IN_CALLBACK}?state=%3Cscript%3E&code=x`, headers: { host: "evil.example:80" } });
    assert.equal(forged.statusCode, 421, "only at AiHub's own address");

    // Removing the service takes its sign-in with it.
    assert.ok(store.getCredential("mcp:aihub_mail_abc123"));
    office.services.remove(record.id);
    for (let tries = 0; store.getCredential("mcp:aihub_mail_abc123") && tries < 100; tries++) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(store.getCredential("mcp:aihub_mail_abc123"), null);
  });
});

it("passes operator credentials to the intended HTTP or stdio server without publishing them", async () => {
  const store = new Store(":memory:");
  const made = connectors(store);
  const office = new Office({ store, runtime: new FakeRuntime(), connectors: new OfficeConnectors({ apps: null, mcp: made }) });
  office.start();
  try {
    const { service } = await mail({ signIn: false, expectedHeader: "private-http-value" });
    const http = await office.services.connect({ kind: "remote_mcp", name: "Header mail", auth: "headers", url: service.url,
      headers: { "X-Test-Key": "private-http-value" } }, false);
    assert.equal(http.status, "connected", http.detail ?? "");
    const stdio = await office.services.connect({ kind: "local_mcp", name: "Local notes", command: process.execPath, args: [STDIO_SERVER],
      env: { AIHUB_TEST_SECRET: "private-local-value" } }, true);
    assert.equal(stdio.status, "connected", stdio.detail ?? "");
    const where = await office.services.call(stdio.id, "where_am_i", {});
    assert.equal(JSON.parse(where.text).secret, "private-local-value");
    assert.doesNotMatch(JSON.stringify(office.snapshot()), /private-(http|local)-value/);
    const config = store.getService(http.id)!.config;
    assert.ok(config.kind === "remote_mcp");
    const slot = `integration:${config.server}`;
    assert.ok(store.getCredential(slot));
    assert.ok(!store.getCredential(slot)!.includes("private-http-value"));
    office.services.remove(http.id);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(store.getCredential(slot), null);
  } finally { office.notebook.close(); }
});
