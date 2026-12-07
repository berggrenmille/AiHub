// How large the interface draws for the window it is in. The stylesheet is written in pixels for a
// 1440 × 810 window; a larger window scales type and spacing up with it, and a smaller one down a
// little, so a big screen isn't tiny and a small one isn't cramped. The office floor fits itself to
// the space it gets (OfficeFloor.tsx), so this is for everything around it.

/** The window the pixel sizes were drawn for. */
const DESIGN = { width: 1440, height: 810 };
const MIN = 0.94;
const MAX = 1.25;

/** The scale for a window, from whichever of its width and height is tighter, to two decimals. */
export function uiScaleFor(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  const fit = Math.min(width / DESIGN.width, height / DESIGN.height);
  return Math.round(Math.min(MAX, Math.max(MIN, fit)) * 100) / 100;
}
