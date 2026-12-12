import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type {
  Ask,
  AskKind,
  AskOption,
  AskStatus,
  AuthorityLevel,
  Mandate,
  MandateStatus,
  Receipt,
  ReceiptOutcome,
  ReceiptUndo,
  Reversal,
  RunProfile,
  Space,
  Spending,
} from "@aihub/shared";
import { addDays, localDate, TIMEZONE, zonedInstant } from "@aihub/shared/time";

// Kontor's records (docs/v2/03-technical-plan.md › Data model): spaces, mandates, receipts, asks, and
// money spent per local day. The Store owns the database; these are its Kontor tables.

type Row = Record<string, SQLInputValue>;

/** The space every office starts with, and the one runs without a mandate count under. */
export const HOME_SPACE_ID = "home";

export type NewMandate = Omit<Mandate, "id" | "createdAt" | "updatedAt" | "spentTodayUsd">;
export type MandatePatch = Partial<Omit<Mandate, "id" | "createdAt" | "updatedAt" | "spentTodayUsd" | "createdBy" | "legacy">>;

export interface NewReceipt {
  agentId: string;
  mandateId: string | null;
  runId: string | null;
  operation: string;
  level: AuthorityLevel;
  reversal: Reversal;
  summary: string;
  costUsd?: number | null;
  outcome: ReceiptOutcome;
  undo?: ReceiptUndo | null;
  /** What the operation's inverse needs to run. Never leaves the daemon. */
  undoState?: unknown;
  /** The receipt an undo reversed. */
  undoes?: string | null;
}

/** A tool call held by an ask, run once the operator allows it. */
export interface HeldCall {
  tool: string;
  input: unknown;
  caller: { agentId: string; runId: string; profile: RunProfile; sourceData?: boolean };
}

export interface NewAsk {
  agentId: string;
  mandateId: string | null;
  runId: string | null;
  kind: AskKind;
  question: string;
  operation?: string | null;
  levelNeeded?: AuthorityLevel | null;
  urgent?: boolean;
  options: AskOption[];
  heldUntil?: string | null;
  call?: HeldCall | null;
}

