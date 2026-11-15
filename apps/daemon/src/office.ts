import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  ActivityKind,
  Agent,
  ChatMessage,
  ChatResponse,
  Conversation,
  Item,
  MessageKind,
  ModelChoice,
  ModelOption,
  OfficeStats,
  ProviderStatus,
  Responsibility,
  Run,
  RunKind,
  RunState,
  RuntimeStatus,
  StaffProfile,
  StateSnapshot,
  WebGrant,
} from "@aihub/shared";
import { ConflictError, InvalidRequestError, NotFoundError } from "./errors.ts";
import { EventBus } from "./events.ts";
import { Gateway, type GatewayTool } from "./gateway/gateway.ts";
import { OFFICE_TOOLS } from "./gateway/tools.ts";
import { RunQueue } from "./queue.ts";
import { ContextUnavailableError, type AgentRuntime, type ConnectorRuntime, type ContextOptions, type ModelSetting, type TurnBlocker, type TurnResult } from "./runtime/types.ts";
import { defaultModel, describeModel, modelChoiceProblem, resolveModel } from "./staff/models.ts";
import { DAILY_TURN_LIMIT, DAILY_TURN_RANGE, SUPERVISOR_LIMIT } from "./limits.ts";
import { Notebook } from "./notes/notebook.ts";
import { briefingText, sectionForChat } from "./briefing/briefing.ts";
import { CHIEF_OF_STAFF, CHIEF_OF_STAFF_CONVERSATION_ID } from "./staff/chief-of-staff.ts";
import { DIRECT_CHAT_INSTRUCTIONS } from "./staff/supervisor.ts";
import { instructionsFor } from "./staff/identity.ts";
import { describeWeb, normalizeSites, webAccessOf } from "./staff/web.ts";
import { Delegation } from "./staff/delegation.ts";
import { Toolsmith } from "./staff/toolsmith.ts";
import { Views } from "./views/views.ts";
import { proposeSupervisor } from "./staff/proposals.ts";
import { proposePolicy } from "./staff/policy.ts";
import { StaffReview } from "./staff/review.ts";
import { proposeStaffChange } from "./staff/staff-changes.ts";
import { Services } from "./services/services.ts";
import { Meetings } from "./staff/meetings.ts";
import type { SourceContext } from "./sources/source.ts";
import type { Scheduler } from "./scheduler.ts";
import { NO_PLATFORM, type Platform } from "./platform.ts";
import type { AgentRecord, ConversationRecord, Store } from "./store/store.ts";
import { addDays, isWeekday, localDate, scheduledTime, TIMEZONE, zonedInstant } from "./time.ts";

export { ConflictError, InvalidRequestError, NotFoundError } from "./errors.ts";

/** One background turn for an agent. */
export interface Task {
  agentId: string;
  kind: RunKind;
  title: string;
  /** Instructions for this kind of run, added to the agent's charter. */
  instructions: string;
  /** The assembled context: what the agent needs to know, built from records by code. */
  input: string;
  /** Use a run the caller already opened, such as a briefing that was collecting first. */
  runId?: string;
  timeoutMs?: number;
  /** The responsibility the run works under. The gateway refuses its tools once that has ended. */
  responsibilityId?: string | null;
  /** The input holds source data or reports written from it, so the run's notes count as source data. */
  sourceData?: boolean;
  /** The question or task the run works on. */
  assignmentId?: string | null;
  /** Whether the run reads the agent's notes first. True when left out. */
  memory?: boolean;
  /** The operator is following it, such as a meeting turn, so it goes ahead of background work. */
  lane?: "interactive" | "background";
  /** The conversation its reply streams into as it is written, such as a meeting's. */
  conversationId?: string;
  /** Whether a staff member with web search may search in this run. True when left out. */
  web?: boolean;
}

/** What a chat turn answers: the operator's message, or news AiHub brings to the conversation. */
interface ChatPrompt {
  text: string;
  /** Introduces `text` when a rebuilt context replays the earlier messages first. */
  label: string;
  /** The message `text` came from, left out of the replayed history. */
  messageId: number | null;
  journal: string;
  sourceData: boolean;
}

/** What a chat turn sends into its thread. */
interface ThreadInput {
  contextId: string;
  input: string;
  /** The thread holds source data, so the turn counts as source data. */
  sourceData: boolean;
  /** The newest message the thread will have taken in once the turn runs. */
  seenMessageId: number;
}

/** At most this many posted messages are brought into a turn at once. */
const POSTED_LIMIT = 5;
/** Where the operator's turn budget for the day is kept. */
const TURN_LIMIT_SETTING = "daily_turn_limit";
/** How long the runtime's list of models is kept before it is read again. */
const MODEL_CATALOG_TTL_MS = 60 * 60_000;

export interface TaskOutcome {
  run: Run;
  /** The agent's final message. */
  text: string;
  /** Why the turn couldn't run, when waiting may fix it. */
  blocker: TurnBlocker | null;
  /** Who ran the turn, such as "Codex" or "Claude", when the runtime says. */
  provider?: string | null;
}

/** Why a provider, such as Codex, can't run a turn now, when waiting may fix it. */
export interface Blocked {
  blocker: TurnBlocker;
  /** What stands in the way, for the operator. */
  detail: string;
  /** When the plan's usage resets, if that is what stands in the way. */
  resetsAt: Date | null;
  /** How to sign in, as a sentence, when a sign-in is what stands in the way. */
  signIn?: string | null;
}

/** The provider a runtime is when its catalog names none. */
const ONLY_PROVIDER = "Codex";

function blockedDetail(blocker: TurnBlocker, provider: string): string {
  switch (blocker) {
    case "usage":
      return `The ${provider} plan's usage is used up`;
    case "signed_out":
      return `${provider} isn't signed in`;
    case "offline":
      return `${provider} can't reach the internet`;
    case "busy":
      return `${provider} is busy`;
  }
}

