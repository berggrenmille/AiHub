// The providers the API runtime reaches, and the models it offers on each by default. Prices for
// these models are in packages/shared/src/prices.ts. A local server's models are whatever the operator
// loaded, so they are read from it.
import { anthropic } from "./anthropic.ts";
import { gemini } from "./gemini.ts";
import { chatCompletions } from "./openai.ts";
import type { ApiProviderId, ProviderAdapter } from "./types.ts";

export interface CatalogModel {
  /** The vendor's own ID. */
  id: string;
  name: string;
  description: string;
  /** Reasoning levels, lightest first. Empty when AiHub sends none. */
  efforts: string[];
  defaultEffort: string;
  /** Tokens the model reads at most, for trimming a long context. */
  contextWindow: number;
  isDefault?: boolean;
}

export interface ProviderInfo {
  id: ApiProviderId;
  /** The name AiHub shows, such as "Anthropic". */
  name: string;
  /** cloud: a vendor's service, billed per token. local: a server on this PC, free. */
  kind: "cloud" | "local";
  defaultBaseUrl: string;
  needsKey: boolean;
  /** Where the operator gets a key, as a sentence. */
  keyHint: string;
  /** The models offered by default. A local provider offers what its server lists. */
  models: CatalogModel[];
  /** The context window assumed for a model the catalog doesn't know, such as a local one. */
  fallbackContextWindow: number;
  /** Output tokens asked for at most per call. */
  maxOutputTokens: number;
  adapter(): ProviderAdapter;
}

const EFFORT_DESCRIPTIONS: Record<string, string> = {
  none: "No reasoning, for the quickest answers",
  minimal: "Barely any reasoning",
  low: "Fastest, with the least thinking",
  medium: "Balances speed and thinking",
  high: "Thinks more, for complex work",
  xhigh: "Thinks longer, for long and hard tasks",
  max: "Thinks as long as it needs, at the most cost",
};

export function effortDescription(effort: string): string {
  return EFFORT_DESCRIPTIONS[effort] ?? effort;
}

const CLAUDE_EFFORTS = ["low", "medium", "high", "xhigh", "max"];
const GPT_EFFORTS = ["low", "medium", "high", "xhigh", "max"];

