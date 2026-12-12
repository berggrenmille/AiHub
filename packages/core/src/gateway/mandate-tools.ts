import { z } from "zod";
import { HOME_SPACE_ID } from "../store/kontor.ts";
import { HoursSchema, Level, RuleSchema, TriggerSchema, type MandatePatchBody } from "../mandates/schema.ts";
import { defineTool, type ToolContext } from "./gateway.ts";

// Mandates from chat (docs/v2/01-vision.md › Mandates). Whatever the operator can do to a mandate or a
// space, Vera can do with these tools: what doesn't widen what is allowed takes effect at once, with a
// receipt the operator can undo; what widens it waits for the operator on an ask.

function mandatesOf(context: Pick<ToolContext, "mandates">) {
  if (!context.mandates) throw new Error("Mandates aren't available in this office");
  return context.mandates;
}

function holderId(context: ToolContext, name: string): string {
  const wanted = name.trim().toLowerCase();
  const agent = context.store.listAgents().find((candidate) => candidate.name.toLowerCase() === wanted || candidate.id === name);
  if (!agent) throw new Error(`No one on staff is called ${name}. See aihub_get_roster.`);
  return agent.id;
}

function spaceId(context: ToolContext, name: string | undefined): string {
  if (!name) return HOME_SPACE_ID;
  const wanted = name.trim().toLowerCase();
  const space = context.store.kontor.listSpaces().find((candidate) => candidate.name.toLowerCase() === wanted || candidate.id === name);
  if (!space) throw new Error(`There is no space called ${name}. Set one up with aihub_set_space.`);
  return space.id;
}

function mandateOf(context: ToolContext, id: string) {
  const mandate = context.store.kontor.getMandate(id);
  if (!mandate) throw new Error(`There is no mandate ${id}. See aihub_list_mandates.`);
  return mandate;
}

const Reason = z.string().trim().min(1).max(300).describe("Why, in the operator's terms. They read it on the receipt or the ask.");
const MandateId = z.string().trim().min(1).max(80).describe("The mandate's id, from aihub_list_mandates.");
const Cap = z.number().min(0).max(10_000).nullable().describe("Money the mandate may spend in a day, in US dollars. Null for no cap of its own.");
const Rules = z
  .array(RuleSchema)
  .max(30)
  .describe('"may" rules lift named operations above the level, up to upTo; "never" rules forbid them at any level. Operations are "aihub:<tool>" or "service:<service id>:<operation>", and may end in *.');

export const listMandatesTool = defineTool({
  name: "aihub_list_mandates",
  description: "List the mandates: who holds each, what it is for, how far it may go, its rules, when it runs, its caps and what it spent today. Also the spaces and today's spending.",
  input: z.object({}).strict(),
  roles: ["chief_of_staff"],
  profiles: ["conversation"],
  kinds: ["chat", "follow_up"],
  run: (_input, context) => {
    const { kontor } = context.store;
    const names = new Map(context.store.listAgents().map((agent) => [agent.id, agent.name]));
    const spaces = new Map(kontor.listSpaces().map((space) => [space.id, space.name]));
    return JSON.stringify({
      spaces: kontor.listSpaces(),
      spending: kontor.spending(),
      mandates: kontor.listMandates(20).map((mandate) => ({
        id: mandate.id,
        holder: names.get(mandate.holderId) ?? mandate.holderId,
        space: spaces.get(mandate.spaceId) ?? mandate.spaceId,
        purpose: mandate.purpose,
        level: mandate.level,
        rules: mandate.rules.map((rule) => ({ effect: rule.effect, text: rule.text, operations: rule.operations, upTo: rule.upTo })),
        triggers: mandate.triggers,
        hours: mandate.hours,
        dailyCapUsd: mandate.dailyCapUsd,
        spentTodayUsd: mandate.spentTodayUsd,
        status: mandate.status,
      })),
    });
  },
});

export const listReceiptsTool = defineTool({
  name: "aihub_list_receipts",
  description: "Read the ledger: what staff did, under which mandate and at what level, newest first, with any undo still open.",
  input: z
    .object({
      mandateId: MandateId.optional(),
      limit: z.number().int().min(1).max(100).default(30),
    })
    .strict(),
  roles: ["chief_of_staff"],
  profiles: ["conversation"],
  kinds: ["chat", "follow_up"],
  run: ({ mandateId, limit }, { store }) => {
    const names = new Map(store.listAgents().map((agent) => [agent.id, agent.name]));
    return JSON.stringify(
      store.kontor.listReceipts({ mandateId, limit }).map((receipt) => ({
        id: receipt.id,
        at: receipt.at,
        who: names.get(receipt.agentId) ?? receipt.agentId,
        mandateId: receipt.mandateId,
        what: receipt.summary,
        level: receipt.level,
        outcome: receipt.outcome,
        undo: receipt.undo && !receipt.undo.doneAt ? receipt.undo.label : null,
      })),
    );
  },
});

export const createMandateTool = defineTool({
  name: "aihub_create_mandate",
  description:
    "Give a staff member a mandate: a standing job, how far they may go, the rules, when it runs, when they may ask the operator, and what it may cost a day. Use it whenever the operator hands over a job. Up to prepare, with no may rules, it starts at once; anything wider waits for the operator.",
  input: z
    .object({
      holder: z.string().trim().min(1).max(40).describe("Who holds it, by name from the roster."),
      purpose: z.string().trim().min(1).max(300).describe('What it is for, in one sentence, such as "Keep the studio inbox answered and filed."'),
      instructions: z.string().trim().max(4_000).default("").describe("Longer standing instructions for the holder."),
      level: Level.describe("watch: read and tell. prepare: draft, sort and file, with an undo. act: send and change things that reach others. Payments are unsupported."),
      rules: Rules.default([]),
      triggers: z.array(TriggerSchema).max(10).default([{ type: "on_request" }]).describe("When it runs: a schedule, an interval, when a source has something new, or on request."),
      hours: HoursSchema.nullable().default(null).describe("When the holder may ask the operator. Null for any time."),
      dailyCapUsd: Cap.default(null),
      space: z.string().trim().max(60).optional().describe("The space it belongs to, by name. Home when left out."),
      reason: Reason,
    })
    .strict(),
  roles: ["chief_of_staff"],
  profiles: ["conversation"],
  kinds: ["chat"],
  run: (input, context) => {
    const { reason, holder, space, ...rest } = input;
    return mandatesOf(context).byChief(context.caller, { action: "create", input: { ...rest, holderId: holderId(context, holder), spaceId: spaceId(context, space) } }, context.ledger, reason);
  },
});