export interface OfficeOptions {
  store: Store;
  runtime: AgentRuntime;
  tools?: GatewayTool[];
  queue?: RunQueue;
  /** How many earlier messages to replay when a chat's context has to be rebuilt. */
  historyLimit?: number;
  turnTimeoutMs?: number;
  /** The notes vault. Without one, the office keeps notes in a temporary folder. */
  vaultDir?: string;
  /** Notifications, staying awake, and waking the PC. Nothing, when left out. */
  platform?: Platform;
  /** Where services are reached. Left out, the runtime's own connectors, as in the fake office. */
  connectors?: ConnectorRuntime | null;
}

/**
 * The staff engine as far as Milestone 1 goes: the Chief of Staff chat on top of the store, the
 * runtime, the gateway, and the run queue. Every change is recorded first and then published.
 */
export class Office {
  readonly bus = new EventBus();
  readonly store: Store;
  readonly gateway: Gateway;
  readonly queue: RunQueue;
  readonly notebook: Notebook;
  private readonly runtime: AgentRuntime;
  private readonly historyLimit: number;
  private readonly turnTimeoutMs: number | undefined;
  /** Contexts started or resumed by this daemon process, so they need no resume before a turn. */
  private readonly liveContexts = new Set<string>();
  /** The chat each turn in progress replies in, so what it hands in lands where the operator is talking. */
  private readonly chats = new Map<string, string>();
  private catalog: { models: ModelOption[]; at: number } | null = null;
  private catalogLoading: Promise<ModelOption[]> | null = null;
  private lastRuntimeStatus: RuntimeStatus | null = null;
  /** Set by the daemon once it schedules routines. */
  scheduler: Scheduler | null = null;
  readonly platform: Platform;
  readonly delegation: Delegation;
  readonly toolsmith: Toolsmith;
  readonly views: Views;
  readonly staffReview: StaffReview;
  readonly services: Services;
  readonly meetings: Meetings;

  constructor(options: OfficeOptions) {
    this.store = options.store;
    this.runtime = options.runtime;
    this.queue = options.queue ?? new RunQueue();
    this.historyLimit = options.historyLimit ?? 20;
    this.turnTimeoutMs = options.turnTimeoutMs;
    this.platform = options.platform ?? NO_PLATFORM;
    const vaultDir = options.vaultDir ?? mkdtempSync(join(tmpdir(), "aihub-vault-"));
    this.notebook = new Notebook(vaultDir, this.store, (note) => this.bus.publish({ type: "note", note }));
    this.delegation = new Delegation(this);
    this.toolsmith = new Toolsmith(this);
    this.views = new Views(this);
    this.staffReview = new StaffReview(this);
    this.services = new Services(this, options.connectors !== undefined ? options.connectors : (options.runtime.connectors ?? null));
    this.meetings = new Meetings(this);
    this.gateway = new Gateway(this.store, options.tools ?? OFFICE_TOOLS, (entry) => this.bus.publish({ type: "activity", entry }), {
      notebook: this.notebook,
      proposeSupervisor: (caller, proposal) => proposeSupervisor(this, caller, proposal),
      proposePolicy: (caller, input) => proposePolicy(this, caller, input),
      proposeStaffChange: (caller, input) => proposeStaffChange(this, caller, input),
      models: () => this.models(),
      delegation: this.delegation,
      toolsmith: this.toolsmith,
      views: this.views,
      sourceContext: () => this.sourceContext(),
      services: this.services,
      meetings: this.meetings,
    });
  }

  /** What source adapters get from the office: the readers staff wrote and the operator approved. */
  sourceContext(now = new Date()): SourceContext {
    return { now, staffReader: (id) => this.toolsmith.approved(id), callService: (serviceId, operation, args) => this.services.call(serviceId, operation, args) };
  }

  /** For checking a proposed source before approval: a reader handed in but not yet approved runs too, in the sandbox. */
  candidateSourceContext(now = new Date()): SourceContext {
    return { now, staffReader: (id) => this.toolsmith.candidate(id), callService: (serviceId, operation, args) => this.services.call(serviceId, operation, args) };
  }

  /** Seeds the Chief of Staff and closes out runs that a restart interrupted. */
  start() {
    this.store.upsertAgent(CHIEF_OF_STAFF);
    this.store.ensureConversation({ id: CHIEF_OF_STAFF_CONVERSATION_ID, agentId: CHIEF_OF_STAFF.id, title: CHIEF_OF_STAFF.name });
    for (const run of this.store.failUnfinishedRuns("The daemon stopped before this run finished.")) {
      this.activity(run.agentId, run.id, "run_failed", `${run.title}: stopped by a daemon restart`);
    }
    this.syncProfiles();
    // Every office has the morning briefing, on weekdays until the operator adds weekends. It runs once a supervisor reports to it.
    const routines = this.store.listRoutines().filter((routine) => routine.ownerId === CHIEF_OF_STAFF.id && scheduledTime(routine.trigger) !== null);
    if (!routines.some((routine) => routine.kind === "briefing")) {
      this.store.createRoutine({
        ownerId: CHIEF_OF_STAFF.id,
        responsibilityId: null,
        title: "Morning briefing",
        trigger: { type: "weekdays", time: "07:00" },
        timezone: TIMEZONE,
        dailyTurnBudget: 6,
      });
    }
    // And the standup, off until the operator turns it on: after the briefing, so there is news to share.
    if (!routines.some((routine) => routine.kind === "standup")) {
      this.store.createRoutine({
        kind: "standup",
        ownerId: CHIEF_OF_STAFF.id,
        responsibilityId: null,
        title: "Standup",
        trigger: { type: "weekdays", time: "09:00" },
        timezone: TIMEZONE,
        // Every supervisor once and the chair, in the first round.
        dailyTurnBudget: SUPERVISOR_LIMIT + 1,
        paused: true,
      });
    }
    this.delegation.resume();
    this.meetings.resume();
  }

  /** Writes every staff member's profile note from its record. */
  syncProfiles() {
    for (const agent of this.store.listAgents()) this.notebook.syncProfile(agent.id);
  }

