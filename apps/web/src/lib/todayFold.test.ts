import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Item, Urgency } from "@aihub/shared";
import { byUrgency, needsSummary, pressingFew, PRESSING } from "./todayFold.ts";

const item = (id: number, urgency: Urgency) => ({ id, urgency }) as Item;

describe("Today's fold", () => {
  const eight = [1, 2, 3, 4, 5, 6, 7, 8];

  it("shows the most pressing few and folds the rest", () => {
    assert.deepEqual(pressingFew(eight, false), [1, 2, 3, 4, 5]);
    assert.equal(pressingFew(eight, false).length, PRESSING);
    assert.deepEqual(pressingFew(eight, true), eight);
  });

  it("doesn't fold away a single item", () => {
    assert.deepEqual(pressingFew([1, 2, 3, 4, 5, 6], false), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(pressingFew([1, 2], false), [1, 2]);
    assert.deepEqual(pressingFew([], false), []);
  });

  it("opens up for items the page was opened at", () => {
    assert.deepEqual(pressingFew(eight, false, (n) => n === 7), eight);
    assert.deepEqual(pressingFew(eight, false, (n) => n === 2 || n === 7), eight, "one of them is past the fold");
    assert.deepEqual(pressingFew(eight, false, (n) => n === 2), [1, 2, 3, 4, 5], "already on show");
    assert.deepEqual(pressingFew(eight, false, (n) => n === 99), [1, 2, 3, 4, 5], "not in the list");
  });

  it("groups by urgency in the order the items came", () => {
    const groups = byUrgency([item(1, "urgent"), item(2, "today"), item(3, "today"), item(4, "fyi")]);
    assert.deepEqual(
      groups.map((group) => [group.urgency, group.items.map((one) => one.id)]),
      [
        ["urgent", [1]],
        ["today", [2, 3]],
        ["fyi", [4]],
      ],
    );
    assert.deepEqual(byUrgency([]), []);
  });

  it("says what needs the operator in a line", () => {
    assert.equal(needsSummary(0, 0), "Nothing needs you right now.");
    assert.equal(needsSummary(0, 1), "1 item needs you.");
    assert.equal(needsSummary(0, 3), "3 items need you.");
    assert.equal(needsSummary(1, 0), "1 decision waits for you.");
    assert.equal(needsSummary(2, 0), "2 decisions wait for you.");
    assert.equal(needsSummary(4, 7), "4 decisions and 7 items need you.");
    assert.equal(needsSummary(1, 1), "1 decision and 1 item need you.");
  });
});
