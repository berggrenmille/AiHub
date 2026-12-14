import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import {
  ACTIVE_RUN_STATES,
  type ActivityEntry,
  type Assignment,
  type Briefing,
  type AssignmentKind,
  type AssignmentStatus,
  type ActivityKind,
  type Agent,
  type AgentRole,
  type ChatMessage,
  type Conversation,
  type ConversationKind,
  type Item,
  type LocalDraft,
  type Meeting,
  type MeetingCaller,
  type MeetingOutcome,
  type MeetingOutcomeStatus,
  type MeetingState,
  type MeetingTask,
  type ItemState,
  type MessageKind,
  type Project,
  type ProjectAccess,
  type ProjectWork,
  type Proposal,
  type ChiefLook,
  type RecruitProposal,
  type TeamProposal,
  type Responsibility,
  type Routine,
  type PolicyVersion,
  type RoutineKind,
  type RoutineTrigger,
  type Run,
  type RunKind,
  type RunProfile,
  type RunState,
  type SourceConnection,
  type OfficeChange,
  type OfficeChangeDetail,
  type OfficeChangeStatus,
  type OfficeChangeTarget,
  type StaffChange,
  type StaffChangeDetail,
  type WebGrant,
  type ServiceSource,
  type ServiceGrant,
  type ServiceStatus,
  type UnsafeGrant,
  type SourceKind,
  type StaffProfile,
  type StaffReader,
  type View,
  type StaffReaderStatus,
  type Urgency,
  type Usage,
} from "@aihub/shared";
import { costOf, priceOf } from "@aihub/shared";
import { createHash } from "node:crypto";
import { HOME_SPACE_ID, KontorStore } from "./kontor.ts";
import { MIGRATIONS } from "./migrations.ts";

/** A reader as the daemon stores it: with its sample files and the fingerprints that pin it. */
export interface StaffReaderRecord extends StaffReader {
  samples: Array<{ name: string; text: string }>;
  codeHash: string | null;
  /** The fingerprint of the code the operator approved. Only that code runs. */
  approvedHash: string | null;
}

/** An agent as the daemon stores it. The UI sees Agent, without the charter. */
export interface AgentRecord extends StaffProfile {
  id: string;
  role: AgentRole;
  managerId: string | null;
  profile: RunProfile;
  charter: string;
  avatar: string;
  status: "active" | "archived";
  hiredAt: string;
  /** The model it runs on. Null follows the office default. */
  model: string | null;
  /** Its reasoning level. Null follows the model's default. */
  effort: string | null;
  trustedDeveloper: boolean;
}

export type NewAgent = Omit<AgentRecord, "status" | "hiredAt" | "avatar" | "title" | "description" | "workingStyle" | "model" | "effort" | "trustedDeveloper"> &
  Partial<Pick<AgentRecord, "avatar" | "title" | "description" | "workingStyle" | "model" | "effort">>;

export interface ConversationRecord extends Conversation {
  /** The runtime context that caches this conversation. Disposable: it can be rebuilt from messages. */
  contextId: string | null;
  /** Fingerprint of the instructions and tools the context was started with. */
  contextFingerprint: string | null;
  /** The thread has taken in source data, so every later turn in it counts as source data. */
  sourceData: boolean;
  /** The last message the thread has taken in. Briefings and notices after it are news to it. */
  seenMessageId: number;
}

type Row = Record<string, SQLInputValue>;

/** Where a service is, as AiHub keeps it. Sign-ins to MCP servers are sealed apart, in credentials; an app's stays with ChatGPT. */
export type ServiceConfig =
  /** A ChatGPT app. `linkId` names one of its linked accounts; null for an app with one account, or not connected yet. */
  | { kind: "app"; appId: string; appName: string; linkId: string | null; account: string | null; connectUrl: string | null }
  /** An MCP server at an address. `server` is the name Codex knows it by. */
  | { kind: "remote_mcp"; server: string; url: string; native?: import("@aihub/shared").NativeId; auth?: "auto" | "headers" | "none" }
  /** An MCP server that runs as a program on this PC. */
  | { kind: "local_mcp"; server: string; command: string; args: string[] };

/** A tool a service offers, as its catalog describes it. */
export interface ServiceTool {
  name: string;
  title: string | null;
  description: string;
  /** The service's own labels, such as `readOnlyHint`. Null when it gives none. */
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean } | null;
  inputSchema: unknown;
  outputSchema: unknown;
}

export interface ServiceRecord {
  id: string;
  kind: ServiceConfig["kind"];
  name: string;
  config: ServiceConfig;
  status: ServiceStatus;
  detail: string | null;
  tools: ServiceTool[];
  reason: string | null;
  proposedBy: string | null;
  runId: string | null;
  unsafe: UnsafeGrant | null;
  chiefLook: ChiefLook | null;
  checkedAt: string | null;
  decidedAt: string | null;
  createdAt: string;
}

const ACTIVE_STATES_SQL = ACTIVE_RUN_STATES.map((state) => `'${state}'`).join(", ");

/** SQLite is the memory (DESIGN.md › Design rules). Every write goes through here. */
export class Store {
  private inTransaction = false;
  private readonly db: DatabaseSync;
  /** Kontor's spaces, mandates, receipts, asks and spending. */
  readonly kontor: KontorStore;

  constructor(path: string, private readonly now: () => Date = () => new Date()) {
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    this.migrate();
    this.kontor = new KontorStore(this.db, () => this.now());
  }

  close() {
    this.db.close();
  }

  private migrate() {
    const { user_version: version } = this.db.prepare("PRAGMA user_version").get() as { user_version: number };
    for (let next = version; next < MIGRATIONS.length; next++) {
      this.transaction(() => {
        this.db.exec(MIGRATIONS[next]!);
        this.db.exec(`PRAGMA user_version = ${next + 1}`);
      });
    }
  }

