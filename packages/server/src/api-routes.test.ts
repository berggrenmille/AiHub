import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";
import { Office } from "@aihub/core/office";
import { buildServer } from "./server.ts";
import { Store } from "@aihub/core/store/store";
import { FakeRuntime } from "@aihub/runtimes/fake-runtime";
import { ApiRuntime } from "@aihub/runtimes/api/api-runtime";
import { FakeProvider } from "@aihub/runtimes/api/fake-provider";
import { PROVIDERS } from "@aihub/runtimes/api/providers";
import type { ApiProviderStatus } from "@aihub/runtimes/api/routes";
import { MemoryProviderSettings, VaultProviderSettings } from "@aihub/runtimes/api/settings";
import type { ApiProviderId } from "@aihub/runtimes/api/types";

const HOST = "127.0.0.1:7421";
const PAGE = { host: HOST, origin: `http://${HOST}`, cookie: "aihub_token=t" };

describe("The provider routes", () => {
  let app: FastifyInstance | undefined;
  const servers: FakeProvider[] = [];
  afterEach(async () => {
    await app?.close();
    for (const server of servers.splice(0)) await server.stop();
  });

  async function setUp() {
    const settings = new MemoryProviderSettings();
    const runtimes = PROVIDERS.map((info) => new ApiRuntime({ provider: info.id, settings, contextsDir: null }));
    let changes = 0;
    const office = new Office({ store: new Store(":memory:"), runtime: new FakeRuntime() });
    app = await buildServer({ office, version: "0.0.0", token: "t", port: 7421, logger: false, apiProviders: { runtimes, settings, onChange: () => changes++ } });
    const call = (method: "GET" | "PUT" | "DELETE" | "POST", url: string, payload?: unknown) => app!.inject({ method, url, headers: PAGE, ...(payload !== undefined && { payload: payload as object }) });
    return { settings, call, changes: () => changes };
  }

  it("lists every provider without its key, saves a key, and forgets it", async () => {
    const { settings, call, changes } = await setUp();
    const listed = (await call("GET", "/api/providers")).json() as { providers: ApiProviderStatus[] };
    assert.deepEqual(listed.providers.map((provider) => provider.id), ["anthropic", "openai", "google", "openrouter", "ollama", "lmstudio"]);
    assert.ok(listed.providers.every((provider) => !provider.configured));

    const saved = await call("PUT", "/api/providers/anthropic", { apiKey: "  sk-ant-test  " });
    assert.equal(saved.statusCode, 200);
    assert.equal(await settings.apiKey("anthropic"), "sk-ant-test");
    assert.deepEqual({ ...(saved.json() as ApiProviderStatus), keyHint: "" }, {
      id: "anthropic",
      name: "Anthropic",
      kind: "cloud",
      configured: true,
      hasKey: true,
      needsKey: true,
      baseUrl: null,
      defaultBaseUrl: "https://api.anthropic.com",
      keyHint: "",
    });
    const again = (await call("GET", "/api/providers")).body;
    assert.ok(!again.includes("sk-ant-test"), "the key never comes back");
    assert.equal(changes(), 1);

    const forgotten = await call("DELETE", "/api/providers/anthropic");
    assert.equal(forgotten.json().configured, false);
    assert.equal(await settings.apiKey("anthropic"), null);
    assert.equal(changes(), 2);
  });

  it("refuses a bad key, a bad address, a cloud provider without a key, and a provider it doesn't run", async () => {
    const { call } = await setUp();
    assert.equal((await call("PUT", "/api/providers/openai", { apiKey: "two words" })).statusCode, 400);
    assert.equal((await call("PUT", "/api/providers/openai", { apiKey: "" })).statusCode, 400);
    assert.equal((await call("PUT", "/api/providers/ollama", { baseUrl: "file:///etc" })).statusCode, 400);
    assert.equal((await call("PUT", "/api/providers/openai", { model: "x" })).statusCode, 400);
    const keyless = await call("PUT", "/api/providers/openai", { baseUrl: "https://example.test/v1" });
    assert.equal(keyless.statusCode, 400);
    assert.match(keyless.json().error, /OpenAI needs an API key/);
    assert.equal((await call("PUT", "/api/providers/mistral", { apiKey: "k" })).statusCode, 404);
    assert.equal((await call("POST", "/api/providers/mistral/test")).statusCode, 404);
  });

  it("turns a local server on with its address and tests it with one call", async () => {
    const { settings, call } = await setUp();
    const server = new FakeProvider("openai");
    servers.push(server);
    const url = await server.start();
    const on = await call("PUT", "/api/providers/lmstudio", { baseUrl: url });
    assert.equal(on.json().configured, true);
    assert.equal(settings.baseUrl("lmstudio"), url);
    assert.deepEqual((await call("POST", "/api/providers/lmstudio/test")).json(), { ok: true, detail: "It answered with 2 models." });
    assert.deepEqual(server.requests.map((request) => `${request.method} ${request.path}`), ["GET /v1/models"]);

    const off = (await call("DELETE", "/api/providers/lmstudio")).json() as ApiProviderStatus;
    assert.equal(off.configured, false);
    assert.equal(off.baseUrl, null);
  });

  it("says a local server with no models can't run anything yet", async () => {
    const { call } = await setUp();
    const server = new FakeProvider("openai");
    server.models = [];
    servers.push(server);
    await call("PUT", "/api/providers/ollama", { baseUrl: await server.start() });
    assert.deepEqual((await call("POST", "/api/providers/ollama/test")).json(), {
      ok: false,
      detail: "Ollama answered, but has no models yet. Download one in Ollama, then test again.",
    });
  });

  it("says what went wrong when a test call fails", async () => {
    const { call } = await setUp();
    await call("PUT", "/api/providers/openai", { apiKey: "sk-test", baseUrl: "http://127.0.0.1:9/v1" });
    const unreachable = (await call("POST", "/api/providers/openai/test")).json() as { ok: boolean; detail: string };
    assert.equal(unreachable.ok, false);
    assert.match(unreachable.detail, /127\.0\.0\.1:9/);
    const missing = (await call("POST", "/api/providers/google/test")).json() as { ok: boolean; detail: string };
    assert.equal(missing.ok, false);
    assert.match(missing.detail, /No API key/);
  });
});

