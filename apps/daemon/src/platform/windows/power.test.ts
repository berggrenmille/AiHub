import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseWakeTimers } from "./power.ts";

describe("wake timers in the power plan", () => {
  it("reads the AC and battery values whatever the language", () => {
    const english = `Power Setting GUID: bd3b718a-0680-4d9d-8ab2-e1d2b4ac806d  (Allow wake timers)
      GUID Alias: RTCWAKE
      Possible Setting Index: 000
      Possible Setting Friendly Name: Disable
      Possible Setting Index: 001
      Possible Setting Friendly Name: Enable
    Current AC Power Setting Index: 0x00000001
    Current DC Power Setting Index: 0x00000000`;
    assert.deepEqual(parseWakeTimers(english), { ac: "allowed", dc: "off" });
    const swedish = `Aktuellt indexvärde för växelström: 0x00000002\nAktuellt indexvärde för likström: 0x00000001`;
    assert.deepEqual(parseWakeTimers(swedish), { ac: "important only", dc: "allowed" });
    assert.equal(parseWakeTimers("Access denied"), null);
  });
});
