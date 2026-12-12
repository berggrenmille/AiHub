import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Agent, Ask, Mandate, Receipt, Responsibility, Run, Space } from "@aihub/shared";
import {
  askOrder,
  canUndo,
  wasUndone,
  filterReceipts,
  heldAsks,
  hoursText,
  knownCost,
  mandateName,
  mandatesBySpace,
  mergeReceipts,
  nextClockRun,
  nextScheduled,
  parseCap,
  receiptsSince,
  ruleId,
  sinceEvening,
  spendByAgent,
  suggestionsFor,
  triggerText,
} from "./kontor.ts";

function receipt(overrides: Partial<Receipt> = {}): Receipt {
  return {
    id: "r1",
    at: "2026-12-11T05:41:00.000Z",
    agentId: "oskar",
    mandateId: "m-inbox",
    runId: null,
    operation: "aihub:aihub_write_note",
    level: "prepare",
    reversal: "undo",
    summary: "Filed 23 newsletters",
    costUsd: 0.11,
    outcome: "done",
    undo: null,
    ...overrides,
  };
}

function ask(overrides: Partial<Ask> = {}): Ask {
  return {
    id: "a1",
    at: "2026-12-11T07:00:00.000Z",
    agentId: "linus",
    mandateId: "m-shop",
    runId: null,
    kind: "outside_mandate",
    question: "Order for 612 kr?",
    operation: null,
    levelNeeded: null,
    urgent: false,
    options: [],
    status: "waiting",
    heldUntil: null,
    answer: null,
    ...overrides,
  };
}

function mandate(overrides: Partial<Mandate> = {}): Mandate {
  return {
    id: "m-shop",
    spaceId: "home",
    holderId: "linus",
    purpose: "Keep the weekly groceries ordered.",
    instructions: "",
    level: "spend",
    rules: [],
    reach: [],
    triggers: [],
    hours: null,
    dailyCapUsd: null,
    spendCap: null,
    status: "active",
    createdBy: "operator",
    createdAt: "2026-10-12T08:00:00.000Z",
    updatedAt: "2026-10-12T08:00:00.000Z",
    spentTodayUsd: 0,
    legacy: null,
    ...overrides,
  };
}

// 08:12 in Stockholm on Friday 11 December 2026 (UTC+1).
const NOW = Date.parse("2026-12-11T07:12:00.000Z");

describe("Today's window", () => {
  it("starts at 18:00 the day before, in Stockholm", () => {
    assert.equal(new Date(sinceEvening(NOW)).toISOString(), "2026-12-10T17:00:00.000Z");
    // Late in the evening it is still yesterday's 18:00, so the list covers the whole day.
    assert.equal(new Date(sinceEvening(Date.parse("2026-12-11T22:30:00.000Z"))).toISOString(), "2026-12-10T17:00:00.000Z");
  });

  it("keeps the receipts since then", () => {
    const list = [receipt({ id: "new", at: "2026-12-11T05:00:00.000Z" }), receipt({ id: "edge", at: "2026-12-10T17:00:00.000Z" }), receipt({ id: "old", at: "2026-12-10T16:59:00.000Z" })];
    assert.deepEqual(receiptsSince(list, sinceEvening(NOW)).map((r) => r.id), ["new", "edge"]);
  });
});

describe("Undo", () => {
  it("is offered only where it exists and wasn't used", () => {
    assert.equal(canUndo(receipt()), false);
    assert.equal(canUndo(receipt({ undo: { kind: "undo", label: "Unfile them", doneAt: null, ok: null } })), true);
    assert.equal(canUndo(receipt({ undo: { kind: "undo", label: "Unfile them", doneAt: "2026-12-11T08:00:00.000Z", ok: true } })), false);
    assert.equal(canUndo(receipt({ outcome: "undone", undo: { kind: "compensate", label: "Write to say sorry", doneAt: null, ok: null } })), false);
  });

  it("marks the original as undone once its undo worked, not the receipt that records the undo", () => {
    const used = { kind: "undo" as const, label: "Unfile them", doneAt: "2026-12-11T08:00:00.000Z" };
    assert.equal(wasUndone(receipt({ undo: { ...used, ok: true } })), true);
    assert.equal(wasUndone(receipt({ undo: { ...used, ok: false } })), false);
    assert.equal(wasUndone(receipt({ outcome: "undone" })), false);
  });
});

