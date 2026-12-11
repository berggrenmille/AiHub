import type { MandateHours } from "@aihub/shared";
import { addDays, localDate, weekdayOf, zonedInstant } from "@aihub/shared/time";

/**
 * When an ask raised now may reach the operator: null when now is inside the mandate's asking hours
 * (or it has none), else the next time they start. Hours run from `start` to `end` on the same local
 * day; `days` counts 0 as Sunday.
 */
export function heldUntil(hours: MandateHours | null, now: Date): Date | null {
  if (!hours || hours.days.length === 0) return null;
  const today = localDate(now, hours.timezone);
  for (let offset = 0; offset <= 7; offset++) {
    const day = addDays(today, offset);
    if (!hours.days.includes(weekdayOf(day) % 7)) continue;
    const start = zonedInstant(day, hours.start, hours.timezone);
    const end = zonedInstant(day, hours.end, hours.timezone);
    if (offset === 0 && now >= start && now < end) return null;
    if (start > now) return start;
  }
  return null;
}