describe("VaultProviderSettings", () => {
  it("keeps keys in the vault by name and addresses in the settings table", async () => {
    const sealed = new Map<string, unknown>();
    const vault = {
      read: async <T>(name: string) => (sealed.get(name) as T | undefined) ?? null,
      write: async (name: string, value: unknown) => void sealed.set(name, value),
      delete: (name: string) => void sealed.delete(name),
    };
    const table = new Map<string, string>();
    const settings = new VaultProviderSettings(vault as never, { getSetting: (key) => table.get(key) ?? null, setSetting: (key, value) => void table.set(key, value) });
    const id: ApiProviderId = "openrouter";
    await settings.setApiKey(id, "sk-or-test");
    settings.setBaseUrl(id, "https://proxy.test/v1");
    assert.deepEqual([...sealed.entries()], [["apikey:openrouter", { apiKey: "sk-or-test" }]]);
    assert.deepEqual([...table.entries()], [["api_provider:openrouter", JSON.stringify({ baseUrl: "https://proxy.test/v1", enabled: false })]]);
    // Read back by a new instance, as after a restart.
    const reopened = new VaultProviderSettings(vault as never, { getSetting: (key) => table.get(key) ?? null, setSetting: () => {} });
    assert.equal(await reopened.apiKey(id), "sk-or-test");
    assert.equal(reopened.baseUrl(id), "https://proxy.test/v1");
    settings.deleteApiKey(id);
    assert.equal(sealed.size, 0);
  });
});
