// Kontor's records as the screens read them: asks, receipts, mandates and money. Pure functions over
// the shapes in @aihub/shared, so they can be tested on their own. Nothing here makes a figure up:
// where the daemon sent nothing, the answer is empty or null.

import type { Agent, Ask, AskKind, AuthorityLevel, Mandate, MandateHours, MandateReach, MandateTrigger, Receipt, ReceiptOutcome, Responsibility, Run, Space } from "@aihub/shared";
import { stockholmTime } from "./daylight.ts";

export const LEVEL_NAMES: Record<AuthorityLevel, string> = { watch: "Watch", prepare: "Prepare", act: "Act", spend: "Spend" };

export const OUTCOME_LABELS: Record<ReceiptOutcome, string> = {
  done: "Done",
  failed: "Failed",
  refused: "Refused",
  asked: "Asked you",
  undone: "Undone",
};

export const STATUS_LABELS: Record<Mandate["status"], string> = { active: "Active", paused: "Paused", ended: "Ended" };

const DAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** 18:00 the day before `now`, in the office's time zone: where Today's list of what was done starts. */
export function sinceEvening(now: number): number {
  const local = stockholmTime(new Date(now));
  return Date.UTC(local.year, local.month - 1, local.day - 1, 18) - local.offset * 3_600_000;
}

/** Midnight at the start of `now`'s day, in the office's time zone. */
export function startOfDay(now: number): number {
  const local = stockholmTime(new Date(now));
  return Date.UTC(local.year, local.month - 1, local.day) - local.offset * 3_600_000;
}

/** Receipts at or after a moment, newest first as given. */
export function receiptsSince(receipts: readonly Receipt[], since: number): Receipt[] {
  return receipts.filter((receipt) => Date.parse(receipt.at) >= since);
}

/** Whether what a receipt records was put back. The daemon marks the original receipt's undo as done
 *  and writes a second receipt, with the outcome "undone", that says who undid it. */
export function wasUndone(receipt: Receipt): boolean {
  return receipt.undo !== null && receipt.undo.doneAt !== null && receipt.undo.ok !== false;
}

/** Whether a receipt's undo can still be pressed. */
export function canUndo(receipt: Receipt): boolean {
  return receipt.undo !== null && receipt.undo.doneAt === null && receipt.outcome !== "undone";
}

/** Asks held for their holder's asking hours, soonest to surface first. */
export function heldAsks(asks: readonly Ask[]): Ask[] {
  return asks.filter((ask) => ask.status === "held").sort((a, b) => (a.heldUntil ?? a.at).localeCompare(b.heldUntil ?? b.at));
}

/** Waiting asks in the order Today shows them: urgent first, then the oldest. */
export function askOrder(asks: readonly Ask[]): Ask[] {
  return asks.filter((ask) => ask.status === "waiting").sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.at.localeCompare(b.at));
}

const SUGGESTIONS: readonly AskKind[] = ["widen", "narrow"];

/** Vera's suggestions to widen or narrow a mandate that still wait or are held. */
export function suggestionsFor(mandateId: string, asks: readonly Ask[]): Ask[] {
  return asks.filter((ask) => ask.mandateId === mandateId && SUGGESTIONS.includes(ask.kind) && (ask.status === "waiting" || ask.status === "held"));
}

export interface ReceiptFilter {
  agentId?: string | null;
  mandateId?: string | null;
  level?: AuthorityLevel | null;
  outcome?: ReceiptOutcome | null;
}

/** The receipts that match every filter that is set. */
export function filterReceipts(receipts: readonly Receipt[], filter: ReceiptFilter): Receipt[] {
  return receipts.filter(
    (receipt) =>
      (!filter.agentId || receipt.agentId === filter.agentId) &&
      (!filter.mandateId || receipt.mandateId === filter.mandateId) &&
      (!filter.level || receipt.level === filter.level) &&
      (!filter.outcome || receipt.outcome === filter.outcome),
  );
}