  /** The operator edits a staff member's name, title, job description, or working style. */
  updateProfile(agentId: string, profile: Partial<StaffProfile>): Agent {
    if (!this.store.getAgentRecord(agentId)) throw new NotFoundError(`No agent ${agentId}`);
    if (profile.name !== undefined && this.store.isNameTaken(profile.name, agentId)) {
      throw new ConflictError(`Someone on staff is already called ${profile.name}.`);
    }
    const agent = this.store.updateProfile(agentId, profile)!;
    this.notebook.syncProfile(agentId);
    this.bus.publish({ type: "agent", agent });
    return agent;
  }

  /** A provider's usage window, as the runtime reports it; the office default's provider when none is named. */
  usageLimits(provider?: string) {
    return this.runtime.usageLimits(provider);
  }

  /**
   * The providers staff run on, such as Codex and Claude, the office default's first: it also carries
   * the services. A staff member on a model of another provider brings that one in.
   */
  async providersInUse(): Promise<string[]> {
    const catalog = await this.models().catch(() => this.knownModels());
    const providerOf = (model: string | undefined) => catalog.find((option) => option.id === model)?.provider ?? ONLY_PROVIDER;
    const names = new Set([providerOf(defaultModel(catalog)?.id)]);
    for (const agent of this.store.listAgents()) {
      const setting = resolveModel(agent, catalog);
      if (setting) names.add(providerOf(setting.model));
    }
    return [...names];
  }

  /**
   * Checks, without a model turn, whether every provider staff run on could run one now: it answers,
   * someone is signed in, and the plan has usage left. Codex can't even say who is signed in without
   * reaching the service, so a check that fails counts as offline.
   */
  async readiness(): Promise<Blocked | null> {
    const { providers } = await this.checkRuntime();
    for (const status of providers) {
      if (status.unavailable) return { blocker: "offline", detail: status.detail, resetsAt: null };
      if (!status.signedIn) return { blocker: "signed_out", detail: blockedDetail("signed_out", status.provider), resetsAt: null, signIn: status.signIn };
    }
    for (const { provider } of providers) {
      const usage = await this.runtime.usageLimits(provider).catch(() => null);
      if (usage?.exhausted) return { blocker: "usage", detail: blockedDetail("usage", provider), resetsAt: usage.resetsAt };
    }
    return null;
  }

  /** Describes a blocker a turn ran into, with when usage resets if that is the one. */
  async blocked(blocker: TurnBlocker, provider?: string | null): Promise<Blocked> {
    const name = provider ?? (await this.providersInUse())[0]!;
    const usage = blocker === "usage" ? await this.runtime.usageLimits(name).catch(() => null) : null;
    const known = this.lastRuntimeStatus?.providers?.find((status) => status.provider === name);
    const signIn = blocker === "signed_out" ? (known?.signIn ?? (await this.runtime.account(name).catch(() => null))?.signIn ?? null) : null;
    return { blocker, detail: blockedDetail(blocker, name), resetsAt: usage?.resetsAt ?? null, ...(signIn && { signIn }) };
  }

  /** Who the providers last said is signed in, or null before they were asked. */
  get runtimeStatus(): RuntimeStatus | null {
    return this.lastRuntimeStatus;
  }

  /** Asks the runtime who is signed in and publishes the answer. */
  async refreshRuntimeStatus(): Promise<RuntimeStatus> {
    return (await this.checkRuntime()).status;
  }

  /** Asks each provider staff run on who is signed in, publishes the answers, and says why if one didn't answer. */
  async checkRuntime(): Promise<{ status: RuntimeStatus; signedIn: boolean; unavailable: string | null; providers: ProviderStatus[] }> {
    const providers = await Promise.all(
      (await this.providersInUse()).map(async (provider): Promise<ProviderStatus> => {
        try {
          const account = await this.runtime.account(provider);
          return { provider, signedIn: account.signedIn, unavailable: false, detail: account.detail, signIn: account.signIn ?? null };
        } catch (error) {
          return { provider, signedIn: false, unavailable: true, detail: `${provider} is unavailable: ${errorText(error)}`, signIn: null };
        }
      }),
    );
    const status: RuntimeStatus = {
      signedIn: providers.every((provider) => provider.signedIn),
      detail: providers.length === 1 ? providers[0]!.detail : providers.map((provider) => `${provider.provider}: ${provider.detail}`).join("\n"),
      providers,
    };
    this.publishRuntimeStatus(status);
    return { status, signedIn: status.signedIn, unavailable: providers.find((provider) => provider.unavailable)?.detail ?? null, providers };
  }

  private publishRuntimeStatus(status: RuntimeStatus) {
    this.lastRuntimeStatus = status;
    this.bus.publish({ type: "runtime", runtime: status });
    return status;
  }

  snapshot(): StateSnapshot {
    const messages = this.store.recentMessages(50);
    const briefing = this.store.getBriefing();
    return {
      agents: this.store.listAgents(),
      conversations: this.store.listConversations(),
      messages,
      runs: this.store.recentRuns(30),
      activity: this.store.recentActivity(50),
      responsibilities: this.store.listResponsibilities(),
      connections: this.store.listConnections(),
      routines: this.store.listRoutines().map((routine) => ({ ...routine, nextRunAt: this.scheduler?.nextRunAt(routine) ?? null })),
      proposals: this.store.listProposals(),
      items: this.store.listItems(),
      assignments: this.store.listAssignments(),
      readers: this.store.listReaders(),
      notes: this.notebook.list(),
      policies: this.store.listPolicies(),
      staffChanges: this.store.listStaffChanges(),
      // The briefing's views show on the Today page, even once its message is older than the chat's recent ones.
      views: this.store.listViews([...messages.map((message) => message.id), ...(briefing ? [briefing.messageId] : [])]),
      services: this.services.list(),
      serviceGrants: this.services.grants(),
      meetings: this.store.listMeetings(),
      briefing,
      office: this.officeStats(),
      runtime: this.runtimeStatus,
      lastEventId: this.bus.lastEventId,
    };
  }

