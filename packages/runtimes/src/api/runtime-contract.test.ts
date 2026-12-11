import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeRuntime } from "../fake-runtime.ts";
import { ApiRuntime } from "./api-runtime.ts";
import { FakeProvider, type FakeFormat } from "./fake-provider.ts";
import { runtimeContract, type ContractHarness } from "./runtime-contract.ts";
import { MemoryProviderSettings } from "./settings.ts";
import type { ApiProviderId } from "./types.ts";

runtimeContract("The fake runtime", async () => {
  const runtime = new FakeRuntime();
  const harness: ContractHarness = {
    runtime,
    model: null,
    replyWith(text) {
      runtime.respond = async (_input, options) => {
        for (const piece of text.match(/.{1,4}/gs) ?? []) options.onEvent?.({ type: "delta", text: piece });
        return { status: "completed", text, error: null, usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 3 } };
      };
    },
    callToolThenReply(name, args) {
      runtime.respond = async (_input, options) => {
        options.onEvent?.({ type: "tool_call", name, arguments: args });
        const outcome = await options.onToolCall({ name, arguments: args });
        const text = `Tool said: ${outcome.text}`;
        options.onEvent?.({ type: "delta", text });
        return { status: "completed", text, error: null, usage: { inputTokens: 20, cachedInputTokens: 5, outputTokens: 6 } };
      };
    },
    // The fake runtime keeps contexts in memory, as Codex keeps threads across its own restarts.
    restart: async () => null,
    close: () => runtime.close(),
  };
  return harness;
});

const formats: Array<{ provider: ApiProviderId; format: FakeFormat; model: string }> = [
  { provider: "anthropic", format: "anthropic", model: "anthropic/claude-sonnet-5-5" },
  { provider: "openai", format: "openai", model: "openai/gpt-6.2-sol" },
  { provider: "google", format: "google", model: "google/gemini-4-hydrogen" },
  { provider: "ollama", format: "openai", model: "ollama/fake-model-a" },
];

for (const { provider, format, model } of formats) {
  runtimeContract(`The API runtime on ${provider}`, async () => {
    const server = new FakeProvider(format);
    const settings = new MemoryProviderSettings();
    settings.setBaseUrl(provider, await server.start());
    if (provider === "ollama") settings.setEnabled(provider, true);
    else await settings.setApiKey(provider, "test-key");
    const dir = mkdtempSync(join(tmpdir(), "aihub-api-contract-"));
    const make = () => new ApiRuntime({ provider, settings, contextsDir: dir, retry: { baseDelayMs: 1 } });
    // Local models are read from the server before a turn names one.
    const first = make();
    await first.models();
    const harness: ContractHarness = {
      runtime: first,
      model: { model, effort: provider === "ollama" ? "" : "low" },
      replyWith: (text) => void server.reply({ text, usage: { input: 120, cached: 100, output: 8 } }),
      callToolThenReply: (name, args, expected) =>
        void server.reply({ toolCalls: [{ id: "call_1", name, arguments: args }], usage: { input: 150, output: 12 } }, { text: `Tool said: ${expected}`, usage: { input: 180, cached: 150, output: 6 } }),
      async restart() {
        await harness.runtime.close();
        harness.runtime = make();
        await (harness.runtime as ApiRuntime).models();
        return harness.runtime;
      },
      async close() {
        await harness.runtime.close();
        await server.stop();
        rmSync(dir, { recursive: true, force: true });
      },
    };
    return harness;
  });
}
