import { z } from "zod";
import type { ParseResult } from "@openuidev/lang-core";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const name = z.string().trim().min(1).max(100);
const schedule = z.object({
  fixed: name, start: clock, end: clock, meeting: name,
  minutes: z.number().int().min(5).max(480), options: z.array(clock).min(2).max(5),
});
const message = z.object({ from: name, excerpt: z.string().trim().min(1).max(800), finishBy: clock.optional() });
const draft = z.object({ to: name, body: z.string().trim().min(1).max(3900) });
export interface DecisionPlan {
  schedule?: z.infer<typeof schedule>;
  message?: z.infer<typeof message>;
  draft: z.infer<typeof draft>;
}

export function minute(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

export function timeLabel(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function conflict(plan: DecisionPlan, time: string, read = true): string | null {
  const s = plan.schedule;
  if (!s) return null;
  if (!s.options.includes(time)) return "Choose one of the proposed times.";
  const from = minute(time);
  const until = from + s.minutes;
  if (from < minute(s.end) && until > minute(s.start)) return `Overlaps ${s.fixed} by ${Math.min(until, minute(s.end)) - Math.max(from, minute(s.start))} min.`;
  if (read && plan.message?.finishBy && until > minute(plan.message.finishBy)) return `Ends ${until - minute(plan.message.finishBy)} min after ${plan.message.from} has to leave.`;
  return null;
}

// Extract only literal, top-level components. Both the daemon and browser evaluate the same choices.
export function decisionPlan(parsed: ParseResult): DecisionPlan | null {
  const children = parsed.root?.props.children;
  if (!Array.isArray(children)) return null;
  const one = (type: string) => {
    const matches = children.filter(child => child?.typeName === type);
    if (matches.length > 1 || matches[0]?.hasDynamicProps || matches[0]?.partial) throw new Error(`Use one complete, literal ${type} in the root Stack.`);
    return matches[0]?.props;
  };
  const proposal = one("ReplyDraft");
  const timing = one("ScheduleChoice");
  const evidence = one("SourceMessage");
  if (!proposal && !timing && !evidence) return null;
  if (!proposal) throw new Error("Include ReplyDraft alongside the evidence.");
  const plan: DecisionPlan = { draft: draft.parse(proposal), schedule: schedule.optional().parse(timing), message: message.optional().parse(evidence) };
  const s = plan.schedule;
  if (s && (s.start >= s.end || !plan.draft.body.includes("{time}") || new Set(s.options).size !== s.options.length ||
      s.options.some(time => minute(time) + s.minutes > 1440) || !s.options.some(time => !conflict(plan, time)))) {
    throw new Error("Include {time} in the draft and distinct same-day times with at least one free slot.");
  }
  return plan;
}

export const CONFLICT_EXAMPLE = `root = Stack([schedule, mail, reply])
schedule = ScheduleChoice("Q4 planning", "10:00", "11:00", "Client review", 45, ["10:30","11:00","11:30"])
mail = SourceMessage("Mia", "I have to leave by noon. Could we finish the review before then?", "12:00")
reply = ReplyDraft("Mia", "Hi Mia, could we move our 45-minute review to {time} today? I’ll bring the revised designs.")`;

export const FOLLOW_UP_EXAMPLE = `root = Stack([mail, reply])
mail = SourceMessage("Erik", "Can we cover the on-call rota in our 1:1 on Friday?")
reply = ReplyDraft("Erik", "Hi Erik, I’ve added the rota to Friday’s agenda. Can you bring the latest schedule?")`;
