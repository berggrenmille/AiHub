import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Ask, Proposal, StaffChange } from "@aihub/shared";
import { officeNotification, WaitingList } from "./waiting.ts";

const agents = [
  { id: "chief", name: "Vera" },
  { id: "inbox", name: "Oskar" },
] as never[];

function ask(id: string, status: Ask["status"], extra: Partial<Ask> = {}): Ask {
  return {
    id,
    at: "2026-12-11T08:00:00Z",
    agentId: "inbox",
    mandateId: "m1",
    runId: null,
    kind: "outside_mandate",
    question: "Send the reply to the landlord about the broken boiler?",
    operation: null,
    levelNeeded: null,
    urgent: false,
    options: [],
    status,
    heldUntil: null,
    answer: null,
    ...extra,
  };
}

function proposal(id: string, status: Proposal["status"]): Proposal {
  return { id, kind: "recruit_supervisor", proposedBy: "chief", payload: {} as never, status, outcome: null, createdAt: "", decidedAt: null };
}

const snapshot = (extra: object = {}) => ({ agents, proposals: [], staffChanges: [], ...extra });

describe("What waits for the operator", () => {
  it("notifies once per ask that waits, by who and what kind, never with what the ask says", () => {
    const list = new WaitingList();
    list.load(snapshot(), true);
    const first = list.apply({ type: "ask", ask: ask("a1", "waiting") });
    assert.deepEqual(first, { title: "Oskar asks", body: "Wants to do something its mandate doesn't cover.", tag: "ask:a1", path: "/" });
    assert.ok(!JSON.stringify(first).includes("landlord"), "nothing a source holds shows on the lock screen");
    assert.equal(list.apply({ type: "ask", ask: ask("a1", "waiting") }), null, "the same ask again is not news");
    assert.equal(list.count, 1);
    assert.equal(list.apply({ type: "ask", ask: ask("a1", "answered") }), null);
    assert.equal(list.count, 0);
  });

  it("holds back an ask outside its asking hours, and notifies when it comes due", () => {
    const list = new WaitingList();
    list.load(snapshot(), true);
    assert.equal(list.apply({ type: "ask", ask: ask("a2", "held", { heldUntil: "2026-12-12T08:00:00Z" }) }), null);
    assert.equal(list.count, 0);
    assert.equal(list.apply({ type: "ask", ask: ask("a2", "waiting", { urgent: true, kind: "cap_reached" }) })?.title, "Oskar asks, urgently");
  });

  it("notifies of 1.0's proposals and staff changes that wait for approval", () => {
    const list = new WaitingList();
    list.load(snapshot(), true);
    assert.deepEqual(list.apply({ type: "proposal", proposal: proposal("p1", "pending") }), { title: "A proposal to approve", body: "From Vera.", tag: "proposal:p1", path: "/" });
    const change = { id: 7, proposedBy: "chief", status: "pending" } as StaffChange;
    assert.equal(list.apply({ type: "staff_change", change })?.tag, "staff_change:7");
    assert.equal(list.count, 2);
    assert.equal(list.apply({ type: "proposal", proposal: proposal("p1", "approved") }), null);
    assert.equal(list.count, 1);
  });

  it("sums up what already waits when the shell starts, and stays quiet after a resync", () => {
    const list = new WaitingList();
    const waiting = snapshot({ asks: [ask("a1", "waiting"), ask("a2", "held")], proposals: [proposal("p1", "pending"), proposal("p0", "declined")] });
    assert.deepEqual(list.load(waiting, true), { title: "2 waiting for you", body: "1 ask, 1 proposal.", tag: "waiting", path: "/" });
    assert.equal(list.load(waiting, false), null);
    assert.equal(list.apply({ type: "ask", ask: ask("a1", "waiting") }), null, "told already");

    const single = new WaitingList();
    assert.equal(single.load(snapshot({ asks: [ask("a1", "waiting")] }), true)?.title, "Oskar asks");
  });

  it("names someone it doesn't know yet plainly, and learns names from agent events", () => {
    const list = new WaitingList();
    list.load({ agents: [], proposals: [], staffChanges: [] }, false);
    assert.equal(list.apply({ type: "ask", ask: ask("a1", "waiting") })?.title, "Someone on the staff asks");
    list.apply({ type: "agent", agent: { id: "inbox", name: "Oskar" } as never });
    assert.equal(list.apply({ type: "ask", ask: ask("a3", "waiting") })?.title, "Oskar asks");
  });
});

describe("What the office says outside the window", () => {
  it("shows a briefing or health notice as the daemon wrote it, leading to the office", () => {
    assert.deepEqual(
      officeNotification({ type: "notification", notification: { title: "Your briefing is ready", body: "3 sections.", tag: "briefing", path: "/" } }),
      { title: "Your briefing is ready", body: "3 sections.", tag: "briefing", path: "/" },
    );
    assert.deepEqual(officeNotification({ type: "notification", notification: { title: "Before 07:00, one thing needs you", body: "Codex isn't signed in." } }), {
      title: "Before 07:00, one thing needs you",
      body: "Codex isn't signed in.",
      tag: "office",
      path: "/",
    });
  });

  it("says nothing for other events", () => {
    assert.equal(officeNotification({ type: "resync" }), null);
  });
});