function newestReceiptFirst(a: Receipt, b: Receipt): number {
  return b.at.localeCompare(a.at) || b.id.localeCompare(a.id);
}

/**
 * The ledger's rows: the live receipts from the stream and older pages asked for with `before`, once
 * each, newest first. The live copy wins, so an undo that arrives on the stream shows on an old row.
 */
export function mergeReceipts(live: readonly Receipt[], paged: readonly Receipt[]): Receipt[] {
  const byId = new Map<string, Receipt>();
  for (const receipt of paged) byId.set(receipt.id, receipt);
  for (const receipt of live) byId.set(receipt.id, receipt);
  return [...byId.values()].sort(newestReceiptFirst);
}

/** The sum of the costs that are known, or null when none is. */
export function knownCost(receipts: readonly { costUsd?: number | null }[]): number | null {
  let total: number | null = null;
  for (const receipt of receipts) if (typeof receipt.costUsd === "number") total = (total ?? 0) + receipt.costUsd;
  return total;
}

/** What each person's runs cost today, largest first. Runs without a known cost are left out. */
export function spendByAgent(runs: Record<string, Run>, now: number): Array<{ agentId: string; usd: number }> {
  const start = startOfDay(now);
  const totals = new Map<string, number>();
  for (const run of Object.values(runs)) {
    if (typeof run.costUsd !== "number" || run.costUsd <= 0) continue;
    const at = Date.parse(run.finishedAt ?? run.startedAt ?? run.queuedAt);
    if (!(at >= start)) continue;
    totals.set(run.agentId, (totals.get(run.agentId) ?? 0) + run.costUsd);
  }
  return [...totals].map(([agentId, usd]) => ({ agentId, usd })).sort((a, b) => b.usd - a.usd);
}

/**
 * A mandate's name: its 1.0 responsibility's title when it came from one, else its holder's title,
 * else its purpose. The office's pods wear the same name.
 */
export function mandateName(mandate: Mandate, responsibilities: readonly Responsibility[], agents: readonly Agent[]): string {
  const legacy = mandate.legacy?.responsibilityId ? responsibilities.find((r) => r.id === mandate.legacy!.responsibilityId) : undefined;
  if (legacy?.title) return legacy.title;
  return mandate.purpose;
}

/** The mandates a person holds, active ones first. */
export function mandatesOf(agentId: string, mandates: readonly Mandate[]): Mandate[] {
  const order = { active: 0, paused: 1, ended: 2 } as const;
  return mandates.filter((mandate) => mandate.holderId === agentId).sort((a, b) => order[a.status] - order[b.status] || a.createdAt.localeCompare(b.createdAt));
}

/** Mandates by space, in the spaces' order, with any whose space is unknown last. */
export function mandatesBySpace(mandates: readonly Mandate[], spaces: readonly Space[]): Array<{ space: Space | null; mandates: Mandate[] }> {
  const groups = spaces.map((space) => ({ space: space as Space | null, mandates: mandates.filter((mandate) => mandate.spaceId === space.id) }));
  const known = new Set(spaces.map((space) => space.id));
  const orphans = mandates.filter((mandate) => !known.has(mandate.spaceId));
  if (orphans.length) groups.push({ space: null, mandates: orphans });
  return groups;
}

/** A trigger in words: "Weekdays at 07:00", "Every 30 minutes". */
export function triggerText(trigger: MandateTrigger, connectionLabel?: (connectionId: string) => string | undefined): string {
  switch (trigger.type) {
    case "schedule":
      return `${trigger.days === "mondays" ? "Mondays" : trigger.days === "weekdays" ? "Weekdays" : "Every day"} at ${trigger.time}`;
    case "interval":
      return trigger.minutes % 60 === 0 ? `Every ${trigger.minutes === 60 ? "hour" : `${trigger.minutes / 60} hours`}` : `Every ${trigger.minutes} minutes`;
    case "source":
      return `When ${connectionLabel?.(trigger.connectionId) ?? "its source"} has something new`;
    case "on_request":
      return "When asked";
  }
}

