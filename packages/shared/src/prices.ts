// Model prices per million tokens, in US dollars, read from the vendors' pages
// (docs/v2/03-technical-plan.md › Budgets and cost). The API runtime stream owns this table.
//
// Read on 2026-12-11:
// - Anthropic: platform.claude.com/docs/en/about-claude/pricing. Cache reads on Opus 5.5 and Sonnet 5.5
//   are 0.05x input. Haiku 5.5 costs five times as much for a prompt over 100k tokens; the table holds
//   the lower price, so a longer prompt is undercounted.
// - OpenAI: developers.openai.com/api/docs/pricing, standard tier, prompts up to 272k tokens.
// - Google: aistudio.google.com/docs/pricing, paid tier. Gemini 4 lists no prompt-size tiers.
// - OpenRouter: the model pages list each vendor's own input and output price with no markup. They
//   list no cache-read price, so the vendor's own is assumed (an estimate).
// Cache writes (Anthropic charges 1.25x input for them) count as fresh input here: ModelPrice has no
// field for them.
// Local models (Ollama, LM Studio) have no price, so they count as $0.
import type { ModelPrice } from "./kontor.ts";

export const MODEL_PRICES: readonly ModelPrice[] = [
  { provider: "anthropic", model: "claude-haiku-5-5", inputPerMTok: 0.1, cachedInputPerMTok: 0.01, outputPerMTok: 0.5 },
  { provider: "anthropic", model: "claude-sonnet-5-5", inputPerMTok: 2, cachedInputPerMTok: 0.1, outputPerMTok: 10 },
  { provider: "anthropic", model: "claude-opus-5-5", inputPerMTok: 4, cachedInputPerMTok: 0.2, outputPerMTok: 20 },
  { provider: "openai", model: "gpt-6-luna", inputPerMTok: 0.1, cachedInputPerMTok: 0.01, outputPerMTok: 0.5 },
  { provider: "openai", model: "gpt-6.2-sol", inputPerMTok: 2, cachedInputPerMTok: 0.1, outputPerMTok: 10 },
  { provider: "openai", model: "gpt-6.2-astra", inputPerMTok: 8, cachedInputPerMTok: 0.4, outputPerMTok: 40 },
  { provider: "google", model: "gemini-4-hydrogen", inputPerMTok: 1.5, cachedInputPerMTok: 0.075, outputPerMTok: 7.5 },
  { provider: "google", model: "gemini-4-neon", inputPerMTok: 3, cachedInputPerMTok: 0.15, outputPerMTok: 15 },
  { provider: "google", model: "gemini-4-carbon", inputPerMTok: 4, cachedInputPerMTok: 0.2, outputPerMTok: 20 },
  { provider: "openrouter", model: "anthropic/claude-haiku-5.5", inputPerMTok: 0.1, cachedInputPerMTok: 0.01, outputPerMTok: 0.5 },
  { provider: "openrouter", model: "anthropic/claude-sonnet-5.5", inputPerMTok: 2, cachedInputPerMTok: 0.1, outputPerMTok: 10 },
  { provider: "openrouter", model: "openai/gpt-6.2-sol", inputPerMTok: 2, cachedInputPerMTok: 0.1, outputPerMTok: 10 },
];

/**
 * The price of a model, or null when it has none (a subscription, a local model, an unknown one).
 * The API runtime names its models with their provider first, such as "anthropic/claude-sonnet-5-5"
 * or "openrouter/openai/gpt-6.2-sol"; such a name is priced for that provider. A bare name, such as
 * "claude-sonnet-5-5", matches the first entry with that exact model.
 */
export function priceOf(model: string | null | undefined, prices: readonly ModelPrice[] = MODEL_PRICES): ModelPrice | null {
  if (!model) return null;
  const slash = model.indexOf("/");
  if (slash > 0) {
    const provider = model.slice(0, slash);
    const name = model.slice(slash + 1);
    const qualified = prices.find((p) => p.provider === provider && p.model === name);
    if (qualified) return qualified;
  }
  return prices.find((p) => p.model === model) ?? null;
}
