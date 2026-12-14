import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { costOf, priceOf } from "@aihub/shared";
import type { ContextOptions, RunTurnOptions, ToolCall, TurnEvent } from "../types.ts";
import { ApiRuntime, type ApiRuntimeOptions } from "./api-runtime.ts";
import { FakeProvider, type FakeFormat } from "./fake-provider.ts";
import { MemoryProviderSettings } from "./settings.ts";
import type { ApiProviderId } from "./types.ts";

const tools = [
  { name: "aihub_get_roster", description: "Lists the staff.", inputSchema: { type: "object", properties: {} } },
  { name: "aihub_write_note", description: "Writes a note.", inputSchema: { type: "object", properties: { text: { type: "string" } } } },
];
const conversation: ContextOptions = { profile: "conversation", instructions: "You are Vera, the Chief of Staff.", tools };

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function setUp(provider: ApiProviderId, format: FakeFormat, options: Partial<ApiRuntimeOptions> = {}) {
  const server = new FakeProvider(format);
  const settings = new MemoryProviderSettings();
  settings.setBaseUrl(provider, await server.start());
  if (provider === "ollama" || provider === "lmstudio") settings.setEnabled(provider, true);
  else await settings.setApiKey(provider, "test-key");
  const dir = mkdtempSync(join(tmpdir(), "aihub-api-"));
  const make = () => new ApiRuntime({ provider, settings, contextsDir: dir, retry: { baseDelayMs: 1, maxDelayMs: 5 }, ...options });
  const runtime = make();
  cleanups.push(async () => {
    await runtime.close();
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  });
  return { server, settings, runtime, make, dir };
}

function turn(input: string, extra: Partial<RunTurnOptions> = {}): RunTurnOptions & { events: TurnEvent[]; calls: ToolCall[] } {
  const events: TurnEvent[] = [];
  const calls: ToolCall[] = [];
  return {
    input,
    events,
    calls,
    onEvent: (event) => events.push(event),
    onToolCall: async (call) => {
      calls.push(call);
      return { ok: true, text: "Elin, Nils" };
    },
    ...extra,
  };
}