/** Asking hours in words: "Weekdays, 08:00 to 21:00". */
export function hoursText(hours: MandateHours | null): string {
  if (!hours) return "Any hour";
  const days = [...hours.days].sort((a, b) => a - b);
  let when: string;
  if (days.length === 7) when = "Every day";
  else if (days.join() === "1,2,3,4,5") when = "Weekdays";
  else if (days.join() === "0,6") when = "Weekends";
  else if (days.length === 1) when = DAY_NAMES[days[0]!]!;
  else if (days.length === 0) when = "No days";
  else when = days.map((day) => SHORT_DAYS[day]).join(", ");
  return `${when}, ${hours.start} to ${hours.end}`;
}

/** Reach in words, for a list: "Mail (connection)", "Web, cached". */
export function reachText(reach: MandateReach): string {
  switch (reach.kind) {
    case "connection":
      return reach.label;
    case "service":
      return reach.operations.length ? `${reach.label}: ${reach.operations.join(", ")}` : reach.label;
    case "project":
      return `${reach.label}, ${reach.access}`;
    case "web":
      return reach.sites.length ? `Web (${reach.mode}): ${reach.sites.join(", ")}` : `Web, ${reach.mode}`;
    case "notes":
      return reach.label;
  }
}

/** The next scheduled run of each active mandate today, soonest first. Interval, source and on-request triggers have no clock time. */
export function nextScheduled(mandates: readonly Mandate[], now: number): Array<{ mandate: Mandate; time: string }> {
  const local = stockholmTime(new Date(now));
  const minutes = Math.floor(local.hour * 60);
  const weekday = new Date(Date.UTC(local.year, local.month - 1, local.day)).getUTCDay();
  const out: Array<{ mandate: Mandate; time: string }> = [];
  for (const mandate of mandates) {
    if (mandate.status !== "active") continue;
    const times = mandate.triggers
      .filter((trigger): trigger is Extract<MandateTrigger, { type: "schedule" }> => trigger.type === "schedule")
      .filter((trigger) => runsOn(trigger.days, weekday))
      .map((trigger) => trigger.time)
      .filter((time) => toMinutes(time) > minutes)
      .sort();
    if (times[0]) out.push({ mandate, time: times[0] });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
}

/** A new rule's ID, unique within the mandate's rules. The daemon keeps what it is given. */
export function ruleId(existing: readonly { id: string }[]): string {
  const taken = new Set(existing.map((rule) => rule.id));
  let n = existing.length + 1;
  while (taken.has(`rule-${n}`)) n += 1;
  return `rule-${n}`;
}

/** Parses money typed into a cap field: "" is no cap, a number is the cap, anything else is an error. */
export function parseCap(text: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const clean = text.trim().replace(/^\$/, "").replace(",", ".");
  if (clean === "") return { ok: true, value: null };
  const value = Number(clean);
  if (!Number.isFinite(value) || value < 0) return { ok: false, error: "A sum in dollars, such as 1.50, or empty for no cap." };
  if (value > 10_000) return { ok: false, error: "At most $10,000 a day." };
  return { ok: true, value: Math.round(value * 100) / 100 };
}

function runsOn(days: Extract<MandateTrigger, {type: "schedule"}>["days"], weekday: number) {
  return days === "daily" || (days === "mondays" ? weekday === 1 : weekday >= 1 && weekday <= 5);
}

export function nextClockRun(mandate: Mandate, now: number): string | null {
  if (mandate.status !== "active") return null;
  const local = stockholmTime(new Date(now));
  const minutes = Math.floor(local.hour * 60);
  for (let offset = 0; offset <= 7; offset++) {
    const date = new Date(Date.UTC(local.year, local.month - 1, local.day + offset));
    const time = mandate.triggers.flatMap(t => t.type === "schedule" && runsOn(t.days, date.getUTCDay()) &&
      (offset > 0 || toMinutes(t.time) > minutes) ? [t.time] : []).sort()[0];
    if (time) return `${date.toISOString().slice(0, 10)} · ${time} Stockholm`;
  }
  return null;
}