export const PROVIDERS: readonly ProviderInfo[] = [
  {
    id: "anthropic",
    name: "Anthropic",
    kind: "cloud",
    defaultBaseUrl: "https://api.anthropic.com",
    needsKey: true,
    keyHint: "Create a key at platform.claude.com, under API keys.",
    models: [
      { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", description: "Fast and capable, for everyday work. $2 in, $10 out per million tokens.", efforts: CLAUDE_EFFORTS, defaultEffort: "high", contextWindow: 1_000_000, isDefault: true },
      { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", description: "The cheapest Claude, for sorting and short briefs. $0.10 in, $0.50 out per million tokens.", efforts: CLAUDE_EFFORTS, defaultEffort: "medium", contextWindow: 1_000_000 },
      { id: "claude-opus-5-5", name: "Claude Opus 5.5", description: "The most capable Claude, for hard work. $4 in, $20 out per million tokens.", efforts: CLAUDE_EFFORTS, defaultEffort: "medium", contextWindow: 1_000_000 },
    ],
    fallbackContextWindow: 200_000,
    maxOutputTokens: 32_000,
    adapter: anthropic,
  },
  {
    id: "openai",
    name: "OpenAI",
    kind: "cloud",
    defaultBaseUrl: "https://api.openai.com/v1",
    needsKey: true,
    keyHint: "Create a key at platform.openai.com, under API keys.",
    models: [
      { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", description: "Balances intelligence and cost. $2 in, $10 out per million tokens.", efforts: GPT_EFFORTS, defaultEffort: "medium", contextWindow: 1_050_000, isDefault: true },
      { id: "gpt-6-luna", name: "GPT-6 Luna", description: "OpenAI's most efficient model, for focused tasks. $0.10 in, $0.50 out per million tokens.", efforts: ["none", ...GPT_EFFORTS], defaultEffort: "low", contextWindow: 1_050_000 },
      { id: "gpt-6.2-astra", name: "GPT-6.2 Astra", description: "OpenAI's flagship, for complex reasoning. $8 in, $40 out per million tokens.", efforts: GPT_EFFORTS, defaultEffort: "medium", contextWindow: 1_050_000 },
    ],
    fallbackContextWindow: 128_000,
    maxOutputTokens: 32_000,
    adapter: () => chatCompletions({ maxTokensField: "max_completion_tokens", reasoningEffort: true, checkPath: "models" }),
  },
  {
    id: "google",
    name: "Google",
    kind: "cloud",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    needsKey: true,
    keyHint: "Create a key in Google AI Studio, under Get API key.",
    models: [
      { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", description: "Google's cheapest Gemini 4. $1.50 in, $7.50 out per million tokens.", efforts: ["low", "medium", "high", "xhigh"], defaultEffort: "high", contextWindow: 1_000_000, isDefault: true },
      { id: "gemini-4-neon", name: "Gemini 4 Neon", description: "Between Hydrogen and Carbon. $3 in, $15 out per million tokens.", efforts: ["low", "medium", "high", "xhigh"], defaultEffort: "high", contextWindow: 1_000_000 },
      { id: "gemini-4-carbon", name: "Gemini 4 Carbon", description: "Google's most capable reasoning model. $4 in, $20 out per million tokens.", efforts: ["low", "medium", "high"], defaultEffort: "medium", contextWindow: 1_000_000 },
    ],
    fallbackContextWindow: 1_000_000,
    maxOutputTokens: 32_000,
    adapter: gemini,
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    kind: "cloud",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    needsKey: true,
    keyHint: "Create a key at openrouter.ai, under Keys.",
    models: [
      { id: "anthropic/claude-sonnet-5.5", name: "Claude Sonnet 5.5 via OpenRouter", description: "Claude through OpenRouter. $2 in, $10 out per million tokens.", efforts: [], defaultEffort: "", contextWindow: 1_000_000, isDefault: true },
      { id: "anthropic/claude-haiku-5.5", name: "Claude Haiku 5.5 via OpenRouter", description: "The cheapest Claude, through OpenRouter. $0.10 in, $0.50 out per million tokens.", efforts: [], defaultEffort: "", contextWindow: 1_000_000 },
      { id: "openai/gpt-6.2-sol", name: "GPT-6.2 Sol via OpenRouter", description: "OpenAI's balanced model, through OpenRouter. $2 in, $10 out per million tokens.", efforts: [], defaultEffort: "", contextWindow: 1_050_000 },
    ],
    fallbackContextWindow: 128_000,
    maxOutputTokens: 32_000,
    adapter: () => chatCompletions({ maxTokensField: "max_tokens", reasoningEffort: false, checkPath: "key", headers: { "x-title": "AiHub" } }),
  },
  {
    id: "ollama",
    name: "Ollama",
    kind: "local",
    defaultBaseUrl: "http://localhost:11434/v1",
    needsKey: false,
    keyHint: "Ollama needs no key. Start it, and pull a model with `ollama pull`.",
    models: [],
    // Ollama reads 4k tokens unless the model's settings say more; 32k is what most current models are set to.
    fallbackContextWindow: 32_768,
    maxOutputTokens: 8_192,
    adapter: () => chatCompletions({ maxTokensField: "max_tokens", reasoningEffort: false, checkPath: "models" }),
  },
  {
    id: "lmstudio",
    name: "LM Studio",
    kind: "local",
    defaultBaseUrl: "http://localhost:1234/v1",
    needsKey: false,
    keyHint: "LM Studio needs no key. Load a model and start its server.",
    models: [],
    fallbackContextWindow: 32_768,
    maxOutputTokens: 8_192,
    adapter: () => chatCompletions({ maxTokensField: "max_tokens", reasoningEffort: false, checkPath: "models" }),
  },
];

export function providerInfo(id: string): ProviderInfo | null {
  return PROVIDERS.find((provider) => provider.id === id) ?? null;
}

/** A model's ID as staff pick it: the provider first, such as "anthropic/claude-sonnet-5-5". */
export function qualify(provider: ApiProviderId, model: string): string {
  return `${provider}/${model}`;
}

/** The vendor's own ID from a qualified one, or null when it names another provider. */
export function unqualify(provider: ApiProviderId, model: string): string | null {
  const prefix = `${provider}/`;
  return model.startsWith(prefix) ? model.slice(prefix.length) : null;
}

/** Local servers also list embedding models, which can't hold a conversation. */
export function isChatModel(id: string): boolean {
  return !/embed|whisper|tts|rerank/i.test(id);
}