describe("Asks", () => {
  it("put urgent ones first, then the oldest, and leave out held and answered ones", () => {
    const list = [ask({ id: "late", at: "2026-12-11T08:00:00.000Z" }), ask({ id: "early" }), ask({ id: "urgent", at: "2026-12-11T09:00:00.000Z", urgent: true }), ask({ id: "held", status: "held" }), ask({ id: "done", status: "answered" })];
    assert.deepEqual(askOrder(list).map((a) => a.id), ["urgent", "early", "late"]);
  });

  it("list held ones by when they surface", () => {
    const list = [ask({ id: "b", status: "held", heldUntil: "2026-12-11T08:00:00.000Z" }), ask({ id: "a", status: "held", heldUntil: "2026-12-11T07:30:00.000Z" }), ask({ id: "w" })];
    assert.deepEqual(heldAsks(list).map((a) => a.id), ["a", "b"]);
  });

  it("find Vera's open suggestions for one mandate", () => {
    const list = [ask({ id: "widen", kind: "widen" }), ask({ id: "narrow-done", kind: "narrow", status: "answered" }), ask({ id: "other", kind: "widen", mandateId: "m-other" }), ask({ id: "q", kind: "question" })];
    assert.deepEqual(suggestionsFor("m-shop", list).map((a) => a.id), ["widen"]);
  });
});

describe("The ledger's filters", () => {
  const list = [
    receipt({ id: "1", agentId: "oskar", level: "prepare", outcome: "done" }),
    receipt({ id: "2", agentId: "linus", mandateId: "m-shop", level: "spend", outcome: "asked" }),
    receipt({ id: "3", agentId: "oskar", level: "act", outcome: "undone" }),
  ];

  it("match every filter that is set, and ignore the empty ones", () => {
    assert.deepEqual(filterReceipts(list, {}).map((r) => r.id), ["1", "2", "3"]);
    assert.deepEqual(filterReceipts(list, { agentId: "oskar" }).map((r) => r.id), ["1", "3"]);
    assert.deepEqual(filterReceipts(list, { agentId: "oskar", level: "act" }).map((r) => r.id), ["3"]);
    assert.deepEqual(filterReceipts(list, { mandateId: "m-shop", outcome: "asked" }).map((r) => r.id), ["2"]);
    assert.deepEqual(filterReceipts(list, { agentId: null, outcome: "failed" }), []);
  });

  it("merge older pages with the live list once, newest first, the live copy winning", () => {
    const live = [receipt({ id: "c", at: "2026-12-11T08:00:00.000Z" }), receipt({ id: "b", at: "2026-12-11T07:00:00.000Z", outcome: "undone" })];
    const paged = [receipt({ id: "b", at: "2026-12-11T07:00:00.000Z" }), receipt({ id: "a", at: "2026-12-10T07:00:00.000Z" })];
    const merged = mergeReceipts(live, paged);
    assert.deepEqual(merged.map((r) => r.id), ["c", "b", "a"]);
    assert.equal(merged[1]!.outcome, "undone");
  });

  it("add up only the costs that are known", () => {
    assert.equal(knownCost([]), null);
    assert.equal(knownCost([{ costUsd: null }]), null);
    assert.equal(knownCost([{ costUsd: 0.11 }, { costUsd: null }, { costUsd: 0.09 }])?.toFixed(2), "0.20");
  });
});

describe("Spent today by person", () => {
  const run = (id: string, agentId: string, costUsd: number | null | undefined, finishedAt: string): Run =>
    ({ id, agentId, costUsd, finishedAt, startedAt: finishedAt, queuedAt: finishedAt }) as Run;

  it("sums each person's runs since midnight and leaves out unknown costs", () => {
    const runs = {
      a: run("a", "sixten", 0.3, "2026-12-11T01:13:00.000Z"),
      b: run("b", "sixten", 0.22, "2026-12-11T02:00:00.000Z"),
      c: run("c", "oskar", 0.31, "2026-12-11T05:41:00.000Z"),
      d: run("d", "oskar", 4, "2026-12-10T20:00:00.000Z"),
      e: run("e", "hugo", null, "2026-12-11T05:58:00.000Z"),
    };
    assert.deepEqual(
      spendByAgent(runs, NOW).map((entry) => [entry.agentId, entry.usd.toFixed(2)]),
      [["sixten", "0.52"], ["oskar", "0.31"]],
    );
  });
});

