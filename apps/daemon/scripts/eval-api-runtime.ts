// Runs the 1.0 briefing fixture (the same four sections as measure-briefing.ts) on Kontor's own API
// runtime, on one provider and model, and prints its tool-call errors, tokens and cost. It calls the
// provider for real, so it spends money on a paid one.
//
//   npm run eval:api -w @aihub/daemon -- <provider> [model] [effort]
//
// Keys come from the environment: ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY (or
// GOOGLE_API_KEY), OPENROUTER_API_KEY. A local server needs none; OLLAMA_BASE_URL and
// LMSTUDIO_BASE_URL point at one that isn't at its usual address. The model is the provider's own
// name for it, such as claude-haiku-5-5 or llama3.3:8b; without one, the provider's default runs.
// State goes to data/eval-api/, which is replaced on every run.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { costOf, priceOf } from "@aihub/shared";
import { runBriefing } from "../src/briefing/briefing.ts";
import { sampleSections, seedSampleStaff } from "../src/briefing/samples.ts";
import { loadConfig } from "../src/config.ts";
import { Office } from "../src/office.ts";
import { ApiRuntime } from "../src/runtime/api/api-runtime.ts";
import { PROVIDERS, providerInfo, qualify } from "../src/runtime/api/providers.ts";
import { MemoryProviderSettings } from "../src/runtime/api/settings.ts";
import { MixedRuntime } from "../src/runtime/mixed-runtime.ts";
import type { AgentRuntime, RunTurnOptions } from "../src/runtime/types.ts";
import { Store } from "../src/store/store.ts";

const KEYS: Record<string, string[]> = {
  anthropic: ["ANTHROPIC_API_KEY"],
  openai: ["OPENAI_API_KEY"],
  google: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
  openrouter: ["OPENROUTER_API_KEY"],
  ollama: ["OLLAMA_API_KEY"],
  lmstudio: ["LMSTUDIO_API_KEY"],
};

const [providerArg, modelArg, effortArg] = process.argv.slice(2);
const info = providerArg ? providerInfo(providerArg) : null;
if (!info) {
  console.log(`Usage: npm run eval:api -w @aihub/daemon -- <provider> [model] [effort]\nProviders: ${PROVIDERS.map((p) => p.id).join(", ")}`);
  process.exit(2);
}

const settings = new MemoryProviderSettings();
const key = KEYS[info.id]!.map((name) => process.env[name]).find(Boolean);
if (key) await settings.setApiKey(info.id, key);
const baseUrl = process.env[`${info.id.toUpperCase()}_BASE_URL`];
if (baseUrl) settings.setBaseUrl(info.id, baseUrl);
if (info.kind === "local") settings.setEnabled(info.id, true);
if (info.needsKey && !key) {
  console.log(`Set ${KEYS[info.id]!.join(" or ")} to run on ${info.name}.`);
  process.exit(2);
}

const config = loadConfig();
const dataDir = join(config.root, "data", "eval-api");
rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });

const malformed: string[] = [];
const api = new ApiRuntime({
  provider: info.id,
  settings,
  contextsDir: join(dataDir, "contexts"),
  onMalformedToolCall: (name, raw) => malformed.push(`${name}: ${raw.slice(0, 120)}`),
});

// Counts what the gateway answered for each tool call, without changing it.
const failed: string[] = [];
let toolCalls = 0;
const counted: AgentRuntime = {
  startContext: (options) => api.startContext(options),
  resumeContext: (id, options) => api.resumeContext(id, options),
  models: () => api.models(),
  account: () => api.account(),
  usageLimits: () => api.usageLimits(),
  close: () => api.close(),
  runTurn: (contextId: string, turn: RunTurnOptions) =>
    api.runTurn(contextId, {
      ...turn,
      onToolCall: async (call) => {
        toolCalls++;
        const outcome = await turn.onToolCall(call);
        if (!outcome.ok) failed.push(`${call.name}: ${outcome.text.slice(0, 160)}`);
        return outcome;
      },
    }),
};

const store = new Store(join(dataDir, "aihub.db"));
const runtime = new MixedRuntime({ name: info.name, runtime: counted, modelPrefix: `${info.id}/`, projects: false });
const office = new Office({ store, runtime, turnTimeoutMs: 5 * 60_000, vaultDir: join(dataDir, "vault") });
office.start();
seedSampleStaff(store);
office.syncProfiles();

const names = new Map(store.listAgents().map((agent) => [agent.id, agent.name]));
office.bus.subscribe(({ event }) => {
  if (event.type !== "activity") return;
  const time = new Date(event.entry.at).toLocaleTimeString("sv-SE");
  console.log(`  ${time}  ${names.get(event.entry.agentId ?? "") ?? "AiHub"}: ${event.entry.summary}`);
});

let exitCode = 0;
try {
  const account = await runtime.account(info.name);
  console.log(`${info.name}: ${account.detail}`);
  if (!account.signedIn) process.exit(2);
  const catalog = await office.models();
  const model = modelArg ? qualify(info.id, modelArg) : (catalog.find((option) => option.isDefault)?.id ?? null);
  if (!model || !catalog.some((option) => option.id === model)) {
    console.log(`${info.name} doesn't offer ${modelArg ?? "a model"}. It offers: ${catalog.map((option) => option.id).join(", ")}`);
    process.exit(2);
  }
  await office.setOfficeDefault({ provider: info.name, model });
  if (effortArg) for (const agent of store.listAgents()) await office.setModel(agent.id, { model, effort: effortArg }).catch(() => {});
  console.log(`Model: ${model}${effortArg ? ` at ${effortArg}` : ""}\n\nRunning the briefing…`);

  const started = Date.now();
  const outcome = await runBriefing(office, sampleSections(), { timeoutMs: 10 * 60_000 });
  const seconds = (Date.now() - started) / 1000;
  const total = store.usageSince(new Date(0));
  const price = priceOf(model);
  const cost = costOf(total, price);

  console.log(`\nBriefing (${outcome.run?.state})\n${"─".repeat(60)}\n${outcome.text || outcome.run?.error}\n${"─".repeat(60)}`);
  console.log(`\nSections: ${outcome.sections.map((section) => `${section.heading} ${section.status}`).join(", ")}`);
  console.log(`Tool calls: ${toolCalls}, of which failed ${failed.length}, malformed ${malformed.length}`);
  for (const line of [...malformed.map((line) => `malformed  ${line}`), ...failed.map((line) => `failed     ${line}`)]) console.log(`  ${line}`);
  console.log(`Tokens: ${total.inputTokens} in (${total.cachedInputTokens} cached), ${total.outputTokens} out, over ${total.turns} turns in ${seconds.toFixed(1)} s`);
  console.log(`Cost: ${cost === null ? (info.kind === "local" ? "$0 (local)" : "unknown, no price for this model") : `$${cost.toFixed(4)}`}`);
  if (outcome.run?.state !== "done") exitCode = 1;

  writeFileSync(
    join(dataDir, "eval.json"),
    JSON.stringify({ at: new Date().toISOString(), provider: info.id, model, effort: effortArg ?? null, seconds, total, cost, toolCalls, failed, malformed, briefing: outcome.text }, null, 2),
  );
  console.log(`\nSaved to ${join(dataDir, "eval.json")}`);
} catch (error) {
  console.error(`\nThe evaluation stopped: ${error instanceof Error ? error.message : String(error)}`);
  exitCode = 1;
} finally {
  await runtime.close();
  store.close();
}
process.exitCode = exitCode;
