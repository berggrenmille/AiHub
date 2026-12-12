// Kontor (2.0) records: spaces, mandates, levels, rules, receipts, asks and money.
// Terms are defined in docs/v2/01-vision.md and docs/v2/03-technical-plan.md. This file is the
// contract every 2.0 work stream builds against: change it on the v2 branch, not in a stream.

/**
 * How far an agent may go under a mandate (docs/v2/01-vision.md › Four levels of authority).
 * watch: read and tell. prepare: draft, sort and file inside the operator's accounts, with an undo.
 * act: send and change things that reach other people. spend: pay, up to a cap.
 */
export type AuthorityLevel = "watch" | "prepare" | "act" | "spend";

/** Lowest first. A mandate at a level may run every operation at that level or below. */
export const AUTHORITY_LEVELS: readonly AuthorityLevel[] = ["watch", "prepare", "act", "spend"];

/** Spend remains readable in historical records. No connector currently verifies payment terms. */
export const ACTIVE_LEVELS: readonly AuthorityLevel[] = ["watch", "prepare", "act"];

export function levelAtLeast(level: AuthorityLevel, needed: AuthorityLevel): boolean {
  return AUTHORITY_LEVELS.indexOf(level) >= AUTHORITY_LEVELS.indexOf(needed);
}

/**
 * How an operation can be reversed (docs/v2/03-technical-plan.md › Authority and undo).
 * none: a read, nothing to reverse. undo: an exact inverse exists. compensate: a follow-up can
 * soften it. final: nothing brings it back.
 */
export type Reversal = "none" | "undo" | "compensate" | "final";

/**
 * Names one operation the gateway offers. Built-in tools are `aihub:<tool>`, such as
 * `aihub:aihub_write_note`; an operation on a service is `service:<serviceId>:<operation>`.
 * A pattern may end in `*`, such as `service:svc_mail:*`.
 */
export type OperationKey = string;

/** What the gateway knows about an operation before it runs it. */
export interface OperationClass {
  operation: OperationKey;
  /** The lowest level that may run it. A service operation with no label counts as act. */
  level: AuthorityLevel;
  reversal: Reversal;
}

/** A boundary for data and limits: Home, a business, projects. */
export interface Space {
  id: string;
  name: string;
  /** Money every mandate in the space may spend together in a day, in US dollars. Null: no cap. */
  dailyCapUsd: number | null;
  createdAt: string;
}

/**
 * "May …" lifts the operations it names above the mandate's level, up to `upTo`.
 * "Never …" forbids them at any level. The gateway enforces `operations`; `text` is what the
 * operator wrote or approved and is shown to the holder, so conditions in it ("to existing
 * customers") bind the agent by instruction, not by code.
 */
export interface MandateRule {
  id: string;
  effect: "may" | "never";
  text: string;
  operations: OperationKey[];
  /** For a "may" rule: the level the named operations may reach. */
  upTo: AuthorityLevel | null;
}

export type MandateTrigger =
  /** At a local time, on weekdays or every day. */
  | { type: "schedule"; days: "weekdays" | "daily" | "mondays"; time: string }
  /** Every so many minutes. */
  | { type: "interval"; minutes: number }
  /** When a collector finds something new on a connection. Finding nothing costs nothing. */
  | { type: "source"; connectionId: string }
  /** Only when the operator, Vera or a colleague asks. */
  | { type: "on_request" };

/** When the holder may ask the operator. Outside these hours an ask waits unless it is urgent. */
export interface MandateHours {
  timezone: string;
  /** 0 is Sunday. */
  days: number[];
  /** Local "HH:MM". */
  start: string;
  end: string;
}

/** Something the mandate's holder may reach, mapped onto 1.0's grants. */
export type MandateReach =
  | { kind: "connection"; connectionId: string; label: string }
  | { kind: "service"; serviceId: string; label: string; operations: string[] }
  | { kind: "project"; projectId: string; label: string; access: "read" | "edit" | "run" }
  | { kind: "web"; label: string; mode: "cached" | "indexed" | "live"; sites: string[] }
  | { kind: "notes"; label: string };

export type MandateStatus = "active" | "paused" | "ended";

/** A standing job handed to one agent (docs/v2/01-vision.md › Mandates). */
export interface Mandate {
  id: string;
  spaceId: string;
  /** The agent who holds it. */
  holderId: string;
  /** What it is for, in one sentence: "Keep the studio inbox answered and filed." */
  purpose: string;
  /** Longer standing instructions for the holder. */
  instructions: string;
  level: AuthorityLevel;
  rules: MandateRule[];
  reach: MandateReach[];
  triggers: MandateTrigger[];
  /** Null: the holder may ask at any hour. */
  hours: MandateHours | null;
  /** Money the mandate may spend in a day, in US dollars. Null: only the space's cap applies. */
  dailyCapUsd: number | null;
  /** For a spend mandate: the most one payment may be, in the currency named. */
  spendCap: { amount: number; currency: string } | null;
  status: MandateStatus;
  createdBy: "operator" | "chief_of_staff" | "migration";
  createdAt: string;
  updatedAt: string;
  /** Spent today, in US dollars, by the space's local day. */
  spentTodayUsd: number;
  /** The 1.0 records it was migrated from, if any. */
  legacy: { responsibilityId: string | null; routineId: string | null } | null;
}