export class KontorStore {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => Date,
  ) {}

  private timestamp(): string {
    return this.now().toISOString();
  }

  /** The operator's local day, "YYYY-MM-DD": spending and caps count from its midnight. */
  today(): string {
    return localDate(this.now(), TIMEZONE);
  }

  // Spaces ------------------------------------------------------------------

  listSpaces(): Space[] {
    return (this.db.prepare("SELECT * FROM spaces ORDER BY created_at, rowid").all() as Row[]).map(toSpace);
  }

  getSpace(id: string): Space | null {
    const row = this.db.prepare("SELECT * FROM spaces WHERE id = ?").get(id) as Row | undefined;
    return row ? toSpace(row) : null;
  }

  createSpace(input: { name: string; dailyCapUsd: number | null }): Space {
    const id = crypto.randomUUID();
    this.db.prepare("INSERT INTO spaces (id, name, daily_cap_usd, created_at) VALUES (?, ?, ?, ?)").run(id, input.name, input.dailyCapUsd, this.timestamp());
    return this.getSpace(id)!;
  }

  updateSpace(id: string, patch: { name?: string; dailyCapUsd?: number | null }): Space | null {
    const space = this.getSpace(id);
    if (!space) return null;
    this.db
      .prepare("UPDATE spaces SET name = ?, daily_cap_usd = ? WHERE id = ?")
      .run(patch.name ?? space.name, patch.dailyCapUsd === undefined ? space.dailyCapUsd : patch.dailyCapUsd, id);
    return this.getSpace(id);
  }

  // Mandates ----------------------------------------------------------------

  createMandate(input: NewMandate): Mandate {
    const id = crypto.randomUUID();
    const at = this.timestamp();
    this.db
      .prepare(
        `INSERT INTO mandates (id, space_id, holder_id, purpose, instructions, level, rules, reach, triggers, hours, daily_cap_usd, spend_cap,
           status, created_by, legacy_responsibility_id, legacy_routine_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.spaceId,
        input.holderId,
        input.purpose,
        input.instructions,
        input.level,
        JSON.stringify(input.rules),
        JSON.stringify(input.reach),
        JSON.stringify(input.triggers),
        input.hours ? JSON.stringify(input.hours) : null,
        input.dailyCapUsd,
        input.spendCap ? JSON.stringify(input.spendCap) : null,
        input.status,
        input.createdBy,
        input.legacy?.responsibilityId ?? null,
        input.legacy?.routineId ?? null,
        at,
        at,
      );
    return this.getMandate(id)!;
  }

  getMandate(id: string): Mandate | null {
    const row = this.db.prepare("SELECT * FROM mandates WHERE id = ?").get(id) as Row | undefined;
    return row ? this.toMandate(row) : null;
  }

  /** Every mandate but those ended, then the ended ones most recent first, up to a limit. */
  listMandates(endedLimit = 50): Mandate[] {
    const live = this.db.prepare("SELECT * FROM mandates WHERE status <> 'ended' ORDER BY created_at, rowid").all() as Row[];
    const ended = this.db.prepare("SELECT * FROM mandates WHERE status = 'ended' ORDER BY updated_at DESC LIMIT ?").all(endedLimit) as Row[];
    return [...live, ...ended].map((row) => this.toMandate(row));
  }

  mandatesIn(status: MandateStatus): Mandate[] {
    return (this.db.prepare("SELECT * FROM mandates WHERE status = ? ORDER BY created_at, rowid").all(status) as Row[]).map((row) => this.toMandate(row));
  }

  /** The mandate a 1.0 responsibility became, if it became one. */
  mandateForResponsibility(responsibilityId: string): Mandate | null {
    const row = this.db.prepare("SELECT * FROM mandates WHERE legacy_responsibility_id = ?").get(responsibilityId) as Row | undefined;
    return row ? this.toMandate(row) : null;
  }

  updateMandate(id: string, patch: MandatePatch): Mandate | null {
    const current = this.getMandate(id);
    if (!current) return null;
    const next = { ...current, ...patch };
    this.db
      .prepare(
        `UPDATE mandates SET space_id = ?, holder_id = ?, purpose = ?, instructions = ?, level = ?, rules = ?, reach = ?, triggers = ?,
           hours = ?, daily_cap_usd = ?, spend_cap = ?, status = ?, updated_at = ? WHERE id = ?`,
      )
      .run(
        next.spaceId,
        next.holderId,
        next.purpose,
        next.instructions,
        next.level,
        JSON.stringify(next.rules),
        JSON.stringify(next.reach),
        JSON.stringify(next.triggers),
        next.hours ? JSON.stringify(next.hours) : null,
        next.dailyCapUsd,
        next.spendCap ? JSON.stringify(next.spendCap) : null,
        next.status,
        this.timestamp(),
        id,
      );
    return this.getMandate(id);
  }

  private toMandate(row: Row): Mandate {
    const responsibilityId = (row.legacy_responsibility_id as string | null) ?? null;
    const routineId = (row.legacy_routine_id as string | null) ?? null;
    return {
      id: String(row.id),
      spaceId: String(row.space_id),
      holderId: String(row.holder_id),
      purpose: String(row.purpose),
      instructions: String(row.instructions),
      level: row.level as AuthorityLevel,
      rules: JSON.parse(String(row.rules)),
      reach: JSON.parse(String(row.reach)),
      triggers: JSON.parse(String(row.triggers)),
      hours: row.hours ? JSON.parse(String(row.hours)) : null,
      dailyCapUsd: row.daily_cap_usd === null ? null : Number(row.daily_cap_usd),
      spendCap: row.spend_cap ? JSON.parse(String(row.spend_cap)) : null,
      status: row.status as MandateStatus,
      createdBy: row.created_by as Mandate["createdBy"],
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      spentTodayUsd: this.spentToday({ mandateId: String(row.id) }),
      legacy: responsibilityId || routineId ? { responsibilityId, routineId } : null,
    };
  }

  // Receipts ----------------------------------------------------------------

  addReceipt(input: NewReceipt): Receipt {
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO receipts (id, at, agent_id, mandate_id, run_id, operation, level, reversal, summary, cost_usd, outcome, undo, undo_state, undoes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        this.timestamp(),
        input.agentId,
        input.mandateId,
        input.runId,
        input.operation,
        input.level,
        input.reversal,
        input.summary,
        input.costUsd ?? null,
        input.outcome,
        input.undo ? JSON.stringify(input.undo) : null,
        input.undoState === undefined ? null : JSON.stringify(input.undoState),
        input.undoes ?? null,
      );
    return this.getReceipt(id)!;
  }

  getReceipt(id: string): Receipt | null {
    const row = this.db.prepare("SELECT * FROM receipts WHERE id = ?").get(id) as Row | undefined;
    return row ? toReceipt(row) : null;
  }

  /** What a receipt's inverse needs, as recorded when it ran. */
  undoStateOf(id: string): unknown {
    const row = this.db.prepare("SELECT undo_state FROM receipts WHERE id = ?").get(id) as Row | undefined;
    return row?.undo_state ? JSON.parse(String(row.undo_state)) : null;
  }

  /** Marks a receipt's undo used, if it wasn't. Returns null when it had been. */
  markUndone(id: string, ok: boolean): Receipt | null {
    const receipt = this.getReceipt(id);
    if (!receipt?.undo || receipt.undo.doneAt) return null;
    const undo: ReceiptUndo = { ...receipt.undo, doneAt: this.timestamp(), ok };
    this.db.prepare("UPDATE receipts SET undo = ? WHERE id = ?").run(JSON.stringify(undo), id);
    return this.getReceipt(id);
  }

  /** Newest first. `before` is a receipt id, or a time, to page back from. */
  listReceipts(filter: { mandateId?: string; before?: string; limit?: number } = {}): Receipt[] {
    const limit = Math.max(1, Math.min(filter.limit ?? 200, 500));
    let beforeRow: number | null = null;
    let beforeAt: string | null = null;
    if (filter.before) {
      const row = this.db.prepare("SELECT rowid FROM receipts WHERE id = ?").get(filter.before) as Row | undefined;
      if (row) beforeRow = Number(row.rowid);
      else beforeAt = filter.before;
    }
    const rows = this.db
      .prepare(
        `SELECT * FROM receipts
         WHERE (? IS NULL OR mandate_id = ?) AND (? IS NULL OR rowid < ?) AND (? IS NULL OR at < ?)
         ORDER BY rowid DESC LIMIT ?`,
      )
      .all(filter.mandateId ?? null, filter.mandateId ?? null, beforeRow, beforeRow, beforeAt, beforeAt, limit) as Row[];
    return rows.map(toReceipt);
  }

  // Asks --------------------------------------------------------------------

  addAsk(input: NewAsk): Ask {
    const id = crypto.randomUUID();
    const held = input.heldUntil ?? null;
    this.db
      .prepare(
        `INSERT INTO asks (id, at, agent_id, mandate_id, run_id, kind, question, operation, level_needed, urgent, options, status, held_until, call)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        this.timestamp(),
        input.agentId,
        input.mandateId,
        input.runId,
        input.kind,
        input.question,
        input.operation ?? null,
        input.levelNeeded ?? null,
        input.urgent ? 1 : 0,
        JSON.stringify(input.options),
        held ? "held" : "waiting",
        held,
        input.call ? JSON.stringify(input.call) : null,
      );
    return this.getAsk(id)!;
  }

  getAsk(id: string): Ask | null {
    const row = this.db.prepare("SELECT * FROM asks WHERE id = ?").get(id) as Row | undefined;
    return row ? toAsk(row) : null;
  }

  /** The tool call an ask holds, if it holds one. */
  callOf(id: string): HeldCall | null {
    const row = this.db.prepare("SELECT call FROM asks WHERE id = ?").get(id) as Row | undefined;
    return row?.call ? JSON.parse(String(row.call)) : null;
  }

  /** Asks the operator hasn't answered: waiting ones, then held ones. */
  openAsks(): Ask[] {
    const rows = this.db.prepare("SELECT * FROM asks WHERE status IN ('waiting', 'held') ORDER BY status DESC, at, rowid").all() as Row[];
    return rows.map(toAsk);
  }

  /** An open ask like this one, so the same question isn't asked twice. */
  findOpenAsk(match: { kind: AskKind; mandateId: string | null; agentId?: string; operation?: string | null; since?: string }): Ask | null {
    const row = this.db
      .prepare(
        `SELECT * FROM asks WHERE status IN ('waiting', 'held') AND kind = ? AND mandate_id IS ? AND (? IS NULL OR agent_id = ?)
           AND (? IS NULL OR operation = ?) AND (? IS NULL OR at >= ?) ORDER BY at DESC LIMIT 1`,
      )
      .get(
        match.kind,
        match.mandateId,
        match.agentId ?? null,
        match.agentId ?? null,
        match.operation ?? null,
        match.operation ?? null,
        match.since ?? null,
        match.since ?? null,
      ) as Row | undefined;
    return row ? toAsk(row) : null;
  }

  /** Records the operator's answer, if the ask was still open. Returns null when it wasn't. */
  answerAsk(id: string, answer: { optionId: string; text: string | null }): Ask | null {
    const { changes } = this.db
      .prepare("UPDATE asks SET status = 'answered', answer = ? WHERE id = ? AND status IN ('waiting', 'held')")
      .run(JSON.stringify({ ...answer, at: this.timestamp() }), id);
    return changes ? this.getAsk(id) : null;
  }

  /** Held asks whose asking hours have come: they wait for the operator from now on. */
  releaseHeldAsks(): Ask[] {
    const rows = this.db.prepare("SELECT id FROM asks WHERE status = 'held' AND held_until <= ?").all(this.timestamp()) as Row[];
    const update = this.db.prepare("UPDATE asks SET status = 'waiting' WHERE id = ? AND status = 'held'");
    return rows.flatMap((row) => (update.run(String(row.id)).changes ? [this.getAsk(String(row.id))!] : []));
  }

  // Spending ----------------------------------------------------------------

  /** Adds money spent today, under the space and the mandate (none for a run without one). */
  addSpend(spaceId: string, mandateId: string | null, usd: number, day = this.today()) {
    if (!(usd > 0)) return;
    this.db
      .prepare(
        `INSERT INTO spending (day, space_id, mandate_id, usd) VALUES (?, ?, ?, ?)
         ON CONFLICT (day, space_id, mandate_id) DO UPDATE SET usd = usd + excluded.usd`,
      )
      .run(day, spaceId, mandateId ?? "", usd);
  }

  /** Spent on the day, by one mandate, one space, or the whole office. */
  spentToday(filter: { mandateId?: string; spaceId?: string } = {}, day = this.today()): number {
    const row = this.db
      .prepare("SELECT COALESCE(SUM(usd), 0) AS usd FROM spending WHERE day = ? AND (? IS NULL OR mandate_id = ?) AND (? IS NULL OR space_id = ?)")
      .get(day, filter.mandateId ?? null, filter.mandateId ?? null, filter.spaceId ?? null, filter.spaceId ?? null) as Row;
    return Number(row.usd);
  }

  /** A local pilot report with no names, prompts or message bodies. Count actual events, including
   * undo on its own day. Use the spending table so a run with several receipts counts only once. */
  week(): import("@aihub/shared").OfficeWeek {
    const today = this.today();
    const days = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(today, i - 6);
      return { day, saved: 0, reversed: 0, failed: 0, estimatedUsd: this.spentToday({}, day) };
    });
    const start = zonedInstant(days[0]!.day, "00:00", TIMEZONE);
    const rows = this.db.prepare("SELECT at, operation, outcome FROM receipts WHERE at >= ? AND (operation = 'kontor:local_draft' OR outcome = 'failed')");
    for (const row of rows.iterate(start.toISOString())) {
      const date = localDate(new Date(String(row.at)), TIMEZONE);
      const day = days.find(d => d.day === date);
      if (!day) continue;
      if (row.outcome === "failed") day.failed++;
      if (row.outcome === "done") day.saved++;
      if (row.outcome === "undone") day.reversed++;
    }
    return { days };
  }

  spending(plans: Spending["plans"] = []): Spending {
    const spaces = this.listSpaces();
    const capped = spaces.every((space) => space.dailyCapUsd !== null);
    return {
      day: this.today(),
      todayUsd: this.spentToday(),
      dailyCapUsd: capped && spaces.length ? spaces.reduce((sum, space) => sum + space.dailyCapUsd!, 0) : null,
      plans,
    };
  }

  // Triggers ----------------------------------------------------------------

  getMandateCursor(mandateId: string, connectionId: string): unknown {
    const row = this.db.prepare("SELECT position FROM mandate_cursors WHERE mandate_id = ? AND connection_id = ?").get(mandateId, connectionId) as Row | undefined;
    return row ? JSON.parse(String(row.position)) : null;
  }

  setMandateCursor(mandateId: string, connectionId: string, position: unknown) {
    this.db
      .prepare(
        `INSERT INTO mandate_cursors (mandate_id, connection_id, position, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (mandate_id, connection_id) DO UPDATE SET position = excluded.position, updated_at = excluded.updated_at`,
      )
      .run(mandateId, connectionId, JSON.stringify(position ?? null), this.timestamp());
  }

  /** Claims one firing of a trigger, such as today's 07:00. False when it was already claimed. */
  claimFire(id: string, mandateId: string): boolean {
    return this.db.prepare("INSERT INTO mandate_fires (id, mandate_id, at) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING").run(id, mandateId, this.timestamp()).changes > 0;
  }

  setFireRun(id: string, runId: string) {
    this.db.prepare("UPDATE mandate_fires SET run_id = ? WHERE id = ?").run(runId, id);
  }
}

