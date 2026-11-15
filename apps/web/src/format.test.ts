import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { plainDetail } from "./format.ts";

describe("plainDetail", () => {
  it("reads a written-out link as its words", () => {
    assert.equal(plainDetail("See [WID-12](https://example.atlassian.net/browse/WID-12) for more."), "See WID-12 for more.");
  });

  it("drops bold and code marks and leaves plain text alone", () => {
    assert.equal(plainDetail("**Blocked** on `build`"), "Blocked on build");
    assert.equal(plainDetail("Due Friday (moved from Thursday)."), "Due Friday (moved from Thursday).");
  });
});
