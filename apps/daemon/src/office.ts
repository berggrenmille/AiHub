import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  AccountSignInResponse,
  AccountStatus,
  ActivityKind,
  Agent,
  ChatMessage,
  ChatResponse,
  Conversation,
  Item,
  MessageKind,
  ChiefPermissions,
  ModelChoice,
  ModelOption,
  OfficeDefault,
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
  ProjectAccess,
} from "@aihub/shared";
import { ConflictError, InvalidRequestError, NotFoundError } from "./errors.ts";
import { EventBus } from "./events.ts";
import { Gateway, type GatewayTool } from "./gateway/gateway.ts";
import { OFFICE_TOOLS } from "./gateway/tools.ts";
import { RunQueue } from "./queue.ts";
import { ContextUnavailableError, type AccountSignIn, type AgentRuntime, type ConnectorRuntime, type ContextOptions, type ModelSetting, type TurnBlocker, type TurnResult } from "./runtime/types.ts";
import { defaultModel, describeModel, modelChoiceProblem, resolveModel } from "./staff/models.ts";
import { DAILY_TURN_LIMIT, DAILY_TURN_RANGE, SUPERVISOR_LIMIT } from "./limits.ts";
import { Notebook } from "./notes/notebook.ts";
import { briefingText, sectionForChat } from "./briefing/briefing.ts";
import { CHIEF_OF_STAFF, CHIEF_OF_STAFF_CONVERSATION_ID } from "./staff/chief-of-staff.ts";
import { DIRECT_CHAT_INSTRUCTIONS } from "./staff/supervisor.ts";
import { instructionsFor } from "./staff/identity.ts";
import { describeWeb, normalizeSites, webAccessOf } from "./staff/web.ts";
import { Delegation, TRUSTED_DEVELOPER_INSTRUCTIONS } from "./staff/delegation.ts";
import { Toolsmith } from "./staff/toolsmith.ts";
import { Views } from "./views/views.ts";
import { approveOnOwn, proposeSupervisor } from "./staff/proposals.ts";
import { proposeTeam } from "./staff/teams.ts";
import { proposePolicy } from "./staff/policy.ts";
import { StaffReview } from "./staff/review.ts";
import { changeStaff } from "./staff/office-changes.ts";
import { proposeStaffChange } from "./staff/staff-changes.ts";
import { Services } from "./services/services.ts";
import { Meetings } from "./staff/meetings.ts";
import { Projects } from "./projects/projects.ts";
import { Mandates } from "./mandates/mandates.ts";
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
  /** The mandate the run works under: the gateway checks every call against it, and its caps apply. */
  mandateId?: string | null;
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
  /**
   * A copy of one of the operator's projects to work in (DESIGN.md › Projects). The run is a
   * workspace run: no sources, operations, notes, or other gateway tools, only the project's files.
   */
  workspace?: Workspace;
}