describe("Mandates", () => {
  const agents = [{ id: "linus", title: "Shopper" }] as Agent[];

  it("are named after their 1.0 responsibility, then the holder's title, then the purpose", () => {
    const responsibilities = [{ id: "resp-shop", title: "Shopping" }] as Responsibility[];
    assert.equal(mandateName(mandate({ legacy: { responsibilityId: "resp-shop", routineId: null } }), responsibilities, agents), "Shopping");
    assert.equal(mandateName(mandate(), [], agents), "Keep the weekly groceries ordered.");
    assert.equal(mandateName(mandate({ holderId: "gone" }), [], agents), "Keep the weekly groceries ordered.");
  });

  it("group by space, with those in an unknown space last", () => {
    const spaces = [{ id: "home", name: "Home" }, { id: "work", name: "Studio" }] as Space[];
    const groups = mandatesBySpace([mandate({ id: "1" }), mandate({ id: "2", spaceId: "lost" }), mandate({ id: "3", spaceId: "work" })], spaces);
    assert.deepEqual(groups.map((group) => [group.space?.name ?? null, group.mandates.map((m) => m.id)]), [["Home", ["1"]], ["Studio", ["3"]], [null, ["2"]]]);
  });

  it("say their triggers and hours in words", () => {
    assert.equal(triggerText({ type: "schedule", days: "weekdays", time: "07:00" }), "Weekdays at 07:00");
    assert.equal(triggerText({ type: "interval", minutes: 30 }), "Every 30 minutes");
    assert.equal(triggerText({ type: "interval", minutes: 120 }), "Every 2 hours");
    assert.equal(triggerText({ type: "source", connectionId: "c1" }, () => "Mail"), "When Mail has something new");
    assert.equal(triggerText({ type: "on_request" }), "When asked");
    assert.equal(hoursText(null), "Any hour");
    assert.equal(hoursText({ timezone: "Europe/Stockholm", days: [5, 1, 2, 3, 4], start: "08:00", end: "21:00" }), "Weekdays, 08:00 to 21:00");
    assert.equal(hoursText({ timezone: "Europe/Stockholm", days: [1, 3], start: "09:00", end: "17:00" }), "Mon, Wed, 09:00 to 17:00");
  });

  it("list what runs later today, soonest first", () => {
    const list = [
      mandate({ id: "late", triggers: [{ type: "schedule", days: "daily", time: "18:00" }] }),
      mandate({ id: "past", triggers: [{ type: "schedule", days: "daily", time: "07:00" }] }),
      mandate({ id: "soon", triggers: [{ type: "schedule", days: "weekdays", time: "09:00" }, { type: "interval", minutes: 30 }] }),
      mandate({ id: "paused", status: "paused", triggers: [{ type: "schedule", days: "daily", time: "10:00" }] }),
    ];
    const weekly = mandate({ triggers: [{ type: "schedule", days: "mondays", time: "09:00" }] });
    assert.equal(nextClockRun(weekly, Date.parse("2026-12-14T08:01:00Z")), "2026-12-21 · 09:00 Stockholm");
    assert.equal(nextClockRun(weekly, Date.parse("2026-12-12T08:01:00Z")), "2026-12-14 · 09:00 Stockholm");
    assert.deepEqual(nextScheduled(list, NOW).map((entry) => [entry.mandate.id, entry.time]), [["soon", "09:00"], ["late", "18:00"]]);
    // On a Saturday the weekday trigger doesn't run.
    assert.deepEqual(nextScheduled(list, NOW + 86_400_000).map((entry) => entry.mandate.id), ["late"]);
  });

  it("give a new rule an ID of its own", () => {
    assert.equal(ruleId([]), "rule-1");
    assert.equal(ruleId([{ id: "rule-2" }]), "rule-3");
    assert.equal(ruleId([{ id: "x" }, { id: "rule-3" }]), "rule-4");
  });

  it("read a cap typed by the operator", () => {
    assert.deepEqual(parseCap(""), { ok: true, value: null });
    assert.deepEqual(parseCap("$1,50"), { ok: true, value: 1.5 });
    assert.equal(parseCap("lots").ok, false);
    assert.equal(parseCap("-1").ok, false);
  });
});
