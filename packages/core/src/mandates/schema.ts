import { z } from "zod";
import { ACTIVE_LEVELS, type AuthorityLevel } from "@aihub/shared";

// What a mandate may hold, checked the same way for the operator's API and the Chief of Staff's tools.

const levels = ACTIVE_LEVELS as unknown as [AuthorityLevel, ...AuthorityLevel[]];
export const Level = z.enum(levels);
const LocalTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'A local time such as "07:00".');
const Operation = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^(aihub|service):[^*]*\*?$/, 'An operation such as "aihub:aihub_write_note" or "service:<service id>:<operation>"; it may end in *.');

export const RuleSchema = z
  .object({
    id: z.string().trim().min(1).max(80).optional(),
    effect: z.enum(["may", "never"]),
    text: z.string().trim().min(1).max(300),
    operations: z.array(Operation).min(1).max(20),
    upTo: Level.nullable().default(null),
  })
  .strict()
  .refine((rule) => rule.effect === "never" || rule.upTo !== null, "A may rule says the level it lifts its operations to, in upTo.");

export const ReachSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("connection"), connectionId: z.string().min(1).max(80), label: z.string().trim().min(1).max(80) }).strict(),
  z.object({ kind: z.literal("service"), serviceId: z.string().min(1).max(80), label: z.string().trim().min(1).max(80), operations: z.array(z.string().min(1).max(120)).max(50) }).strict(),
  z.object({ kind: z.literal("project"), projectId: z.string().min(1).max(80), label: z.string().trim().min(1).max(80), access: z.enum(["read", "edit", "run"]) }).strict(),
  z.object({ kind: z.literal("web"), label: z.string().trim().min(1).max(80), mode: z.enum(["cached", "indexed", "live"]), sites: z.array(z.string().max(200)).max(50) }).strict(),
  z.object({ kind: z.literal("notes"), label: z.string().trim().min(1).max(80) }).strict(),
]);

export const TriggerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("schedule"), days: z.enum(["weekdays", "daily", "mondays"]), time: LocalTime }).strict(),
  z.object({ type: z.literal("interval"), minutes: z.number().int().min(5).max(7 * 24 * 60) }).strict(),
  z.object({ type: z.literal("source"), connectionId: z.string().min(1).max(80) }).strict(),
  z.object({ type: z.literal("on_request") }).strict(),
]);

export const HoursSchema = z
  .object({
    timezone: z.string().min(1).max(60).refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }, "A timezone such as Europe/Stockholm."),
    days: z.array(z.number().int().min(0).max(6)).max(7),
    start: LocalTime,
    end: LocalTime,
  })
  .strict()
  .refine((hours) => hours.start < hours.end, "Asking hours start before they end, on the same day.");

const Money = z.number().min(0).max(10_000);

const fields = {
  spaceId: z.string().min(1).max(80),
  holderId: z.string().min(1).max(80),
  purpose: z.string().trim().min(1).max(300),
  instructions: z.string().trim().max(4_000),
  level: Level,
  rules: z.array(RuleSchema).max(30),
  reach: z.array(ReachSchema).max(30),
  triggers: z.array(TriggerSchema).max(10),
  hours: HoursSchema.nullable(),
  dailyCapUsd: Money.nullable(),
  spendCap: z.object({ amount: z.number().min(0).max(1_000_000), currency: z.string().trim().min(3).max(3) }).strict().nullable(),
  status: z.enum(["active", "paused", "ended"]),
};

/** `POST /api/mandates`. */
export const MandateInputSchema = z
  .object({
    ...fields,
    instructions: fields.instructions.default(""),
    rules: fields.rules.optional(),
    reach: fields.reach.optional(),
    triggers: fields.triggers.optional(),
    hours: fields.hours.optional(),
    dailyCapUsd: fields.dailyCapUsd.optional(),
    spendCap: fields.spendCap.optional(),
    status: fields.status.optional(),
  })
  .strict();

/** `PATCH /api/mandates/:id`. */
export const MandatePatchSchema = z
  .object(fields)
  .partial()
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, "Change at least one field.");

export const SpaceInputSchema = z.object({ name: z.string().trim().min(1).max(60), dailyCapUsd: Money.nullable().default(null) }).strict();
export const SpacePatchSchema = z
  .object({ name: z.string().trim().min(1).max(60), dailyCapUsd: Money.nullable() })
  .partial()
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, "Change at least one field.");

export type MandateInputBody = z.output<typeof MandateInputSchema>;
export type MandatePatchBody = z.output<typeof MandatePatchSchema>;
