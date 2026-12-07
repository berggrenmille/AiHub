// The ticker along the bottom says who is doing what, in plain words: "Nils is preparing the briefing
// section". Turns, tokens, the model and its reasoning level stay in the activity log, which shows
// every entry as the daemon wrote it. Pure functions, so they can be tested on their own.

import type { ActivityEntry, ActivityKind } from "@aihub/shared";

export interface TickerLine {
  id: number;
  at: string;
  kind: ActivityKind;
  /** Who did it, or null for the operator and the office itself. */
  who: string | null;
  text: string;
}

/** Bookkeeping the log keeps and the ticker leaves out. */
const QUIET: ReadonlySet<ActivityKind> = new Set(["run_queued", "tool_call", "context_rebuilt"]);

/** How many lines the ticker shows. */
export const TICKER_LINES = 6;

/**
 * The latest activity as ticker lines, newest first. A run shows once: as what the staff member is
 * doing while it is under way, and as what they finished or couldn't once it is over.
 */
export function tickerLines(entries: ActivityEntry[], nameOf: (agentId: string | null) => string, limit = TICKER_LINES): TickerLine[] {
  const over = new Set<string>();
  for (const entry of entries) {
    if (entry.runId && (entry.kind === "run_finished" || entry.kind === "run_failed")) over.add(entry.runId);
  }
  const lines: TickerLine[] = [];
  for (const entry of entries) {
    if (lines.length >= limit) break;
    if (QUIET.has(entry.kind)) continue;
    if (entry.kind === "run_started" && entry.runId && over.has(entry.runId)) continue;
    const who = entry.agentId ? nameOf(entry.agentId) : null;
    lines.push({ id: entry.id, at: entry.at, kind: entry.kind, who, text: plainSummary(entry.kind, entry.summary, who) });
  }
  return lines;
}

type Stage = "started" | "finished" | "failed" | "stopped";

/** A title that already says what they are doing: "Preparing the briefing section", "Tidying notes". */
const DOING = /^[A-Z][a-z]+ing (the|a|an|for|new|up|on|in|to|my|your|our|all|each|every|this|that|these|those|over|through|with|from|into|out|notes)\b/;

/** A run's title as what the staff member is doing, such as "preparing the briefing section", or null for a title that only names the work. */
function doing(title: string): string | null {
  if (title === "Reply in chat") return "replying in chat";
  if (title.startsWith('Chair "')) return `chairing ${title.slice(6)}`;
  if (title.startsWith('Speak in "')) return `speaking in ${title.slice(9)}`;
  if (title.startsWith("Answer ")) return `answering ${title.slice(7)}`;
  if (title.startsWith("Follow up: ")) return `following up on "${title.slice(11)}"`;
  return DOING.test(title) ? `${title[0]!.toLowerCase()}${title.slice(1)}` : null;
}

/** A run's title as the rest of a sentence about the staff member. A title that only names the work, such as "Morning briefing", is quoted. */
function runLine(stage: Stage, title: string): string {
  const what = doing(title);
  switch (stage) {
    case "started":
      return what ? `is ${what}` : `is working on "${title}"`;
    case "finished":
      return `finished ${what ?? `"${title}"`}`;
    case "failed":
      return `couldn't finish ${what ?? `"${title}"`}`;
    case "stopped":
      return what ? `was interrupted while ${what}` : `was interrupted during "${title}"`;
  }
}

/** What an entry says after the name: the daemon's summary without the name it starts with, or its run's numbers. */
export function plainSummary(kind: ActivityKind, summary: string, who: string | null): string {
  if (kind === "run_started" && who && summary.startsWith(`${who}: `)) {
    // "Nils: Preparing the briefing section".
    return runLine("started", summary.slice(who.length + 2));
  }
  if (kind === "run_finished") {
    // "Preparing the briefing section: done, 1 turn, 1240 tokens, on Fake Standard, low reasoning".
    const end = summary.lastIndexOf(": done");
    if (end > 0) return runLine("finished", summary.slice(0, end));
  }
  if (kind === "run_failed") {
    // "Preparing the briefing section: failed. The source timed out", or ": stopped by a daemon restart".
    const stopped = summary.lastIndexOf(": stopped by");
    if (stopped > 0) return runLine("stopped", summary.slice(0, stopped));
    const end = summary.indexOf(": failed");
    if (end > 0) return runLine("failed", summary.slice(0, end));
  }
  // Summaries that already start with the name, such as "Nora joined as Calendar Supervisor", don't get it twice.
  return who && summary.startsWith(`${who} `) ? summary.slice(who.length + 1) : summary;
}
