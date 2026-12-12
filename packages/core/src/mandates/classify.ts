import { levelAtLeast, type AuthorityLevel, type Mandate, type MandateRule, type OperationClass, type OperationKey, type Reversal } from "@aihub/shared";
import type { ServiceTool } from "../store/store.ts";
import { labelOf } from "../services/catalog.ts";

// What the gateway knows about each operation before it runs it (docs/v2/03-technical-plan.md ›
// Authority and undo): the lowest level that may run it, and how it can be reversed.
//
// Built-in tools are AiHub's own. Their levels follow what they do to the operator's world, not to
// the office's records: reading and telling the operator is watch, and so is keeping one's own notes
// and saving a dashboard for the operator, since a staff member who only watches still remembers and
// still shows what it found; both have an undo. Setting work or staff in motion inside the
// office is prepare. No built-in tool reaches other people by itself; aihub_use_service does that on
// a service, so it is classified by the operation it calls.

/** A built-in tool's class, or "service" for one classified by the service operation it calls. */
export interface BuiltInClass {
  level: AuthorityLevel;
  reversal: Reversal;
  /** One line for the receipt, from the call's arguments: "Wrote the note "Anna"". */
  summary?: (input: Record<string, unknown>) => string;
  /** What the call would do, for an ask: "write the note "Anna"". */
  action?: (input: Record<string, unknown>) => string;
}

const read: BuiltInClass = { level: "watch", reversal: "none" };
const tell: BuiltInClass = { level: "watch", reversal: "none" };
const startsWork: BuiltInClass = { level: "prepare", reversal: "compensate" };

const quoted = (value: unknown) => `"${String(value ?? "").slice(0, 80)}"`;
const named = (value: unknown) => String(value ?? "someone").slice(0, 40);

/** Every built-in tool the gateway offers. A test fails when a tool in tools.ts is missing here. */
export const BUILT_IN_CLASSES: Record<string, BuiltInClass | "service"> = {
  aihub_get_roster: read,
  aihub_list_activity: read,
  aihub_list_models: read,
  aihub_list_notes: read,
  aihub_read_note: read,
  aihub_read_source: read,
  aihub_list_services: read,
  aihub_look_into_service: read,
  aihub_view_guide: read,
  aihub_test_reader: read,
  aihub_list_mandates: read,
  aihub_list_receipts: read,

  // Telling the operator, or putting a card in front of them: nothing changes until they decide.
  aihub_submit_report: { ...tell, summary: () => "Filed a report for the briefing" },
  aihub_show_view: { ...tell, summary: (input) => `Showed the view ${quoted(input.title)}` },
  aihub_propose_policy: { ...tell, summary: () => "Proposed a new office policy" },
  aihub_propose_staff_change: { ...tell, summary: (input) => `Proposed a change to ${named(input.supervisor)}` },
  aihub_propose_service: { ...tell, summary: (input) => `Proposed adding ${named(input.name ?? input.app)}` },
  aihub_ask_colleague: { ...tell, summary: (input) => `Asked ${named(input.colleague)} a question` },
  aihub_pass: tell,
  aihub_next_round: tell,
  aihub_conclude_meeting: { ...tell, summary: () => "Concluded the meeting" },

  // Notes are the staff member's own memory; a write can be put back as it was.
  aihub_write_note: { level: "watch", reversal: "undo", summary: (input) => `Wrote the note ${quoted(input.title)}`, action: (input) => `write the note ${quoted(input.title)}` },

  // Work and staff set in motion inside the office.
  aihub_propose_supervisor: { ...startsWork, summary: (input) => `Proposed hiring ${named((input.profile as { name?: unknown } | undefined)?.name)}` },
  aihub_propose_team: { ...startsWork, summary: () => "Proposed a team" },
  aihub_assign_task: { ...startsWork, summary: (input) => `Assigned ${quoted(input.title)} to ${named(input.colleague)}` },
  aihub_recruit_worker: { ...startsWork, summary: (input) => `Recruited ${named(input.name)} for ${quoted(input.taskTitle)}`, action: (input) => `recruit ${named(input.name)} for ${quoted(input.taskTitle)}` },
  aihub_review_work: { ...startsWork, summary: (input) => `${input.verdict === "accept" ? "Accepted" : "Sent back"} ${named(input.worker)}'s work` },
  aihub_commission_reader: { ...startsWork, summary: (input) => `Commissioned the ${named(input.name)} reader` },
  aihub_submit_reader: { ...startsWork, summary: () => "Handed in a reader" },
  aihub_call_meeting: { ...startsWork, summary: () => "Called a meeting" },
  aihub_run_mandate: { ...startsWork, summary: () => "Started a mandate's run" },
  aihub_change_staff: { level: "prepare", reversal: "undo", summary: (input) => `Changed ${Array.isArray(input.staff) ? input.staff.join(", ") : "staff"}: ${String(input.change)}` },
  aihub_save_dashboard: { level: "watch", reversal: "undo", summary: (input) => `Saved the dashboard ${quoted(input.title)}` },
  aihub_create_mandate: { level: "prepare", reversal: "undo", summary: (input) => `Created a mandate: ${quoted(input.purpose)}` },
  aihub_change_mandate: { level: "prepare", reversal: "undo", summary: () => "Changed a mandate" },
  aihub_pause_mandate: { level: "prepare", reversal: "undo", summary: () => "Paused a mandate" },
  aihub_resume_mandate: { level: "prepare", reversal: "undo", summary: () => "Resumed a mandate" },
  aihub_set_space: { level: "prepare", reversal: "undo", summary: (input) => `Set up the space ${quoted(input.name)}` },
  aihub_undo_receipt: { level: "prepare", reversal: "final", summary: () => "Undid an action in the ledger" },

  // A call on a service: classified by the operation's own label.
  aihub_use_service: "service",
};

