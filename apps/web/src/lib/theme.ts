// Day and night. By default the interface follows the light over the office: the day palette while
// the sun is up, the night palette from dusk (lib/daylight.ts). The operator can fix one in Settings.
// The palettes themselves are in ui/tokens.css, on data-theme="light" and data-theme="dark".

import type { Daylight } from "./daylight.ts";
import { stockholmTime } from "./daylight.ts";

export type ThemeChoice = "auto" | "day" | "night";
export type Palette = "light" | "dark";

/** Below this much daylight the lamps come on and the night palette takes over. */
export const DUSK_LIGHT = 0.45;

export function paletteFor(choice: ThemeChoice, daylight: Daylight): Palette {
  if (choice === "day") return "light";
  if (choice === "night") return "dark";
  return daylight.light < DUSK_LIGHT ? "dark" : "light";
}

export function parseThemeChoice(value: string | null): ThemeChoice {
  return value === "day" || value === "night" ? value : "auto";
}

/**
 * For checking the office at another hour in development: `?at=22:40` sets the office clock to
 * that Stockholm time today, and `?t=night` or `?t=day` to 22:40 or 12:12 (the mock says 08:12, which is dark in a Swedish winter). Returns the
 * milliseconds to add to the real clock, or 0.
 */
export function clockShift(search: string, now: Date): number {
  const params = new URLSearchParams(search);
  const preset = params.get("t");
  const at = params.get("at") ?? (preset === "night" ? "22:40" : preset === "day" ? "12:12" : null);
  const match = at ? /^(\d{1,2}):(\d{2})$/.exec(at) : null;
  if (!match) return 0;
  const target = Number(match[1]) + Number(match[2]) / 60;
  if (!(target >= 0 && target < 24)) return 0;
  const local = stockholmTime(now).hour;
  return Math.round((target - local) * 3_600_000);
}