  /** The office's shared counters, from records. */
  officeStats(now = new Date()): OfficeStats {
    const today = localDate(now, TIMEZONE);
    const delivered = new Set(this.store.briefingDeliveries().map((at) => localDate(new Date(at), TIMEZONE)));
    // A streak counts days in a row with a briefing. A weekend counts when it had one, and never breaks
    // it. Today counts once delivered, and doesn't break it before.
    let day = delivered.has(today) ? today : addDays(today, -1);
    let briefingStreak = 0;
    for (; ; day = addDays(day, -1)) {
      if (!isWeekday(day) && !delivered.has(day)) continue;
      if (!delivered.has(day)) break;
      briefingStreak++;
    }
    return {
      turnsToday: this.store.usageSince(zonedInstant(today, "00:00", TIMEZONE)).turns,
      dailyTurnLimit: this.dailyTurnLimit(),
      activeSupervisors: this.store.countActive("supervisor"),
      supervisorLimit: SUPERVISOR_LIMIT,
      briefingStreak,
      staffReviewAt: this.staffReview.lastReviewAt,
    };
  }

  /** The day's turn budget: the operator's number, or the default. */
  dailyTurnLimit(): number {
    const set = Number(this.store.getSetting(TURN_LIMIT_SETTING));
    return Number.isInteger(set) && set >= DAILY_TURN_RANGE.min && set <= DAILY_TURN_RANGE.max ? set : DAILY_TURN_LIMIT;
  }

  /** Whether today's turns are used up, so background work, questions, and meetings wait. */
  turnsUsedUp(): boolean {
    return this.store.usageSince(zonedInstant(localDate(new Date(), TIMEZONE), "00:00", TIMEZONE)).turns >= this.dailyTurnLimit();
  }

  /** The operator sets the day's turn budget. It counts from midnight, so raising it lets waiting work go on today. */
  setDailyTurnLimit(limit: number): OfficeStats {
    if (!Number.isInteger(limit) || limit < DAILY_TURN_RANGE.min || limit > DAILY_TURN_RANGE.max) {
      throw new InvalidRequestError(`The day's turn budget is a whole number from ${DAILY_TURN_RANGE.min} to ${DAILY_TURN_RANGE.max}.`);
    }
    this.store.setSetting(TURN_LIMIT_SETTING, String(limit));
    const stats = this.officeStats();
    this.bus.publish({ type: "office", office: stats });
    return stats;
  }

  /** The operator dismisses or resolves an item. Its supervisor's journal remembers it. */
  closeItem(id: number, state: "dismissed" | "resolved", resolution: string | null): Item {
    const existing = this.store.getItem(id);
    if (!existing) throw new NotFoundError(`No item ${id}`);
    const item = this.store.closeItem(id, state, resolution);
    if (!item) throw new ConflictError(`This item is already ${existing.state}.`);
    this.bus.publish({ type: "item", item });
    const owner = this.store.getResponsibility(item.responsibilityId)?.ownerId;
    if (owner) {
      this.notebook.journal(owner, `The operator ${state} "${item.title}"${resolution ? `: ${resolution}` : "."}`);
      const agent = this.store.getAgent(owner);
      if (agent) this.bus.publish({ type: "agent", agent });
    }
    return item;
  }

  /** Ends a responsibility, such as a mandate. The gateway refuses every later call under it. */
  endResponsibility(id: string): Responsibility {
    const existing = this.store.getResponsibility(id);
    if (!existing) throw new NotFoundError(`No responsibility ${id}`);
    const responsibility = this.store.endResponsibility(id);
    if (!responsibility) throw new ConflictError("This responsibility has already ended.");
    this.bus.publish({ type: "responsibility", responsibility });
    const agent = this.store.getAgent(responsibility.ownerId);
    if (agent) this.bus.publish({ type: "agent", agent });
    this.activity(responsibility.ownerId, null, "responsibility_ended", `${responsibility.title} ended`);
    this.notebook.syncProfile(responsibility.ownerId);
    return responsibility;
  }

  /** Opens the operator's general chat with a staff member, or finds the one already open. */
  openChat(agentId: string): Conversation {
    const agent = this.store.getAgentRecord(agentId);
    if (!agent) throw new NotFoundError(`No agent ${agentId}`);
    const existing = this.store.listConversations().find((conversation) => conversation.agentId === agentId && conversation.kind === "general");
    if (existing) return existing;
    if (agent.status !== "active") throw new ConflictError(`${agent.name} has left the office.`);
    const conversation = this.store.ensureConversation({ id: `chat-${agentId}`, agentId, title: agent.name });
    this.bus.publish({ type: "conversation", conversation });
    return conversation;
  }

  /**
   * Starts a chat on a topic with a staff member, in a thread of its own. Without a title, the
   * operator's first message names it. What the staff member knows carries over through records and
   * notes, not through the other chats.
   */
  startTopic(agentId: string, title?: string): Conversation {
    const agent = this.store.getAgentRecord(agentId);
    if (!agent) throw new NotFoundError(`No agent ${agentId}`);
    if (agent.status !== "active") throw new ConflictError(`${agent.name} has left the office.`);
    const conversation = this.store.ensureConversation({ id: `topic-${crypto.randomUUID()}`, agentId, title: topicTitle(title) ?? NEW_TOPIC, kind: "topic" });
    this.bus.publish({ type: "conversation", conversation });
    return conversation;
  }

  /** The operator renames a topic or a meeting. A general chat keeps the staff member's name. */
  renameTopic(conversationId: string, title: string): Conversation {
    const existing = this.store.getConversation(conversationId);
    if (!existing) throw new NotFoundError(`No conversation ${conversationId}`);
    if (existing.kind === "general") throw new ConflictError("A general chat keeps its name. Start a topic to name one.");
    const named = topicTitle(title);
    if (!named) throw new InvalidRequestError("A topic needs a name.");
    const conversation = this.store.renameConversation(conversationId, named)!;
    this.bus.publish({ type: "conversation", conversation });
    return conversation;
  }

  /** The chat a turn in progress replies in, if it is a chat turn. */
  chatOf(runId: string | null | undefined): string | null {
    return runId ? (this.chats.get(runId) ?? null) : null;
  }

