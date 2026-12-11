import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Store } from "./store.ts";
import { HOME_SPACE_ID, type NewMandate } from "./kontor.ts";

function storeAt(iso = "2026-12-11T09:00:00.000Z") {
  let now = new Date(iso);
  const store = new Store(":memory:", () => now);
  store.upsertAgent({ id: "chief", name: "Vera", role: "chief_of_staff", managerId: null, profile: "conversation", charter: "" });
  store.upsertAgent({ id: "ines", name: "Ines", role: "supervisor", managerId: "chief", profile: "data", charter: "" });
  return { store, kontor: store.kontor, setNow: (next: string) => (now = new Date(next)) };
}

const MANDATE: NewMandate = {
  spaceId: HOME_SPACE_ID,
  holderId: "ines",
  purpose: "Keep the studio inbox answered and filed.",
  instructions: "",
  level: "prepare",
  rules: [{ id: "r1", effect: "never", text: "Never deletes", operations: ["service:svc_mail:delete_*"], upTo: null }],
  reach: [{ kind: "notes", label: "Notes" }],
  triggers: [{ type: "interval", minutes: 30 }],
  hours: { timezone: "Europe/Stockholm", days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00" },
  dailyCapUsd: 1,
  spendCap: null,
  status: "active",
  createdBy: "operator",
  legacy: null,
};

describe("Kontor store", () => {
  it("starts every office with the Home space", () => {
    const { kontor } = storeAt();
    assert.deepEqual(kontor.listSpaces().map((space) => [space.id, space.name, space.dailyCapUsd]), [[HOME_SPACE_ID, "Home", null]]);
    const studio = kontor.createSpace({ name: "Studio", dailyCapUsd: 2 });
    assert.equal(kontor.updateSpace(studio.id, { dailyCapUsd: null })?.dailyCapUsd, null);
    assert.equal(kontor.updateSpace("nope", { name: "x" }), null);
  });

  it("keeps mandates with their rules, reach, triggers and hours", () => {
    const { kontor } = storeAt();
    const created = kontor.createMandate(MANDATE);
    assert.deepEqual({ ...created, id: undefined, createdAt: undefined, updatedAt: undefined }, {
      ...MANDATE,
      id: undefined,
      createdAt: undefined,
      updatedAt: undefined,
      spentTodayUsd: 0,
    });
    const paused = kontor.updateMandate(created.id, { status: "paused", level: "act" })!;
    assert.equal(paused.status, "paused");
    assert.equal(paused.level, "act");
    assert.deepEqual(paused.rules, MANDATE.rules);
    assert.deepEqual(kontor.mandatesIn("active"), []);
    assert.deepEqual(kontor.listMandates().map((mandate) => mandate.id), [created.id]);
  });

  it("finds the mandate a 1.0 responsibility became", () => {
    const { store, kontor } = storeAt();
    const responsibility = store.createResponsibility({ ownerId: "ines", title: "Inbox", scope: "", standingInstructions: "", expiresAt: null });
    const mandate = kontor.createMandate({ ...MANDATE, createdBy: "migration", legacy: { responsibilityId: responsibility.id, routineId: null } });
    assert.equal(kontor.mandateForResponsibility(responsibility.id)?.id, mandate.id);
    assert.deepEqual(mandate.legacy, { responsibilityId: responsibility.id, routineId: null });
  });

  it("pages the ledger newest first, by mandate", () => {
    const { kontor } = storeAt();
    const mandate = kontor.createMandate(MANDATE);
    const receipt = (summary: string, mandateId: string | null) =>
      kontor.addReceipt({ agentId: "ines", mandateId, runId: null, operation: "aihub:aihub_write_note", level: "watch", reversal: "undo", summary, outcome: "done" });
    const first = receipt("one", mandate.id);
    receipt("two", null);
    const third = receipt("three", mandate.id);
    assert.deepEqual(kontor.listReceipts().map((r) => r.summary), ["three", "two", "one"]);
    assert.deepEqual(kontor.listReceipts({ mandateId: mandate.id }).map((r) => r.summary), ["three", "one"]);
    assert.deepEqual(kontor.listReceipts({ before: third.id, limit: 1 }).map((r) => r.summary), ["two"]);
    assert.equal(first.costUsd, null);
  });

  it("marks an undo used once, and keeps what the inverse needs", () => {
    const { kontor } = storeAt();
    const receipt = kontor.addReceipt({
      agentId: "ines",
      mandateId: null,
      runId: null,
      operation: "aihub:aihub_write_note",
      level: "watch",
      reversal: "undo",
      summary: "Wrote a note",
      outcome: "done",
      undo: { kind: "undo", label: "Restore the note", doneAt: null, ok: null },
      undoState: { path: "a.md" },
    });
    assert.deepEqual(kontor.undoStateOf(receipt.id), { path: "a.md" });
    assert.equal(kontor.markUndone(receipt.id, true)?.undo?.ok, true);
    assert.equal(kontor.markUndone(receipt.id, true), null);
  });

  it("holds asks until their hours, and answers each once", () => {
    const { kontor, setNow } = storeAt();
    const options = [{ id: "allow_once", label: "Allow once", effect: "allow_once" as const }];
    const held = kontor.addAsk({ agentId: "ines", mandateId: null, runId: null, kind: "outside_mandate", question: "Send it?", options, heldUntil: "2026-12-11T12:00:00.000Z" });
    const waiting = kontor.addAsk({ agentId: "ines", mandateId: null, runId: null, kind: "question", question: "Which one?", options, call: { tool: "aihub_write_note", input: {}, caller: { agentId: "ines", runId: "r", profile: "data" } } });
    assert.equal(held.status, "held");
    assert.deepEqual(kontor.openAsks().map((ask) => ask.id), [waiting.id, held.id]);
    assert.deepEqual(kontor.callOf(waiting.id)?.tool, "aihub_write_note");
    assert.deepEqual(kontor.releaseHeldAsks(), []);
    setNow("2026-12-11T12:00:00.000Z");
    assert.deepEqual(kontor.releaseHeldAsks().map((ask) => ask.status), ["waiting"]);
    assert.equal(kontor.answerAsk(waiting.id, { optionId: "allow_once", text: null })?.status, "answered");
    assert.equal(kontor.answerAsk(waiting.id, { optionId: "allow_once", text: null }), null);
    assert.equal(kontor.findOpenAsk({ kind: "outside_mandate", mandateId: null })?.id, held.id);
  });

  it("turns a run's tokens into money by the price table, and counts it toward today", () => {
    const { store, kontor, setNow } = storeAt();
    const mandate = kontor.createMandate(MANDATE);
    const run = store.createRun({ agentId: "ines", kind: "assignment", title: "Sort mail", mandateId: mandate.id });
    // 30k in, 3k out on Haiku 5.5: half a cent.
    const after = store.addTurn(run.id, { inputTokens: 30_000, cachedInputTokens: 0, outputTokens: 3_000 }, { model: "anthropic/claude-haiku-5-5", effort: null });
    assert.equal(after.mandateId, mandate.id);
    assert.ok(Math.abs(after.costUsd! - 0.0045) < 1e-9);
    assert.ok(Math.abs(kontor.getMandate(mandate.id)!.spentTodayUsd - 0.0045) < 1e-9);
    assert.ok(Math.abs(kontor.spentToday({ spaceId: HOME_SPACE_ID }) - 0.0045) < 1e-9);

    // A model with no price is a subscription or local: it costs nothing toward caps.
    const plan = store.createRun({ agentId: "ines", kind: "chat", title: "Reply" });
    assert.equal(store.addTurn(plan.id, { inputTokens: 1_000_000, cachedInputTokens: 0, outputTokens: 1_000 }, { model: "gpt-5.5", effort: null }).costUsd, null);

    // A new local day starts from nothing.
    setNow("2026-12-12T09:00:00.000Z");
    assert.equal(kontor.spending().todayUsd, 0);
    assert.equal(kontor.spending().dailyCapUsd, null);
    kontor.updateSpace(HOME_SPACE_ID, { dailyCapUsd: 3 });
    assert.equal(kontor.spending().dailyCapUsd, 3);
  });

  it("claims each trigger firing once", () => {
    const { kontor } = storeAt();
    const mandate = kontor.createMandate(MANDATE);
    assert.equal(kontor.claimFire(`${mandate.id}:2026-12-11T07:00`, mandate.id), true);
    assert.equal(kontor.claimFire(`${mandate.id}:2026-12-11T07:00`, mandate.id), false);
  });
});