function toSpace(row: Row): Space {
  return {
    id: String(row.id),
    name: String(row.name),
    dailyCapUsd: row.daily_cap_usd === null ? null : Number(row.daily_cap_usd),
    createdAt: String(row.created_at),
  };
}

function toReceipt(row: Row): Receipt {
  return {
    id: String(row.id),
    at: String(row.at),
    agentId: String(row.agent_id),
    mandateId: (row.mandate_id as string | null) ?? null,
    runId: (row.run_id as string | null) ?? null,
    operation: String(row.operation),
    level: row.level as AuthorityLevel,
    reversal: row.reversal as Reversal,
    summary: String(row.summary),
    costUsd: row.cost_usd === null ? null : Number(row.cost_usd),
    outcome: row.outcome as ReceiptOutcome,
    undo: row.undo ? JSON.parse(String(row.undo)) : null,
  };
}

function toAsk(row: Row): Ask {
  const call: HeldCall | null = row.call ? JSON.parse(String(row.call)) : null;
  return {
    id: String(row.id),
    at: String(row.at),
    agentId: String(row.agent_id),
    mandateId: (row.mandate_id as string | null) ?? null,
    runId: (row.run_id as string | null) ?? null,
    kind: row.kind as AskKind,
    question: String(row.question),
    ...(call && (row.kind === "outside_mandate" || call.tool === "@chief") && { preview: JSON.stringify(call.input, null, 2) }),
    operation: (row.operation as string | null) ?? null,
    levelNeeded: (row.level_needed as AuthorityLevel | null) ?? null,
    urgent: Number(row.urgent) === 1,
    options: JSON.parse(String(row.options)),
    status: row.status as AskStatus,
    heldUntil: (row.held_until as string | null) ?? null,
    answer: row.answer ? JSON.parse(String(row.answer)) : null,
  };
}
