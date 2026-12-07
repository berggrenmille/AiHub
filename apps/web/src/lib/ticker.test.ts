import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActivityEntry, ActivityKind } from "@aihub/shared";
import { plainSummary, tickerLines } from "./ticker.ts";

let nextId = 100;
function entry(kind: ActivityKind, summary: string, agentId: string | null = "nils", runId: string | null = null): ActivityEntry {
  return { id: nextId--, agentId, runId, kind, summary, at: "2026-11-15T07:00:00.000Z" };
}
const names: Record<string, string> = { nils: "Nils", vera: "Vera" };
const nameOf = (agentId: string | null) => (agentId ? (names[agentId] ?? agentId) : "AiHub");

describe("The ticker", () => {
  it("says who is doing what, without the run's numbers", () => {
    assert.equal(plainSummary("run_started", "Nils: Preparing the briefing section", "Nils"), "is preparing the briefing section");
    assert.equal(plainSummary("run_finished", "Preparing the briefing section: done, 1 turn, 1240 tokens, on Fake Standard, low reasoning", "Nils"), "finished preparing the briefing section");
    assert.equal(plainSummary("run_finished", "Tidying notes: done, 3 turns, 5120 tokens", "Nils"), "finished tidying notes");
    assert.equal(plainSummary("run_failed", "Checking for changes: failed. The source timed out", "Nils"), "couldn't finish checking for changes");
    assert.equal(plainSummary("run_failed", "Reading new records: stopped by a daemon restart", "Nils"), "was interrupted while reading new records");
  });

  it("names a run whose title isn't what they are doing", () => {
    assert.equal(plainSummary("run_started", "Vera: Morning briefing", "Vera"), 'is working on "Morning briefing"');
    assert.equal(plainSummary("run_finished", "Morning briefing: done, 2 turns, 900 tokens, on Fake Standard", "Vera"), 'finished "Morning briefing"');
    assert.equal(plainSummary("run_started", "Nils: Reading list", "Nils"), 'is working on "Reading list"', "a noun that ends like a verb");
    assert.equal(plainSummary("run_finished", "Fix: done right: done, 1 turn, 10 tokens", "Nils"), 'finished "Fix: done right"', "a title with a colon of its own");
    assert.equal(plainSummary("run_failed", "Staff review: failed. No turns left today", "Vera"), 'couldn\'t finish "Staff review"');
    assert.equal(plainSummary("run_failed", "Staff review: stopped by a daemon restart", "Vera"), 'was interrupted during "Staff review"');
  });

  it("reads the office's own run titles as sentences", () => {
    assert.equal(plainSummary("run_started", "Vera is replying in chat", "Vera"), "is replying in chat");
    assert.equal(plainSummary("run_finished", "Reply in chat: done, 1 turn, 300 tokens", "Vera"), "finished replying in chat");
    assert.equal(plainSummary("run_failed", "Reply in chat: failed. Signed out", "Vera"), "couldn't finish replying in chat");
    assert.equal(plainSummary("run_started", 'Vera: Chair "Plan the week"', "Vera"), 'is chairing "Plan the week"');
    assert.equal(plainSummary("run_finished", 'Speak in "Plan the week": done, 1 turn, 200 tokens', "Nils"), 'finished speaking in "Plan the week"');
    assert.equal(plainSummary("run_started", "Nils: Answer Elin's question", "Nils"), "is answering Elin's question");
    assert.equal(plainSummary("run_finished", "Follow up: Sandvik fell: done, 1 turn, 200 tokens", "Nils"), 'finished following up on "Sandvik fell"');
  });

  it("leaves other news as the office wrote it, without the name twice", () => {
    assert.equal(plainSummary("worker", "Nils joined Vera's team as Researcher", "Nils"), "joined Vera's team as Researcher");
    assert.equal(plainSummary("proposal", "Proposed hiring Ines", "Vera"), "Proposed hiring Ines");
    assert.equal(plainSummary("account", "The operator signed in to Codex", null), "The operator signed in to Codex");
  });

  it("shows a run once, and leaves bookkeeping to the log", () => {
    const lines = tickerLines(
      [
        entry("run_started", "Nils: Tidying notes", "nils", "run-3"),
        entry("tool_call", "Used aihub_notes_write", "nils", "run-2"),
        entry("run_finished", "Preparing the briefing section: done, 1 turn, 1240 tokens, on Fake Standard, low reasoning", "nils", "run-2"),
        entry("context_rebuilt", "Restored the chat from 12 saved messages", "vera", "run-1"),
        entry("run_started", "Nils: Preparing the briefing section", "nils", "run-2"),
        entry("run_queued", "Queued", "nils", "run-2"),
        entry("account", "The operator signed in to Codex", null),
      ],
      nameOf,
    );
    assert.deepEqual(
      lines.map((line) => [line.who, line.text]),
      [
        ["Nils", "is tidying notes"],
        ["Nils", "finished preparing the briefing section"],
        [null, "The operator signed in to Codex"],
      ],
    );
  });

  it("keeps to its length", () => {
    const many = Array.from({ length: 20 }, (_, index) => entry("worker", `Nils did thing ${index}`));
    assert.equal(tickerLines(many, nameOf).length, 6);
    assert.equal(tickerLines(many, nameOf, 2).length, 2);
  });
});
