// Model prices per million tokens, in US dollars, read from the vendors' pages
// (docs/v2/03-technical-plan.md › Budgets and cost). The API runtime stream owns this table.
import type { ModelPrice } from "./kontor.ts";

export const MODEL_PRICES: readonly ModelPrice[] = [
  { provider: "anthropic", model: "claude-haiku-5-5", inputPerMTok: 0.1, cachedInputPerMTok: 0.01, outputPerMTok: 0.5 },
  { provider: "anthropic", model: "claude-sonnet-5-5", inputPerMTok: 2, cachedInputPerMTok: 0.2, outputPerMTok: 10 },
  { provider: "anthropic", model: "claude-opus-5-5", inputPerMTok: 4, cachedInputPerMTok: 0.4, outputPerMTok: 20 },
];

/** The price of a model, by its exact name, or null when it has none (a subscription, a local model, an unknown one). */
export function priceOf(model: string | null | undefined, prices: readonly ModelPrice[] = MODEL_PRICES): ModelPrice | null {
  if (!model) return null;
  return prices.find((p) => p.model === model) ?? null;
}
