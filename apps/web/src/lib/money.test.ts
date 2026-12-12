import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { capShare, formatCap, formatUsd, spendingLine } from "./money.ts";

describe("money", () => {
  it("shows cents, and never shows a cost as free", () => {
    assert.equal(formatUsd(1.84), "$1.84");
    assert.equal(formatUsd(0), "$0.00");
    assert.equal(formatUsd(0.004), "<$0.01");
    assert.equal(formatUsd(0.005), "$0.01");
    assert.equal(formatUsd(1234.4), "$1,234");
    assert.equal(formatUsd(-0.5), "−$0.50");
  });

  it("writes a cap without its symbol", () => {
    assert.equal(formatCap(5), "5.00");
    assert.equal(formatCap(250), "250");
  });

  it("measures the share of the cap, up to all of it", () => {
    assert.equal(capShare(1.84, 5), 0.368);
    assert.equal(capShare(7, 5), 1);
    assert.equal(capShare(1, null), null);
    assert.equal(capShare(1, 0), null);
  });

  it("says nothing about money when the daemon sends none", () => {
    assert.equal(spendingLine(undefined), null);
    assert.equal(spendingLine(null), null);
  });

  it("says what was spent against the cap, and when it is reached", () => {
    const line = spendingLine({ day: "2026-12-11", todayUsd: 1.84, dailyCapUsd: 5, plans: [] })!;
    assert.deepEqual([line.spent, line.cap, line.reached], ["$1.84", "5.00", false]);
    assert.equal(line.label, "Estimated today $1.84 of the $5.00 daily cap");
    assert.equal(spendingLine({ day: "2026-12-11", todayUsd: 5, dailyCapUsd: 5, plans: [] })!.reached, true);
    const uncapped = spendingLine({ day: "2026-12-11", todayUsd: 0.2, dailyCapUsd: null, plans: [] })!;
    assert.deepEqual([uncapped.cap, uncapped.share, uncapped.label], [null, null, "Estimated today $0.20, no daily cap"]);
  });
});
