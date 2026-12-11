import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MandateRule } from "@aihub/shared";
import { OFFICE_TOOLS } from "../gateway/tools.ts";
import type { ServiceTool } from "../store/store.ts";
import { authorize, BUILT_IN_CLASSES, classifyBuiltIn, classifyServiceOperation, matches } from "./classify.ts";
import { heldUntil } from "./hours.ts";

const tool = (annotations: ServiceTool["annotations"]): ServiceTool => ({ name: "op", title: null, description: "", annotations, inputSchema: {}, outputSchema: null });

describe("Classifying operations", () => {
  it("classifies every tool the gateway offers, and nothing it doesn't", () => {
    const offered = OFFICE_TOOLS.map((candidate) => candidate.name);
    const missing = offered.filter((name) => !(name in BUILT_IN_CLASSES));
    assert.deepEqual(missing, [], `Classify these in mandates/classify.ts: ${missing.join(", ")}`);
    assert.deepEqual(Object.keys(BUILT_IN_CLASSES).filter((name) => !offered.includes(name)), [], "a class for a tool that no longer exists");
  });

  it("puts reads at watch and keeps a note write undoable", () => {
    assert.deepEqual(classifyBuiltIn("aihub_read_note"), { operation: "aihub:aihub_read_note", level: "watch", reversal: "none", summary: undefined });
    const write = classifyBuiltIn("aihub_write_note");
    assert.deepEqual([write.level, write.reversal], ["watch", "undo"]);
    assert.equal(write.summary?.({ title: "Anna" }), 'Wrote the note "Anna"');
    assert.throws(() => classifyBuiltIn("aihub_use_service"), /no class/);
  });

  it("classifies a service operation by its label", () => {
    assert.deepEqual(classifyServiceOperation("svc", "list", tool({ readOnlyHint: true }), false), { operation: "service:svc:list", level: "watch", reversal: "none" });
    assert.deepEqual(classifyServiceOperation("svc", "archive", tool({ readOnlyHint: false }), true), { operation: "service:svc:archive", level: "prepare", reversal: "undo" });
    assert.deepEqual(classifyServiceOperation("svc", "send", tool({ readOnlyHint: false }), false), { operation: "service:svc:send", level: "act", reversal: "final" });
    assert.deepEqual(classifyServiceOperation("svc", "mystery", tool(null), true), { operation: "service:svc:mystery", level: "act", reversal: "final" });
    assert.deepEqual(classifyServiceOperation("svc", "gone", null, false), { operation: "service:svc:gone", level: "act", reversal: "final" });
  });
});

describe("Checking an operation against a mandate", () => {
  const send = { operation: "service:svc_mail:send_message", level: "act" as const, reversal: "final" as const };
  const draft = { operation: "service:svc_mail:create_draft", level: "prepare" as const, reversal: "undo" as const };
  const rule = (effect: "may" | "never", operations: string[], upTo: MandateRule["upTo"] = null): MandateRule => ({ id: effect, effect, text: `${effect} rule`, operations, upTo });

  it("allows what is at or below the mandate's level", () => {
    assert.deepEqual(authorize({ level: "prepare", rules: [] }, draft), { allowed: true, level: "prepare", rule: null });
    assert.deepEqual(authorize({ level: "prepare", rules: [] }, send), { allowed: false, reason: "level", needed: "act" });
  });

  it("lifts what a may rule names, up to its level", () => {
    const may = rule("may", ["service:svc_mail:send_*"], "act");
    assert.deepEqual(authorize({ level: "watch", rules: [may] }, send), { allowed: true, level: "act", rule: may });
    assert.equal(authorize({ level: "watch", rules: [rule("may", ["service:svc_mail:send_*"], "prepare")] }, send).allowed, false);
    assert.equal(authorize({ level: "watch", rules: [rule("may", ["service:svc_other:*"], "act")] }, send).allowed, false);
  });

  it("refuses what a never rule names, at any level", () => {
    const never = rule("never", ["service:svc_mail:*"]);
    assert.deepEqual(authorize({ level: "spend", rules: [rule("may", [send.operation], "act"), never] }, send), { allowed: false, reason: "never", rule: never });
  });

  it("matches patterns that end in *", () => {
    assert.equal(matches("service:svc_mail:*", "service:svc_mail:send"), true);
    assert.equal(matches("service:svc_mail:send", "service:svc_mail:send_all"), false);
  });
});

describe("Asking hours", () => {
  const hours = { timezone: "Europe/Stockholm", days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00" };

  it("lets an ask through inside the hours, and holds it until they start outside them", () => {
    // Friday 11 December 2026, 10:00 in Stockholm.
    assert.equal(heldUntil(hours, new Date("2026-12-11T09:00:00Z")), null);
    // Friday 18:00 waits for Monday 08:00.
    assert.equal(heldUntil(hours, new Date("2026-12-11T17:00:00Z"))?.toISOString(), "2026-12-14T07:00:00.000Z");
    // Early on a weekday waits for that morning.
    assert.equal(heldUntil(hours, new Date("2026-12-10T05:00:00Z"))?.toISOString(), "2026-12-10T07:00:00.000Z");
    assert.equal(heldUntil(null, new Date()), null);
  });
});