export const changeMandateTool = defineTool({
  name: "aihub_change_mandate",
  description:
    "Change a mandate: its purpose, instructions, level, rules, triggers, asking hours, daily cap or holder. Give only what changes; rules replace the old ones whole. Narrowing takes effect at once; widening waits for the operator.",
  input: z
    .object({
      mandateId: MandateId,
      holder: z.string().trim().min(1).max(40).optional(),
      purpose: z.string().trim().min(1).max(300).optional(),
      instructions: z.string().trim().max(4_000).optional(),
      level: Level.optional(),
      rules: Rules.optional(),
      triggers: z.array(TriggerSchema).max(10).optional(),
      hours: HoursSchema.nullable().optional(),
      dailyCapUsd: Cap.optional(),
      reason: Reason,
    })
    .strict(),
  roles: ["chief_of_staff"],
  profiles: ["conversation"],
  kinds: ["chat"],
  run: (input, context) => {
    const { mandateId, reason, holder, ...patch } = input;
    mandateOf(context, mandateId);
    const changes = Object.fromEntries(Object.entries({ ...patch, ...(holder && { holderId: holderId(context, holder) }) }).filter(([, value]) => value !== undefined));
    if (!Object.keys(changes).length) throw new Error("Say what to change.");
    return mandatesOf(context).byChief(context.caller, { action: "change", mandateId, patch: changes as MandatePatchBody }, context.ledger, reason);
  },
});

const statusTool = (name: "aihub_pause_mandate" | "aihub_resume_mandate", status: "paused" | "active", description: string) =>
  defineTool({
    name,
    description,
    input: z.object({ mandateId: MandateId, reason: Reason }).strict(),
    roles: ["chief_of_staff"],
    profiles: ["conversation"],
    kinds: ["chat"],
    run: (input, context) => {
      mandateOf(context, input.mandateId);
      return mandatesOf(context).byChief(context.caller, { action: "status", mandateId: input.mandateId, status }, context.ledger, input.reason);
    },
  });

export const pauseMandateTool = statusTool("aihub_pause_mandate", "paused", "Pause a mandate: its holder does nothing more under it until it is resumed.");
export const resumeMandateTool = statusTool("aihub_resume_mandate", "active", "Resume a paused mandate.");

export const runMandateTool = defineTool({
  name: "aihub_run_mandate",
  description: "Have a mandate's holder do its work now, such as one that runs only on request.",
  input: z.object({ mandateId: MandateId }).strict(),
  roles: ["chief_of_staff"],
  profiles: ["conversation"],
  kinds: ["chat"],
  run: (input, context) => {
    mandateOf(context, input.mandateId);
    return mandatesOf(context).runNow(input.mandateId, "Vera");
  },
});

export const undoReceiptTool = defineTool({
  name: "aihub_undo_receipt",
  description: "Undo an action in the ledger that has an undo, when the operator asks you to.",
  input: z.object({ receiptId: z.string().trim().min(1).max(80).describe("The receipt's id, from aihub_list_receipts."), reason: Reason }).strict(),
  roles: ["chief_of_staff"],
  profiles: ["conversation"],
  kinds: ["chat"],
  run: async (input, context) => {
    const undone = await mandatesOf(context).undoReceipt(input.receiptId, "chief_of_staff");
    return `${undone.summary}.`;
  },
});

export const setSpaceTool = defineTool({
  name: "aihub_set_space",
  description:
    "Set up a space, such as a business apart from Home, or change one's name or daily cap. Lowering a cap takes effect at once; raising it waits for the operator.",
  input: z
    .object({
      name: z.string().trim().min(1).max(60).describe("The space, by name. A new name sets up a new space."),
      newName: z.string().trim().min(1).max(60).optional(),
      dailyCapUsd: z.number().min(0).max(10_000).nullable().optional().describe("Money every mandate in the space may spend together in a day, in US dollars. Null for none."),
      reason: Reason,
    })
    .strict(),
  roles: ["chief_of_staff"],
  profiles: ["conversation"],
  kinds: ["chat"],
  run: (input, context) => {
    const wanted = input.name.toLowerCase();
    const existing = context.store.kontor.listSpaces().find((space) => space.name.toLowerCase() === wanted);
    const patch = { ...(input.newName && { name: input.newName }), ...(input.dailyCapUsd !== undefined && { dailyCapUsd: input.dailyCapUsd }) };
    if (existing && !Object.keys(patch).length) throw new Error("Say what to change: a new name or a daily cap.");
    return mandatesOf(context).byChief(context.caller, { action: "space", spaceId: existing?.id ?? null, name: existing?.name ?? input.name, patch }, context.ledger, input.reason);
  },
});

export const MANDATE_TOOLS = [
  listMandatesTool,
  listReceiptsTool,
  createMandateTool,
  changeMandateTool,
  pauseMandateTool,
  resumeMandateTool,
  runMandateTool,
  undoReceiptTool,
  setSpaceTool,
];
