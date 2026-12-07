import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { uiScaleFor } from "./uiScale.ts";

describe("The interface's scale", () => {
  it("is 1 for the window the sizes were drawn for", () => {
    assert.equal(uiScaleFor(1440, 810), 1);
    assert.equal(uiScaleFor(1440, 900), 1, "a taller window doesn't grow it");
  });

  it("grows with a larger window, up to a limit", () => {
    assert.equal(uiScaleFor(1920, 1080), 1.25);
    assert.equal(uiScaleFor(1680, 1050), 1.17);
    assert.equal(uiScaleFor(3840, 2160), 1.25);
  });

  it("shrinks a little for a small window, and no further", () => {
    assert.equal(uiScaleFor(1366, 768), 0.95);
    assert.equal(uiScaleFor(1024, 700), 0.94);
    assert.equal(uiScaleFor(640, 480), 0.94);
  });

  it("follows the tighter of width and height", () => {
    assert.equal(uiScaleFor(1920, 810), 1, "wide but short");
    assert.equal(uiScaleFor(1440, 1400), 1, "tall but narrow");
  });

  it("falls back to 1 without a window size", () => {
    assert.equal(uiScaleFor(0, 0), 1);
    assert.equal(uiScaleFor(Number.NaN, 800), 1);
  });
});
