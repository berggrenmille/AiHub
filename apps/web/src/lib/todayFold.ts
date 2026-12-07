// How the Today page keeps what needs the operator scannable: the most pressing few items show, in
// groups by urgency, and the rest fold behind one button. Pure functions, so they can be tested alone.

import type { Item, Urgency } from "@aihub/shared";

/** How many items show before the fold. */
export const PRESSING = 5;

/**
 * The items on show, from a list that is most pressing first: all of them when asked, or when the
 * fold would hide only one; else the most pressing few. `keep` picks items that must show, such as
 * those of the responsibility a pod's sign opened the page at; the list opens up when one of them
 * lies past the fold.
 */
export function pressingFew<T>(items: T[], showAll: boolean, keep?: (item: T) => boolean, limit = PRESSING): T[] {
  if (showAll || items.length <= limit + 1) return items;
  if (keep && items.slice(limit).some(keep)) return items;
  return items.slice(0, limit);
}

/** Items grouped by urgency, in the order they came: a list sorted by pressure gives the most urgent group first. */
export function byUrgency(items: Item[]): Array<{ urgency: Urgency; items: Item[] }> {
  const groups: Array<{ urgency: Urgency; items: Item[] }> = [];
  for (const item of items) {
    const group = groups.find((candidate) => candidate.urgency === item.urgency);
    if (group) group.items.push(item);
    else groups.push({ urgency: item.urgency, items: [item] });
  }
  return groups;
}

/** A line under the page's title, such as "1 decision and 3 items need you." */
export function needsSummary(decisions: number, items: number): string {
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (decisions === 0 && items === 0) return "Nothing needs you right now.";
  if (decisions === 0) return `${count(items, "item")} need${items === 1 ? "s" : ""} you.`;
  if (items === 0) return `${count(decisions, "decision")} wait${decisions === 1 ? "s" : ""} for you.`;
  return `${count(decisions, "decision")} and ${count(items, "item")} need you.`;
}
