// What waits for the operator, as the office shows it: the bubble over a desk, the count in the top
// bar. Kontor's asks come first; until the daemon sends them, 1.0's records stand in: a run waiting
// for approval or access, and items a responsibility reports for the operator.

import type { Ask } from "@aihub/shared";
import type { Presence } from "./presence.ts";

/** Asks that wait for an answer now. Held ones wait for the holder's asking hours and don't count yet. */
export function asksWaiting(asks: readonly Ask[] | undefined): Ask[] {
  return (asks ?? []).filter((ask) => ask.status === "waiting");
}

export interface Need {
  /** The bubble's words: a short question or what is missing. */
  text: string;
  /** The whole of it, for the button's label and tooltip. */
  full: string;
  /** How many things wait from this person. */
  count: number;
  /** Where it is answered: Today, or the person's own card, which says what access is missing. */
  opens: "today" | "person";
}

const BUBBLE_CHARS = 26;

/** Cuts a question to fit a bubble, at a word, keeping its question mark. */
export function bubbleQuestion(question: string, limit = BUBBLE_CHARS): string {
  const clean = question.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit / 2 ? cut.slice(0, space) : cut).replace(/[,;:.]$/, "")}…`;
}

/**
 * What one person needs from the operator, or null. Their own asks win; then a run stopped for an
 * approval or for access; then items their responsibility reports for the operator.
 */
export function needOf(agentId: string, presence: Presence, asks: readonly Ask[], openItems: number): Need | null {
  const theirs = asks.filter((ask) => ask.agentId === agentId && ask.status === "waiting");
  const extra = (count: number) => (count > 1 ? ` (+${count - 1})` : "");
  if (theirs.length > 0) {
    const first = [...theirs].sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.at.localeCompare(b.at))[0]!;
    return { text: bubbleQuestion(first.question) + extra(theirs.length), full: first.question, count: theirs.length + openItems, opens: "today" };
  }
  if (presence === "waiting_for_approval") return { text: "Needs your approval", full: "Waiting for your approval", count: 1 + openItems, opens: "today" };
  if (presence === "waiting_for_access") return { text: "Needs access", full: "Waiting for access", count: 1 + openItems, opens: "person" };
  if (openItems > 0) {
    const text = `${openItems} item${openItems === 1 ? "" : "s"} for you`;
    return { text, full: text, count: openItems, opens: "today" };
  }
  return null;
}

/** The words over the Chief of Staff for what waits in her chat and on Today. */
export function chiefNeedLine(count: number): string {
  return count === 1 ? "1 thing needs you" : `${count} things need you`;
}
