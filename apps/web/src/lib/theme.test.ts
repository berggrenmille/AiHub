import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { daylightAt, stockholmTime } from "./daylight.ts";
import { clockShift, paletteFor, parseThemeChoice } from "./theme.ts";

describe("day and night", () => {
  // 11 December in Stockholm: sunrise near 08:40, sunset near 14:50.
  const morning = daylightAt(new Date("2026-12-11T06:12:00.000Z"));
  const noon = daylightAt(new Date("2026-12-11T11:00:00.000Z"));
  const evening = daylightAt(new Date("2026-12-11T21:40:00.000Z"));

  it("follows the light over the office unless the operator fixes one", () => {
    assert.equal(paletteFor("auto", noon), "light");
    assert.equal(paletteFor("auto", evening), "dark");
    assert.equal(paletteFor("auto", morning), "dark", "before a December sunrise it is still night");
    assert.equal(paletteFor("day", evening), "light");
    assert.equal(paletteFor("night", noon), "dark");
  });

  it("reads the stored choice, defaulting to following the light", () => {
    assert.equal(parseThemeChoice("night"), "night");
    assert.equal(parseThemeChoice("dark"), "auto");
    assert.equal(parseThemeChoice(null), "auto");
  });

  it("moves the office clock to an hour given in the address, for checks in development", () => {
    const now = new Date("2026-12-11T10:00:00.000Z");
    const at = (search: string) => stockholmTime(new Date(now.getTime() + clockShift(search, now))).hour;
    assert.ok(Math.abs(at("?at=22:40") - (22 + 40 / 60)) < 1e-6);
    assert.ok(Math.abs(at("?t=day") - (12 + 12 / 60)) < 1e-6);
    assert.ok(Math.abs(at("?t=night") - (22 + 40 / 60)) < 1e-6);
    assert.equal(clockShift("", now), 0);
    assert.equal(clockShift("?at=25:00", now), 0);
    assert.equal(clockShift("?gallery", now), 0);
  });
});