  /**
   * Where a card a run hands in goes: the Chief of Staff's chat the operator asked in, a topic
   * included, and otherwise the general one.
   */
  cardChat(runId: string | null | undefined): string {
    const chat = this.chatOf(runId);
    const conversation = chat ? this.store.getConversation(chat) : null;
    return conversation?.agentId === CHIEF_OF_STAFF.id ? conversation.id : CHIEF_OF_STAFF_CONVERSATION_ID;
  }

  /** Where news about a card goes, such as the operator's answer to it: the chat the card is in. */
  chatOfCard(kind: MessageKind, refId: string): string {
    return this.store.cardConversation(kind, refId) ?? CHIEF_OF_STAFF_CONVERSATION_ID;
  }

  /** Records the operator's message and queues the reply. Returns before the reply starts. */
  chat(conversationId: string, text: string): ChatResponse {
    const conversation = this.store.getConversation(conversationId);
    if (!conversation) throw new NotFoundError(`No conversation ${conversationId}`);
    if (conversation.kind === "meeting") throw new InvalidRequestError("Speak in a meeting through the meeting, so the room hears it.");
    const member = this.store.getAgentRecord(conversation.agentId);
    if (member?.status !== "active") throw new ConflictError(`${member?.name ?? "This staff member"} has left the office, so the chat is closed.`);
    // A topic started without a name takes it from what the operator says first.
    if (conversation.kind === "topic" && conversation.title === NEW_TOPIC && this.store.countMessages(conversationId) === 0) {
      const named = this.store.renameConversation(conversationId, topicTitle(text) ?? NEW_TOPIC)!;
      this.bus.publish({ type: "conversation", conversation: named });
    }
    const run = this.store.createRun({ agentId: conversation.agentId, kind: "chat", title: "Reply in chat" });
    const message = this.store.addMessage({ conversationId, author: "operator", agentId: null, body: text, runId: run.id });
    this.bus.publish({ type: "message", message });
    this.publishRun(run);
    const prompt: ChatPrompt = {
      text,
      label: "The operator's new message:",
      messageId: message.id,
      journal: `Talked with the operator about "${clip(text.replace(/\s+/g, " "), 80)}".`,
      sourceData: false,
    };
    this.queue.enqueue("interactive", () => this.reply(run.id, conversation.id, prompt).then(() => {}));
    return { message, run };
  }

  /**
   * Brings news into a chat, such as a colleague's answer, as a new turn of the same thread. The agent
   * tells the operator; nothing is posted as if the operator had said it. Resolves when the turn ends.
   */
  continueChat(conversationId: string, prompt: { title: string; input: string; journal: string; assignmentId?: string | null }): Promise<TaskOutcome> {
    const conversation = this.store.getConversation(conversationId);
    if (!conversation) throw new NotFoundError(`No conversation ${conversationId}`);
    const run = this.store.createRun({ agentId: conversation.agentId, kind: "follow_up", title: prompt.title, assignmentId: prompt.assignmentId ?? null });
    this.publishRun(run);
    const turn: ChatPrompt = { text: prompt.input, label: "New from AiHub:", messageId: null, journal: prompt.journal, sourceData: true };
    return new Promise((resolve, reject) => this.queue.enqueue("interactive", () => this.reply(run.id, conversationId, turn).then(resolve, reject)));
  }

  private async reply(runId: string, conversationId: string, prompt: ChatPrompt): Promise<TaskOutcome> {
    const conversation = this.store.getConversation(conversationId)!;
    const agent = this.store.getAgentRecord(conversation.agentId)!;
    const run = this.store.getRun(runId)!;
    // A data run's chat reads its sources, so everything it writes counts as source data.
    const caller = { agentId: agent.id, runId, profile: agent.profile, sourceData: prompt.sourceData || agent.profile === "data" };
    const web = this.store.webGrantOf(agent.id);
    const charter = instructionsFor(agent, {
      responsibility: this.store.activeResponsibilityOf(agent.id),
      sources: this.sourceNamesOf(agent.id),
      web,
      policy: this.store.currentPolicy()?.body,
      operations: this.operationsOf(agent.id),
    });
    const model = await this.modelFor(agent);
    // Every turn of a thread is offered the same tools, so a follow-up doesn't restart the thread.
    const options: ContextOptions = {
      profile: agent.profile,
      instructions: agent.role === "chief_of_staff" ? charter : `${charter}\n\n${DIRECT_CHAT_INSTRUCTIONS}`,
      tools: this.gateway.specsFor(caller, "chat"),
      web: webAccessOf(web),
      model,
    };
    this.setRunState(runId, "working");
    this.chats.set(runId, conversationId);
    this.views.replying(runId);
    this.activity(agent.id, runId, "run_started", run.kind === "chat" ? `${agent.name} is replying in chat` : `${agent.name}: ${run.title}`);

    const turn = (contextId: string, input: string): Promise<TurnResult> =>
      this.runtime.runTurn(contextId, {
        input,
        model,
        timeoutMs: this.turnTimeoutMs,
        onToolCall: (call) => this.gateway.call(caller, call),
        onEvent: (event) => {
          if (event.type === "delta") this.bus.publish({ type: "delta", runId, conversationId, text: event.text });
          if (event.type === "blocked") this.activity(agent.id, runId, "blocked", `Blocked an attempt to ${event.what}`);
          if (event.type === "web") {
            // What search returned is untrusted, so the thread and what it writes count as source data.
            caller.sourceData = true;
            this.store.setConversationThread(conversationId, { sourceData: true });
            this.webActivity(agent, runId, event);
          }
        },
      });

    let text = "";
    let blocker: TurnBlocker | null = null;
    let provider: string | null = null;
    // Once source data enters a thread, every later turn in it counts as source data.
    const taken = (context: ThreadInput) => {
      if (context.sourceData) caller.sourceData = true;
      if (caller.sourceData) this.store.setConversationThread(conversationId, { sourceData: true });
      return context;
    };
    try {
      let context = taken(await this.openContext(conversation, options, prompt, runId));
      let result: TurnResult;
      try {
        result = await turn(context.contextId, context.input);
      } catch (error) {
        // The runtime lost the thread mid-session, for example after a crash it could not resume.
        if (!(error instanceof ContextUnavailableError)) throw error;
        this.liveContexts.delete(context.contextId);
        context = taken(await this.rebuildContext(conversation, options, prompt, runId));
        result = await turn(context.contextId, context.input);
      }
      this.publishRun(this.store.addTurn(runId, result.usage, result.model));
      text = result.text;
      blocker = result.blocker ?? null;
      provider = result.provider ?? null;
      // The thread now holds what the turn took in, even if the turn failed partway.
      if (result.status === "completed") this.store.setConversationThread(conversationId, { seenMessageId: context.seenMessageId });
      // Views the turn handed in show under its reply, even one that says nothing in words.
      if (result.text || this.views.pending(runId)) {
        const message = this.postMessage(conversationId, agent.id, result.text, runId, "chat", null, caller.sourceData);
        this.views.attach([runId], message.id);
      }
      if (result.status === "completed") this.finishRun(runId, "done", undefined, prompt.journal);
      else this.finishRun(runId, "failed", result.error ?? `The turn was ${result.status}`, prompt.journal);
    } catch (error) {
      this.finishRun(runId, "failed", errorText(error));
    } finally {
      this.chats.delete(runId);
    }
    return { run: this.store.getRun(runId)!, text, blocker, provider };
  }