/** What the ledger says about an action. */
export type ReceiptOutcome = "done" | "failed" | "refused" | "asked" | "undone";

/** One action, in the ledger (docs/v2/01-vision.md › A receipt for everything). */
export interface Receipt {
  id: string;
  at: string;
  agentId: string;
  mandateId: string | null;
  runId: string | null;
  operation: OperationKey;
  /** The level the action ran at. */
  level: AuthorityLevel;
  reversal: Reversal;
  /** One line a person reads: "Archived 14 newsletters". */
  summary: string;
  /** The model cost of the run share that produced it, in US dollars, when known. */
  costUsd: number | null;
  outcome: ReceiptOutcome;
  /** Present when the action can be undone or compensated. */
  undo: ReceiptUndo | null;
}

export interface ReceiptUndo {
  kind: "undo" | "compensate";
  /** What pressing it does: "Unarchive the 14 messages". */
  label: string;
  /** Set once it was used. */
  doneAt: string | null;
  /** Null until it is used; then whether it worked. */
  ok: boolean | null;
}

export type AskKind =
  /** The operation is above the mandate's level, or no mandate covers it. */
  | "outside_mandate"
  /** The mandate or space reached its daily cap. */
  | "cap_reached"
  /** The holder needs an answer to go on. */
  | "question"
  /** Vera suggests widening a mandate from its track record. */
  | "widen"
  /** Vera suggests narrowing a mandate after undos. */
  | "narrow";

export interface AskOption {
  id: string;
  /** Button text, such as "Send it" or "Raise to $2 today". */
  label: string;
  effect: "allow_once" | "allow_always" | "decline" | "raise_cap" | "change_mandate" | "reply";
}

export type AskStatus = "waiting" | "held" | "answered" | "expired";

/** Something outside a mandate, waiting for the operator (replaces 1.0's approval cards for it). */
export interface Ask {
  id: string;
  at: string;
  agentId: string;
  mandateId: string | null;
  runId: string | null;
  kind: AskKind;
  /** The question, as the operator reads it. */
  question: string;
  /** Exact arguments for the pending action, visible only in the local office. */
  preview?: string;
  /** For outside_mandate: what would run, and the level it needs. */
  operation: OperationKey | null;
  levelNeeded: AuthorityLevel | null;
  urgent: boolean;
  options: AskOption[];
  /** held: outside the holder's asking hours; it shows from `heldUntil`. */
  status: AskStatus;
  heldUntil: string | null;
  answer: { optionId: string; text: string | null; at: string } | null;
}

/** `POST /api/asks/:id/answer`. */
export interface AnswerAskRequest {
  optionId: string;
  text?: string;
}

/** A model's price per million tokens, in US dollars. */
export interface ModelPrice {
  provider: string;
  model: string;
  inputPerMTok: number;
  cachedInputPerMTok: number;
  outputPerMTok: number;
}

/** Money spent, for the top bar and the ledger. */
export interface OfficeWeek {
  days: Array<{ day: string; saved: number; reversed: number; failed: number; estimatedUsd: number }>;
}

export interface Spending {
  /** The operator's local day, "YYYY-MM-DD". */
  day: string;
  todayUsd: number;
  /** The sum of the spaces' caps, or null when any space has none. */
  dailyCapUsd: number | null;
  /** Runs on a subscription: the share of the plan's window used, by provider, 0–100. */
  plans: Array<{ provider: string; usedPercent: number }>;
}

/** Turns a run's tokens into money. Null when the model has no known price (a subscription, a local model). */
export function costOf(
  usage: { inputTokens: number; cachedInputTokens: number; outputTokens: number },
  price: ModelPrice | null | undefined,
): number | null {
  if (!price) return null;
  const fresh = Math.max(0, usage.inputTokens - usage.cachedInputTokens);
  return (
    (fresh * price.inputPerMTok + usage.cachedInputTokens * price.cachedInputPerMTok + usage.outputTokens * price.outputPerMTok) /
    1_000_000
  );
}

/** `POST /api/mandates` and `PATCH /api/mandates/:id`. */
export type MandateInput = Pick<Mandate, "spaceId" | "holderId" | "purpose" | "instructions" | "level"> &
  Partial<Pick<Mandate, "rules" | "reach" | "triggers" | "hours" | "dailyCapUsd" | "spendCap" | "status">>;

/** What `GET /api/providers` says about a model provider the API runtime runs. A key is only ever said to be there. */
export interface ApiProviderStatus {
  id: string;
  name: string;
  kind: "cloud" | "local";
  /** Set up: a key saved, or a local server turned on. */
  configured: boolean;
  hasKey: boolean;
  needsKey: boolean;
  /** The address the operator gave, or null for the provider's own. */
  baseUrl: string | null;
  defaultBaseUrl: string;
  keyHint: string;
}

/** `GET /api/providers`. */
export interface ProvidersResponse {
  providers: ApiProviderStatus[];
}

/** `PUT /api/providers/:provider`. A null address goes back to the provider's own. */
export interface SetProviderRequest {
  apiKey?: string;
  baseUrl?: string | null;
}

/** `POST /api/providers/:provider/test`: one small call to the provider. */
export interface ProviderTestResult {
  ok: boolean;
  detail: string;
}