/** Where a project task's run works, and how far it may go there. */
export interface Workspace {
  cwd: string;
  access: ProjectAccess;
  projectName: string;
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
  trustedDeveloper?: boolean;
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
/** Where the office default model is kept, as OfficeDefault JSON. */
const OFFICE_DEFAULT_SETTING = "office_default_model";
const WORKER_MODEL_SETTING = "worker_model";
const CHIEF_PERMISSIONS_SETTING = "chief_permissions";
// Changing how staff already here work is on from the start: each change leaves a receipt the operator can undo.
const DEFAULT_PERMISSIONS: ChiefPermissions = { lookIntoAccounts: false, setUpTeams: false, unsafeGrants: false, manageStaff: true };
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

/** The provider that runs a model, by the catalog. */
function providerIn(catalog: ModelOption[], model: string | undefined): string {
  return catalog.find((option) => option.id === model)?.provider ?? ONLY_PROVIDER;
}

/** A provider's own default model, or its first. */
function ownDefault(catalog: ModelOption[], provider: string): ModelOption | null {
  const models = catalog.filter((option) => (option.provider ?? ONLY_PROVIDER) === provider);
  return models.find((option) => option.isDefault) ?? models[0] ?? null;
}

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
  /** Where project tasks get their copies. A temporary folder, when left out. */
  workDir?: string;
  /** The clock for asking hours and mandate runs. Tests set it. */
  now?: () => Date;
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
  /** Sign-ins to model providers started from AiHub and not finished, by provider. */
  private readonly accountSignIns = new Map<string, AccountSignIn>();
  /** Set by the daemon once it schedules routines. */
  scheduler: Scheduler | null = null;
  readonly platform: Platform;
  readonly delegation: Delegation;
  readonly toolsmith: Toolsmith;
  readonly views: Views;
  readonly staffReview: StaffReview;
  readonly services: Services;
  readonly meetings: Meetings;
  readonly projects: Projects;
  readonly mandates: Mandates;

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
    this.projects = new Projects(this, options.workDir ?? mkdtempSync(join(tmpdir(), "aihub-work-")));
    this.mandates = new Mandates(this, options.now);
    this.gateway = new Gateway(this.store, options.tools ?? OFFICE_TOOLS, (entry) => this.bus.publish({ type: "activity", entry }), {
      notebook: this.notebook,
      proposeSupervisor: (caller, proposal) => proposeSupervisor(this, caller, proposal),
      proposeTeam: (caller, team) => proposeTeam(this, caller, team),
      approveOnOwn: (_caller, proposalId) => approveOnOwn(this, proposalId),
      proposePolicy: (caller, input) => proposePolicy(this, caller, input),
      proposeStaffChange: (caller, input) => proposeStaffChange(this, caller, input),
      changeStaff: (caller, input) => changeStaff(this, caller, input),
      models: () => this.models(),
      workerModel: () => this.workerModel(),
      delegation: this.delegation,
      toolsmith: this.toolsmith,
      views: this.views,
      sourceContext: () => this.sourceContext(),
      services: this.services,
      meetings: this.meetings,
      mandates: this.mandates,
      authority: this.mandates,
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
    // Kontor: each supervisor's 1.0 responsibility, routine and grants become one mandate, once.
    this.mandates.adoptLegacy();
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

  setTrustedDeveloper(agentId: string, enabled: boolean): Agent {
    const agent = this.store.getAgent(agentId);
    if (!agent) throw new NotFoundError(`No active staff member ${agentId}`);
    if (agent.role !== "supervisor") throw new InvalidRequestError("Trusted developer access is available to supervisors.");
    if (Boolean(agent.trustedDeveloper) === enabled) return agent;
    this.store.setTrustedDeveloper(agentId, enabled);
    const updated = this.store.getAgent(agentId)!;
    this.bus.publish({ type: "agent", agent: updated });
    this.activity(agentId, null, "project", enabled
      ? `Unsafe: The operator gave ${agent.name} Trusted developer access`
      : `The operator took Trusted developer access away from ${agent.name}`);
    return updated;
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
    const providerOf = (model: string | undefined) => providerIn(catalog, model);
    const names = new Set([this.officeDefault()?.provider ?? providerOf(defaultModel(catalog)?.id)]);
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

  /**
   * Asks every provider who is signed in, publishes the answers, and says why if one staff run on didn't
   * answer. Only the providers staff run on can hold work up; the rest show in the accounts panel.
   */
  async checkRuntime(): Promise<{ status: RuntimeStatus; signedIn: boolean; unavailable: string | null; providers: ProviderStatus[] }> {
    const names = this.runtime.providers ?? (await this.providersInUse());
    const answers = await Promise.all(
      names.map(async (provider): Promise<ProviderStatus> => {
        try {
          const account = await this.runtime.account(provider);
          return { provider, signedIn: account.signedIn, unavailable: false, detail: account.detail, signIn: account.signIn ?? null };
        } catch (error) {
          return { provider, signedIn: false, unavailable: true, detail: `${provider} is unavailable: ${errorText(error)}`, signIn: null };
        }
      }),
    );
    await this.settleOfficeDefault(answers);
    const inUse = await this.providersInUse();
    // Staff on a provider AiHub doesn't list still count; it shows as unavailable.
    const providers = inUse.map(
      (provider) => answers.find((answer) => answer.provider === provider) ?? { provider, signedIn: false, unavailable: true, detail: `AiHub doesn't run ${provider}`, signIn: null },
    );
    const status: RuntimeStatus = {
      signedIn: providers.every((provider) => provider.signedIn),
      detail: providers.length === 1 ? providers[0]!.detail : providers.map((provider) => `${provider.provider}: ${provider.detail}`).join("\n"),
      providers,
      accounts: answers.map((answer) => this.accountStatus(answer, inUse)),
    };
    this.publishRuntimeStatus(status);
    return { status, signedIn: status.signedIn, unavailable: providers.find((provider) => provider.unavailable)?.detail ?? null, providers };
  }

  private accountStatus(answer: ProviderStatus, inUse: string[]): AccountStatus {
    const pending = this.accountSignIns.get(answer.provider);
    return {
      ...answer,
      inUse: inUse.includes(answer.provider),
      manageable: Boolean(this.runtime.signIn && this.runtime.signOut),
      signingIn: pending ? { url: pending.url, takesCode: pending.takesCode } : null,
    };
  }

  private publishRuntimeStatus(status: RuntimeStatus) {
    this.lastRuntimeStatus = status;
    this.bus.publish({ type: "runtime", runtime: status });
    return status;
  }

  /** Publishes the last answers again with the sign-ins in progress now, without asking the providers. */
  private republishAccounts() {
    const last = this.lastRuntimeStatus;
    if (!last?.accounts) return;
    const inUse = last.accounts.filter((account) => account.inUse).map((account) => account.provider);
    this.publishRuntimeStatus({ ...last, accounts: last.accounts.map((account) => this.accountStatus(account, inUse)) });
  }

  // Model accounts (DESIGN.md › Architecture). The operator signs in to each provider from AiHub; the
  // provider's own page takes the password, so AiHub never sees it.

  /** Starts signing in to a provider. A sign-in already waiting for it is dropped. */
  async signIn(provider: string): Promise<AccountSignInResponse> {
    const runtime = this.runtime;
    if (!runtime.signIn) throw new ConflictError("AiHub can't sign in to model providers here.");
    this.requireProvider(provider);
    this.accountSignIns.get(provider)?.cancel();
    this.accountSignIns.delete(provider);
    let signIn: AccountSignIn;
    try {
      signIn = await runtime.signIn(provider);
    } catch (error) {
      throw new ConflictError(`${provider} couldn't start a sign-in: ${errorText(error)}`);
    }
    this.accountSignIns.set(provider, signIn);
    this.republishAccounts();
    void signIn.done.then(async (outcome) => {
      if (this.accountSignIns.get(provider) === signIn) this.accountSignIns.delete(provider);
      if (outcome.ok) {
        // Another account may offer other models.
        this.catalog = null;
        this.activity(null, null, "account", `The operator signed in to ${provider}`);
      } else {
        this.activity(null, null, "account", `The sign-in to ${provider} didn't finish: ${outcome.error ?? "it failed"}`);
      }
      await this.refreshRuntimeStatus().catch(() => this.republishAccounts());
    });
    return { url: signIn.url, takesCode: signIn.takesCode };
  }

  /** Hands a provider's sign-in the code its page showed. */
  submitSignInCode(provider: string, code: string): void {
    const signIn = this.accountSignIns.get(provider);
    if (!signIn?.submitCode) throw new ConflictError(`No sign-in to ${provider} is waiting for a code.`);
    signIn.submitCode(code);
  }

  /** Stops a provider's sign-in that hasn't finished. */
  cancelSignIn(provider: string): void {
    const signIn = this.accountSignIns.get(provider);
    if (!signIn) return;
    this.accountSignIns.delete(provider);
    signIn.cancel();
    this.republishAccounts();
  }

  /** Signs out of a provider. Staff on it wait until someone signs in again or the operator moves them. */
  async signOut(provider: string): Promise<RuntimeStatus> {
    const runtime = this.runtime;
    if (!runtime.signOut) throw new ConflictError("AiHub can't sign out of model providers here.");
    this.requireProvider(provider);
    this.cancelSignIn(provider);
    try {
      await runtime.signOut(provider);
    } catch (error) {
      throw new ConflictError(`${provider} couldn't sign out: ${errorText(error)}`);
    }
    this.activity(null, null, "account", `The operator signed out of ${provider}`);
    return this.refreshRuntimeStatus();
  }

  private requireProvider(provider: string) {
    const names = this.runtime.providers ?? [ONLY_PROVIDER];
    if (!names.includes(provider)) throw new NotFoundError(`AiHub doesn't run ${provider}. It runs ${names.join(" and ")}.`);
  }

  /** The office default as the operator chose it, or as AiHub settled it on the first provider signed in. */
  officeDefault(): OfficeDefault | null {
    const raw = this.store.getSetting(OFFICE_DEFAULT_SETTING);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as Partial<OfficeDefault>;
      if (typeof value.provider === "string") return { provider: value.provider, model: typeof value.model === "string" ? value.model : null };
    } catch {
      // A setting that doesn't read counts as none.
    }
    return null;
  }

  /** The operator picks what staff without a model of their own run on. */
  async setOfficeDefault(choice: OfficeDefault): Promise<ModelOption[]> {
    let catalog: ModelOption[];
    try {
      catalog = await this.models();
    } catch (error) {
      throw new ConflictError(`The list of models isn't available right now: ${errorText(error)}`);
    }
    const option = choice.model === null ? ownDefault(catalog, choice.provider) : catalog.find((model) => model.id === choice.model && providerIn(catalog, model.id) === choice.provider);
    if (!option) {
      throw new InvalidRequestError(choice.model === null ? `${choice.provider} offers no models right now.` : `${choice.provider} has no model "${choice.model}".`);
    }
    const before = providerIn(catalog, defaultModel(catalog)?.id);
    this.store.setSetting(OFFICE_DEFAULT_SETTING, JSON.stringify(choice));
    const what = choice.model === null ? `${choice.provider}'s own default, now ${option.name}` : option.name;
    this.activity(null, null, "model", `The operator set the office default to ${what}`);
    const models = await this.models();
    // Staff on the default move with it: say who is signed in for the providers in use now.
    if (choice.provider !== before) void this.refreshRuntimeStatus().catch(() => {});
    return models;
  }

  /** What the Chief of Staff may do without asking. Each is off until the operator turns it on. */
  chiefPermissions(): ChiefPermissions {
    const raw = this.store.getSetting(CHIEF_PERMISSIONS_SETTING);
    if (!raw) return DEFAULT_PERMISSIONS;
    try {
      const value = JSON.parse(raw) as Partial<ChiefPermissions>;
      const setUpTeams = value.setUpTeams === true;
      const manageStaff = value.manageStaff !== false;
      return { lookIntoAccounts: value.lookIntoAccounts === true, setUpTeams, unsafeGrants: (setUpTeams || manageStaff) && value.unsafeGrants === true, manageStaff };
    } catch {
      return DEFAULT_PERMISSIONS;
    }
  }

  /** The operator decides what the Chief of Staff may do without asking. Unsafe grants come only with setting teams up or managing staff. */
  setChiefPermissions(permissions: Omit<ChiefPermissions, "manageStaff"> & { manageStaff?: boolean }): ChiefPermissions {
    const before = this.chiefPermissions();
    // Left out, managing staff stays as it was.
    const manageStaff = permissions.manageStaff ?? before.manageStaff;
    const next: ChiefPermissions = { ...permissions, manageStaff, unsafeGrants: (permissions.setUpTeams || manageStaff) && permissions.unsafeGrants };
    this.store.setSetting(CHIEF_PERMISSIONS_SETTING, JSON.stringify(next));
    const name = this.store.getAgent(CHIEF_OF_STAFF.id)?.name ?? "the Chief of Staff";
    const words: Record<keyof ChiefPermissions, string> = {
      lookIntoAccounts: "look into connected accounts",
      setUpTeams: "hire staff and set teams up",
      unsafeGrants: "grant what breaks the data boundary",
      manageStaff: "change how staff already here work",
    };
    for (const key of Object.keys(words) as Array<keyof ChiefPermissions>) {
      if (next[key] === before[key]) continue;
      const summary = next[key] ? `The operator let ${name} ${words[key]} without asking` : `${name} asks again before she may ${words[key]}`;
      this.activity(CHIEF_OF_STAFF.id, null, "access", key === "unsafeGrants" && next[key] ? `Unsafe: ${summary}` : summary);
      this.notebook.journal(CHIEF_OF_STAFF.id, next[key] ? `The operator lets me ${words[key]} without asking.` : `I ask the operator again before I ${words[key]}.`);
    }
    this.bus.publish({ type: "chief_permissions", permissions: next });
    return next;
  }

  /** What workers run on, as the operator chose it, or null for each to start on its supervisor's model. */
  workerModel(): ModelChoice | null {
    const raw = this.store.getSetting(WORKER_MODEL_SETTING);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as Partial<ModelChoice>;
      if (typeof value.model === "string" || value.model === null) return { model: value.model ?? null, effort: typeof value.effort === "string" ? value.effort : null };
    } catch {
      // A setting that doesn't read counts as none.
    }
    return null;
  }

  /**
   * The operator picks what workers run on, such as a stronger model for the work itself while
   * supervisors plan on another. Null goes back to each worker starting on its supervisor's model.
   * Workers already on staff keep what they run on; it applies to those recruited from now on.
   */
  async setWorkerModel(choice: ModelChoice | null): Promise<ModelChoice | null> {
    if (choice) {
      let catalog: ModelOption[];
      try {
        catalog = await this.models();
      } catch (error) {
        throw new ConflictError(`The list of models isn't available right now: ${errorText(error)}`);
      }
      const problem = modelChoiceProblem(catalog, choice);
      if (problem) throw new InvalidRequestError(problem);
      this.store.setSetting(WORKER_MODEL_SETTING, JSON.stringify(choice));
      const setting = resolveModel(choice, catalog)!;
      this.activity(null, null, "model", `The operator set workers to run on ${choice.model === null ? "the default model, " : ""}${describeModel(setting, catalog)}`);
    } else {
      this.store.setSetting(WORKER_MODEL_SETTING, "");
      this.activity(null, null, "model", "The operator set workers to run on what their supervisor runs on");
    }
    return this.workerModel();
  }

  /**
   * Before the operator picks an office default, AiHub settles it once on the first provider signed
   * in, with that provider's own default model. It then stays put when that provider signs out, so
   * staff on the default never move without the operator.
   */
  private async settleOfficeDefault(answers: ProviderStatus[]) {
    if (this.officeDefault()) return;
    const catalog = await this.models().catch(() => this.knownModels());
    const first = answers.find((answer) => answer.signedIn && ownDefault(catalog, answer.provider));
    if (first) this.store.setSetting(OFFICE_DEFAULT_SETTING, JSON.stringify({ provider: first.provider, model: null } satisfies OfficeDefault));
  }

  /** The catalog with the office default marked, and no other. */
  private withOfficeDefault(catalog: ModelOption[]): ModelOption[] {
    const setting = this.officeDefault();
    const chosen =
      (setting && (setting.model ? catalog.find((option) => option.id === setting.model && providerIn(catalog, option.id) === setting.provider) : null)) ??
      (setting && ownDefault(catalog, setting.provider)) ??
      catalog.find((option) => option.isDefault) ??
      catalog[0];
    return catalog.map((option) => (option.isDefault === (option === chosen) ? option : { ...option, isDefault: option === chosen }));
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
      changes: this.store.listOfficeChanges(),
      // The briefing's views show on the Today page, even once its message is older than the chat's recent ones.
      views: this.store.listViews([...messages.map((message) => message.id), ...(briefing ? [briefing.messageId] : [])]),
      services: this.services.list(),
      serviceGrants: this.services.grants(),
      meetings: this.store.listMeetings(),
      projects: this.projects.list(),
      teams: this.store.listTeams(),
      chiefPermissions: this.chiefPermissions(),
      briefing,
      office: this.officeStats(),
      runtime: this.runtimeStatus,
      ...this.mandates.snapshot(),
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

  /** Whether the Home space spent its cap today, so background work without a mandate waits. */
  capReached(): boolean {
    return this.mandates.capReached();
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
      trustedDeveloper: member.role === "supervisor" && member.trustedDeveloper,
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
    const trusted = prompt.trustedDeveloper === true && agent.status === "active" && agent.role === "supervisor" && agent.trustedDeveloper;
    const profile = trusted ? "trusted_developer" : agent.profile;
    // Treat anything read from local files or personal sources as source data.
    const caller = {
      agentId: agent.id,
      runId,
      profile,
      sourceData: trusted || prompt.sourceData || agent.profile === "data",
      operatorMessage: prompt.messageId !== null ? prompt.text : undefined,
    };
    const web = trusted ? null : this.store.webGrantOf(agent.id);
    const charter = instructionsFor(agent, {
      responsibility: this.store.activeResponsibilityOf(agent.id),
      policy: this.store.currentPolicy()?.body,
      ...(!trusted && { sources: this.sourceNamesOf(agent.id), web, operations: this.operationsOf(agent.id) }),
    });
    const model = await this.modelFor(agent);
    // Every turn of a thread is offered the same tools, so a follow-up doesn't restart the thread.
    const options: ContextOptions = {
      profile,
      instructions: trusted ? `${charter}\n\n${TRUSTED_DEVELOPER_INSTRUCTIONS}` : agent.role === "chief_of_staff" ? charter : `${charter}\n\n${DIRECT_CHAT_INSTRUCTIONS}`,
      tools: this.gateway.specsFor(caller, "chat"),
      web: webAccessOf(web),
      model,
    };
    this.setRunState(runId, "working");
    this.chats.set(runId, conversationId);
    this.views.replying(runId);
    this.activity(agent.id, runId, "run_started", trusted ? `Unsafe: ${agent.name} is replying with Trusted developer access` : run.kind === "chat" ? `${agent.name} is replying in chat` : `${agent.name}: ${run.title}`);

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
      this.turnDone(runId, result);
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
      : this.openRun(agent.id, task.kind, task.title, task.responsibilityId, task.assignmentId, task.mandateId ?? null);
    return new Promise((resolve, reject) =>
      this.queue.enqueue(task.lane ?? "background", () => this.executeTask(run.id, task).then(resolve, reject)),
    );
  }

  /** Records a new queued run. */
  openRun(agentId: string, kind: RunKind, title: string, responsibilityId: string | null = null, assignmentId: string | null = null, mandateId: string | null = null): Run {
    const run = this.store.createRun({ agentId, kind, title, responsibilityId, assignmentId, mandateId });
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

  /** Gives a staff member web search, or with null takes it away: the operator, or whoever `by` names for them. */
  setWebGrant(agentId: string, grant: WebGrant | null, by: string = "The operator"): Agent {
    const record = this.store.getAgentRecord(agentId);
    if (!record || record.status !== "active") throw new NotFoundError(`No staff member ${agentId}`);
    // Live search is an unsafe grant, so only the operator gives it, here (DESIGN.md › Authority and data boundaries).
    const given: WebGrant | null = grant ? { sites: normalizeSites(grant.sites), ...(grant.live && { live: true }) } : null;
    this.store.setWebGrant(agentId, given);
    const agent = this.store.getAgent(agentId)!;
    this.bus.publish({ type: "agent", agent });
    const summary = given ? `${by} gave ${agent.name} ${describeWeb(given)}` : `${by} took web search away from ${agent.name}`;
    this.bus.publish({ type: "activity", entry: this.store.addActivity({ agentId, runId: null, kind: "web", summary: given?.live ? `Unsafe: ${summary}` : summary }) });
    this.notebook.journal(agentId, given ? `${by} gave me ${describeWeb(given)}.` : `${by} took my web search away.`);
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

  /** The models staff can run on, from the runtime, with the office default marked. Read again after an hour. */
  async models(): Promise<ModelOption[]> {
    if (this.catalog && Date.now() - this.catalog.at < MODEL_CATALOG_TTL_MS) return this.withOfficeDefault(this.catalog.models);
    this.catalogLoading ??= this.runtime
      .models()
      .then((models) => {
        this.catalog = { models, at: Date.now() };
        return models;
      })
      .finally(() => (this.catalogLoading = null));
    return this.withOfficeDefault(await this.catalogLoading);
  }

  /** The catalog as last read, for wording that can't wait for the runtime. */
  knownModels(): ModelOption[] {
    return this.withOfficeDefault(this.catalog?.models ?? []);
  }

  /** Picks what a staff member runs on: the operator, or whoever `by` names for them. Null follows the default. */
  async setModel(agentId: string, choice: ModelChoice, by: string = "The operator"): Promise<Agent> {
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
    const providerOf = (model: string | undefined) => providerIn(catalog, model);
    const before = providerOf(resolveModel(record, catalog)?.model);
    this.store.setAgentModel(agentId, choice);
    const agent = this.store.getAgent(agentId)!;
    this.bus.publish({ type: "agent", agent });
    const setting = resolveModel(choice, catalog)!;
    // A move to another provider can bring it into the office, or leave it unused: say who is signed in now.
    if (providerOf(setting.model) !== before) void this.refreshRuntimeStatus().catch(() => {});
    const what = `${choice.model === null ? "the default model, " : ""}${describeModel(setting, catalog)}`;
    this.activity(agentId, null, "model", `${by} set ${agent.name} to run on ${what}`);
    this.notebook.journal(agentId, `${by} set me to run on ${what}.`);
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
    const workspace = task.workspace ?? null;
    // A project task's run reaches the project's files and nothing of the office's (DESIGN.md › Projects).
    const assignment = task.kind === "assignment" && task.assignmentId ? this.store.getAssignment(task.assignmentId) : null;
    const trusted = assignment?.trustedDeveloper === true && assignment.ownerId === agent.id;
    const profile = trusted ? "trusted_developer" : workspace ? "workspace" : agent.profile;
    const caller = { agentId: agent.id, runId, profile, sourceData: trusted || (task.sourceData ?? agent.profile === "data") };
    this.setRunState(runId, "working");
    this.activity(agent.id, runId, "run_started", trusted ? `Unsafe: ${agent.name} is using Trusted developer access for "${task.title}"` : `${agent.name}: ${task.title}`);
    let text = "";
    let blocker: TurnBlocker | null = null;
    let provider: string | null = null;
    try {
      if (trusted && (agent.status !== "active" || agent.role !== "supervisor" || !agent.trustedDeveloper)) {
        throw new Error("The operator revoked Trusted developer access for this task.");
      }
      // Money: a run whose cap is reached doesn't start, and one that reaches it while streaming stops.
      const refused = this.mandates.refuseStart(this.store.getRun(runId)!);
      if (refused) throw new Error(refused);
      const guard = this.mandates.guard(this.store.getRun(runId)!);
      // A worker has no responsibility of its own: it works under its supervisor's, the run's.
      const responsibility =
        this.store.activeResponsibilityOf(agent.id) ?? (task.responsibilityId ? this.store.getResponsibility(task.responsibilityId) : null);
      const web = trusted || task.web === false ? null : this.store.webGrantOf(agent.id);
      const model = await this.modelFor(agent);
      const policy = this.store.currentPolicy()?.body;
      const identity = workspace || trusted
        ? instructionsFor(agent, { responsibility, web, policy })
        : instructionsFor(agent, { responsibility, sources: this.sourceNamesOf(agent.id), web, policy, operations: this.operationsOf(agent.id) });
      const contextId = await this.runtime.startContext({
        profile,
        instructions: `${identity}

${task.instructions}`,
        tools: this.gateway.specsFor(caller),
        ephemeral: true,
        web: webAccessOf(web),
        model,
        ...(workspace && (trusted ? { cwd: workspace.cwd } : { cwd: workspace.cwd, projectAccess: workspace.access })),
      });
      // Notes can hold what staff learned from personal sources, so a project run doesn't read them.
      const memory = task.memory === false || workspace || trusted ? null : this.notebook.memoryFor(agent.id);
      const result = await this.runtime.runTurn(contextId, {
        input: memory ? `${memory}\n\n${task.input}` : task.input,
        model,
        timeoutMs: task.timeoutMs ?? this.turnTimeoutMs,
        ...(guard && { signal: guard.signal }),
        onToolCall: (call) => this.gateway.call(caller, call),
        onEvent: (event) => {
          if (event.type === "usage") guard?.usage(event.usage, event.model ?? model?.model);
          if (event.type === "delta" && task.conversationId) this.bus.publish({ type: "delta", runId, conversationId: task.conversationId, text: event.text });
          if (event.type === "blocked") this.activity(agent.id, runId, "blocked", `Blocked an attempt to ${event.what}`);
          if (event.type === "web") {
            caller.sourceData = true;
            this.webActivity(agent, runId, event);
          }
        },
      });
      const run = this.turnDone(runId, result);
      text = result.text;
      blocker = result.blocker ?? null;
      provider = result.provider ?? null;
      if (guard?.stopped) this.finishRun(runId, "failed", this.mandates.stoppedAtCap(run, guard.stopped));
      else if (result.status === "completed") this.finishRun(runId, "done");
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
    return { contextId: saved, ...this.withPosted(conversation, prompt, options.profile === "trusted_developer") };
  }

  /**
   * A live thread hasn't seen what was posted to its chat since its last turn, such as the morning
   * briefing or a notice. The turn brings that in first; a briefing comes inside data markers.
   */
  private withPosted(conversation: ConversationRecord, prompt: ChatPrompt, trusted: boolean): Omit<ThreadInput, "contextId"> {
    const seenMessageId = this.store.lastMessageId(conversation.id);
    if (trusted) return { input: prompt.text, sourceData: true, seenMessageId };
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
    if (options.profile === "trusted_developer") return { contextId, input: prompt.text, sourceData: true, seenMessageId };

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

  /** Records a turn's usage and cost, and publishes the run and the money spent. */
  private turnDone(runId: string, result: TurnResult): Run {
    const run = this.store.addTurn(runId, result.usage, result.model);
    this.publishRun(run);
    this.mandates.spent(run);
    return run;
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