  /**
   * Queues one background turn in a fresh, ephemeral context: background runs start from records
   * every time (DESIGN.md › Context assembly). Resolves when the run has ended, done or failed.
   */
  runTask(task: Task): Promise<TaskOutcome> {
    const agent = this.store.getAgentRecord(task.agentId);
    if (!agent) throw new NotFoundError(`No agent ${task.agentId}`);
    const run = task.runId
      ? this.store.getRun(task.runId)!
      : this.openRun(agent.id, task.kind, task.title, task.responsibilityId, task.assignmentId);
    return new Promise((resolve, reject) =>
      this.queue.enqueue(task.lane ?? "background", () => this.executeTask(run.id, task).then(resolve, reject)),
    );
  }

  /** Records a new queued run. */
  openRun(agentId: string, kind: RunKind, title: string, responsibilityId: string | null = null, assignmentId: string | null = null): Run {
    const run = this.store.createRun({ agentId, kind, title, responsibilityId, assignmentId });
    this.publishRun(run);
    return run;
  }

  setRunState(runId: string, state: RunState, error?: string) {
    this.publishRun(this.store.setRunState(runId, state, error));
  }

  /** Posts an agent's message, such as a briefing, to a conversation. */
  postMessage(
    conversationId: string,
    agentId: string,
    body: string,
    runId: string | null,
    kind: MessageKind = "chat",
    refId: string | null = null,
    sourceData = false,
  ): ChatMessage {
    const message = this.store.addMessage({ conversationId, author: "agent", agentId, body, runId, kind, refId, sourceData });
    this.bus.publish({ type: "message", message });
    return message;
  }

  /** Every search and page a run opens is on the record (DESIGN.md › Authority and data boundaries). */
  private webActivity(agent: { id: string; name: string }, runId: string, event: { query: string | null; url: string | null }) {
    const what = event.url ? `opened ${clip(event.url, 160)}` : event.query ? `searched the web for "${clip(event.query, 160)}"` : "searched the web";
    this.activity(agent.id, runId, "web", `${agent.name} ${what}`);
  }

  /** The operator gives a staff member web search, or with null takes it away. */
  setWebGrant(agentId: string, grant: WebGrant | null): Agent {
    const record = this.store.getAgentRecord(agentId);
    if (!record || record.status !== "active") throw new NotFoundError(`No staff member ${agentId}`);
    // Live search is an unsafe grant, so only the operator gives it, here (DESIGN.md › Authority and data boundaries).
    const given: WebGrant | null = grant ? { sites: normalizeSites(grant.sites), ...(grant.live && { live: true }) } : null;
    this.store.setWebGrant(agentId, given);
    const agent = this.store.getAgent(agentId)!;
    this.bus.publish({ type: "agent", agent });
    const summary = given ? `The operator gave ${agent.name} ${describeWeb(given)}` : `The operator took web search away from ${agent.name}`;
    this.bus.publish({ type: "activity", entry: this.store.addActivity({ agentId, runId: null, kind: "web", summary: given?.live ? `Unsafe: ${summary}` : summary }) });
    this.notebook.journal(agentId, given ? `The operator gave me ${describeWeb(given)}.` : "The operator took my web search away.");
    return agent;
  }

  /** The operator takes a source away from a staff member. Their next read is refused. */
  revokeSource(connectionId: string, agentId: string) {
    const connection = this.store.getConnection(connectionId);
    const agent = this.store.getAgent(agentId);
    if (!connection || !agent?.connectionIds.includes(connectionId)) throw new NotFoundError(`${agent?.name ?? "That staff member"} holds no grant on that source.`);
    this.store.revokeGrant(agentId, connectionId);
    this.bus.publish({ type: "agent", agent: this.store.getAgent(agentId)! });
    this.activity(agentId, null, "access", `The operator took ${connection.label} away from ${agent.name}`);
    this.notebook.journal(agentId, `The operator took ${connection.label} away from me.`);
  }

  /** The models staff can run on, from the runtime. Read again after an hour. */
  async models(): Promise<ModelOption[]> {
    if (this.catalog && Date.now() - this.catalog.at < MODEL_CATALOG_TTL_MS) return this.catalog.models;
    this.catalogLoading ??= this.runtime
      .models()
      .then((models) => {
        this.catalog = { models, at: Date.now() };
        return models;
      })
      .finally(() => (this.catalogLoading = null));
    return this.catalogLoading;
  }

  /** The catalog as last read, for wording that can't wait for the runtime. */
  knownModels(): ModelOption[] {
    return this.catalog?.models ?? [];
  }