describe("ApiRuntime", () => {
  it("verifies the OpenUI tool response without giving the model any office tools", async () => {
    const { server, runtime } = await setUp("anthropic", "anthropic");
    server.reply({ toolCalls: [{ id: "p", name: "preview", arguments: { program: 'root = Stack([Text("Ready")])' } }] }, { text: "Ready." });
    assert.equal((await runtime.preview()).ok, true);
    assert.equal((await runtime.preview()).ok, false);
    assert.equal(server.calls.length, 2);
    assert.ok(!JSON.stringify(server.calls).includes("aihub_get_roster"));
  });

  it("counts usage the repo's way, cached input inside input, across every call of a turn, and reports it as it streams", async () => {
    const { server, runtime } = await setUp("anthropic", "anthropic");
    server.reply(
      { toolCalls: [{ id: "toolu_1", name: "aihub_get_roster", arguments: {} }], usage: { input: 1_000, cached: 800, output: 40 } },
      { text: "Elin and Nils are on staff.", usage: { input: 1_100, cached: 1_000, output: 20 } },
    );
    const id = await runtime.startContext(conversation);
    const options = turn("Who is on staff?", { model: { model: "anthropic/claude-sonnet-5-5", effort: "low" } });
    const result = await runtime.runTurn(id, options);
    assert.equal(result.status, "completed");
    assert.deepEqual(result.usage, { inputTokens: 2_100, cachedInputTokens: 1_800, outputTokens: 60 });
    assert.deepEqual(result.model, { model: "anthropic/claude-sonnet-5-5", effort: "low" });
    const usages = options.events.flatMap((event) => (event.type === "usage" ? [event] : []));
    assert.ok(usages.length >= 4, "usage is reported during each call, not only at the end");
    assert.deepEqual(usages.at(-1)?.usage, result.usage);
    assert.ok(usages.every((event) => event.model === "anthropic/claude-sonnet-5-5"));
    // Money follows from the qualified name.
    assert.equal(costOf(result.usage!, priceOf(result.model!.model))!.toFixed(6), ((300 * 2 + 1_800 * 0.1 + 60 * 10) / 1_000_000).toFixed(6));
  });

  it("keeps Claude's stable prefix first and marked for caching, the same on every call", async () => {
    const { server, runtime } = await setUp("anthropic", "anthropic");
    server.reply({ toolCalls: [{ id: "toolu_1", name: "aihub_get_roster", arguments: {} }] }, { text: "Done." }, { text: "Again." });
    const id = await runtime.startContext(conversation);
    await runtime.runTurn(id, turn("Who is on staff?", { model: { model: "anthropic/claude-sonnet-5-5", effort: "medium" } }));
    await runtime.runTurn(id, turn("And now?"));
    const [first, second, third] = server.calls.map((call) => call.body);
    assert.equal(server.calls[0]!.headers.authorization, "Bearer test-key");
    assert.deepEqual(first.system, [{ type: "text", text: conversation.instructions, cache_control: { type: "ephemeral" } }]);
    assert.deepEqual(first.cache_control, { type: "ephemeral" });
    assert.deepEqual(first.output_config, { effort: "medium" });
    assert.deepEqual(first.tools.map((tool: { name: string }) => tool.name), ["aihub_get_roster", "aihub_write_note"]);
    for (const later of [second, third]) {
      assert.deepEqual(later.system, first.system);
      assert.deepEqual(later.tools, first.tools);
    }
    // The tool round goes back as tool_use and tool_result, and the next turn carries the whole history.
    assert.deepEqual(second.messages.at(-1).content[0], { type: "tool_result", tool_use_id: "toolu_1", content: "Elin, Nils", is_error: false });
    assert.deepEqual(third.messages.map((message: { role: string }) => message.role), ["user", "assistant", "user", "assistant", "user"]);
  });

  it("tries again after a 429, waiting as asked, and fails as busy once retries run out", async () => {
    const { server, runtime } = await setUp("openai", "openai", { retry: { retries: 2, baseDelayMs: 1, maxDelayMs: 2 } });
    server.reply({ status: 429, retryAfter: "0" }, { text: "Here now." });
    const id = await runtime.startContext(conversation);
    const ok = await runtime.runTurn(id, turn("Hello"));
    assert.equal(ok.status, "completed");
    assert.equal(ok.text, "Here now.");
    assert.equal(server.calls.length, 2);

    server.reply({ status: 503 }, { status: 503 }, { status: 503 });
    const busy = await runtime.runTurn(id, turn("Hello again"));
    assert.equal(busy.status, "failed");
    assert.equal(busy.blocker, "busy");
    assert.equal(server.calls.length, 5);
  });

  it("doesn't retry a refused key, and says the provider is signed out", async () => {
    const { server, runtime } = await setUp("anthropic", "anthropic");
    server.reply({ status: 401 });
    const id = await runtime.startContext(conversation);
    const result = await runtime.runTurn(id, turn("Hello"));
    assert.equal(result.status, "failed");
    assert.equal(result.blocker, "signed_out");
    assert.equal(server.calls.length, 1);
  });

  it("ends a turn as interrupted when its signal aborts mid-stream, and takes the unanswered input back", async () => {
    const { server, runtime } = await setUp("openai", "openai");
    server.reply({ text: "This answer goes on and on", hang: true }, { text: "Fresh." });
    const id = await runtime.startContext(conversation);
    const stop = new AbortController();
    const options = turn("Write me a long answer", { signal: stop.signal, onEvent: (event) => event.type === "delta" && stop.abort() });
    const result = await runtime.runTurn(id, options);
    assert.equal(result.status, "interrupted");
    assert.equal(result.error, "The turn was stopped.");
    await runtime.runTurn(id, turn("Something short"));
    const messages = server.calls.at(-1)!.body.messages as Array<{ role: string; content: string }>;
    assert.deepEqual(messages.map((message) => message.content), [conversation.instructions, "Something short"]);
  });

  it("ends a turn that runs out of time as interrupted", async () => {
    const { server, runtime } = await setUp("google", "google");
    server.reply({ text: "Slow", hang: true });
    const id = await runtime.startContext(conversation);
    const result = await runtime.runTurn(id, turn("Hello", { timeoutMs: 50 }));
    assert.equal(result.status, "interrupted");
    assert.equal(result.error, "The turn ran out of time.");
  });

  it("drops a call that goes quiet and tries it again", async () => {
    const { server, runtime } = await setUp("anthropic", "anthropic", { idleTimeoutMs: 50 });
    server.reply({ text: "Stalled", hang: true }, { text: "Second try." });
    const id = await runtime.startContext(conversation);
    const result = await runtime.runTurn(id, turn("Hello"));
    assert.equal(result.status, "completed");
    assert.equal(result.text, "Second try.");
  });

  it("resumes a context from its file after a restart and sends the earlier turns", async () => {
    const { server, runtime, make } = await setUp("openai", "openai");
    server.reply({ text: "Noted, the plants on Fridays." }, { text: "On Fridays." });
    const id = await runtime.startContext({ ...conversation, model: { model: "openai/gpt-6-luna", effort: "none" } });
    await runtime.runTurn(id, turn("Water the plants on Fridays."));
    await runtime.close();

    const restarted = make();
    cleanups.push(() => restarted.close());
    await restarted.resumeContext(id, conversation);
    const result = await restarted.runTurn(id, turn("When are the plants watered?"));
    assert.equal(result.text, "On Fridays.");
    assert.deepEqual(result.model, { model: "openai/gpt-6-luna", effort: null });
    const body = server.calls.at(-1)!.body;
    assert.equal(body.model, "gpt-6-luna");
    assert.deepEqual(
      body.messages.map((message: { role: string; content: string }) => `${message.role}: ${message.content}`),
      [`system: ${conversation.instructions}`, "user: Water the plants on Fridays.", "assistant: Noted, the plants on Fridays.", "user: When are the plants watered?"],
    );
    // Ephemeral contexts are never saved.
    const ephemeral = await restarted.startContext({ ...conversation, ephemeral: true });
    server.reply({ text: "Once." });
    await restarted.runTurn(ephemeral, turn("One task"));
    await assert.rejects(make().resumeContext(ephemeral, conversation), /cannot be resumed/);
  });

  it("sends Gemini's thought signatures back with the call they came with", async () => {
    const { server, runtime } = await setUp("google", "google");
    server.reply({ toolCalls: [{ id: "fc-1", name: "aihub_get_roster", arguments: {} }] }, { text: "Two people." });
    const id = await runtime.startContext(conversation);
    const options = turn("Who is on staff?", { model: { model: "google/gemini-4-hydrogen", effort: "low" } });
    const result = await runtime.runTurn(id, options);
    assert.equal(result.text, "Two people.");
    assert.deepEqual(options.calls, [{ name: "aihub_get_roster", arguments: {} }]);
    const [first, second] = server.calls;
    assert.equal(first!.headers["x-goog-api-key"], "test-key");
    assert.match(first!.path, /models\/gemini-4-hydrogen:streamGenerateContent\?alt=sse$/);
    assert.deepEqual(first!.body.generationConfig.thinkingConfig, { thinkingLevel: "LOW" });
    assert.deepEqual(second!.body.contents.at(-2), { role: "model", parts: [{ functionCall: { id: "fc-1", name: "aihub_get_roster", args: {} }, thoughtSignature: "sig-fc-1" }] });
    assert.deepEqual(second!.body.contents.at(-1), { role: "user", parts: [{ functionResponse: { id: "fc-1", name: "aihub_get_roster", response: { result: "Elin, Nils" } } }] });
  });

  it("answers malformed and unknown tool calls itself, without the gateway", async () => {
    const malformed: string[] = [];
    const { server, runtime } = await setUp("openai", "openai", { onMalformedToolCall: (name, raw) => malformed.push(`${name} ${raw}`) });
    server.reply(
      { toolCalls: [{ id: "a", name: "aihub_write_note", arguments: "{not json" }, { id: "b", name: "aihub_delete_everything", arguments: {} }] },
      { text: "Sorry." },
    );
    const id = await runtime.startContext(conversation);
    const options = turn("Write a note");
    const result = await runtime.runTurn(id, options);
    assert.equal(result.text, "Sorry.");
    assert.deepEqual(options.calls, []);
    assert.deepEqual(malformed, ["aihub_write_note {not json"]);
    const replies = server.calls[1]!.body.messages.filter((message: { role: string }) => message.role === "tool");
    assert.deepEqual(replies.map((message: { tool_call_id: string; content: string }) => [message.tool_call_id, message.content.slice(0, 31)]), [
      ["a", "Error: Your arguments weren't v"],
      ["b", "Error: There is no tool aihub_d"],
    ]);
  });

  it("stops a turn that keeps calling tools, and one cut off in the middle of a call", async () => {
    const { server, runtime } = await setUp("anthropic", "anthropic", { maxCalls: 2 });
    const roster = { toolCalls: [{ id: "t", name: "aihub_get_roster", arguments: {} }] };
    server.reply({ ...roster }, { ...roster, toolCalls: [{ id: "t2", name: "aihub_get_roster", arguments: {} }] });
    const id = await runtime.startContext(conversation);
    const looping = await runtime.runTurn(id, turn("Loop"));
    assert.equal(looping.status, "failed");
    assert.match(looping.error!, /2 model calls without finishing/);

    server.reply({ toolCalls: [{ id: "t3", name: "aihub_write_note", arguments: { text: "half" } }], stop: "max_tokens" }, { text: "Fine." });
    const options = turn("Write");
    const cut = await runtime.runTurn(id, options);
    assert.equal(cut.status, "failed");
    assert.match(cut.error!, /ran out of output tokens/);
    assert.deepEqual(options.calls, []);
    // The history stays sendable: every call has its result.
    await runtime.runTurn(id, turn("Next"));
    const messages = server.calls.at(-1)!.body.messages as Array<{ role: string; content: Array<{ type: string }> }>;
    const uses = messages.flatMap((message) => message.content).filter((block) => block.type === "tool_use").length;
    const results = messages.flatMap((message) => message.content).filter((block) => block.type === "tool_result").length;
    assert.equal(uses, results);
  });

  it("fails a turn the model declines", async () => {
    const { server, runtime } = await setUp("anthropic", "anthropic");
    server.reply({ text: "", stop: "refusal" });
    const id = await runtime.startContext(conversation);
    const result = await runtime.runTurn(id, turn("Something it won't do"));
    assert.equal(result.status, "failed");
    assert.match(result.error!, /declined to answer \(cyber\)/);
  });

  it("refuses project work, live web search, and web search where the provider has none", async () => {
    const { runtime } = await setUp("openai", "openai");
    await assert.rejects(runtime.startContext({ ...conversation, profile: "workspace", cwd: "C:/copy", projectAccess: "edit" }), /no file or shell tools yet/);
    await assert.rejects(runtime.startContext({ ...conversation, profile: "trusted_developer" }), /no file or shell tools yet/);
    await assert.rejects(runtime.startContext({ ...conversation, web: { mode: "live", sites: [] } }), /Live web search/);
    await assert.rejects(runtime.startContext({ ...conversation, web: { mode: "indexed", sites: [] } }), /Web search on OpenAI models isn't available yet/);
  });

  it("offers Claude its own web search, held to the operator's sites, and reports what it searched", async () => {
    const { server, runtime } = await setUp("anthropic", "anthropic");
    server.reply({ text: "Found it." });
    const id = await runtime.startContext({ ...conversation, web: { mode: "indexed", sites: ["bbc.com"] } });
    await runtime.runTurn(id, turn("Search the news"));
    assert.deepEqual(server.calls[0]!.body.tools.at(-1), { type: "web_search_20260318", name: "web_search", allowed_domains: ["bbc.com"] });
  });

  it("replaces the oldest turns with a summary near the window, keeping the instructions and tools first", async () => {
    const { server, runtime } = await setUp("openai", "openai", {
      catalog: [{ id: "tiny", name: "Tiny", description: "", efforts: [], defaultEffort: "", contextWindow: 32_000 + 4_000, isDefault: true }],
    });
    const id = await runtime.startContext(conversation);
    const long = "word ".repeat(1_500);
    for (let index = 0; index < 8; index++) {
      server.reply({ text: `Reply ${index}`, usage: { input: 0, output: 5 } });
      const result = await runtime.runTurn(id, turn(`Turn ${index}: ${long}`, { model: { model: "openai/tiny", effort: "" } }));
      assert.equal(result.status, "completed");
    }
    const last = server.calls.at(-1)!.body.messages as Array<{ role: string; content: string }>;
    assert.equal(last[0]!.content, conversation.instructions);
    assert.match(last[1]!.content, /^Earlier turns of this conversation were left out/);
    assert.match(last[1]!.content, /Asked: Turn 0/);
    assert.ok(last.length < 2 + 8 * 2, "older turns are gone");
    assert.match(last.at(-1)!.content, /^Turn 7/);
    assert.deepEqual(server.calls.at(-1)!.body.tools, server.calls[0]!.body.tools);
  });

  it("offers models and answers for the account only once the provider is set up", async () => {
    const { settings, runtime } = await setUp("anthropic", "anthropic");
    const models = await runtime.models();
    assert.deepEqual(models.map((model) => [model.id, model.isDefault, model.provider]), [
      ["anthropic/claude-sonnet-5-5", true, "Anthropic"],
      ["anthropic/claude-haiku-5-5", false, "Anthropic"],
      ["anthropic/claude-opus-5-5", false, "Anthropic"],
    ]);
    assert.equal((await runtime.account()).signedIn, true);
    assert.deepEqual(await runtime.check(), { ok: true, detail: "It answered with 2 models." });
    await runtime.signOut();
    assert.equal(await settings.apiKey("anthropic"), null);
    assert.deepEqual(await runtime.models(), []);
    const account = await runtime.account();
    assert.equal(account.signedIn, false);
    assert.match(account.detail, /Add an API key for Anthropic under Models in Settings/);
    const id = await runtime.startContext(conversation);
    const result = await runtime.runTurn(id, turn("Hello"));
    assert.equal(result.blocker, "signed_out");
  });

  it("lists a local server's models, and says when it isn't answering", async () => {
    const { server, settings, runtime } = await setUp("ollama", "openai");
    server.models = ["llama3.3:8b", "nomic-embed-text", "qwen3:14b"];
    assert.deepEqual((await runtime.models()).map((model) => [model.id, model.isDefault]), [
      ["ollama/llama3.3:8b", true],
      ["ollama/qwen3:14b", false],
    ]);
    assert.match((await runtime.account()).detail, /2 models, free/);
    server.reply({ text: "Hi from a local model." });
    const id = await runtime.startContext(conversation);
    const result = await runtime.runTurn(id, turn("Hello"));
    assert.deepEqual(result.model, { model: "ollama/llama3.3:8b", effort: null });
    assert.equal(server.calls[0]!.body.max_tokens, 8_192);
    assert.equal(server.calls[0]!.headers.authorization, undefined);
    assert.equal(priceOf(result.model!.model), null);

    settings.setBaseUrl("ollama", "http://127.0.0.1:9/v1");
    await assert.rejects(runtime.account(), /isn't answering at http:\/\/127\.0\.0\.1:9\/v1/);
    settings.setEnabled("ollama", false);
    assert.deepEqual(await runtime.models(), []);
    assert.equal((await runtime.account()).signedIn, false);
  });
});

describe("priceOf", () => {
  it("prices a model named with its provider for that provider, and gives a bare name, a run on a plan, no price", () => {
    assert.equal(priceOf("anthropic/claude-opus-5-5")?.cachedInputPerMTok, 0.2);
    assert.equal(priceOf("claude-opus-5-5"), null);
    assert.equal(priceOf("openrouter/anthropic/claude-sonnet-5.5")?.provider, "openrouter");
    assert.equal(priceOf("openai/gpt-6-luna")?.outputPerMTok, 0.5);
    assert.equal(priceOf("lmstudio/qwen3-8b"), null);
    assert.equal(priceOf("anthropic/claude-unknown"), null);
  });
});

for (const provider of ["anthropic", "google", "openai"] as const) {
  it(`${provider} sends binary content in the selected turn only`, async () => {
    const { server, runtime } = await setUp(provider, provider);
    const id = await runtime.startContext(conversation);
    server.reply({ text: "Read" }, { text: "OK" });
    const media: NonNullable<RunTurnOptions["media"]> = [{ name: "picture.png", mime: "image/png", data: "iVBORw0KGgo=" }];
    if (provider !== "openai") media.push({ name: "notes.pdf", mime: "application/pdf", data: "JVBERi0=" });
    const result = await runtime.runTurn(id, turn("Describe it", { media }));
    assert.equal(result.status, "completed", result.error ?? "");
    const body = server.calls[0]!.body;
    const blocks = provider === "google" ? body.contents.at(-1).parts : body.messages.at(-1).content;
    assert.equal(blocks[0].text, "Describe it");
    if (provider === "google") {
      assert.equal(blocks[1].inlineData.mimeType, "image/png");
      assert.equal(blocks[2].inlineData.data, "JVBERi0=");
    } else if (provider === "anthropic") {
      assert.equal(blocks[1].source.media_type, "image/png");
      assert.equal(blocks[2].type, "document");
    } else assert.equal(blocks[1].image_url.url, "data:image/png;base64,iVBORw0KGgo=");
    await runtime.runTurn(id, turn("Thanks"));
    assert.doesNotMatch(JSON.stringify(server.calls[1]!.body), /iVBORw0KGgo|JVBERi0/);
  });
}

for (const provider of ["ollama", "lmstudio"] as const) {
  it(`${provider} enables image input only on models that advertise vision`, async () => {
    const { server, runtime } = await setUp(provider, "openai");
    server.models = ["vision-demo", "text-only"];
    server.vision.add("vision-demo");
    const models = await runtime.models();
    assert.deepEqual(models.map(m => !!m.images), [true, false]);
  });
}