  /** Runs `work` in one transaction. Inside another, it is part of that one. */
  transaction<T>(work: () => T): T {
    if (this.inTransaction) return work();
    this.db.exec("BEGIN IMMEDIATE");
    this.inTransaction = true;
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    } finally {
      this.inTransaction = false;
    }
  }

  private timestamp(): string {
    return this.now().toISOString();
  }

  // Agents ------------------------------------------------------------------

  /** Creates the agent, or updates its charter and placement if it exists. The operator's profile edits stay. */
  upsertAgent(agent: NewAgent) {
    this.db
      .prepare(
        `INSERT INTO agents (id, name, title, description, working_style, avatar, role, manager_id, profile, charter, status, created_at, model, effort)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET role = excluded.role, manager_id = excluded.manager_id,
           profile = excluded.profile, charter = excluded.charter,
           title = CASE WHEN agents.title = '' THEN excluded.title ELSE agents.title END,
           description = CASE WHEN agents.description = '' THEN excluded.description ELSE agents.description END,
           working_style = CASE WHEN agents.working_style = '' THEN excluded.working_style ELSE agents.working_style END`,
      )
      .run(
        agent.id,
        agent.name,
        agent.title ?? "",
        agent.description ?? "",
        agent.workingStyle ?? "",
        agent.avatar ?? agent.id,
        agent.role,
        agent.managerId,
        agent.profile,
        agent.charter,
        this.timestamp(),
        agent.model ?? null,
        agent.effort ?? null,
      );
  }

  /** The operator picks the model and reasoning level a staff member runs on. */
  setAgentModel(id: string, choice: { model: string | null; effort: string | null }) {
    this.db.prepare("UPDATE agents SET model = ?, effort = ? WHERE id = ?").run(choice.model, choice.effort, id);
  }

  setTrustedDeveloper(id: string, enabled: boolean) {
    this.db.prepare("UPDATE agents SET trusted_developer = ? WHERE id = ?").run(Number(enabled), id);
  }

  /** The operator edits a staff member's profile. */
  updateProfile(id: string, profile: Partial<StaffProfile>): Agent | null {
    const current = this.getAgentRecord(id);
    if (!current) return null;
    const next = { ...current, ...profile };
    this.db
      .prepare("UPDATE agents SET name = ?, title = ?, description = ?, working_style = ? WHERE id = ?")
      .run(next.name, next.title, next.description, next.workingStyle, id);
    return this.getAgent(id);
  }

  /** Whether another active agent already uses the name. Names identify staff in chat and notes. */
  isNameTaken(name: string, exceptId?: string): boolean {
    const row = this.db
      .prepare("SELECT 1 FROM agents WHERE status = 'active' AND lower(name) = lower(?) AND id <> ?")
      .get(name.trim(), exceptId ?? "") as Row | undefined;
    return row !== undefined;
  }

  /** A readable ID that is not taken yet, such as "work-schedule" or "work-schedule-2". */
  freeAgentId(base: string): string {
    const slug = base.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "staff";
    for (let n = 1; ; n++) {
      const id = n === 1 ? slug : `${slug}-${n}`;
      if (!this.db.prepare("SELECT 1 FROM agents WHERE id = ?").get(id)) return id;
    }
  }

  countActive(role: AgentRole): number {
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM agents WHERE status = 'active' AND role = ?").get(role) as { n: number };
    return Number(row.n);
  }

  getAgentRecord(id: string): AgentRecord | null {
    const row = this.db.prepare("SELECT * FROM agents WHERE id = ?").get(id) as Row | undefined;
    return row ? toAgentRecord(row) : null;
  }

  getAgent(id: string): Agent | null {
    return this.listAgents(id)[0] ?? null;
  }

  /** Active agents with the state of their current run. */
  listAgents(onlyId?: string): Agent[] {
    const rows = this.db
      .prepare(
        `SELECT a.*, (
           SELECT r.state FROM runs r
           WHERE r.agent_id = a.id AND r.state IN (${ACTIVE_STATES_SQL})
           ORDER BY r.started_at IS NULL, r.queued_at LIMIT 1
         ) AS run_state,
         EXISTS (
           SELECT 1 FROM grants g JOIN connections c ON c.id = g.connection_id
           WHERE g.agent_id = a.id AND g.revoked_at IS NULL AND c.status <> 'connected'
         ) AS waiting,
         (a.role = 'supervisor'
           AND EXISTS (SELECT 1 FROM responsibilities r WHERE r.owner_id = a.id AND r.status = 'ended')
           AND NOT EXISTS (SELECT 1 FROM responsibilities r WHERE r.owner_id = a.id AND r.status = 'active')
         ) AS unassigned,
         (SELECT group_concat(g.connection_id, ' ') FROM grants g WHERE g.agent_id = a.id AND g.revoked_at IS NULL) AS connection_ids,
         (SELECT w.sites FROM web_grants w WHERE w.agent_id = a.id) AS web_sites,
         (SELECT w.live FROM web_grants w WHERE w.agent_id = a.id) AS web_live
         FROM agents a
         WHERE a.status = 'active' AND (? IS NULL OR a.id = ?)
         ORDER BY a.created_at, a.id`,
      )
      .all(onlyId ?? null, onlyId ?? null) as Row[];
    return rows.map((row) => {
      const { charter: _charter, status: _status, ...agent } = toAgentRecord(row);
      // A run in progress shows first; then missing access; then a supervisor whose responsibility ended.
      const state = (row.run_state as RunState | null) ?? (row.waiting ? "waiting_for_access" : row.unassigned ? "done" : "idle");
      const connectionIds = row.connection_ids ? String(row.connection_ids).split(" ") : [];
      const web = row.web_sites === null || row.web_sites === undefined ? null : webGrantFrom(row.web_sites, row.web_live);
      return { ...agent, state, connectionIds, web };
    });
  }

  // Conversations -----------------------------------------------------------

  /** Records a conversation unless it exists, and returns it as stored. A general chat when no kind is given. */
  ensureConversation(conversation: { id: string; agentId: string; title: string; kind?: ConversationKind }): Conversation {
    this.db
      .prepare("INSERT INTO conversations (id, agent_id, title, kind, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING")
      .run(conversation.id, conversation.agentId, conversation.title, conversation.kind ?? "general", this.timestamp());
    return this.conversation(conversation.id)!;
  }

  getConversation(id: string): ConversationRecord | null {
    const row = this.db.prepare("SELECT * FROM conversations WHERE id = ?").get(id) as Row | undefined;
    return row ? toConversation(row) : null;
  }

  /** A conversation as the web app sees it, without its thread's bookkeeping. */
  conversation(id: string): Conversation | null {
    const record = this.getConversation(id);
    return record ? publicConversation(record) : null;
  }

  listConversations(): Conversation[] {
    const rows = this.db.prepare("SELECT * FROM conversations ORDER BY created_at, id").all() as Row[];
    return rows.map((row) => publicConversation(toConversation(row)));
  }

  renameConversation(id: string, title: string): Conversation | null {
    this.db.prepare("UPDATE conversations SET title = ? WHERE id = ?").run(title, id);
    return this.conversation(id);
  }

  /** The conversation a card was posted in, such as a proposal's, by the card's kind and what it refers to. */
  cardConversation(kind: MessageKind, refId: string): string | null {
    const row = this.db.prepare("SELECT conversation_id FROM messages WHERE kind = ? AND ref_id = ? ORDER BY id LIMIT 1").get(kind, refId) as Row | undefined;
    return row ? String(row.conversation_id) : null;
  }

  // Briefings ---------------------------------------------------------------

  /** Keeps a delivered briefing by section, for the Today page. */
  saveBriefing(briefing: Omit<Briefing, "deliveredAt">): Briefing {
    const deliveredAt = this.timestamp();
    this.db
      .prepare("INSERT INTO briefings (id, message_id, overview, source_data, sections, delivered_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(briefing.id, briefing.messageId, briefing.overview, briefing.sourceData ? 1 : 0, JSON.stringify(briefing.sections), deliveredAt);
    return { ...briefing, deliveredAt };
  }

  /** The latest delivered briefing, or the one a run delivered. */
  getBriefing(runId?: string): Briefing | null {
    const row = (
      runId
        ? this.db.prepare("SELECT * FROM briefings WHERE id = ?").get(runId)
        : this.db.prepare("SELECT * FROM briefings ORDER BY delivered_at DESC, rowid DESC LIMIT 1").get()
    ) as Row | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      messageId: Number(row.message_id),
      overview: String(row.overview),
      sourceData: Number(row.source_data) === 1,
      sections: JSON.parse(String(row.sections)),
      deliveredAt: String(row.delivered_at),
    };
  }

  // Meetings ----------------------------------------------------------------

  /** Records a meeting for a conversation already recorded, with its first round queued. */
  createMeeting(input: { id: string; agenda: string; calledBy: MeetingCaller; chairId: string; participantIds: string[]; queue: string[] }): Meeting {
    this.db
      .prepare("INSERT INTO meetings (id, agenda, called_by, chair_id, participants, state, round, queue, created_at) VALUES (?, ?, ?, ?, ?, 'running', 1, ?, ?)")
      .run(input.id, input.agenda, input.calledBy, input.chairId, JSON.stringify(input.participantIds), JSON.stringify(input.queue), this.timestamp());
    return this.getMeeting(input.id)!;
  }

  getMeeting(id: string): Meeting | null {
    const row = this.db.prepare(`${MEETING_SELECT} WHERE m.id = ?`).get(id) as Row | undefined;
    return row ? this.toMeeting(row) : null;
  }

  /** Meetings under way or waiting, then the most recent closed ones, newest first. */
  listMeetings(closedLimit = 20): Meeting[] {
    const open = this.db.prepare(`${MEETING_SELECT} WHERE m.state <> 'closed'`).all() as Row[];
    const closed = this.db.prepare(`${MEETING_SELECT} WHERE m.state = 'closed' ORDER BY m.created_at DESC LIMIT ?`).all(closedLimit) as Row[];
    return [...open, ...closed].map((row) => this.toMeeting(row)).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  }

  meetingsIn(state: MeetingState): Meeting[] {
    const rows = this.db.prepare(`${MEETING_SELECT} WHERE m.state = ? ORDER BY m.created_at`).all(state) as Row[];
    return rows.map((row) => this.toMeeting(row));
  }

  /** Moves a meeting on. Closing it records when it ended. */
  updateMeeting(id: string, patch: { state?: MeetingState; round?: number; queue?: string[] }): Meeting {
    this.db
      .prepare(
        `UPDATE meetings SET state = COALESCE(?, state), round = COALESCE(?, round), queue = COALESCE(?, queue),
           ended_at = CASE WHEN COALESCE(?, state) = 'closed' THEN COALESCE(ended_at, ?) ELSE ended_at END
         WHERE id = ?`,
      )
      .run(patch.state ?? null, patch.round ?? null, patch.queue ? JSON.stringify(patch.queue) : null, patch.state ?? null, this.timestamp(), id);
    return this.getMeeting(id)!;
  }

  addMeetingOutcome(meetingId: string, outcome: { summary: string; decisions: string[]; tasks: MeetingTask[]; fromSourceData: boolean }): MeetingOutcome {
    const result = this.db
      .prepare("INSERT INTO meeting_outcomes (meeting_id, summary, decisions, tasks, from_source_data, status, created_at) VALUES (?, ?, ?, ?, ?, 'proposed', ?)")
      .run(meetingId, outcome.summary, JSON.stringify(outcome.decisions), JSON.stringify(outcome.tasks), outcome.fromSourceData ? 1 : 0, this.timestamp());
    return this.getMeetingOutcome(Number(result.lastInsertRowid))!;
  }

  getMeetingOutcome(id: number): (MeetingOutcome & { meetingId: string }) | null {
    const row = this.db.prepare("SELECT * FROM meeting_outcomes WHERE id = ?").get(id) as Row | undefined;
    return row ? { ...toMeetingOutcome(row), meetingId: String(row.meeting_id) } : null;
  }

  /** Decides an outcome still waiting for the operator, with its tasks as they became assignments. Null if it wasn't waiting. */
  decideMeetingOutcome(id: number, status: Exclude<MeetingOutcomeStatus, "proposed">, tasks?: MeetingTask[]): MeetingOutcome | null {
    const result = this.db
      .prepare("UPDATE meeting_outcomes SET status = ?, tasks = COALESCE(?, tasks), decided_at = ? WHERE id = ? AND status = 'proposed'")
      .run(status, tasks ? JSON.stringify(tasks) : null, this.timestamp(), id);
    return result.changes ? this.getMeetingOutcome(id) : null;
  }

  private toMeeting(row: Row): Meeting {
    const outcomes = this.db.prepare("SELECT * FROM meeting_outcomes WHERE meeting_id = ? ORDER BY id").all(String(row.id)) as Row[];
    return {
      id: String(row.id),
      title: String(row.title),
      agenda: String(row.agenda),
      calledBy: row.called_by as MeetingCaller,
      chairId: String(row.chair_id),
      participantIds: JSON.parse(String(row.participants)) as string[],
      state: row.state as MeetingState,
      round: Number(row.round),
      queue: JSON.parse(String(row.queue)) as string[],
      outcomes: outcomes.map(toMeetingOutcome),
      createdAt: String(row.created_at),
      endedAt: row.ended_at as string | null,
    };
  }

  countMessages(conversationId: string): number {
    const row = this.db.prepare("SELECT COUNT(*) AS count FROM messages WHERE conversation_id = ?").get(conversationId) as Row;
    return Number(row.count);
  }

  setConversationContext(id: string, contextId: string | null, fingerprint: string | null) {
    this.db
      .prepare("UPDATE conversations SET context_id = ?, context_fingerprint = ? WHERE id = ?")
      .run(contextId, fingerprint, id);
  }

  /** Records what a conversation's thread has taken in. */
  setConversationThread(id: string, thread: { sourceData?: boolean; seenMessageId?: number }) {
    this.db
      .prepare(
        "UPDATE conversations SET source_data = COALESCE(?, source_data), seen_message_id = MAX(seen_message_id, COALESCE(?, 0)) WHERE id = ?",
      )
      .run(thread.sourceData === undefined ? null : thread.sourceData ? 1 : 0, thread.seenMessageId ?? null, id);
  }

  // Messages ----------------------------------------------------------------

  /** Records a message. `sourceData` marks one written from source data, such as a briefing. */
  addMessage(
    input: Omit<ChatMessage, "id" | "createdAt" | "kind" | "refId"> & { kind?: MessageKind; refId?: string | null; sourceData?: boolean },
  ): ChatMessage {
    const { sourceData, ...fields } = input;
    const message = { ...fields, kind: input.kind ?? "chat", refId: input.refId ?? null };
    const createdAt = this.timestamp();
    const { lastInsertRowid } = this.db
      .prepare(
        "INSERT INTO messages (conversation_id, author, agent_id, kind, body, run_id, ref_id, source_data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(message.conversationId, message.author, message.agentId, message.kind, message.body, message.runId, message.refId, sourceData ? 1 : 0, createdAt);
    return { ...message, id: Number(lastInsertRowid), createdAt };
  }

  /** A conversation's messages after one, oldest first, each saying whether it was written from source data. */
  messagesAfter(conversationId: string, afterId: number): Array<ChatMessage & { sourceData: boolean }> {
    const rows = this.db.prepare("SELECT * FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id").all(conversationId, afterId) as Row[];
    return rows.map((row) => ({ ...toMessage(row), sourceData: Number(row.source_data) === 1 }));
  }

  /** Which of these messages were written from source data. */
  sourceDataAmong(ids: number[]): Set<number> {
    if (!ids.length) return new Set();
    const rows = this.db
      .prepare(`SELECT id FROM messages WHERE source_data = 1 AND id IN (${ids.map(() => "?").join(", ")})`)
      .all(...ids) as Row[];
    return new Set(rows.map((row) => Number(row.id)));
  }

  /** The newest message id in a conversation, or 0. */
  lastMessageId(conversationId: string): number {
    const row = this.db.prepare("SELECT MAX(id) AS id FROM messages WHERE conversation_id = ?").get(conversationId) as Row;
    return Number(row.id ?? 0);
  }

  /** The latest messages of one conversation, or of every conversation, oldest first. */
  recentMessages(limit: number, conversationId?: string): ChatMessage[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM (
           SELECT m.*, ROW_NUMBER() OVER (PARTITION BY conversation_id ORDER BY id DESC) AS recency
           FROM messages m WHERE (? IS NULL OR conversation_id = ?)
         ) WHERE recency <= ? ORDER BY id`,
      )
      .all(conversationId ?? null, conversationId ?? null, limit) as Row[];
    return rows.map(toMessage);
  }

  // Runs --------------------------------------------------------------------

  createRun(run: { agentId: string; kind: RunKind; title: string; responsibilityId?: string | null; assignmentId?: string | null; mandateId?: string | null }): Run {
    const id = crypto.randomUUID();
    this.db
      .prepare(
        "INSERT INTO runs (id, agent_id, responsibility_id, assignment_id, mandate_id, kind, title, state, queued_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?)",
      )
      .run(id, run.agentId, run.responsibilityId ?? null, run.assignmentId ?? null, run.mandateId ?? null, run.kind, run.title, this.timestamp());
    return this.getRun(id)!;
  }

  getRun(id: string): Run | null {
    const row = this.db.prepare("SELECT * FROM runs WHERE id = ?").get(id) as Row | undefined;
    return row ? toRun(row) : null;
  }

  recentRuns(limit: number): Run[] {
    const rows = this.db.prepare("SELECT * FROM runs ORDER BY queued_at DESC, rowid DESC LIMIT ?").all(limit) as Row[];
    return rows.map(toRun);
  }

  /** Moves a run to a new state, stamping when it started and finished. */
  setRunState(id: string, state: RunState, error: string | null = null): Run {
    const at = this.timestamp();
    const finished = state === "done" || state === "failed";
    this.db
      .prepare(
        `UPDATE runs SET state = ?, error = COALESCE(?, error),
           started_at = CASE WHEN started_at IS NULL AND ? <> 'queued' THEN ? ELSE started_at END,
           finished_at = CASE WHEN ? THEN ? ELSE finished_at END
         WHERE id = ?`,
      )
      .run(state, error, state, at, finished ? 1 : 0, at, id);
    return this.getRun(id)!;
  }

  /**
   * Counts a turn and its usage, and records the model it ran on when the runtime said. The price
   * table turns the tokens into money, which counts toward today's spending in the run's mandate and
   * space. A model with no price (a subscription, a local model) costs nothing here.
   */
  addTurn(id: string, usage: Usage | null, model?: { model: string; effort: string | null } | null): Run {
    return this.transaction(() => {
      this.db
        .prepare(
          `UPDATE runs SET turns = turns + 1, input_tokens = input_tokens + ?,
             cached_input_tokens = cached_input_tokens + ?, output_tokens = output_tokens + ?
           WHERE id = ?`,
        )
        .run(usage?.inputTokens ?? 0, usage?.cachedInputTokens ?? 0, usage?.outputTokens ?? 0, id);
      if (model) this.db.prepare("UPDATE runs SET model = ?, effort = ? WHERE id = ?").run(model.model, model.effort, id);
      const run = this.getRun(id)!;
      const cost = usage ? costOf(usage, priceOf(model?.model ?? run.model)) : null;
      if (cost === null) return run;
      this.db.prepare("UPDATE runs SET cost_usd = COALESCE(cost_usd, 0) + ? WHERE id = ?").run(cost, id);
      const mandate = run.mandateId ? this.kontor.getMandate(run.mandateId) : null;
      this.kontor.addSpend(mandate?.spaceId ?? HOME_SPACE_ID, mandate?.id ?? null, cost);
      return this.getRun(id)!;
    });
  }

  /** A run of the mandate still queued or under way, if there is one. */
  runningRunOf(mandateId: string): Run | null {
    const row = this.db.prepare(`SELECT * FROM runs WHERE mandate_id = ? AND state IN (${ACTIVE_STATES_SQL}) LIMIT 1`).get(mandateId) as Row | undefined;
    return row ? toRun(row) : null;
  }

  /** Runs left in progress when the daemon stopped can't continue. Marks them failed and returns them. */
  failUnfinishedRuns(reason: string): Run[] {
    const ids = this.db.prepare(`SELECT id FROM runs WHERE state IN (${ACTIVE_STATES_SQL})`).all() as Array<{ id: string }>;
    return ids.map(({ id }) => this.setRunState(id, "failed", reason));
  }

  usageSince(since: Date): Usage & { turns: number } {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(turns), 0) AS turns, COALESCE(SUM(input_tokens), 0) AS input,
           COALESCE(SUM(cached_input_tokens), 0) AS cached, COALESCE(SUM(output_tokens), 0) AS output
         FROM runs WHERE queued_at >= ?`,
      )
      .get(since.toISOString()) as Record<string, number>;
    return { turns: row.turns!, inputTokens: row.input!, cachedInputTokens: row.cached!, outputTokens: row.output! };
  }

  // Activity ----------------------------------------------------------------

  addActivity(entry: { agentId: string | null; runId: string | null; kind: ActivityKind; summary: string; detail?: unknown }): ActivityEntry {
    const at = this.timestamp();
    const detail = entry.detail === undefined ? null : JSON.stringify(entry.detail);
    const { lastInsertRowid } = this.db
      .prepare("INSERT INTO activity (at, agent_id, run_id, kind, summary, detail) VALUES (?, ?, ?, ?, ?, ?)")
      .run(at, entry.agentId, entry.runId, entry.kind, entry.summary, detail);
    return { id: Number(lastInsertRowid), at, agentId: entry.agentId, runId: entry.runId, kind: entry.kind, summary: entry.summary };
  }

  recentActivity(limit: number): ActivityEntry[] {
    const rows = this.db.prepare("SELECT * FROM activity ORDER BY id DESC LIMIT ?").all(limit) as Row[];
    return rows.map((row) => ({
      id: Number(row.id),
      at: String(row.at),
      agentId: row.agent_id as string | null,
      runId: row.run_id as string | null,
      kind: row.kind as ActivityKind,
      summary: String(row.summary),
    }));
  }

  // Results -----------------------------------------------------------------

  /** Records a run's result. A run has at most one; returns false if it already has one. */
  addResult(result: { runId: string; agentId: string; summary: string; body: unknown }): boolean {
    const { changes } = this.db
      .prepare("INSERT INTO results (run_id, agent_id, summary, body, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (run_id) DO NOTHING")
      .run(result.runId, result.agentId, result.summary, JSON.stringify(result.body), this.timestamp());
    return changes > 0;
  }

  resultForRun(runId: string): { summary: string; body: unknown; createdAt: string } | null {
    const row = this.db.prepare("SELECT summary, body, created_at FROM results WHERE run_id = ?").get(runId) as Row | undefined;
    return row ? { summary: String(row.summary), body: JSON.parse(String(row.body)), createdAt: String(row.created_at) } : null;
  }

  /** When delivered briefings finished, newest first. */
  briefingDeliveries(limit = 60): string[] {
    const rows = this.db
      .prepare("SELECT finished_at FROM runs WHERE kind = 'briefing' AND state = 'done' ORDER BY finished_at DESC LIMIT ?")
      .all(limit) as Array<{ finished_at: string }>;
    return rows.map((row) => String(row.finished_at));
  }

  // Responsibilities --------------------------------------------------------

  createResponsibility(input: Omit<Responsibility, "id" | "status" | "endedAt">): Responsibility {
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO responsibilities (id, owner_id, title, scope, standing_instructions, expires_at, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
      )
      .run(id, input.ownerId, input.title, input.scope, input.standingInstructions, input.expiresAt, this.timestamp());
    return this.getResponsibility(id)!;
  }

  getResponsibility(id: string): Responsibility | null {
    const row = this.db.prepare("SELECT * FROM responsibilities WHERE id = ?").get(id) as Row | undefined;
    return row ? toResponsibility(row) : null;
  }

  listResponsibilities(): Responsibility[] {
    return (this.db.prepare("SELECT * FROM responsibilities ORDER BY created_at, id").all() as Row[]).map(toResponsibility);
  }

  /** The agent's responsibility, if it is active and has not expired. */
  activeResponsibilityOf(agentId: string): Responsibility | null {
    const row = this.db
      .prepare(
        `SELECT * FROM responsibilities WHERE owner_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at > ?)
         ORDER BY created_at LIMIT 1`,
      )
      .get(agentId, this.timestamp()) as Row | undefined;
    return row ? toResponsibility(row) : null;
  }

  /** Whether a responsibility still allows work: active and not past its expiry. */
  isResponsibilityActive(id: string): boolean {
    const responsibility = this.getResponsibility(id);
    return responsibility?.status === "active" && (responsibility.expiresAt === null || responsibility.expiresAt > this.timestamp());
  }

  endResponsibility(id: string): Responsibility | null {
    const { changes } = this.db
      .prepare("UPDATE responsibilities SET status = 'ended', ended_at = ? WHERE id = ? AND status = 'active'")
      .run(this.timestamp(), id);
    return changes ? this.getResponsibility(id) : null;
  }

  /** Ends every responsibility whose expiry has passed and returns them. */
  endExpiredResponsibilities(): Responsibility[] {
    const rows = this.db
      .prepare("SELECT id FROM responsibilities WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?")
      .all(this.timestamp()) as Array<{ id: string }>;
    return rows.flatMap(({ id }) => this.endResponsibility(id) ?? []);
  }

  // Connections and grants --------------------------------------------------

  createConnection(input: { kind: SourceKind; label: string; path: string; pattern?: string | null; reader?: string | null; service?: ServiceSource | null }): SourceConnection {
    const id = crypto.randomUUID();
    const config = { path: input.path, pattern: input.pattern ?? null, reader: input.reader ?? null, service: input.service ?? null };
    this.db
      .prepare("INSERT INTO connections (id, kind, label, config, status, created_at) VALUES (?, ?, ?, ?, 'unverified', ?)")
      .run(id, input.kind, input.label, JSON.stringify(config), this.timestamp());
    return this.getConnection(id)!;
  }

  getConnection(id: string): SourceConnection | null {
    const row = this.db.prepare("SELECT * FROM connections WHERE id = ?").get(id) as Row | undefined;
    return row ? toConnection(row) : null;
  }

  listConnections(): SourceConnection[] {
    return (this.db.prepare("SELECT * FROM connections ORDER BY created_at, id").all() as Row[]).map(toConnection);
  }

  setConnectionStatus(id: string, status: SourceConnection["status"], detail: string | null): SourceConnection {
    this.db.prepare("UPDATE connections SET status = ?, detail = ?, verified_at = ? WHERE id = ?").run(status, detail, this.timestamp(), id);
    return this.getConnection(id)!;
  }

  grant(agentId: string, connectionId: string, operations: string[]) {
    this.db
      .prepare("INSERT INTO grants (agent_id, connection_id, operations, created_at) VALUES (?, ?, ?, ?)")
      .run(agentId, connectionId, JSON.stringify(operations), this.timestamp());
  }

  /** Connections every grant on was taken back, such as when the operator removed their service: nobody reads them. */
  abandonedConnectionIds(): Set<string> {
    const rows = this.db
      .prepare("SELECT connection_id FROM grants GROUP BY connection_id HAVING SUM(CASE WHEN revoked_at IS NULL THEN 1 ELSE 0 END) = 0")
      .all() as Row[];
    return new Set(rows.map((row) => String(row.connection_id)));
  }

  /** Takes back an agent's access to a connection. */
  revokeGrant(agentId: string, connectionId: string) {
    this.db
      .prepare("UPDATE grants SET revoked_at = ? WHERE agent_id = ? AND connection_id = ? AND revoked_at IS NULL")
      .run(this.timestamp(), agentId, connectionId);
  }

  /** A staff member leaves: off the roster, with every grant revoked. Its records and notes stay. */
  archiveAgent(id: string) {
    const now = this.timestamp();
    this.transaction(() => {
      this.db.prepare("UPDATE agents SET status = 'archived' WHERE id = ?").run(id);
      this.db.prepare("UPDATE grants SET revoked_at = ? WHERE agent_id = ? AND revoked_at IS NULL").run(now, id);
      this.db.prepare("DELETE FROM web_grants WHERE agent_id = ?").run(id);
      this.db.prepare("UPDATE service_grants SET revoked_at = ? WHERE agent_id = ? AND revoked_at IS NULL").run(now, id);
      this.db.prepare("DELETE FROM project_grants WHERE agent_id = ?").run(id);
    });
  }

  // Projects ----------------------------------------------------------------

  /** The project folders staff may work in, by name. */
  listProjects(): Project[] {
    const rows = this.db.prepare("SELECT * FROM projects WHERE removed_at IS NULL ORDER BY name COLLATE NOCASE, id").all() as Row[];
    return rows.map((row) => this.toProject(row));
  }

  getProject(id: string): Project | null {
    const row = this.db.prepare("SELECT * FROM projects WHERE id = ? AND removed_at IS NULL").get(id) as Row | undefined;
    return row ? this.toProject(row) : null;
  }

  addProject(name: string, path: string): Project {
    const id = crypto.randomUUID();
    this.db.prepare("INSERT INTO projects (id, name, path, created_at) VALUES (?, ?, ?, ?)").run(id, name, path, this.timestamp());
    return this.getProject(id)!;
  }

  /** The project leaves AiHub, with every grant on it. The folder itself is untouched. */
  removeProject(id: string) {
    this.transaction(() => {
      this.db.prepare("UPDATE projects SET removed_at = ? WHERE id = ? AND removed_at IS NULL").run(this.timestamp(), id);
      this.db.prepare("DELETE FROM project_grants WHERE project_id = ?").run(id);
    });
  }

  /** Gives a staff member access to a project, changes it, or takes it away with null. */
  setProjectAccess(projectId: string, agentId: string, access: ProjectAccess | null) {
    if (!access) {
      this.db.prepare("DELETE FROM project_grants WHERE project_id = ? AND agent_id = ?").run(projectId, agentId);
      return;
    }
    this.db
      .prepare(
        `INSERT INTO project_grants (agent_id, project_id, access, granted_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (agent_id, project_id) DO UPDATE SET access = excluded.access, granted_at = excluded.granted_at`,
      )
      .run(agentId, projectId, access, this.timestamp());
  }

  /** What a staff member may do in a project, or null. */
  projectAccessOf(agentId: string, projectId: string): ProjectAccess | null {
    const row = this.db
      .prepare("SELECT g.access FROM project_grants g JOIN projects p ON p.id = g.project_id WHERE g.agent_id = ? AND g.project_id = ? AND p.removed_at IS NULL")
      .get(agentId, projectId) as Row | undefined;
    return row ? (row.access as ProjectAccess) : null;
  }

  /** The projects a staff member may work in, with how far. */
  projectsOf(agentId: string): Array<{ project: Project; access: ProjectAccess }> {
    return this.listProjects().flatMap((project) => {
      const grant = project.grants.find((candidate) => candidate.agentId === agentId);
      return grant ? [{ project, access: grant.access }] : [];
    });
  }

  private toProject(row: Row): Project {
    const grants = this.db.prepare("SELECT agent_id, access, granted_at FROM project_grants WHERE project_id = ? ORDER BY granted_at, agent_id").all(String(row.id)) as Row[];
    return {
      id: String(row.id),
      name: String(row.name),
      path: String(row.path),
      grants: grants.map((grant) => ({ agentId: String(grant.agent_id), access: grant.access as ProjectAccess, grantedAt: String(grant.granted_at) })),
      createdAt: String(row.created_at),
    };
  }

  // The office policy -------------------------------------------------------

  /** The policy staff work under: the newest approved version. */
  currentPolicy(): PolicyVersion | null {
    const row = this.db.prepare("SELECT * FROM policy_versions WHERE status = 'approved' ORDER BY decided_at DESC, id DESC LIMIT 1").get() as Row | undefined;
    return row ? toPolicy(row) : null;
  }

  getPolicy(id: number): PolicyVersion | null {
    const row = this.db.prepare("SELECT * FROM policy_versions WHERE id = ?").get(id) as Row | undefined;
    return row ? toPolicy(row) : null;
  }

  /** Versions and proposals, newest first. */
  listPolicies(limit = 20): PolicyVersion[] {
    return (this.db.prepare("SELECT * FROM policy_versions ORDER BY id DESC LIMIT ?").all(limit) as Row[]).map(toPolicy);
  }

  pendingPolicies(): PolicyVersion[] {
    return (this.db.prepare("SELECT * FROM policy_versions WHERE status = 'pending' ORDER BY id").all() as Row[]).map(toPolicy);
  }

  /** Records a version: approved when the operator wrote it, pending when proposed. */
  addPolicy(input: { body: string; authorId: string | null; reason: string | null; basedOn: number | null; status: "approved" | "pending"; fromSourceData: boolean }): PolicyVersion {
    const at = this.timestamp();
    const { lastInsertRowid } = this.db
      .prepare(
        `INSERT INTO policy_versions (body, author_id, reason, based_on, status, from_source_data, created_at, decided_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(input.body, input.authorId, input.reason, input.basedOn, input.status, input.fromSourceData ? 1 : 0, at, input.status === "approved" ? at : null);
    return this.getPolicy(Number(lastInsertRowid))!;
  }

  /** Decides a pending proposal. Returns null if it was no longer pending. */
  decidePolicy(id: number, status: "approved" | "declined" | "withdrawn", outcome: string | null): PolicyVersion | null {
    const { changes } = this.db
      .prepare("UPDATE policy_versions SET status = ?, outcome = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
      .run(status, outcome, this.timestamp(), id);
    return changes ? this.getPolicy(id) : null;
  }

  // Staff changes -----------------------------------------------------------

  createStaffChange(input: {
    agentId: string;
    agentName: string;
    responsibilityId: string;
    change: StaffChangeDetail;
    reason: string;
    proposedBy: string;
    runId: string | null;
    fromSourceData: boolean;
  }): StaffChange {
    const { kind, ...detail } = input.change;
    const { lastInsertRowid } = this.db
      .prepare(
        `INSERT INTO staff_changes (agent_id, agent_name, responsibility_id, kind, detail, reason, proposed_by, run_id, from_source_data, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(
        input.agentId,
        input.agentName,
        input.responsibilityId,
        kind,
        JSON.stringify(detail),
        input.reason,
        input.proposedBy,
        input.runId,
        input.fromSourceData ? 1 : 0,
        this.timestamp(),
      );
    return this.getStaffChange(Number(lastInsertRowid))!;
  }

  getStaffChange(id: number): StaffChange | null {
    const row = this.db.prepare(`${STAFF_CHANGE_SELECT} WHERE c.id = ?`).get(id) as Row | undefined;
    return row ? toStaffChange(row) : null;
  }

  /** Changes waiting for the operator, then the most recent decisions, newest first. */
  listStaffChanges(decidedLimit = 30): StaffChange[] {
    const pending = this.db.prepare(`${STAFF_CHANGE_SELECT} WHERE c.status = 'pending'`).all() as Row[];
    const decided = this.db.prepare(`${STAFF_CHANGE_SELECT} WHERE c.status <> 'pending' ORDER BY c.id DESC LIMIT ?`).all(decidedLimit) as Row[];
    return [...pending, ...decided].map(toStaffChange).sort((a, b) => b.id - a.id);
  }

  /** Changes waiting for the operator, about one supervisor or all. */
  pendingStaffChanges(agentId?: string): StaffChange[] {
    const rows = this.db
      .prepare(`${STAFF_CHANGE_SELECT} WHERE c.status = 'pending' AND (? IS NULL OR c.agent_id = ?) ORDER BY c.id`)
      .all(agentId ?? null, agentId ?? null) as Row[];
    return rows.map(toStaffChange);
  }

  /** Changes proposed since a time, oldest first. */
  staffChangesSince(since: string): StaffChange[] {
    return (this.db.prepare(`${STAFF_CHANGE_SELECT} WHERE c.created_at >= ? ORDER BY c.id`).all(since) as Row[]).map(toStaffChange);
  }

  /** Changes a run proposed, oldest first. */
  staffChangesOfRun(runId: string): StaffChange[] {
    return (this.db.prepare(`${STAFF_CHANGE_SELECT} WHERE c.run_id = ? ORDER BY c.id`).all(runId) as Row[]).map(toStaffChange);
  }

  /** Decides a pending change. Returns null if it was no longer pending. */
  decideStaffChange(id: number, status: "approved" | "declined" | "withdrawn", outcome: string | null): StaffChange | null {
    const { changes } = this.db
      .prepare("UPDATE staff_changes SET status = ?, outcome = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
      .run(status, outcome, this.timestamp(), id);
    return changes ? this.getStaffChange(id) : null;
  }

  // Office changes ----------------------------------------------------------

  createOfficeChange(input: {
    change: OfficeChangeDetail;
    targets: OfficeChangeTarget[];
    headline: string;
    reason: string;
    proposedBy: string;
    runId: string | null;
    fromSourceData: boolean;
    waitsBecause: string | null;
    unsafe: string | null;
    status: "applied" | "pending";
    outcome: string | null;
  }): OfficeChange {
    const { kind, ...detail } = input.change;
    const now = this.timestamp();
    const { lastInsertRowid } = this.db
      .prepare(
        `INSERT INTO office_changes (kind, detail, targets, headline, reason, proposed_by, run_id, from_source_data, waits_because, unsafe, status, outcome, created_at, decided_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        kind,
        JSON.stringify(detail),
        JSON.stringify(input.targets),
        input.headline,
        input.reason,
        input.proposedBy,
        input.runId,
        input.fromSourceData ? 1 : 0,
        input.waitsBecause,
        input.unsafe,
        input.status,
        input.outcome,
        now,
        input.status === "applied" ? now : null,
      );
    return this.getOfficeChange(Number(lastInsertRowid))!;
  }

  getOfficeChange(id: number): OfficeChange | null {
    const row = this.db.prepare("SELECT * FROM office_changes WHERE id = ?").get(id) as Row | undefined;
    return row ? toOfficeChange(row) : null;
  }

  /** Changes waiting for the operator, then the most recent others, newest first. */
  listOfficeChanges(settledLimit = 40): OfficeChange[] {
    const pending = this.db.prepare("SELECT * FROM office_changes WHERE status = 'pending'").all() as Row[];
    const settled = this.db.prepare("SELECT * FROM office_changes WHERE status <> 'pending' ORDER BY id DESC LIMIT ?").all(settledLimit) as Row[];
    return [...pending, ...settled].map(toOfficeChange).sort((a, b) => b.id - a.id);
  }

  /** Moves a change on from one of the given statuses. Returns null if it had already moved. */
  settleOfficeChange(id: number, from: OfficeChangeStatus[], to: OfficeChangeStatus, outcome: string | null, targets?: OfficeChangeTarget[]): OfficeChange | null {
    const current = this.getOfficeChange(id);
    if (!current || !from.includes(current.status)) return null;
    this.db
      .prepare("UPDATE office_changes SET status = ?, outcome = ?, decided_at = ?, targets = ? WHERE id = ?")
      .run(to, outcome, this.timestamp(), JSON.stringify(targets ?? current.targets), id);
    return this.getOfficeChange(id);
  }

  /** The operator approved new wording for a responsibility. */
  setResponsibilityText(id: string, text: { scope: string; standingInstructions: string }): Responsibility | null {
    const { changes } = this.db
      .prepare("UPDATE responsibilities SET scope = ?, standing_instructions = ? WHERE id = ? AND status = 'active'")
      .run(text.scope, text.standingInstructions, id);
    return changes ? this.getResponsibility(id) : null;
  }

  /**
   * Hands a supervisor's responsibility to its replacement, with the routines that serve it, its
   * sources, its web search, and the operations it may call on services. The old grants are revoked and
   * new ones granted, so each grant still says who held it when. Unsafe grants don't pass on: the
   * operator approved them for one staff member, so live search becomes cached and unsafe operations
   * stay behind. Items and cursors belong to the responsibility, so they follow it.
   */
  handOver(fromId: string, toId: string, responsibilityId: string) {
    const now = this.timestamp();
    this.transaction(() => {
      this.db.prepare("UPDATE responsibilities SET owner_id = ? WHERE id = ? AND owner_id = ?").run(toId, responsibilityId, fromId);
      this.db.prepare("UPDATE routines SET owner_id = ? WHERE owner_id = ? AND responsibility_id = ?").run(toId, fromId, responsibilityId);
      this.db
        .prepare(
          `INSERT INTO grants (agent_id, connection_id, operations, created_at)
           SELECT ?, connection_id, operations, ? FROM grants WHERE agent_id = ? AND revoked_at IS NULL`,
        )
        .run(toId, now, fromId);
      this.db.prepare("UPDATE grants SET revoked_at = ? WHERE agent_id = ? AND revoked_at IS NULL").run(now, fromId);
      this.db
        .prepare("INSERT INTO web_grants (agent_id, sites, granted_at) SELECT ?, sites, ? FROM web_grants WHERE agent_id = ? ON CONFLICT (agent_id) DO NOTHING")
        .run(toId, now, fromId);
      this.db.prepare("DELETE FROM web_grants WHERE agent_id = ?").run(fromId);
      this.db
        .prepare(
          `INSERT INTO service_grants (agent_id, service_id, operation, unsafe, granted_at)
           SELECT ?, service_id, operation, NULL, ? FROM service_grants WHERE agent_id = ? AND revoked_at IS NULL AND unsafe IS NULL`,
        )
        .run(toId, now, fromId);
      this.db.prepare("UPDATE service_grants SET revoked_at = ? WHERE agent_id = ? AND revoked_at IS NULL").run(now, fromId);
    });
  }

  /**
   * What the staff review counts for a supervisor since a time (DESIGN.md › Staff review): numbers
   * only, never what was reported.
   */
  staffNumbers(agentId: string, responsibilityId: string, since: string): StaffNumbers {
    const runs = this.db
      .prepare(
        `SELECT kind, state, COUNT(*) AS n, SUM(input_tokens) AS input, SUM(cached_input_tokens) AS cached, SUM(output_tokens) AS output
         FROM runs WHERE agent_id = ? AND queued_at >= ? GROUP BY kind, state`,
      )
      .all(agentId, since) as Row[];
    const unfiled = this.db
      .prepare(
        `SELECT COUNT(*) AS n FROM runs r WHERE r.agent_id = ? AND r.kind = 'report' AND r.queued_at >= ? AND r.state = 'done'
         AND NOT EXISTS (SELECT 1 FROM results x WHERE x.run_id = r.id)`,
      )
      .get(agentId, since) as { n: number };
    const items = this.db
      .prepare("SELECT needs_operator, state, COUNT(*) AS n FROM items WHERE responsibility_id = ? AND first_seen_at >= ? GROUP BY needs_operator, state")
      .all(responsibilityId, since) as Row[];
    const last = this.db.prepare("SELECT MAX(first_seen_at) AS at FROM items WHERE responsibility_id = ?").get(responsibilityId) as { at: string | null };
    const open = this.db
      .prepare("SELECT COUNT(*) AS n FROM assignments WHERE owner_id = ? AND status IN ('open', 'waiting')")
      .get(agentId) as { n: number };
    const numbers: StaffNumbers = {
      runs: {},
      usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
      reportsWithoutReport: Number(unfiled.n),
      items: { needsOperator: { found: 0, open: 0, resolved: 0, dismissed: 0 }, worthKnowing: { found: 0, open: 0, resolved: 0, dismissed: 0 } },
      lastItemAt: last.at,
      openAssignments: Number(open.n),
    };
    for (const row of runs) {
      const kind = String(row.kind);
      const tally = (numbers.runs[kind] ??= { done: 0, failed: 0, other: 0 });
      const state = String(row.state);
      tally[state === "done" || state === "failed" ? state : "other"] += Number(row.n);
      numbers.usage.inputTokens += Number(row.input ?? 0);
      numbers.usage.cachedInputTokens += Number(row.cached ?? 0);
      numbers.usage.outputTokens += Number(row.output ?? 0);
    }
    for (const row of items) {
      const tally = Number(row.needs_operator) === 1 ? numbers.items.needsOperator : numbers.items.worthKnowing;
      const n = Number(row.n);
      tally.found += n;
      const state = String(row.state);
      if (state === "resolved" || state === "dismissed") tally[state] += n;
      else tally.open += n;
    }
    return numbers;
  }

  /**
   * The reasons the operator gave for dismissing a responsibility's items since a time, newest first.
   * Only the operator dismisses, so these are always their own words.
   */
  dismissalReasons(responsibilityId: string, since: string, limit = 5): string[] {
    const rows = this.db
      .prepare(
        `SELECT resolution FROM items WHERE responsibility_id = ? AND state = 'dismissed' AND resolution IS NOT NULL AND resolution <> ''
         AND updated_at >= ? ORDER BY updated_at DESC, id DESC LIMIT ?`,
      )
      .all(responsibilityId, since, limit) as Row[];
    return rows.map((row) => String(row.resolution));
  }

  /** The web search a staff member holds, or null. */
  webGrantOf(agentId: string): WebGrant | null {
    const row = this.db.prepare("SELECT sites, live FROM web_grants WHERE agent_id = ?").get(agentId) as Row | undefined;
    return row ? webGrantFrom(row.sites, row.live) : null;
  }

  /** Gives a staff member web search, or with null takes it away. */
  setWebGrant(agentId: string, grant: WebGrant | null) {
    if (!grant) {
      this.db.prepare("DELETE FROM web_grants WHERE agent_id = ?").run(agentId);
      return;
    }
    this.db
      .prepare("INSERT INTO web_grants (agent_id, sites, live, granted_at) VALUES (?, ?, ?, ?) ON CONFLICT (agent_id) DO UPDATE SET sites = excluded.sites, live = excluded.live")
      .run(agentId, JSON.stringify(grant.sites), grant.live ? 1 : 0, this.timestamp());
  }

  /** Connections the agent holds an unrevoked grant for. */
  connectionsOf(agentId: string): SourceConnection[] {
    const rows = this.db
      .prepare(
        `SELECT c.* FROM connections c JOIN grants g ON g.connection_id = c.id
         WHERE g.agent_id = ? AND g.revoked_at IS NULL ORDER BY c.created_at`,
      )
      .all(agentId) as Row[];
    return rows.map(toConnection);
  }

  // Services and the operations staff may call on them (Milestone 6) ---------

  createService(input: {
    /** Set when something must name the service before it exists, such as its unsafe grant's key. */
    id?: string;
    name: string;
    config: ServiceConfig;
    status: ServiceStatus;
    detail?: string | null;
    tools?: ServiceTool[];
    reason?: string | null;
    proposedBy?: string | null;
    runId?: string | null;
    unsafe?: UnsafeGrant | null;
  }): ServiceRecord {
    const id = input.id ?? crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO services (id, kind, name, config, status, detail, tools, reason, proposed_by, run_id, unsafe, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.config.kind,
        input.name,
        JSON.stringify(input.config),
        input.status,
        input.detail ?? null,
        JSON.stringify(input.tools ?? []),
        input.reason ?? null,
        input.proposedBy ?? null,
        input.runId ?? null,
        input.unsafe ? JSON.stringify(input.unsafe) : null,
        this.timestamp(),
      );
    return this.getService(id)!;
  }

  getService(id: string): ServiceRecord | null {
    const row = this.db.prepare("SELECT * FROM services WHERE id = ?").get(id) as Row | undefined;
    return row ? toServiceRecord(row) : null;
  }

  /** Every service, newest first. */
  listServices(): ServiceRecord[] {
    return (this.db.prepare("SELECT * FROM services ORDER BY created_at DESC, rowid DESC").all() as Row[]).map(toServiceRecord);
  }

  /** Services in use or waiting to be: neither declined nor removed. */
  activeServices(): ServiceRecord[] {
    return this.listServices().filter((service) => service.status !== "declined" && service.status !== "removed");
  }

  updateService(
    id: string,
    patch: Partial<Pick<ServiceRecord, "name" | "config" | "status" | "detail" | "tools" | "chiefLook" | "checkedAt" | "decidedAt">>,
  ): ServiceRecord | null {
    const current = this.getService(id);
    if (!current) return null;
    const next = { ...current, ...patch };
    this.db
      .prepare("UPDATE services SET name = ?, config = ?, status = ?, detail = ?, tools = ?, chief_look = ?, checked_at = ?, decided_at = ? WHERE id = ?")
      .run(next.name, JSON.stringify(next.config), next.status, next.detail, JSON.stringify(next.tools), next.chiefLook, next.checkedAt, next.decidedAt, id);
    return this.getService(id);
  }

  /** Lets a staff member call an operation on a service. `unsafe` says why it breaks the data boundary, when it does. */
  grantOperation(agentId: string, serviceId: string, operation: string, unsafe: string | null) {
    const held = this.db
      .prepare("SELECT id FROM service_grants WHERE agent_id = ? AND service_id = ? AND operation = ? AND revoked_at IS NULL")
      .get(agentId, serviceId, operation) as Row | undefined;
    if (held) return;
    this.db
      .prepare("INSERT INTO service_grants (agent_id, service_id, operation, unsafe, granted_at) VALUES (?, ?, ?, ?, ?)")
      .run(agentId, serviceId, operation, unsafe, this.timestamp());
  }

  /** Takes back one operation. Returns the grant, or null when it was already gone. */
  revokeServiceGrant(id: number): ServiceGrant | null {
    const row = this.db.prepare("SELECT * FROM service_grants WHERE id = ? AND revoked_at IS NULL").get(id) as Row | undefined;
    if (!row) return null;
    this.db.prepare("UPDATE service_grants SET revoked_at = ? WHERE id = ?").run(this.timestamp(), id);
    return toServiceGrant(row);
  }

  /** Takes back every operation on a service, such as when it is removed. */
  revokeServiceGrantsOn(serviceId: string) {
    this.db.prepare("UPDATE service_grants SET revoked_at = ? WHERE service_id = ? AND revoked_at IS NULL").run(this.timestamp(), serviceId);
  }

  /** Operations staff may call, oldest first. */
  listServiceGrants(agentId?: string): ServiceGrant[] {
    const rows = this.db
      .prepare(
        `SELECT g.* FROM service_grants g JOIN agents a ON a.id = g.agent_id
         WHERE g.revoked_at IS NULL AND a.status = 'active' AND (? IS NULL OR g.agent_id = ?) ORDER BY g.id`,
      )
      .all(agentId ?? null, agentId ?? null) as Row[];
    return rows.map(toServiceGrant);
  }

  /** The grant that lets a staff member call an operation, or null. */
  serviceGrantFor(agentId: string, serviceId: string, operation: string): ServiceGrant | null {
    const row = this.db
      .prepare("SELECT * FROM service_grants WHERE agent_id = ? AND service_id = ? AND operation = ? AND revoked_at IS NULL")
      .get(agentId, serviceId, operation) as Row | undefined;
    return row ? toServiceGrant(row) : null;
  }

  markServiceGrantUsed(id: number) {
    this.db.prepare("UPDATE service_grants SET last_used_at = ? WHERE id = ?").run(this.timestamp(), id);
  }

  /** Revokes every grant on a connection, such as when the operator takes a source away from everyone. */
  revokeConnection(connectionId: string) {
    this.db.prepare("UPDATE grants SET revoked_at = ? WHERE connection_id = ? AND revoked_at IS NULL").run(this.timestamp(), connectionId);
  }

  // Routines and occurrences ------------------------------------------------

  /** A briefing routine unless it says otherwise, and on unless created paused. */
  createRoutine(input: Omit<Routine, "id" | "kind" | "paused" | "nextRunAt"> & { kind?: RoutineKind; paused?: boolean }): Routine {
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO routines (id, kind, owner_id, responsibility_id, title, trigger, timezone, paused, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.kind ?? "briefing",
        input.ownerId,
        input.responsibilityId,
        input.title,
        JSON.stringify(input.trigger),
        input.timezone,
        input.paused ? 1 : 0,
        this.timestamp(),
      );
    return this.getRoutine(id)!;
  }

  getRoutine(id: string): Routine | null {
    const row = this.db.prepare("SELECT * FROM routines WHERE id = ?").get(id) as Row | undefined;
    return row ? toRoutine(row) : null;
  }

  listRoutines(): Routine[] {
    return (this.db.prepare("SELECT * FROM routines ORDER BY created_at, id").all() as Row[]).map(toRoutine);
  }

  setRoutineTrigger(id: string, trigger: RoutineTrigger): Routine | null {
    this.db.prepare("UPDATE routines SET trigger = ? WHERE id = ?").run(JSON.stringify(trigger), id);
    return this.getRoutine(id);
  }

  setRoutinePaused(id: string, paused: boolean): Routine | null {
    this.db.prepare("UPDATE routines SET paused = ? WHERE id = ?").run(paused ? 1 : 0, id);
    return this.getRoutine(id);
  }

  /** Records an occurrence once. Returns false if it already exists, which deduplicates triggers. */
  claimOccurrence(id: string, routineId: string, scheduledFor: string): boolean {
    const { changes } = this.db
      .prepare(
        "INSERT INTO occurrences (id, routine_id, scheduled_for, status, updated_at) VALUES (?, ?, ?, 'pending', ?) ON CONFLICT (id) DO NOTHING",
      )
      .run(id, routineId, scheduledFor, this.timestamp());
    return changes > 0;
  }

  getOccurrence(id: string): Occurrence | null {
    const row = this.db.prepare("SELECT * FROM occurrences WHERE id = ?").get(id) as Row | undefined;
    return row ? toOccurrence(row) : null;
  }

  /**
   * Sets an occurrence's outcome. `attempts` adds to its count of attempts, such as -1 to give back
   * one that only waited. `retryAt` is when it runs again; left out, it won't.
   */
  updateOccurrence(
    id: string,
    update: { status: Occurrence["status"]; runId?: string | null; detail?: string | null; attempts?: number; retryAt?: string | null },
  ) {
    this.db
      .prepare(
        `UPDATE occurrences SET status = ?, run_id = COALESCE(?, run_id), detail = ?, attempts = MAX(attempts + ?, 0), retry_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(update.status, update.runId ?? null, update.detail ?? null, update.attempts ?? 0, update.retryAt ?? null, this.timestamp(), id);
  }

  /**
   * Starts an occurrence as it was read, counting the attempt. Returns false if it changed since,
   * such as when another scheduler started it first.
   */
  startOccurrence(occurrence: Occurrence): boolean {
    const { changes } = this.db
      .prepare(
        `UPDATE occurrences SET status = 'running', attempts = attempts + 1, retry_at = NULL, updated_at = ?
         WHERE id = ? AND status = ? AND updated_at = ?`,
      )
      .run(this.timestamp(), occurrence.id, occurrence.status, occurrence.updatedAt);
    return changes > 0;
  }

  occurrencesIn(status: Occurrence["status"]): Occurrence[] {
    return (this.db.prepare("SELECT * FROM occurrences WHERE status = ? ORDER BY scheduled_for").all(status) as Row[]).map(toOccurrence);
  }

  /**
   * Occurrences left running when the daemon stopped. Each fails, and runs again after `retryAfterMs`
   * if it has had fewer than `maxAttempts`.
   */
  failRunningOccurrences(reason: string, retryAfterMs: number, maxAttempts: number): number {
    const retryAt = new Date(this.now().getTime() + retryAfterMs).toISOString();
    const { changes } = this.db
      .prepare(
        `UPDATE occurrences SET status = 'failed', detail = ?, retry_at = CASE WHEN attempts < ? THEN ? END, updated_at = ?
         WHERE status = 'running'`,
      )
      .run(reason, maxAttempts, retryAt, this.timestamp());
    return Number(changes);
  }

  // Proposals ---------------------------------------------------------------

  createProposal(input: { proposedBy: string; runId: string | null; payload: RecruitProposal }): Proposal {
    const id = crypto.randomUUID();
    this.db
      .prepare(
        "INSERT INTO proposals (id, kind, proposed_by, run_id, payload, status, created_at) VALUES (?, 'recruit_supervisor', ?, ?, ?, 'pending', ?)",
      )
      .run(id, input.proposedBy, input.runId, JSON.stringify(input.payload), this.timestamp());
    return this.getProposal(id)!;
  }

  getProposal(id: string): Proposal | null {
    const row = this.db.prepare("SELECT * FROM proposals WHERE id = ?").get(id) as Row | undefined;
    return row ? toProposal(row) : null;
  }

  /** Pending proposals and recent decisions, newest first. */
  listProposals(limit = 30): Proposal[] {
    const rows = this.db
      .prepare("SELECT * FROM proposals ORDER BY status = 'pending' DESC, created_at DESC, rowid DESC LIMIT ?")
      .all(limit) as Row[];
    return rows.map(toProposal);
  }

  /** Proposals a run made, oldest first. */
  proposalsOfRun(runId: string): Proposal[] {
    return (this.db.prepare("SELECT * FROM proposals WHERE run_id = ? ORDER BY created_at, rowid").all(runId) as Row[]).map(toProposal);
  }

  /** Records the decision on a pending proposal. Returns null if it was already decided. */
  decideProposal(id: string, status: "approved" | "declined", outcome: string): Proposal | null {
    const { changes } = this.db
      .prepare("UPDATE proposals SET status = ?, outcome = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
      .run(status, outcome, this.timestamp(), id);
    return changes ? this.getProposal(id) : null;
  }

  // Teams -------------------------------------------------------------------

  createTeam(input: { id?: string; proposedBy: string; runId: string | null; payload: TeamPayload }): TeamProposal {
    const id = input.id ?? crypto.randomUUID();
    this.db
      .prepare("INSERT INTO teams (id, proposed_by, run_id, payload, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)")
      .run(id, input.proposedBy, input.runId, JSON.stringify(input.payload), this.timestamp());
    return this.getTeam(id)!;
  }

  getTeam(id: string): TeamProposal | null {
    const row = this.db.prepare("SELECT * FROM teams WHERE id = ?").get(id) as Row | undefined;
    return row ? toTeam(row) : null;
  }

  /** Pending team proposals and recent decisions, newest first. */
  listTeams(limit = 20): TeamProposal[] {
    return (this.db.prepare("SELECT * FROM teams ORDER BY status = 'pending' DESC, created_at DESC, rowid DESC LIMIT ?").all(limit) as Row[]).map(toTeam);
  }

  /** Records the decision on a pending team proposal. Returns null if it was already decided. */
  decideTeam(id: string, status: "approved" | "declined", outcome: string): TeamProposal | null {
    const { changes } = this.db.prepare("UPDATE teams SET status = ?, outcome = ?, decided_at = ? WHERE id = ? AND status = 'pending'").run(status, outcome, this.timestamp(), id);
    return changes ? this.getTeam(id) : null;
  }

  // Cursors -----------------------------------------------------------------

  getCursor(responsibilityId: string, connectionId: string): unknown {
    const row = this.db
      .prepare("SELECT position FROM cursors WHERE responsibility_id = ? AND connection_id = ?")
      .get(responsibilityId, connectionId) as { position: string } | undefined;
    return row ? JSON.parse(row.position) : null;
  }

  setCursor(responsibilityId: string, connectionId: string, position: unknown) {
    this.db
      .prepare(
        `INSERT INTO cursors (responsibility_id, connection_id, position, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (responsibility_id, connection_id) DO UPDATE SET position = excluded.position, updated_at = excluded.updated_at`,
      )
      .run(responsibilityId, connectionId, JSON.stringify(position), this.timestamp());
  }

  // Items -------------------------------------------------------------------

  /**
   * Records a finding from a source record. The same record is one item: reporting it again with the
   * same source version changes nothing, so an unchanged item is never new twice and a dismissed one
   * stays dismissed. A new source version makes it new again, even if it was dismissed or resolved.
   */
  upsertItem(input: {
    responsibilityId: string;
    sourceKey: string;
    sourceVersion: string;
    title: string;
    detail: string;
    urgency: Urgency;
    /** Whether the operator has to do or decide something. True when left out. */
    needsOperator?: boolean;
    expiresAt: string | null;
    /** Where the operator opens the record, when the source says. */
    link?: string | null;
  }): { item: Item; change: "new" | "changed" | "unchanged" } {
    const at = this.timestamp();
    const needs = input.needsOperator === false ? 0 : 1;
    const existing = this.db
      .prepare("SELECT * FROM items WHERE responsibility_id = ? AND source_key = ?")
      .get(input.responsibilityId, input.sourceKey) as Row | undefined;
    if (!existing) {
      const { lastInsertRowid } = this.db
        .prepare(
          `INSERT INTO items (responsibility_id, source_key, source_version, title, detail, urgency, needs_operator, state, first_seen_at, expires_at, updated_at, link)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?)`,
        )
        .run(input.responsibilityId, input.sourceKey, input.sourceVersion, input.title, input.detail, input.urgency, needs, at, input.expiresAt, at, input.link ?? null);
      return { item: this.getItem(Number(lastInsertRowid))!, change: "new" };
    }
    if (existing.source_version === input.sourceVersion) return { item: toItem(existing), change: "unchanged" };
    this.db
      .prepare(
        `UPDATE items SET source_version = ?, title = ?, detail = ?, urgency = ?, needs_operator = ?, state = 'new', resolution = NULL,
           expires_at = ?, updated_at = ?, link = ? WHERE id = ?`,
      )
      .run(input.sourceVersion, input.title, input.detail, input.urgency, needs, input.expiresAt, at, input.link ?? null, Number(existing.id));
    return { item: this.getItem(Number(existing.id))!, change: "changed" };
  }

  getItem(id: number): Item | null {
    const row = this.db.prepare("SELECT * FROM items WHERE id = ?").get(id) as Row | undefined;
    return row ? toItem(row) : null;
  }

  /** The item a source record became, if any. */
  findItem(responsibilityId: string, sourceKey: string): (Item & { sourceVersion: string }) | null {
    const row = this.db
      .prepare("SELECT * FROM items WHERE responsibility_id = ? AND source_key = ?")
      .get(responsibilityId, sourceKey) as Row | undefined;
    return row ? { ...toItem(row), sourceVersion: String(row.source_version) } : null;
  }

  /** Items of a responsibility in the given states, oldest first. */
  itemsOf(responsibilityId: string, states: ItemState[]): Item[] {
    const rows = this.db
      .prepare(`SELECT * FROM items WHERE responsibility_id = ? AND state IN (${states.map(() => "?").join(", ")}) ORDER BY id`)
      .all(responsibilityId, ...states) as Row[];
    return rows.map(toItem);
  }

  /** Items of a responsibility closed since a time, such as the last briefing. */
  closedItemsSince(responsibilityId: string, since: string): Item[] {
    const rows = this.db
      .prepare("SELECT * FROM items WHERE responsibility_id = ? AND state = 'resolved' AND updated_at > ? ORDER BY id")
      .all(responsibilityId, since) as Row[];
    return rows.map(toItem);
  }

  /** New and open items, then the most recently closed ones. */
  listItems(closedLimit = 50): Item[] {
    const open = this.db.prepare("SELECT * FROM items WHERE state IN ('new', 'open') ORDER BY id DESC").all() as Row[];
    const closed = this.db
      .prepare("SELECT * FROM items WHERE state IN ('resolved', 'dismissed') ORDER BY updated_at DESC, id DESC LIMIT ?")
      .all(closedLimit) as Row[];
    return [...open, ...closed].map(toItem);
  }

  /** After a briefing is delivered: its new items become open. */
  markReported(ids: number[]): Item[] {
    const at = this.timestamp();
    const update = this.db.prepare(
      "UPDATE items SET state = CASE WHEN state = 'new' THEN 'open' ELSE state END, last_reported_at = ?, updated_at = ? WHERE id = ?",
    );
    return ids.map((id) => {
      update.run(at, at, id);
      return this.getItem(id)!;
    });
  }

  /** The operator dismisses or resolves an item. Returns null if it is already closed. */
  closeItem(id: number, state: "dismissed" | "resolved", resolution: string | null): Item | null {
    const { changes } = this.db
      .prepare("UPDATE items SET state = ?, resolution = ?, updated_at = ? WHERE id = ? AND state IN ('new', 'open')")
      .run(state, resolution, this.timestamp(), id);
    return changes ? this.getItem(id) : null;
  }

  /** Resolves new and open items whose source record has stopped mattering by `at`, such as a past event. */
  resolveExpiredItems(resolution: string, at: Date = this.now()): Item[] {
    const rows = this.db
      .prepare("SELECT id FROM items WHERE state IN ('new', 'open') AND expires_at IS NOT NULL AND expires_at <= ?")
      .all(at.toISOString()) as Array<{ id: number }>;
    return rows.flatMap(({ id }) => this.closeItem(Number(id), "resolved", resolution) ?? []);
  }

  // Readers staff write ------------------------------------------------------

  createReader(input: { name: string; format: string; pattern: string; samples: Array<{ name: string; text: string }>; requesterId: string }): StaffReaderRecord {
    const id = crypto.randomUUID();
    const now = this.timestamp();
    this.db
      .prepare(
        `INSERT INTO readers (id, name, format, pattern, samples, status, requester_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'drafting', ?, ?, ?)`,
      )
      .run(id, input.name, input.format, input.pattern, JSON.stringify(input.samples), input.requesterId, now, now);
    return this.getReader(id)!;
  }

  getReader(id: string): StaffReaderRecord | null {
    const row = this.db.prepare("SELECT * FROM readers WHERE id = ?").get(id) as Row | undefined;
    return row ? toReader(row) : null;
  }

  /** The newest reader with this name, ignoring case. */
  findReader(name: string): StaffReaderRecord | null {
    const row = this.db.prepare("SELECT * FROM readers WHERE lower(name) = lower(?) ORDER BY created_at DESC, id LIMIT 1").get(name.trim()) as Row | undefined;
    return row ? toReader(row) : null;
  }

  /** The reader a toolsmith is writing, if it is writing one. */
  draftReaderOf(authorId: string): StaffReaderRecord | null {
    const row = this.db.prepare("SELECT * FROM readers WHERE author_id = ? AND status = 'drafting'").get(authorId) as Row | undefined;
    return row ? toReader(row) : null;
  }

  listReaders(limit = 50): StaffReader[] {
    const rows = this.db.prepare("SELECT * FROM readers ORDER BY created_at DESC, id LIMIT ?").all(limit) as Row[];
    return rows.map((row) => {
      const { samples: _samples, codeHash: _code, approvedHash: _approved, ...reader } = toReader(row);
      return reader;
    });
  }

  countReaders(statuses: StaffReaderStatus[]): number {
    const row = this.db.prepare(`SELECT COUNT(*) AS n FROM readers WHERE status IN (${statuses.map(() => "?").join(", ")})`).get(...statuses) as { n: number };
    return Number(row.n);
  }

  setReaderAuthor(id: string, author: { id: string; name: string }, assignmentId: string): StaffReaderRecord {
    this.db.prepare("UPDATE readers SET author_id = ?, author_name = ?, assignment_id = ?, updated_at = ? WHERE id = ?").run(author.id, author.name, assignmentId, this.timestamp(), id);
    return this.getReader(id)!;
  }

  /** The toolsmith hands in its code. It waits for the operator's approval before it runs on real files. */
  submitReaderCode(id: string, code: string, notes: string): StaffReaderRecord {
    this.db
      .prepare("UPDATE readers SET code = ?, code_hash = ?, notes = ?, status = 'proposed', updated_at = ? WHERE id = ? AND status = 'drafting'")
      .run(code, codeHash(code), notes, this.timestamp(), id);
    return this.getReader(id)!;
  }

  /** Pins the reader's current code as the one the operator approved. */
  approveReader(id: string): StaffReaderRecord {
    const now = this.timestamp();
    this.db
      .prepare("UPDATE readers SET status = 'approved', approved_hash = code_hash, approved_at = coalesce(approved_at, ?), updated_at = ? WHERE id = ? AND status IN ('proposed', 'approved')")
      .run(now, now, id);
    return this.getReader(id)!;
  }

  failReader(id: string): StaffReaderRecord | null {
    this.db.prepare("UPDATE readers SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'drafting'").run(this.timestamp(), id);
    return this.getReader(id);
  }

  // Assignments -------------------------------------------------------------

  createAssignment(input: {
    kind: AssignmentKind;
    requesterId: string;
    ownerId: string;
    parentId: string | null;
    conversationId: string | null;
    responsibilityId: string | null;
    title: string;
    brief: string;
    runBudget: number;
    trustedDeveloper?: boolean;
  }): Assignment {
    const id = crypto.randomUUID();
    const now = this.timestamp();
    this.db
      .prepare(
        `INSERT INTO assignments (id, kind, requester_id, owner_id, parent_id, conversation_id, responsibility_id, title, brief, status, run_budget, created_at, updated_at, trusted_developer)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)`,
      )
      .run(id, input.kind, input.requesterId, input.ownerId, input.parentId, input.conversationId, input.responsibilityId, input.title, input.brief, input.runBudget, now, now, Number(input.trustedDeveloper ?? false));
    return this.getAssignment(id)!;
  }

  getAssignment(id: string): (Assignment & { responsibilityId: string | null }) | null {
    const row = this.db.prepare(`${ASSIGNMENT_SELECT} WHERE x.id = ?`).get(id) as Row | undefined;
    return row ? toAssignment(row) : null;
  }

  /** Open and waiting assignments, then the most recent settled ones, newest first. */
  listAssignments(recent = 30): Assignment[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM (${ASSIGNMENT_SELECT} WHERE x.status IN ('open', 'waiting'))
         UNION ALL
         SELECT * FROM (${ASSIGNMENT_SELECT} WHERE x.status NOT IN ('open', 'waiting') ORDER BY x.updated_at DESC, x.id LIMIT ?)`,
      )
      .all(recent) as Row[];
    const open = (row: Row) => row.status === "open" || row.status === "waiting";
    return rows
      .sort((a, b) => Number(open(b)) - Number(open(a)) || String(b.updated_at).localeCompare(String(a.updated_at)))
      .map((row) => {
        const { responsibilityId: _responsibility, ...assignment } = toAssignment(row);
        return assignment;
      });
  }

  childrenOf(parentId: string): Array<Assignment & { responsibilityId: string | null }> {
    const rows = this.db.prepare(`${ASSIGNMENT_SELECT} WHERE x.parent_id = ? ORDER BY x.created_at, x.id`).all(parentId) as Row[];
    return rows.map(toAssignment);
  }

  /** Assignments in these states, such as open ones to pick up after a restart. */
  assignmentsIn(statuses: AssignmentStatus[]): Array<Assignment & { responsibilityId: string | null }> {
    const rows = this.db
      .prepare(`${ASSIGNMENT_SELECT} WHERE x.status IN (${statuses.map(() => "?").join(", ")}) ORDER BY x.created_at, x.id`)
      .all(...statuses) as Row[];
    return rows.map(toAssignment);
  }

  countAssignments(filter: { requesterId?: string; ownerId?: string; kind?: AssignmentKind; statuses: AssignmentStatus[] }): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS n FROM assignments
         WHERE status IN (${filter.statuses.map(() => "?").join(", ")})
           AND (? IS NULL OR requester_id = ?) AND (? IS NULL OR owner_id = ?) AND (? IS NULL OR kind = ?)`,
      )
      .get(
        ...filter.statuses,
        filter.requesterId ?? null,
        filter.requesterId ?? null,
        filter.ownerId ?? null,
        filter.ownerId ?? null,
        filter.kind ?? null,
        filter.kind ?? null,
      ) as { n: number };
    return Number(row.n);
  }

  /** Records a task's work in a project: its copy, and then what changed and what the operator decided. */
  setProjectWork(id: string, work: ProjectWork | null) {
    this.db.prepare("UPDATE assignments SET project_work = ?, updated_at = ? WHERE id = ?").run(work ? JSON.stringify(work) : null, this.timestamp(), id);
    return this.getAssignment(id)!;
  }

  updateAssignment(id: string, update: { status?: AssignmentStatus; result?: string | null; review?: string | null; runStarted?: boolean }) {
    this.db
      .prepare(
        `UPDATE assignments SET
           status = COALESCE(?, status),
           result = CASE WHEN ? THEN ? ELSE result END,
           review = CASE WHEN ? THEN ? ELSE review END,
           runs_used = runs_used + ?,
           updated_at = ?
         WHERE id = ?`,
      )
      .run(
        update.status ?? null,
        update.result !== undefined ? 1 : 0,
        update.result ?? null,
        update.review !== undefined ? 1 : 0,
        update.review ?? null,
        update.runStarted ? 1 : 0,
        this.timestamp(),
        id,
      );
    return this.getAssignment(id)!;
  }

  // Views -------------------------------------------------------------------

  addView(view: Pick<View, "kind" | "agentId" | "runId" | "title" | "program" | "outside"> & { dashboardSource?: ServiceSource; decisionItemId?: number }): View {
    const id = crypto.randomUUID();
    const at = this.timestamp();
    this.db
      .prepare("INSERT INTO views (id, kind, agent_id, run_id, title, program, outside, created_at, updated_at, dashboard_source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, view.kind, view.agentId, view.runId, view.title, view.program, view.outside, at, at, view.dashboardSource ? JSON.stringify(view.dashboardSource) : null);
    if (view.decisionItemId) this.db.prepare("UPDATE views SET decision_item_id = ?, decision_version = (SELECT source_version FROM items WHERE id = ?) WHERE id = ?")
      .run(view.decisionItemId, view.decisionItemId, id);
    return this.getView(id)!;
  }

  drafts(): LocalDraft[] {
    return this.db.prepare("SELECT draft FROM local_drafts ORDER BY rowid DESC").all().map(row => JSON.parse(String(row.draft)));
  }

  // The caller commits the receipt, draft and queue transition in the same transaction.
  saveDraft(view: View, draft: LocalDraft) {
    const item = view.decisionItemId ? this.getItem(view.decisionItemId) : null;
    if (view.decisionItemId && !item) return false;
    if (item) {
      const current = this.findItem(item.responsibilityId, item.sourceKey);
      const pinned = this.db.prepare("SELECT decision_version FROM views WHERE id = ?").get(view.id);
      if (!current || !current.needsOperator || current.sourceVersion !== pinned?.decision_version || !this.closeItem(item.id, "resolved", `Local draft ${draft.receiptId}`)) return false;
    }
    this.db.prepare("INSERT INTO local_drafts (view_id, receipt_id, draft, previous_state) VALUES (?, ?, ?, ?)")
      .run(view.id, draft.receiptId, JSON.stringify(draft), item?.state ?? null);
    return true;
  }

  removeDraft(receiptId: string) {
    const row = this.db.prepare("DELETE FROM local_drafts WHERE receipt_id = ? RETURNING view_id, previous_state").get(receiptId);
    if (!row) return null;
    const viewId = String(row.view_id);
    const itemId = this.getView(viewId)?.decisionItemId;
    if (itemId && row.previous_state) {
      this.db.prepare(`UPDATE items SET state = ?, resolution = NULL, updated_at = ?
        WHERE id = ? AND state = 'resolved' AND resolution = ? AND source_version = (SELECT decision_version FROM views WHERE id = ?)`)
        .run(String(row.previous_state), this.timestamp(), itemId, `Local draft ${receiptId}`, viewId);
    }
    return { viewId, itemId };
  }

  getView(id: string): View | null {
    const row = this.db.prepare("SELECT * FROM views WHERE id = ?").get(id) as Row | undefined;
    return row ? toView(row) : null;
  }

  /** A new version of a view, such as a dashboard its author changed. */
  updateView(id: string, update: Pick<View, "runId" | "title" | "program"> & { dashboardSource?: ServiceSource | null }): View {
    this.db.prepare(
      "UPDATE views SET run_id = ?, title = ?, program = ?, updated_at = ?, dashboard_source = CASE WHEN ? THEN ? ELSE dashboard_source END WHERE id = ?",
    ).run(update.runId, update.title, update.program, this.timestamp(), update.dashboardSource !== undefined ? 1 : 0,
      update.dashboardSource ? JSON.stringify(update.dashboardSource) : null, id);
    return this.getView(id)!;
  }

  dashboardSourceOf(id: string): ServiceSource | null {
    const row = this.db.prepare("SELECT dashboard_source FROM views WHERE id = ? AND kind = 'dashboard'").get(id) as Row | undefined;
    return row?.dashboard_source ? JSON.parse(String(row.dashboard_source)) as ServiceSource : null;
  }

  viewsOfRun(runId: string): View[] {
    return (this.db.prepare("SELECT * FROM views WHERE run_id = ? ORDER BY created_at, rowid").all(runId) as Row[]).map(toView);
  }

  /** Puts the views the runs handed in, and haven't shown yet, under a posted message. */
  attachViews(runIds: string[], messageId: number): View[] {
    if (!runIds.length) return [];
    const marks = runIds.map(() => "?").join(", ");
    this.db.prepare(`UPDATE views SET message_id = ? WHERE kind <> 'dashboard' AND message_id IS NULL AND run_id IN (${marks})`).run(messageId, ...runIds);
    return (this.db.prepare("SELECT * FROM views WHERE message_id = ? ORDER BY created_at, rowid").all(messageId) as Row[]).map(toView);
  }

  dashboards(): View[] {
    return (this.db.prepare("SELECT * FROM views WHERE kind = 'dashboard' ORDER BY updated_at DESC, rowid DESC").all() as Row[]).map(toView);
  }

  findDashboard(agentId: string, title: string): View | null {
    const row = this.db.prepare("SELECT * FROM views WHERE kind = 'dashboard' AND agent_id = ? AND title = ? COLLATE NOCASE").get(agentId, title) as Row | undefined;
    return row ? toView(row) : null;
  }

  /** Dashboards, and the views under the given messages. */
  listViews(messageIds: number[]): View[] {
    const marks = messageIds.map(() => "?").join(", ");
    const shown = messageIds.length
      ? (this.db.prepare(`SELECT * FROM views WHERE message_id IN (${marks}) ORDER BY created_at, rowid`).all(...messageIds) as Row[]).map(toView)
      : [];
    const decisions = this.db.prepare(`SELECT views.* FROM views JOIN items ON items.id = views.decision_item_id
      WHERE (items.state IN ('new','open') OR EXISTS (SELECT 1 FROM local_drafts d WHERE d.view_id = views.id)) AND items.source_version = views.decision_version ORDER BY views.rowid DESC`).all() as Row[];
    return [...this.dashboards(), ...shown.filter(view => !view.decisionItemId), ...decisions.map(toView)];
  }

  removeView(id: string): boolean {
    return this.db.prepare("DELETE FROM views WHERE id = ?").run(id).changes > 0;
  }

  // Office data for dashboards ------------------------------------------------

  /** Items, newest first, optionally of some responsibilities, in some states, or first seen since a time. */
  queryItems(filter: { responsibilityIds?: string[]; states: ItemState[]; since?: string; needsOperator?: boolean; limit: number }): Item[] {
    const where = [`state IN (${filter.states.map(() => "?").join(", ")})`];
    const values: SQLInputValue[] = [...filter.states];
    if (filter.responsibilityIds) {
      if (!filter.responsibilityIds.length) return [];
      where.push(`responsibility_id IN (${filter.responsibilityIds.map(() => "?").join(", ")})`);
      values.push(...filter.responsibilityIds);
    }
    if (filter.since) {
      where.push("first_seen_at >= ?");
      values.push(filter.since);
    }
    if (filter.needsOperator !== undefined) {
      where.push("needs_operator = ?");
      values.push(filter.needsOperator ? 1 : 0);
    }
    const rows = this.db.prepare(`SELECT * FROM items WHERE ${where.join(" AND ")} ORDER BY first_seen_at DESC, id DESC LIMIT ?`).all(...values, filter.limit) as Row[];
    return rows.map(toItem);
  }

  /** Runs queued since a time, newest first, optionally of one agent or kind. */
  queryRuns(filter: { agentId?: string; kind?: RunKind; since: string; limit: number }): Run[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM runs WHERE queued_at >= ? AND (? IS NULL OR agent_id = ?) AND (? IS NULL OR kind = ?)
         ORDER BY queued_at DESC, rowid DESC LIMIT ?`,
      )
      .all(filter.since, filter.agentId ?? null, filter.agentId ?? null, filter.kind ?? null, filter.kind ?? null, filter.limit) as Row[];
    return rows.map(toRun);
  }

  /** Assignments created since a time, newest first. */
  assignmentsSince(since: string): Assignment[] {
    const rows = this.db.prepare(`${ASSIGNMENT_SELECT} WHERE x.created_at >= ? ORDER BY x.created_at DESC, x.id`).all(since) as Row[];
    return rows.map(toAssignment);
  }

  // Settings ----------------------------------------------------------------

  getSetting(key: string): string | null {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  setSetting(key: string, value: string) {
    this.db
      .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
      .run(key, value);
  }

  // Credentials: sealed by the credential vault, never readable here -------------------------

  getCredential(name: string): string | null {
    const row = this.db.prepare("SELECT sealed FROM credentials WHERE name = ?").get(name) as { sealed: string } | undefined;
    return row?.sealed ?? null;
  }

  setCredential(name: string, sealed: string) {
    this.db
      .prepare("INSERT INTO credentials (name, sealed, updated_at) VALUES (?, ?, ?) ON CONFLICT (name) DO UPDATE SET sealed = excluded.sealed, updated_at = excluded.updated_at")
      .run(name, sealed, new Date().toISOString());
  }

  deleteCredential(name: string) {
    this.db.prepare("DELETE FROM credentials WHERE name = ?").run(name);
  }

  /** Drops every credential, such as when the key that sealed them can't be opened any more. */
  clearCredentials() {
    this.db.exec("DELETE FROM credentials");
  }
}

function toAgentRecord(row: Row): AgentRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    title: String(row.title),
    description: String(row.description),
    workingStyle: String(row.working_style),
    avatar: String(row.avatar) || String(row.id),
    role: row.role as AgentRole,
    managerId: row.manager_id as string | null,
    profile: row.profile as RunProfile,
    charter: String(row.charter),
    status: row.status as AgentRecord["status"],
    hiredAt: String(row.created_at),
    model: (row.model as string | null) ?? null,
    effort: (row.effort as string | null) ?? null,
    trustedDeveloper: row.trusted_developer === 1,
  };
}

const MEETING_SELECT = "SELECT m.*, c.title FROM meetings m JOIN conversations c ON c.id = m.id";

function toMeetingOutcome(row: Row): MeetingOutcome {
  return {
    id: Number(row.id),
    summary: String(row.summary),
    decisions: JSON.parse(String(row.decisions)) as string[],
    tasks: JSON.parse(String(row.tasks)) as MeetingTask[],
    fromSourceData: Number(row.from_source_data) === 1,
    status: row.status as MeetingOutcomeStatus,
    createdAt: String(row.created_at),
    decidedAt: row.decided_at as string | null,
  };
}

function publicConversation(record: ConversationRecord): Conversation {
  const { contextId: _id, contextFingerprint: _fingerprint, sourceData: _data, seenMessageId: _seen, ...conversation } = record;
  return conversation;
}

function toConversation(row: Row): ConversationRecord {
  return {
    id: String(row.id),
    agentId: String(row.agent_id),
    title: String(row.title),
    kind: String(row.kind) as ConversationKind,
    createdAt: String(row.created_at),
    contextId: row.context_id as string | null,
    contextFingerprint: row.context_fingerprint as string | null,
    sourceData: Number(row.source_data) === 1,
    seenMessageId: Number(row.seen_message_id ?? 0),
  };
}

function toMessage(row: Row): ChatMessage {
  return {
    id: Number(row.id),
    conversationId: String(row.conversation_id),
    author: row.author as ChatMessage["author"],
    agentId: row.agent_id as string | null,
    kind: row.kind as MessageKind,
    body: String(row.body),
    runId: row.run_id as string | null,
    refId: row.ref_id as string | null,
    createdAt: String(row.created_at),
  };
}

function toRun(row: Row): Run {
  return {
    id: String(row.id),
    agentId: String(row.agent_id),
    responsibilityId: row.responsibility_id as string | null,
    assignmentId: row.assignment_id as string | null,
    kind: row.kind as RunKind,
    title: String(row.title),
    state: row.state as RunState,
    turns: Number(row.turns),
    usage: {
      inputTokens: Number(row.input_tokens),
      cachedInputTokens: Number(row.cached_input_tokens),
      outputTokens: Number(row.output_tokens),
    },
    error: row.error as string | null,
    queuedAt: String(row.queued_at),
    startedAt: row.started_at as string | null,
    finishedAt: row.finished_at as string | null,
    model: (row.model as string | null) ?? null,
    effort: (row.effort as string | null) ?? null,
    costUsd: row.cost_usd === null || row.cost_usd === undefined ? null : Number(row.cost_usd),
    mandateId: (row.mandate_id as string | null) ?? null,
  };
}

export interface Occurrence {
  id: string;
  routineId: string;
  scheduledFor: string;
  status: "pending" | "running" | "waiting" | "delivered" | "failed" | "skipped";
  attempts: number;
  runId: string | null;
  detail: string | null;
  /** When a waiting or failed occurrence runs again. Null means it won't. */
  retryAt: string | null;
  updatedAt: string;
}

function toOccurrence(row: Row): Occurrence {
  return {
    id: String(row.id),
    routineId: String(row.routine_id),
    scheduledFor: String(row.scheduled_for),
    status: row.status as Occurrence["status"],
    attempts: Number(row.attempts),
    runId: row.run_id as string | null,
    detail: row.detail as string | null,
    retryAt: row.retry_at as string | null,
    updatedAt: String(row.updated_at),
  };
}

function toResponsibility(row: Row): Responsibility {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    title: String(row.title),
    scope: String(row.scope),
    standingInstructions: String(row.standing_instructions),
    expiresAt: row.expires_at as string | null,
    status: row.status as Responsibility["status"],
    endedAt: row.ended_at as string | null,
  };
}

function toServiceRecord(row: Row): ServiceRecord {
  const config = JSON.parse(String(row.config)) as ServiceConfig;
  return {
    id: String(row.id),
    kind: config.kind,
    name: String(row.name),
    config,
    status: row.status as ServiceStatus,
    detail: row.detail as string | null,
    tools: JSON.parse(String(row.tools)) as ServiceTool[],
    reason: row.reason as string | null,
    proposedBy: row.proposed_by as string | null,
    runId: row.run_id as string | null,
    unsafe: row.unsafe ? (JSON.parse(String(row.unsafe)) as UnsafeGrant) : null,
    chiefLook: (row.chief_look as ChiefLook | null) ?? null,
    checkedAt: row.checked_at as string | null,
    decidedAt: row.decided_at as string | null,
    createdAt: String(row.created_at),
  };
}

function toServiceGrant(row: Row): ServiceGrant {
  return {
    id: Number(row.id),
    agentId: String(row.agent_id),
    serviceId: String(row.service_id),
    operation: String(row.operation),
    unsafe: row.unsafe as string | null,
    grantedAt: String(row.granted_at),
    lastUsedAt: row.last_used_at as string | null,
  };
}

function webGrantFrom(sites: unknown, live: unknown): WebGrant {
  return { sites: JSON.parse(String(sites)) as string[], ...(Number(live) === 1 && { live: true }) };
}

function toConnection(row: Row): SourceConnection {
  const config = JSON.parse(String(row.config)) as { path: string; pattern?: string | null; reader?: string | null; service?: ServiceSource | null };
  return {
    id: String(row.id),
    kind: row.kind as SourceKind,
    label: String(row.label),
    path: config.path,
    pattern: config.pattern ?? null,
    reader: config.reader ?? null,
    service: config.service ?? null,
    status: row.status as SourceConnection["status"],
    detail: row.detail as string | null,
    verifiedAt: row.verified_at as string | null,
  };
}

function toPolicy(row: Row): PolicyVersion {
  return {
    id: Number(row.id),
    body: String(row.body),
    authorId: row.author_id as string | null,
    reason: row.reason as string | null,
    basedOn: row.based_on === null ? null : Number(row.based_on),
    status: String(row.status) as PolicyVersion["status"],
    fromSourceData: Number(row.from_source_data) === 1,
    outcome: row.outcome as string | null,
    createdAt: String(row.created_at),
    decidedAt: row.decided_at as string | null,
  };
}

/** What the staff review counts for one supervisor. */
export interface StaffNumbers {
  /** Runs by kind: how many finished, failed, or are still in progress. */
  runs: Record<string, { done: number; failed: number; other: number }>;
  usage: Usage;
  /** Report runs that finished without filing a report. */
  reportsWithoutReport: number;
  items: Record<"needsOperator" | "worthKnowing", { found: number; open: number; resolved: number; dismissed: number }>;
  /** When it last found anything, ever. */
  lastItemAt: string | null;
  /** Questions and tasks it is still working on. */
  openAssignments: number;
}

const STAFF_CHANGE_SELECT = "SELECT c.*, r.title AS responsibility_title FROM staff_changes c JOIN responsibilities r ON r.id = c.responsibility_id";

function toOfficeChange(row: Row): OfficeChange {
  return {
    id: Number(row.id),
    change: { kind: String(row.kind), ...(JSON.parse(String(row.detail)) as object) } as OfficeChangeDetail,
    targets: JSON.parse(String(row.targets)) as OfficeChangeTarget[],
    headline: String(row.headline),
    reason: String(row.reason),
    proposedBy: String(row.proposed_by),
    runId: row.run_id as string | null,
    fromSourceData: Number(row.from_source_data) === 1,
    waitsBecause: row.waits_because as string | null,
    unsafe: row.unsafe as string | null,
    status: String(row.status) as OfficeChangeStatus,
    outcome: row.outcome as string | null,
    createdAt: String(row.created_at),
    decidedAt: row.decided_at as string | null,
  };
}

function toStaffChange(row: Row): StaffChange {
  return {
    id: Number(row.id),
    agentId: String(row.agent_id),
    agentName: String(row.agent_name),
    responsibilityId: String(row.responsibility_id),
    responsibilityTitle: String(row.responsibility_title),
    change: { kind: String(row.kind), ...(JSON.parse(String(row.detail)) as object) } as StaffChangeDetail,
    reason: String(row.reason),
    proposedBy: String(row.proposed_by),
    runId: row.run_id as string | null,
    fromSourceData: Number(row.from_source_data) === 1,
    status: String(row.status) as StaffChange["status"],
    outcome: row.outcome as string | null,
    createdAt: String(row.created_at),
    decidedAt: row.decided_at as string | null,
  };
}

function toRoutine(row: Row): Routine {
  return {
    id: String(row.id),
    kind: row.kind as RoutineKind,
    ownerId: String(row.owner_id),
    responsibilityId: row.responsibility_id as string | null,
    title: String(row.title),
    trigger: JSON.parse(String(row.trigger)) as RoutineTrigger,
    timezone: String(row.timezone),
    paused: Boolean(row.paused),
    nextRunAt: null,
  };
}

/** What a team proposal holds beyond its record. */
export type TeamPayload = Pick<TeamProposal, "memberIds" | "projects" | "workerModel" | "unsafe" | "reason">;

function toTeam(row: Row): TeamProposal {
  const payload = JSON.parse(String(row.payload)) as TeamPayload;
  return {
    id: String(row.id),
    proposedBy: String(row.proposed_by),
    ...payload,
    status: row.status as TeamProposal["status"],
    outcome: row.outcome as string | null,
    createdAt: String(row.created_at),
    decidedAt: row.decided_at as string | null,
  };
}

function toProposal(row: Row): Proposal {
  return {
    id: String(row.id),
    kind: "recruit_supervisor",
    proposedBy: String(row.proposed_by),
    payload: JSON.parse(String(row.payload)) as RecruitProposal,
    status: row.status as Proposal["status"],
    outcome: row.outcome as string | null,
    createdAt: String(row.created_at),
    decidedAt: row.decided_at as string | null,
  };
}

export function codeHash(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

function toReader(row: Row): StaffReaderRecord {
  const samples = JSON.parse(String(row.samples)) as Array<{ name: string; text: string }>;
  return {
    id: String(row.id),
    name: String(row.name),
    format: String(row.format),
    pattern: String(row.pattern),
    sampleNames: samples.map((sample) => sample.name),
    samples,
    status: row.status as StaffReaderStatus,
    code: row.code as string | null,
    codeHash: row.code_hash as string | null,
    approvedHash: row.approved_hash as string | null,
    notes: row.notes as string | null,
    authorId: row.author_id as string | null,
    authorName: row.author_name as string | null,
    requesterId: String(row.requester_id),
    assignmentId: row.assignment_id as string | null,
    approvedAt: row.approved_at as string | null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

const ASSIGNMENT_SELECT = `SELECT x.*, r.name AS requester_name, o.name AS owner_name
  FROM assignments x JOIN agents r ON r.id = x.requester_id JOIN agents o ON o.id = x.owner_id`;

function toAssignment(row: Row): Assignment & { responsibilityId: string | null } {
  return {
    id: String(row.id),
    kind: row.kind as AssignmentKind,
    requesterId: String(row.requester_id),
    requesterName: String(row.requester_name),
    ownerId: String(row.owner_id),
    ownerName: String(row.owner_name),
    parentId: row.parent_id as string | null,
    conversationId: row.conversation_id as string | null,
    responsibilityId: row.responsibility_id as string | null,
    title: String(row.title),
    brief: String(row.brief),
    status: row.status as AssignmentStatus,
    runBudget: Number(row.run_budget),
    runsUsed: Number(row.runs_used),
    result: row.result as string | null,
    review: row.review as string | null,
    projectWork: row.project_work ? (JSON.parse(String(row.project_work)) as ProjectWork) : null,
    ...(row.trusted_developer === 1 && { trustedDeveloper: true }),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function toView(row: Row): View {
  return {
    id: String(row.id),
    kind: row.kind as View["kind"],
    ...(row.decision_item_id != null && { decisionItemId: Number(row.decision_item_id) }),
    agentId: String(row.agent_id),
    runId: (row.run_id as string | null) ?? null,
    messageId: row.message_id === null || row.message_id === undefined ? null : Number(row.message_id),
    title: String(row.title),
    program: String(row.program),
    outside: row.outside === "load" ? "load" : "ask",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function toItem(row: Row): Item {
  return {
    id: Number(row.id),
    responsibilityId: String(row.responsibility_id),
    sourceKey: String(row.source_key),
    title: String(row.title),
    detail: String(row.detail),
    urgency: row.urgency as Urgency,
    needsOperator: Number(row.needs_operator) === 1,
    state: row.state as ItemState,
    firstSeenAt: String(row.first_seen_at),
    lastReportedAt: row.last_reported_at as string | null,
    resolution: row.resolution as string | null,
    updatedAt: String(row.updated_at),
    link: (row.link as string | null) ?? null,
  };
}