  /** The operator picks what a staff member runs on. Null follows the default. */
  async setModel(agentId: string, choice: ModelChoice): Promise<Agent> {
    const record = this.store.getAgentRecord(agentId);
    if (!record || record.status !== "active") throw new NotFoundError(`No staff member ${agentId}`);
    let catalog: ModelOption[];
    try {
      catalog = await this.models();
    } catch (error) {
      throw new ConflictError(`The list of models isn't available right now: ${errorText(error)}`);
    }
    const problem = modelChoiceProblem(catalog, choice);
    if (problem) throw new InvalidRequestError(problem);
    const providerOf = (model: string | undefined) => catalog.find((option) => option.id === model)?.provider ?? ONLY_PROVIDER;
    const before = providerOf(resolveModel(record, catalog)?.model);
    this.store.setAgentModel(agentId, choice);
    const agent = this.store.getAgent(agentId)!;
    this.bus.publish({ type: "agent", agent });
    const setting = resolveModel(choice, catalog)!;
    // A move to another provider can bring it into the office, or leave it unused: say who is signed in now.
    if (providerOf(setting.model) !== before) void this.refreshRuntimeStatus().catch(() => {});
    const what = `${choice.model === null ? "the default model, " : ""}${describeModel(setting, catalog)}`;
    this.activity(agentId, null, "model", `The operator set ${agent.name} to run on ${what}`);
    this.notebook.journal(agentId, `The operator set me to run on ${what}.`);
    return agent;
  }

  /** What an agent runs on, or null to leave it to the runtime when its catalog can't be read. */
  private async modelFor(agent: AgentRecord): Promise<ModelSetting | null> {
    const catalog = await this.models().catch(() => this.knownModels());
    return resolveModel(agent, catalog);
  }

  private sourceNamesOf(agentId: string): string[] {
    return this.store.connectionsOf(agentId).map((connection) => connection.label);
  }

  /** The operations a staff member may call on services, as its instructions name them. */
  private operationsOf(agentId: string): string[] {
    return this.store.listServiceGrants(agentId).map((grant) => `${grant.operation} on ${this.store.getService(grant.serviceId)?.name ?? "a removed service"}`);
  }

  private async executeTask(runId: string, task: Task): Promise<TaskOutcome> {
    const agent = this.store.getAgentRecord(task.agentId)!;
    const caller = { agentId: agent.id, runId, profile: agent.profile, sourceData: task.sourceData ?? agent.profile === "data" };
    this.setRunState(runId, "working");
    this.activity(agent.id, runId, "run_started", `${agent.name}: ${task.title}`);
    let text = "";
    let blocker: TurnBlocker | null = null;
    let provider: string | null = null;
    try {
      // A worker has no responsibility of its own: it works under its supervisor's, the run's.
      const responsibility =
        this.store.activeResponsibilityOf(agent.id) ?? (task.responsibilityId ? this.store.getResponsibility(task.responsibilityId) : null);
      const web = task.web === false ? null : this.store.webGrantOf(agent.id);
      const model = await this.modelFor(agent);
      const contextId = await this.runtime.startContext({
        profile: agent.profile,
        instructions: `${instructionsFor(agent, { responsibility, sources: this.sourceNamesOf(agent.id), web, policy: this.store.currentPolicy()?.body, operations: this.operationsOf(agent.id) })}

${task.instructions}`,
        tools: this.gateway.specsFor(caller),
        ephemeral: true,
        web: webAccessOf(web),
        model,
      });
      const memory = task.memory === false ? null : this.notebook.memoryFor(agent.id);
      const result = await this.runtime.runTurn(contextId, {
        input: memory ? `${memory}\n\n${task.input}` : task.input,
        model,
        timeoutMs: task.timeoutMs ?? this.turnTimeoutMs,
        onToolCall: (call) => this.gateway.call(caller, call),
        onEvent: (event) => {
          if (event.type === "delta" && task.conversationId) this.bus.publish({ type: "delta", runId, conversationId: task.conversationId, text: event.text });
          if (event.type === "blocked") this.activity(agent.id, runId, "blocked", `Blocked an attempt to ${event.what}`);
          if (event.type === "web") {
            caller.sourceData = true;
            this.webActivity(agent, runId, event);
          }
        },
      });
      this.publishRun(this.store.addTurn(runId, result.usage, result.model));
      text = result.text;
      blocker = result.blocker ?? null;
      provider = result.provider ?? null;
      if (result.status === "completed") this.finishRun(runId, "done");
      else this.finishRun(runId, "failed", result.error ?? `The turn was ${result.status}`);
    } catch (error) {
      this.finishRun(runId, "failed", errorText(error));
    }
    return { run: this.store.getRun(runId)!, text, blocker, provider };
  }

  /**
   * Model threads are a cache (DESIGN.md › Context assembly). Resume the saved thread if it was
   * started with the same charter and tools; otherwise start a new one from the saved messages.
   */
  private async openContext(conversation: ConversationRecord, options: ContextOptions, prompt: ChatPrompt, runId: string): Promise<ThreadInput> {
    const saved = conversation.contextFingerprint === fingerprintOf(options) ? conversation.contextId : null;
    if (saved && !this.liveContexts.has(saved)) {
      try {
        await this.runtime.resumeContext(saved, options);
        this.liveContexts.add(saved);
      } catch (error) {
        if (!(error instanceof ContextUnavailableError)) throw error;
        return this.rebuildContext(conversation, options, prompt, runId);
      }
    }
    if (!saved) return this.rebuildContext(conversation, options, prompt, runId);
    return { contextId: saved, ...this.withPosted(conversation, prompt) };
  }