export function builtInKey(tool: string): OperationKey {
  return `aihub:${tool}`;
}

export function serviceKey(serviceId: string, operation: string): OperationKey {
  return `service:${serviceId}:${operation}`;
}

/** A built-in tool's class. Throws for one missing from the table, so nothing runs unclassified. */
export function classifyBuiltIn(tool: string): OperationClass & { summary?: BuiltInClass["summary"] } {
  const entry = BUILT_IN_CLASSES[tool];
  if (!entry || entry === "service") throw new Error(`${tool} has no class`);
  return { operation: builtInKey(tool), level: entry.level, reversal: entry.reversal, summary: entry.summary };
}

/**
 * A service operation's class, by the service's label: a read is watch with nothing to reverse; a
 * change is prepare when an inverse is registered for it, else act and final; an unlabeled or unknown
 * operation counts as act and final.
 */
export function classifyServiceOperation(serviceId: string, operation: string, tool: ServiceTool | null, hasInverse: boolean): OperationClass {
  const key = serviceKey(serviceId, operation);
  // Explicit financial operations are unsupported even when the vendor labels them as ordinary writes.
  const words = operation.replace(/([a-z])([A-Z])/g, "$1_$2");
  if (/(^|[^a-z])(pay|payment|payments|charge|purchase|checkout|transfer|refund|withdraw|payout)([^a-z]|$)/i.test(words)) {
    return { operation: key, level: "spend", reversal: "final" };
  }
  const label = tool ? labelOf(tool) : "unlabeled";
  if (label === "reads") return { operation: key, level: "watch", reversal: "none" };
  if (label === "changes" && hasInverse) return { operation: key, level: "prepare", reversal: "undo" };
  return { operation: key, level: "act", reversal: "final" };
}

/** Whether a rule's pattern names the operation. A pattern may end in `*`. */
export function matches(pattern: OperationKey, operation: OperationKey): boolean {
  return pattern.endsWith("*") ? operation.startsWith(pattern.slice(0, -1)) : pattern === operation;
}

export type Decision =
  | { allowed: true; level: AuthorityLevel; rule: MandateRule | null }
  | { allowed: false; reason: "never"; rule: MandateRule }
  | { allowed: false; reason: "level"; needed: AuthorityLevel };

/**
 * Whether a mandate allows an operation. A "never" rule refuses it at any level. Otherwise the
 * mandate's level allows everything at or below it, and a "may" rule lifts the operations it names
 * up to its `upTo`.
 */
export function authorize(mandate: Pick<Mandate, "level" | "rules">, operation: OperationClass): Decision {
  const named = (rule: MandateRule) => rule.operations.some((pattern) => matches(pattern, operation.operation));
  const never = mandate.rules.find((rule) => rule.effect === "never" && named(rule));
  if (never) return { allowed: false, reason: "never", rule: never };
  if (levelAtLeast(mandate.level, operation.level)) return { allowed: true, level: operation.level, rule: null };
  const may = mandate.rules.find((rule) => rule.effect === "may" && rule.upTo !== null && levelAtLeast(rule.upTo, operation.level) && named(rule));
  if (may) return { allowed: true, level: operation.level, rule: may };
  return { allowed: false, reason: "level", needed: operation.level };
}
