import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Ask } from "@aihub/shared";
import { asksWaiting, bubbleQuestion, chiefNeedLine, needOf } from "./needs.ts";

function ask(id: string, overrides: Partial<Ask> = {}): Ask {
  return {
    id,
    at: "2026-12-11T08:00:00.000Z",
    agentId: "linus",
    mandateId: "m1",
    runId: null,
    kind: "outside_mandate",
    question: "Order for 612 kr?",
    operation: null,
    levelNeeded: "spend",
    urgent: false,
    options: [],
    status: "waiting",
    heldUntil: null,
    answer: null,
    ...overrides,
  };
}

describe("what waits for the operator", () => {
  it("counts asks that wait now, not held or answered ones", () => {
    const asks = [ask("a"), ask("b", { status: "held" }), ask("c", { status: "answered" })];
    assert.deepEqual(asksWaiting(asks).map((a) => a.id), ["a"]);
    assert.deepEqual(asksWaiting(undefined), []);
  });

  it("cuts a long question at a word for the bubble", () => {
    assert.equal(bubbleQuestion("Order for 612 kr?"), "Order for 612 kr?");
    assert.equal(bubbleQuestion("Order this week's groceries for 612 kr from Mathem?"), "Order this week's…");
  });

  it("puts a person's own ask in their bubble, the urgent one first", () => {
    const asks = [ask("a", { question: "Renew the domain?" }), ask("b", { question: "Pay the invoice?", urgent: true }), ask("c", { agentId: "saga" })];
    const need = needOf("linus", "idle", asks, 0)!;
    assert.equal(need.text, "Pay the invoice? (+1)");
    assert.equal(need.count, 2);
  });

  it("falls back to 1.0's approvals, access and items", () => {
    assert.equal(needOf("x", "waiting_for_approval", [], 0)!.text, "Needs your approval");
    assert.equal(needOf("x", "waiting_for_access", [], 2)!.count, 3);
    assert.equal(needOf("x", "working", [], 1)!.text, "1 item for you");
    assert.equal(needOf("x", "working", [], 3)!.text, "3 items for you");
    assert.equal(needOf("x", "idle", [], 0), null);
  });

  it("says how many things wait over the Chief of Staff", () => {
    assert.equal(chiefNeedLine(1), "1 thing needs you");
    assert.equal(chiefNeedLine(2), "2 things need you");
  });
});