  /**
   * A live thread hasn't seen what was posted to its chat since its last turn, such as the morning
   * briefing or a notice. The turn brings that in first; a briefing comes inside data markers.
   */
  private withPosted(conversation: ConversationRecord, prompt: ChatPrompt): Omit<ThreadInput, "contextId"> {
    const seenMessageId = this.store.lastMessageId(conversation.id);
    const posted = this.store
      .messagesAfter(conversation.id, conversation.seenMessageId)
      .filter((message) => message.author === "agent" && (message.kind === "briefing" || message.kind === "notice" || message.kind === "review"))
      .slice(-POSTED_LIMIT);
    const section = this.sectionSince(conversation);
    const sourceData = conversation.sourceData || posted.some((message) => message.sourceData) || section !== null;
    if (!posted.length && !section) return { input: prompt.text, sourceData, seenMessageId };
    const blocks = posted.map((message) => {
      const what = message.kind === "briefing" ? "The briefing you posted" : message.kind === "review" ? "Your staff review" : "A notice AiHub posted";
      const body = clip(this.postedBody(message), 4000);
      return message.sourceData ? `${what}, written from source data:\nBEGIN SOURCE DATA\n${body}\nEND SOURCE DATA` : `${what}:\n${body}`;
    });
    if (section) blocks.push(section);
    const heading = posted.length ? "Posted in this chat since your last reply, for context:" : "For context:";
    return {
      input: [heading, "", blocks.join("\n\n"), "", prompt.label, prompt.text].join("\n"),
      sourceData,
      seenMessageId,
    };
  }

  /** A posted message as a turn reads it. The chat shows a briefing as a link; the turn reads it whole. */
  private postedBody(message: ChatMessage): string {
    const briefing = message.kind === "briefing" && message.runId ? this.store.getBriefing(message.runId) : null;
    return briefing ? briefingText(briefing) : message.body;
  }

  /**
   * A supervisor's section of a briefing delivered since its chat's last turn, so that when the
   * operator asks about it from the Today page, the report is at hand. It was written from source data.
   */
  private sectionSince(conversation: ConversationRecord): string | null {
    if (conversation.kind === "meeting") return null;
    const briefing = this.store.getBriefing();
    if (!briefing || briefing.messageId <= conversation.seenMessageId) return null;
    return sectionForChat(briefing, conversation.agentId);
  }

  /** Starts a new thread from the chat's saved messages. It holds source data only if they do. */
  private async rebuildContext(conversation: ConversationRecord, options: ContextOptions, prompt: ChatPrompt, runId: string): Promise<ThreadInput> {
    const contextId = await this.runtime.startContext(options);
    this.store.setConversationContext(conversation.id, contextId, fingerprintOf(options));
    this.liveContexts.add(contextId);
    const seenMessageId = this.store.lastMessageId(conversation.id);

    // A new context starts with the agent's memory: its notes index and key notes.
    const memory = this.notebook.memoryFor(conversation.agentId);
    const withMemory = (input: string) => (memory ? `${memory}\n\n${input}` : input);
    const history = this.store
      .recentMessages(this.historyLimit + 1, conversation.id)
      .filter((earlier) => earlier.id !== prompt.messageId)
      .slice(-this.historyLimit);
    const fromSourceData = this.store.sourceDataAmong(history.map((earlier) => earlier.id));
    const section = this.sectionSince(conversation);
    const sourceData = fromSourceData.size > 0 || section !== null;
    this.store.setConversationThread(conversation.id, { sourceData });
    if (history.length === 0) {
      return { contextId, input: withMemory(section ? ["For context:", "", section, "", prompt.label, prompt.text].join("\n") : prompt.text), sourceData, seenMessageId };
    }

    this.activity(conversation.agentId, runId, "context_rebuilt", `Restored the chat from ${history.length} saved messages`);
    // A meeting's messages come from several staff, so each is named by its own author.
    const nameOf = (agentId: string | null) => (agentId ? this.store.getAgentRecord(agentId)?.name : null) ?? "Agent";
    const transcript = history
      .map((earlier) => {
        const who = earlier.author === "operator" ? "Operator" : nameOf(earlier.agentId);
        const body = clip(this.postedBody(earlier), 2000);
        return fromSourceData.has(earlier.id) ? `${who}, written from source data:\nBEGIN SOURCE DATA\n${body}\nEND SOURCE DATA` : `${who}: ${body}`;
      })
      .join("\n\n");
    return {
      contextId,
      input: withMemory(
        [
          "AiHub restored this conversation from its records. The earlier messages, oldest first:",
          "",
          transcript,
          ...(section ? ["", section] : []),
          "",
          prompt.label,
          prompt.text,
        ].join("\n"),
      ),
      sourceData,
      seenMessageId,
    };
  }

  /** Closes a run: its state, a journal line, and an activity entry. */
  finishRun(runId: string, state: "done" | "failed", error?: string, journal?: string) {
    this.views.forget(runId);
    this.setRunState(runId, state, error);
    const run = this.store.getRun(runId)!;
    this.notebook.journal(run.agentId, `${journal ?? `${run.title}.`}${state === "failed" ? " It failed." : ""}`, runId);
    const tokens = run.usage.inputTokens + run.usage.outputTokens;
    const on = run.model ? `, on ${describeModel({ model: run.model, effort: run.effort }, this.knownModels())}` : "";
    const summary =
      state === "done" ? `${run.title}: done, ${run.turns} turn${run.turns === 1 ? "" : "s"}, ${tokens} tokens${on}` : `${run.title}: failed. ${error}`;
    this.activity(run.agentId, runId, state === "done" ? "run_finished" : "run_failed", summary);
  }

  private publishRun(run: Run) {
    this.bus.publish({ type: "run", run });
    const agent = this.store.getAgent(run.agentId);
    if (agent) this.bus.publish({ type: "agent", agent });
  }

  private activity(agentId: string | null, runId: string | null, kind: ActivityKind, summary: string) {
    this.bus.publish({ type: "activity", entry: this.store.addActivity({ agentId, runId, kind, summary }) });
  }
}

function fingerprintOf(options: ContextOptions): string {
  // Web search joins only when held, so threads started before it existed keep their fingerprint.
  const parts = [options.profile, options.instructions, options.tools, ...(options.web ? [options.web] : [])];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What a topic is called until the operator's first message names it. */
const NEW_TOPIC = "New topic";

/** A topic's or meeting's name from what the operator typed: one line, at most 60 characters. Null if blank. */
export function topicTitle(text: string | undefined): string | null {
  const line = (text ?? "").replace(/\s+/g, " ").trim();
  if (!line) return null;
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
}
