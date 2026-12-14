// Types shared by the daemon and the web UI.
// Records from DESIGN.md › Staff and work model land here as they are built.
// Kontor (2.0) records live in ./kontor.ts.
import type { Ask, Mandate, ModelPrice, Receipt, Space, Spending } from "./kontor.ts";

export * from "./kontor.ts";
export * from "./prices.ts";

/** Run states that the roster, activity feed, and office render (DESIGN.md › The office experience). */
export type RunState =
  | "queued"
  | "collecting"
  | "working"
  | "reviewing"
  | "waiting_for_access"
  | "waiting_for_approval"
  | "done"
  | "failed";

/** States in which a run is still in progress. */
export const ACTIVE_RUN_STATES: readonly RunState[] = [
  "queued",
  "collecting",
  "working",
  "reviewing",
  "waiting_for_access",
  "waiting_for_approval",
];

export type AgentRole = "chief_of_staff" | "supervisor" | "worker";

/** Decides which tools and data a run can reach (DESIGN.md › Run profiles). */
export type RunProfile = "data" | "conversation" | "workspace" | "trusted_developer";

/** Who a staff member is. The operator can edit it, and its charter starts from it (DESIGN.md › Purpose and scope). */
export interface StaffProfile {
  name: string;
  title: string;
  /** The job description: what this staff member does, in a sentence or two. */
  description: string;
  /** How it works and communicates, such as "Brief, and early with warnings." */
  workingStyle: string;
}

export interface Agent extends StaffProfile {
  id: string;
  role: AgentRole;
  managerId: string | null;
  profile: RunProfile;
  /** Seed for the generated look. */
  avatar: string;
  hiredAt: string;
  /** The state of the agent's current run, or idle when none is in progress. */
  state: RunState | "idle";
  /** The connections it may read, through unrevoked grants. */
  connectionIds: string[];
  /** Web search, when the operator granted it. */
  web: WebGrant | null;
  /** Standing local machine access for operator-initiated engineering work. */
  trustedDeveloper?: boolean;
  /** The model it runs on. Null follows the office default. */
  model: string | null;
  /** Its reasoning level. Null follows the model's default. */
  effort: string | null;
}

/** A model staff can run on, from the runtime's catalog (DESIGN.md › Staff and work model). */
export interface ModelOption {
  /** Binary inputs accepted by this runtime and model. All chat models can read UTF-8 documents. */
  images?: boolean;
  pdf?: boolean;
  id: string;
  name: string;
  description: string;
  /** The reasoning levels it offers, lightest first. */
  efforts: Array<{ effort: string; description: string }>;
  defaultEffort: string;
  /** The office default, for staff with no choice of their own. */
  isDefault: boolean;
  /** Who runs it, such as "Codex" or "Claude". Left out, it is the office's only provider. */
  provider?: string;
}

/** A staff member's model and reasoning level. Null follows the default. */
export interface ModelChoice {
  model: string | null;
  effort: string | null;
}

export interface ModelsResponse {
  /** Every provider's models. The one marked isDefault is the office default. */
  models: ModelOption[];
  /** The office default as the operator chose it, or null before anyone did. */
  officeDefault: OfficeDefault | null;
  /** What workers run on, or null when each starts on what its supervisor runs on. */
  workerModel?: ModelChoice | null;
}

export interface SetWorkerModelRequest {
  /** Null for each worker to start on what its supervisor runs on. */
  workerModel: ModelChoice | null;
}

/**
 * What staff without a model of their own run on: a provider's own default model, which follows the
 * provider when it changes its default, or one model the operator named.
 */
export interface OfficeDefault {
  provider: string;
  /** Null for the provider's own default. */
  model: string | null;
}

export interface SetOfficeDefaultRequest {
  officeDefault: OfficeDefault;
}

/** A sign-in to a model provider's account, for the operator's browser. */
export interface AccountSignInResponse {
  url: string;
  /** The provider's page may end by showing a code to paste back into AiHub. */
  takesCode: boolean;
}

export interface AccountCodeRequest {
  code: string;
}

/** The model and reasoning level the Chief of Staff picked for a supervisor she proposes. */
export interface ProposedModel {
  id: string;
  effort: string;
  /** Why it fits the work. */
  why: string;
}

/** Web search a staff member holds (DESIGN.md › Authority and data boundaries). */
export interface WebGrant {
  /** Sites search is limited to, such as "bbc.com". Empty allows any. */
  sites: string[];
  /**
   * Live search, which opens pages on the sites themselves. It is an unsafe grant the operator gives
   * directly. Cached search, from an index, when false or left out.
   */
  live?: boolean;
}

/** How a service reaches an outside account (DESIGN.md › Connectors and capabilities). */
export type ServiceKind = "app" | "remote_mcp" | "local_mcp";

/** What a service's operation does, as the service labels it. Unlabeled counts as changing things. */
export type OperationLabel = "reads" | "changes" | "unlabeled";

export interface ServiceOperation {
  name: string;
  title: string | null;
  description: string;
  label: OperationLabel;
  /** The service says it may reach parties other than itself, or says nothing either way. */
  openWorld: boolean;
}

/**
 * proposed: waiting for the operator. signed_out: approved, waiting for a sign-in. connected: AiHub
 * can call it. failed: it couldn't be reached. declined and removed: no longer in use.
 */
export type ServiceStatus = "proposed" | "signed_out" | "connected" | "failed" | "declined" | "removed";

/** Something that reaches an outside account: a ChatGPT app with one of its accounts, or an MCP server. */
export * from "./integrations.ts";

export interface Service {
  native?: import("./integrations.ts").NativeId;
  auth?: "auto" | "headers" | "none";
  id: string;
  kind: ServiceKind;
  name: string;
  /** For an app, the app. For an MCP server, its address or the program it runs. */
  where: string;
  /** For an app, which of its linked accounts, such as "Work". */
  account: string | null;
  status: ServiceStatus;
  /** What the last check found, or what to do. */
  detail: string | null;
  operations: ServiceOperation[];
  /** Why the Chief of Staff proposed it. */
  reason: string | null;
  proposedBy: string | null;
  /** Why adding it breaks the data boundary, such as a program that runs outside the sandbox. The operator ticks it. */
  unsafe: UnsafeGrant | null;
  /** For an app not connected yet: where the operator connects it at ChatGPT. */
  connectUrl: string | null;
  /**
   * Whether the Chief of Staff may look into the account to set staff up, with operations that only
   * read: she asked and waits, the operator allowed it, or said not now. Null before she asked.
   */
  chiefLook: ChiefLook | null;
  checkedAt: string | null;
  createdAt: string;
}

export type ChiefLook = "asked" | "allowed" | "declined";

/**
 * What the Chief of Staff may do without asking (DESIGN.md › Authority and data boundaries). All off
 * by default: she asks on a card. The operator turns each on, knowing what it lets her do.
 */
export interface ChiefPermissions {
  /** Look into any account the operator connected, with operations that only read. */
  lookIntoAccounts: boolean;
  /** Hire supervisors and set teams up: what they watch, the projects they work in and their access, and what workers run on. */
  setUpTeams: boolean;
  /** With setUpTeams or manageStaff: also grant what breaks the data boundary, such as running commands in a project or operations that change things. */
  unsafeGrants: boolean;
  /**
   * Change how staff already on the roster work: web search, what they run on, their instructions, and
   * the projects they work in. On unless the operator turns it off. Each change leaves a receipt the operator can undo.
   */
  manageStaff: boolean;
}

/** An operation a staff member may call on a service. */
export interface ServiceGrant {
  id: number;
  agentId: string;
  serviceId: string;
  operation: string;
  /** Why it breaks the data boundary, when it does: the operator approved it directly. */
  unsafe: string | null;
  grantedAt: string;
  lastUsedAt: string | null;
}

/** A grant that breaks the data boundary, which the operator approves on its own (DESIGN.md › Authority and data boundaries). */
export interface UnsafeGrant {
  /** What the operator ticks, such as "operation:<service id>/send_message". */
  key: string;
  /** What it grants, such as "send_message on Work mail". */
  what: string;
  /** What could go wrong, in a sentence. */
  risk: string;
  /** The rest can't work without it, so approving needs the tick. Otherwise an unticked one is left out. */
  required: boolean;
}

/** Turns a service's output into records: where the list is, and which fields say what. Paths are dotted, such as "messages" or "data.items". */
export interface RecordMapping {
  /** Where the list of records is in the output. Empty when the output is the list. */
  list: string;
  /** The field that identifies a record. */
  key: string;
  /** A field that changes when the record does. AiHub fingerprints the record when left out. */
  version?: string;
  title: string;
  time?: string;
  link?: string;
  /** Scalar fields to expose by name, with paths relative to each record. */
  fields?: Record<string, string>;
}

/** What a source on a service calls, all fixed when the operator approves it. */
export interface ServiceSource {
  serviceId: string;
  operation: string;
  arguments: Record<string, unknown>;
  mapping: RecordMapping;
}

/** A fixed service read to bind to a dashboard when saving it. */
export interface DashboardSourceRequest extends Omit<ServiceSource, "serviceId"> {
  service: string;
}

/** An operation the Chief of Staff proposes a supervisor may call itself. */
export interface ProposedOperation {
  serviceId: string;
  serviceName: string;
  operation: string;
  /** Why the supervisor needs it. */
  why: string;
  /** Why it breaks the data boundary, as AiHub words it, or null when it doesn't. */
  unsafe: string | null;
  /**
   * The tick it shares with the service's other unsafe operations of its kind, or null when it is safe.
   * Absent on proposals made before ticks were grouped, where it has a tick of its own.
   */
  tick?: string | null;
}

/** A ChatGPT app on AiHub's Codex sign-in, connected or not. */
export interface AppListing {
  id: string;
  name: string;
  description: string | null;
  connected: boolean;
  /** Where the operator connects it at ChatGPT. */
  connectUrl: string | null;
  /** Its linked accounts, once connected. */
  accounts: string[];
}

export interface Usage {
  /** Every input token, cached ones included. */
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

/**
 * What a run is for. chat: a conversation turn. briefing and report: the morning briefing and a
 * supervisor's section of it. question: answering a colleague. assignment: working on a task.
 * follow_up: the requester resuming once what it asked for has arrived. review: the Chief of Staff
 * reviewing the staff from AiHub's counts. meeting: a turn in a meeting, speaking or chairing.
 */
export type RunKind = "chat" | "briefing" | "report" | "question" | "assignment" | "follow_up" | "review" | "meeting";

/** Every run kind, for checks and filters. */
export const RUN_KINDS: readonly RunKind[] = ["chat", "briefing", "report", "question", "assignment", "follow_up", "review", "meeting"];

export interface Run {
  id: string;
  agentId: string;
  /** The responsibility the run works under. Its expiry applies to every tool call. */
  responsibilityId: string | null;
  /** The assignment the run works on or follows up, for question, assignment, and follow-up runs. */
  assignmentId: string | null;
  kind: RunKind;
  title: string;
  state: RunState;
  turns: number;
  usage: Usage;
  error: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** The model its last turn ran on, as the runtime reported it. */
  model: string | null;
  /** That turn's reasoning level, when the runtime named one. */
  effort: string | null;
  /** What the run cost in US dollars, from its tokens and the price table. Null: unknown or on a plan. Kontor. */
  costUsd?: number | null;
  /** The mandate the run works under. Kontor. */
  mandateId?: string | null;
}

/**
 * chat: a conversation turn. briefing: a delivered briefing. proposal, policy, staff_change, and
 * service: a card for the record `refId`. notice: AiHub's own note. review: the Chief of Staff's staff
 * review. pass: a staff member passing its turn in a meeting. meeting: a meeting's outcome, for the
 * outcome `refId`.
 */
export type MessageKind = "chat" | "briefing" | "proposal" | "notice" | "policy" | "review" | "staff_change" | "service" | "pass" | "meeting" | "look" | "team" | "change";

export interface ChatMessage {
  id: number;
  conversationId: string;
  author: "operator" | "agent";
  agentId: string | null;
  kind: MessageKind;
  body: string;
  runId: string | null;
  /**
   * The record a card is about, such as a proposal's ID. A meeting card in a meeting names its
   * conclusion; one in a chat names the meeting it called.
   */
  refId: string | null;
  createdAt: string;
}

/**
 * general: a staff member's general chat, where AiHub's news arrives. topic: a chat the operator
 * started on a topic of their own, in a thread of its own. meeting: several staff and the operator.
 */
export type ConversationKind = "general" | "topic" | "meeting";

/** A chat between the operator and one staff member, or a meeting with several. */
export interface Conversation {
  id: string;
  /** Who the chat is with. For a meeting, its chair. */
  agentId: string;
  title: string;
  kind: ConversationKind;
  createdAt: string;
}

/**
 * running: rounds under way. waiting: for the operator, with an outcome to approve, or stopped
 * until the operator says something. closed: over, approved or ended.
 */
export type MeetingState = "running" | "waiting" | "closed";

/** Who called a meeting: the operator, the Chief of Staff from chat, or the standup routine. */
export type MeetingCaller = "operator" | "chief_of_staff" | "routine";

/** A task a meeting hands a supervisor once the operator approves its outcome. */
export interface MeetingTask {
  ownerId: string;
  ownerName: string;
  title: string;
  deliverable: string;
  /** The assignment it became, once approved. */
  assignmentId: string | null;
}

/** proposed: waiting for the operator. superseded: the operator spoke again before deciding. */
export type MeetingOutcomeStatus = "proposed" | "approved" | "declined" | "superseded";

/** How the chair concludes a meeting: what was said, decided, and handed out. */
export interface MeetingOutcome {
  id: number;
  summary: string;
  decisions: string[];
  tasks: MeetingTask[];
  /** The chair heard staff who read source data, so the outcome may carry what a source said. */
  fromSourceData: boolean;
  status: MeetingOutcomeStatus;
  createdAt: string;
  decidedAt: string | null;
}

/** Rounds a meeting may have: every speaker once in the first, then those the chair names. */
export const MEETING_ROUNDS = 3;

/**
 * Several staff discuss one topic with the operator (DESIGN.md › Meetings). The Chief of Staff
 * chairs, AiHub runs the rounds, and the outcome waits for the operator's approval.
 */
export interface Meeting {
  /** The same as its conversation's. */
  id: string;
  title: string;
  agenda: string;
  calledBy: MeetingCaller;
  chairId: string;
  /** Who was invited besides the chair, in the order they speak. */
  participantIds: string[];
  state: MeetingState;
  round: number;
  /** Who speaks next in this round, the chair last. */
  queue: string[];
  /** Oldest first. */
  outcomes: MeetingOutcome[];
  createdAt: string;
  endedAt: string | null;
}

/** `POST /api/meetings`: the operator calls a meeting. Without participants, every supervisor comes. */
export interface CallMeetingRequest {
  agenda: string;
  participantIds?: string[];
}

export type ActivityKind =
  | "run_queued"
  | "run_started"
  | "run_finished"
  | "run_failed"
  | "tool_call"
  | "tool_refused"
  | "blocked"
  | "context_rebuilt"
  | "proposal"
  | "approved"
  | "declined"
  | "collected"
  | "item"
  | "responsibility_ended"
  | "briefing"
  | "health"
  | "assignment"
  | "worker"
  | "web"
  | "policy"
  | "model"
  | "view"
  | "review"
  | "service"
  /** The operator took access away, such as a source from a staff member. */
  | "access"
  | "meeting"
  /** The operator signed in to or out of a model provider. */
  | "account"
  /** A project: added, removed, access given or taken, or work merged or discarded. */
  | "project";

export interface ActivityEntry {
  id: number;
  at: string;
  agentId: string | null;
  runId: string | null;
  kind: ActivityKind;
  summary: string;
}

/** A question to a colleague, or bounded work handed to one (DESIGN.md › Recruitment and delegation). */
export type AssignmentKind = "question" | "task";

/**
 * open: the owner is on it. waiting: the owner handed parts to others and waits for them.
 * delivered: the result is in. accepted: the requester reviewed a worker's result and took it.
 * failed: a run failed or the run budget ran out.
 */
export type AssignmentStatus = "open" | "waiting" | "delivered" | "accepted" | "failed";

export interface Assignment {
  /** The operator's Trusted developer grant was used to authorize this handoff. */
  trustedDeveloper?: boolean;
  id: string;
  kind: AssignmentKind;
  requesterId: string;
  /** Kept on the record, so it reads well after a worker has left. */
  requesterName: string;
  ownerId: string;
  ownerName: string;
  /** The assignment this one serves, such as the supervisor's task a worker helps with. */
  parentId: string | null;
  /** The chat the requester continues in when the result arrives, for one asked from a chat. */
  conversationId: string | null;
  title: string;
  /** The question or the deliverable, in the requester's words. */
  brief: string;
  status: AssignmentStatus;
  /** Most runs it may use: the owner's runs plus follow-ups. */
  runBudget: number;
  runsUsed: number;
  /** The answer or the deliverable, once delivered. */
  result: string | null;
  /** The requester's review of a worker's result: what to revise, or a note on acceptance. */
  review: string | null;
  /** Work in one of the operator's projects, done in a copy of it of its own. */
  projectWork: ProjectWork | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * How far a staff member may go in a project folder (DESIGN.md › Projects). read: look at the files.
 * edit: also change them, in a copy the operator reviews. run: also run commands there, which is unsafe.
 */
export type ProjectAccess = "read" | "edit" | "run";

/** A folder on this PC, in git, that the operator lets staff work in. */
export interface Project {
  id: string;
  name: string;
  /** The folder, as the operator gave it. */
  path: string;
  grants: ProjectGrant[];
  createdAt: string;
}

export interface ProjectGrant {
  agentId: string;
  access: ProjectAccess;
  grantedAt: string;
}

/**
 * starting: AiHub is making the copy. working: the owner is on it. review: changes wait for the operator. no_changes: nothing changed.
 * merged and discarded: the operator decided. failed: AiHub couldn't set up or save the copy.
 */
export type ProjectWorkState = "starting" | "working" | "review" | "no_changes" | "merged" | "discarded" | "failed";

export interface ProjectWork {
  projectId: string;
  /** Kept on the record, so it reads well after the project is removed. */
  projectName: string;
  access: ProjectAccess;
  /** The branch the copy works on, such as "aihub/fix-the-login-3f2a"; empty until it starts. */
  branch: string;
  /** The commit the copy started from; empty until it starts. */
  base: string;
  state: ProjectWorkState;
  /** What changed, once the work is in. */
  files: ProjectFileChange[];
  /** Why the copy failed, or why a merge didn't go through. */
  problem: string | null;
}

export interface ProjectFileChange {
  path: string;
  /** Lines added and removed; null for a binary file. */
  added: number | null;
  removed: number | null;
}

/** `POST /api/projects`. */
export interface AddProjectRequest {
  name: string;
  path: string;
}

/** `PUT /api/projects/:id/grants/:agentId`. Null takes the access away. */
export interface GrantProjectRequest {
  access: ProjectAccess | null;
}

/** `GET /api/assignments/:id/diff`. */
export interface ProjectDiffResponse {
  diff: string;
  /** The diff was longer than AiHub shows. */
  truncated: boolean;
}

/** An ongoing or time-bounded outcome. One with an expiry is a mandate (DESIGN.md › Autonomy and knowledge). */
export interface Responsibility {
  id: string;
  ownerId: string;
  title: string;
  scope: string;
  standingInstructions: string;
  /** When it ends on its own. Null means ongoing. */
  expiresAt: string | null;
  status: "active" | "ended";
  endedAt: string | null;
}

/** A calendar export, a folder of files that a reader turns into records, or an operation on a service. */
export type SourceKind = "ics_file" | "folder" | "service";

/** The readers AiHub has built in, for folder sources. */
export type BuiltInReader = "markdown" | "text" | "csv" | "json";

/** An identified local resource or account that collectors read (DESIGN.md › Connectors and capabilities). */
export interface SourceConnection {
  id: string;
  kind: SourceKind;
  label: string;
  /** For a local file or folder, its path. */
  path: string;
  /** For a folder: the files it reads, such as "*.md". */
  pattern: string | null;
  /** For a folder: the reader that turns each file into records. */
  reader: string | null;
  /** For a source on a service: what it calls. */
  service: ServiceSource | null;
  status: "unverified" | "connected" | "failed";
  /** What verification found, such as the number of events or the error. */
  detail: string | null;
  verifiedAt: string | null;
}

export type RoutineTrigger =
  /** Runs on Monday to Friday at a local time, such as "07:00". */
  | { type: "weekdays"; time: string }
  /** Runs every day, weekends too, at a local time. */
  | { type: "daily"; time: string }
  /** Runs as a section of the briefing. */
  | { type: "briefing" };

/**
 * briefing: the morning briefing, or a section of it. standup: the Chief of Staff calls a meeting
 * with the supervisors, off until the operator turns it on.
 */
export type RoutineKind = "briefing" | "standup";

export interface Routine {
  id: string;
  kind: RoutineKind;
  ownerId: string;
  responsibilityId: string | null;
  title: string;
  trigger: RoutineTrigger;
  timezone: string;
  paused: boolean;
  /** The next scheduled time, for scheduled routines. */
  nextRunAt: string | null;
}

/** A source as proposed: what it is, but not yet where. */
export interface ProposedSource {
  kind: SourceKind;
  label: string;
  /** For a folder: the reader for its files, built in or "staff:<id>" for one a toolsmith wrote, and which files to read. */
  reader?: string;
  pattern?: string;
  /** For a source on a service: what it calls. Nothing is left for the operator to pick. */
  service?: ServiceSource;
}

export type StaffReaderStatus = "drafting" | "proposed" | "approved" | "failed";

/** A reader a toolsmith wrote for files no built-in reader covers (DESIGN.md › Connectors and capabilities). */
export interface StaffReader {
  id: string;
  name: string;
  /** What the files look like, as the Chief of Staff described them. */
  format: string;
  /** Which files it reads, such as "*.txt". */
  pattern: string;
  /** The sample files it was written and tested against. */
  sampleNames: string[];
  status: StaffReaderStatus;
  /** The code, once the toolsmith submitted it. */
  code: string | null;
  /** The toolsmith's note on how it works and what it can't handle. */
  notes: string | null;
  authorId: string | null;
  /** Kept on the record, so it reads well after the toolsmith has left. */
  authorName: string | null;
  requesterId: string;
  assignmentId: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What a recruitment proposal asks the operator to approve. */
export interface RecruitProposal {
  profile: StaffProfile;
  responsibility: { title: string; scope: string; standingInstructions: string; expiresAt: string | null };
  /** The source the supervisor watches. The operator picks the actual file or folder when approving. */
  source: ProposedSource | null;
  /** Web search, for a supervisor that looks things up instead of, or as well as, reading a source. */
  web?: WebGrant | null;
  /** What the supervisor runs on. Proposals from before the choice existed have none. */
  model?: ProposedModel | null;
  /** Operations on services the supervisor may call itself, beyond what its source reads. */
  operations?: ProposedOperation[];
  /** The grants in this proposal that break the data boundary, each for the operator to tick. */
  unsafe?: UnsafeGrant[];
  reason: string;
  /** The team proposal it is part of, approved on that card rather than its own. */
  teamId?: string;
}

/** A project on a team proposal, and who on the team, or already on staff, may work in it. */
export interface TeamProject {
  /** What the operator calls it, such as "W Identity". */
  name: string;
  /** A project AiHub already has, or null for one AiHub adds on approval. */
  projectId: string | null;
  /** For a new project: its folder, as the operator told the Chief of Staff. Null for the operator to pick it on the card. */
  path?: string | null;
  access: Array<{ member: string; access: ProjectAccess }>;
}

/**
 * A whole team at once (DESIGN.md › Recruitment and delegation): the supervisors to hire, the projects
 * they work in, and what workers run on, approved on one card.
 */
export interface TeamProposal {
  id: string;
  proposedBy: string;
  /** The proposal for each new supervisor, in the order the card shows them. */
  memberIds: string[];
  projects: TeamProject[];
  /** What workers run on from now on, or null to leave it. */
  workerModel: ProposedModel | null;
  /** Project access that breaks the data boundary, such as running commands, each for the operator to tick. */
  unsafe: UnsafeGrant[];
  reason: string;
  status: "pending" | "approved" | "declined";
  /** What approval did, or why it was declined. */
  outcome: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface ApproveTeamRequest {
  /** For each member's proposal, by id: the file or folder picked for its source, and its unsafe ticks. */
  members: Record<string, { sourcePath?: string; unsafe?: string[] }>;
  /** Members the operator left out, by proposal id. */
  leaveOut?: string[];
  /** For each project AiHub doesn't have yet, by name: its folder. */
  folders?: Record<string, string>;
  /** The team's own unsafe grants the operator ticked. */
  unsafe?: string[];
}

export interface Proposal {
  id: string;
  kind: "recruit_supervisor";
  proposedBy: string;
  payload: RecruitProposal;
  status: "pending" | "approved" | "declined";
  /** What approval created, or why it was declined. */
  outcome: string | null;
  createdAt: string;
  decidedAt: string | null;
}

/** What a staff change does once approved (DESIGN.md › Staff review). */
export type StaffChangeDetail =
  /** Replaces the responsibility's scope and standing instructions. `before` is what they were when proposed. */
  | { kind: "instructions"; scope: string; standingInstructions: string; before: { scope: string; standingInstructions: string } }
  /** Sets the model and reasoning level. `before` is the supervisor's choice when proposed. */
  | { kind: "model"; model: ProposedModel; before: ModelChoice }
  /** Ends the responsibility; the supervisor leaves. */
  | { kind: "end" }
  /** A new supervisor takes over the responsibility; the old one leaves. Without a model, it keeps the old one's. */
  | { kind: "replace"; profile: StaffProfile; model: ProposedModel | null }
  /** The supervisor may call more operations on approved services. Each unsafe one is ticked on its own, and left out when it isn't. */
  | { kind: "operations"; operations: ProposedOperation[]; unsafe: UnsafeGrant[] };

export type StaffChangeKind = StaffChangeDetail["kind"];

/** A change to a supervisor the Chief of Staff proposes, which applies once the operator approves it. */
export interface StaffChange {
  id: number;
  agentId: string;
  /** Kept on the record, so it reads well after the supervisor has left. */
  agentName: string;
  responsibilityId: string;
  responsibilityTitle: string;
  change: StaffChangeDetail;
  /** Why, in the operator's terms. */
  reason: string;
  proposedBy: string;
  runId: string | null;
  /** Proposed in a chat that held source data, so text from outside AiHub may have shaped it. */
  fromSourceData: boolean;
  status: "pending" | "approved" | "declined" | "withdrawn";
  /** What approval did, or why it was declined or withdrawn. */
  outcome: string | null;
  createdAt: string;
  decidedAt: string | null;
}

/**
 * An office change (DESIGN.md › Office changes): something the operator can do to staff from the office,
 * done by the Chief of Staff from chat. One change covers everyone it was asked for.
 */
export type OfficeChangeDetail =
  /** Web search, or null to take it away. */
  | { kind: "web"; grant: WebGrant | null }
  /** What they run on. A null model follows the office default. */
  | { kind: "model"; model: string | null; effort: string | null }
  /** New wording for each one's responsibility. A part left out stays as it is. */
  | { kind: "instructions"; scope?: string; standingInstructions?: string }
  /** How far they may work in a project, or null to take it away. */
  | { kind: "project"; projectId: string; projectName: string; access: ProjectAccess | null };

/** How one staff member stood before a change, which is what undoing it puts back. */
export type OfficeChangeBefore =
  | { kind: "web"; grant: WebGrant | null }
  | { kind: "model"; model: string | null; effort: string | null }
  | { kind: "instructions"; responsibilityId: string; scope: string; standingInstructions: string }
  | { kind: "project"; access: ProjectAccess | null };

export interface OfficeChangeTarget {
  agentId: string;
  /** Kept on the record, so it reads well after they have left. */
  agentName: string;
  before: OfficeChangeBefore;
}

/**
 * applied: the Chief of Staff made it within what the operator lets her decide; it shows as a receipt.
 * pending: it waits for the operator on a card. approved and declined: the operator decided.
 * undone: the operator put things back as they were.
 */
export type OfficeChangeStatus = "applied" | "pending" | "approved" | "declined" | "undone";

export interface OfficeChange {
  id: number;
  change: OfficeChangeDetail;
  targets: OfficeChangeTarget[];
  /** What it does, in the operator's words, such as "Give Lina and Erik web search". */
  headline: string;
  /** Why, in the operator's terms. */
  reason: string;
  proposedBy: string;
  runId: string | null;
  /** Made in a chat that held source data, so text from outside AiHub may have shaped it. */
  fromSourceData: boolean;
  /** Why it waited for the operator, when it did. */
  waitsBecause: string | null;
  /** For an unsafe grant: what could go wrong. The operator ticks it to approve. */
  unsafe: string | null;
  status: OfficeChangeStatus;
  /** What happened, once something did. */
  outcome: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export type ItemState = "new" | "open" | "resolved" | "dismissed";
export type Urgency = "urgent" | "today" | "this_week" | "fyi";

/** A finding with a stable identity from its source (DESIGN.md › Staff and work model). */
export interface Item {
  id: number;
  responsibilityId: string;
  sourceKey: string;
  title: string;
  detail: string;
  urgency: Urgency;
  /**
   * The operator has to do or decide something, such as fix a clash or check a charge. Only these go
   * in the Inbox. The rest, such as a moved meeting or a news story, are worth knowing: the briefing
   * tells the operator, and they lapse after a couple of days.
   */
  needsOperator: boolean;
  state: ItemState;
  firstSeenAt: string;
  lastReportedAt: string | null;
  resolution: string | null;
  updatedAt: string;
  /** Where the operator opens the record it came from, such as the message in their mail, when the source says. */
  link: string | null;
}

/** How a supervisor's section of a briefing went (DESIGN.md › Scheduling and reporting). */
export type BriefingSectionStatus = "reported" | "nothing_new" | "unavailable" | "missing";

/** An item as a briefing told it. The item itself may have been resolved or changed since. */
export interface BriefingItem {
  /** The item, or null for one the briefing didn't keep, such as from a section with no responsibility. */
  id: number | null;
  title: string;
  detail: string;
  urgency: Urgency;
  needsOperator: boolean;
  link: string | null;
  /** How it was resolved, for an item resolved since the last briefing. */
  resolution: string | null;
}

/** One supervisor's section of a delivered briefing, as the Today page shows it. */
export interface BriefingSectionRecord {
  agentId: string;
  /** The responsibility it reports for, such as "Work schedule". */
  heading: string;
  /** Where the changes came from, such as "Work calendar", or "Web search". */
  source: string;
  responsibilityId: string | null;
  status: BriefingSectionStatus;
  /** The supervisor's own summary, when it reported. */
  summary: string | null;
  /** Questions only the operator can answer. */
  decisions: string[];
  /** Why the section is missing, or its source unavailable. */
  reason: string | null;
  /** Why what the source holds may be out of date. */
  warning: string | null;
  /** The report's run. Views the supervisor handed in with it show under the section. */
  runId: string | null;
  /** New since the last briefing. */
  fresh: BriefingItem[];
  /** Reported earlier and still waiting for the operator. */
  carried: BriefingItem[];
  /** Resolved since the last briefing. */
  resolved: BriefingItem[];
}

/** A delivered briefing: the Chief of Staff's overview, and each section as its supervisor reported it. */
export interface Briefing {
  /** The briefing's run. */
  id: string;
  /** The Chief of Staff's message in the chat, which links to the Today page. */
  messageId: number;
  deliveredAt: string;
  /** What matters most today, by the Chief of Staff; or AiHub's line on a quiet morning. */
  overview: string;
  /** Written from source data: the reports were. */
  sourceData: boolean;
  sections: BriefingSectionRecord[];
}

/** Who wrote a note, and from what kind of run (DESIGN.md › Memory and notes). */
export type NoteProvenance = "operator" | "aihub" | "conversation" | "source_data";

export type NoteKind = "profile" | "journal" | "topic" | "office";

export interface NoteSummary {
  /** Path inside the vault with forward slashes, such as "Staff/work-schedule/Anna Lindqvist.md". */
  path: string;
  title: string;
  /** The staff member whose folder holds the note, or null for the Office folder. */
  ownerId: string | null;
  kind: NoteKind;
  provenance: NoteProvenance;
  /** Titles this note links to with [[wikilinks]]. */
  links: string[];
  updatedAt: string;
}

export interface Note extends NoteSummary {
  /** The markdown after the frontmatter. */
  body: string;
}

/** What the office shows about itself beyond its staff and work. */
export interface OfficeStats {
  /** Supervisors the office may have at once: the floor lays out that many desks. */
  supervisorLimit: number;
  /** When the Chief of Staff last reviewed the staff, if ever. */
  staffReviewAt: string | null;
}

export interface RuntimeStatus {
  /** Every provider staff run on is signed in. */
  signedIn: boolean;
  detail: string;
  /** Each provider staff run on, first the one that runs the office default. */
  providers?: ProviderStatus[];
  /** Every provider AiHub can run on, whether staff use it or not, in the order AiHub lists them. */
  accounts?: AccountStatus[];
}

/** A model provider's account, for the panel where the operator signs in and out. */
export interface AccountStatus extends ProviderStatus {
  /** Staff run on it, or the office default does. */
  inUse: boolean;
  /** AiHub can sign in to and out of it itself. */
  manageable: boolean;
  /** A sign-in started from AiHub that hasn't finished. */
  signingIn: AccountSignInResponse | null;
}

/** Whether one model provider, such as Codex or Claude, can run turns. */
export interface ProviderStatus {
  provider: string;
  signedIn: boolean;
  /** It didn't answer, so whether it is signed in is unknown. */
  unavailable: boolean;
  /** Who is signed in, or what went wrong. */
  detail: string;
  /** How the operator signs in, as a sentence. */
  signIn: string | null;
}

export interface HealthResponse {
  status: "ok";
  version: string;
  startedAt: string;
}

/** `GET /api/state`: everything the UI needs before it follows `/api/events`. */
export interface StateSnapshot {
  agents: Agent[];
  conversations: Conversation[];
  /** Recent messages of every conversation, oldest first. */
  messages: ChatMessage[];
  /** Recent runs, newest first. */
  runs: Run[];
  /** Recent activity, newest first. */
  activity: ActivityEntry[];
  responsibilities: Responsibility[];
  connections: SourceConnection[];
  routines: Routine[];
  /** Pending proposals and recent decisions, newest first. */
  proposals: Proposal[];
  /** Team proposals, pending and recent, newest first. */
  teams?: TeamProposal[];
  /** What the Chief of Staff may do without asking. */
  chiefPermissions?: ChiefPermissions;
  /** New and open items, then recently resolved or dismissed ones. */
  items: Item[];
  /** Open and waiting assignments, then the most recent settled ones, newest first. */
  assignments: Assignment[];
  /** Readers staff wrote, newest first. */
  readers: StaffReader[];
  notes: NoteSummary[];
  /** The office policy's versions and proposals, newest first. */
  policies: PolicyVersion[];
  /** Staff changes waiting for the operator, and recent decisions, newest first. */
  staffChanges: StaffChange[];
  /** Office changes: those waiting for the operator, and recent ones the Chief of Staff made, newest first. */
  changes?: OfficeChange[];
  /** Dashboards, and the views under the messages in this snapshot. */
  views: View[];
  drafts?: LocalDraft[];
  sampleOffice?: boolean;
  /** Services AiHub reaches outside accounts through, including those proposed or removed, newest first. */
  services: Service[];
  /** Operations staff may call on services. */
  serviceGrants: ServiceGrant[];
  /** Meetings under way or waiting, then the most recent closed ones, newest first. */
  meetings: Meeting[];
  /** The project folders staff may work in. */
  projects: Project[];
  /** The latest delivered briefing, which the Today page shows. Its views are in `views`. */
  briefing: Briefing | null;
  office: OfficeStats;
  runtime: RuntimeStatus | null;
  /** Kontor: spaces, mandates, the latest receipts (newest first), asks that wait or are held, money spent today, and model prices. */
  spaces?: Space[];
  mandates?: Mandate[];
  receipts?: Receipt[];
  asks?: Ask[];
  spending?: Spending;
  prices?: ModelPrice[];
  /** The last event this snapshot includes. Follow the stream with `/api/events?after=<lastEventId>`. */
  lastEventId: string;
}

/** Messages on `/api/events`. Each SSE message's `id` is the daemon's boot ID and a sequence number. */
/**
 * A notification outside the window. Like every notification, it says counts and what to fix, never
 * what a source holds: it can show on a locked screen.
 */
export interface OfficeNotification {
  title: string;
  body: string;
  /** Where in the office a click leads, such as "/". */
  path?: string;
  /** A later notification with the same tag replaces this one. */
  tag?: string;
}

export type DaemonEvent =
  | { type: "agent"; agent: Agent }
  | { type: "run"; run: Run }
  | { type: "message"; message: ChatMessage }
  | { type: "delta"; runId: string; conversationId: string; text: string }
  | { type: "activity"; entry: ActivityEntry }
  | { type: "runtime"; runtime: RuntimeStatus }
  | { type: "responsibility"; responsibility: Responsibility }
  | { type: "connection"; connection: SourceConnection }
  | { type: "routine"; routine: Routine }
  | { type: "proposal"; proposal: Proposal }
  | { type: "team"; team: TeamProposal }
  | { type: "chief_permissions"; permissions: ChiefPermissions }
  | { type: "item"; item: Item }
  | { type: "note"; note: NoteSummary }
  | { type: "office"; office: OfficeStats }
  | { type: "assignment"; assignment: Assignment }
  | { type: "reader"; reader: StaffReader }
  | { type: "policy"; policy: PolicyVersion }
  | { type: "staff_change"; change: StaffChange }
  | { type: "change"; change: OfficeChange }
  | { type: "view"; view: View }
  | { type: "draft"; viewId: string; draft: LocalDraft | null }
  | { type: "service"; service: Service }
  /** Every operation staff may call on services, after any change. */
  | { type: "service_grants"; grants: ServiceGrant[] }
  /** The operator removed a dashboard. */
  | { type: "view_removed"; viewId: string }
  /** A conversation was opened, such as the operator's first chat with a supervisor. */
  | { type: "conversation"; conversation: Conversation }
  | { type: "meeting"; meeting: Meeting }
  /** Every project, after any change to one. */
  | { type: "projects"; projects: Project[] }
  /** A briefing was delivered. */
  | { type: "briefing"; briefing: Briefing }
  /** A staff member left the office, such as a worker whose task is accepted. Its records stay. */
  | { type: "agent_left"; agentId: string }
  /** Kontor records, each sent whole after any change. */
  | { type: "space"; space: Space }
  | { type: "mandate"; mandate: Mandate }
  | { type: "receipt"; receipt: Receipt }
  | { type: "ask"; ask: Ask }
  | { type: "spending"; spending: Spending }
  /** Something to tell the operator outside the window, such as a briefing that is ready. The desktop shell shows it. */
  | { type: "notification"; notification: OfficeNotification }
  /** The stream can't catch up from the client's last event. Reload `/api/state`, then reconnect. */
  | { type: "resync" };

/** `POST /api/chat`. */
export type MediaType = "image/png" | "image/jpeg" | "image/webp" | "application/pdf";
export interface MediaFile { name: string; mime: MediaType; data: string }
export interface ChatUpload {
  model: string;
  files: (MediaFile | { name: string; mime: "text/plain"; data: string })[];
}
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 65536;
export const MAX_ATTACHMENTS = 4;

export interface ChatRequest {
  upload?: ChatUpload;
  conversationId: string;
  text: string;
}

export interface ChatResponse {
  message: ChatMessage;
  run: Run;
}

/** `POST /api/agents/:id/chat` opens the operator's chat with that staff member, or finds it. */
export interface OpenChatResponse {
  conversation: Conversation;
}

/** `POST /api/proposals/:id/approve`. A proposal with a source needs the file or folder to read. */
export interface ApproveProposalRequest {
  sourcePath?: string;
  /** The keys of the unsafe grants the operator ticked. Unticked ones are left out, or block approval when required. */
  unsafe?: string[];
}

/** `POST /api/services/:id/approve`: a service with an unsafe grant needs its tick. */
export interface ApproveServiceRequest {
  unsafe?: string[];
}

/** `POST /api/services/:id/sign-in`: the address to open in the operator's browser. AiHub opens it too. */
export interface ServiceSignInResponse {
  url: string;
}

/** `GET /api/services/apps`: the ChatGPT apps connected to AiHub's Codex sign-in. */
export interface AppsResponse {
  apps: AppListing[];
}

/** A staff member's AiHub tools for each kind of run, as the gateway gives them. */
export interface StaffTools {
  agentId: string;
  kinds: Array<{ kind: RunKind; tools: string[] }>;
}

/** `GET /api/access`: what the Access panel needs beyond the snapshot. */
export interface AccessResponse {
  staff: StaffTools[];
}

/**
 * `POST /api/proposals/:id/preview` with `{ sourcePath }`: what the proposed source would read there,
 * such as the first records a toolsmith's reader finds in the real folder. Nothing is created.
 */
export interface SourcePreview {
  /** What was read, or why it couldn't be. */
  summary: string;
  /** The first records, as the read tool returns them: `{ records }` for a folder, `{ series, events }` for a calendar. */
  data: unknown;
  /** The reader's code, for a reader staff wrote, so the operator sees what they approve. */
  code: string | null;
}

/** `POST /api/items/:id/resolve` and `/dismiss`: how it was resolved, or why it was dismissed. */
export interface CloseItemRequest {
  note?: string;
}

/** `POST /api/routines/:id/run` answers 202 with the occurrence it recorded. */
export interface RunRoutineResponse {
  occurrenceId: string;
}

/** `PATCH /api/agents/:id`: the operator edits a staff member's profile. */
export type UpdateAgentRequest = Partial<StaffProfile>;

/**
 * A version of the office policy: the operator's rules that every staff member works under
 * (DESIGN.md › Memory and notes). The operator writes one directly; the Chief of Staff proposes one,
 * which applies only once the operator approves it. The current policy is the newest approved one.
 */
export interface PolicyVersion {
  id: number;
  /** The whole policy, in plain text or markdown. */
  body: string;
  /** Who proposed it, or null when the operator wrote it. */
  authorId: string | null;
  /** Why the change, from the proposal. */
  reason: string | null;
  /** The approved version it changes, or null for the first. */
  basedOn: number | null;
  status: "pending" | "approved" | "declined" | "withdrawn";
  /** Drafted in a run that had taken in source data, such as a briefing or a web search. */
  fromSourceData: boolean;
  /** Why it was declined or withdrawn. */
  outcome: string | null;
  createdAt: string;
  decidedAt: string | null;
}

/**
 * Where a view shows (DESIGN.md › Views): under a staff member's chat reply, in their section of the
 * briefing, or as a dashboard the operator opens from the Dashboards tab.
 */
export type ViewKind = "reply" | "section" | "dashboard";

/** Interface a staff member wrote in OpenUI Lang, checked by the daemon and drawn by the web app. */
export interface LocalDraft {
  decisionItemId?: number;
  viewId: string;
  receiptId: string;
  to: string;
  body: string;
  time: string;
  savedAt: string;
}

export interface DraftInput {
  updatedAt: string;
  body: string;
  time: string;
}

export interface View {
  decisionItemId?: number;
  id: string;
  kind: ViewKind;
  /** Who wrote it. A dashboard by the Chief of Staff is the office's. */
  agentId: string;
  /** The run that handed it in, or last changed a dashboard. */
  runId: string | null;
  /** The chat or briefing message it shows under, once that is posted. */
  messageId: number | null;
  title: string;
  /** The program, in OpenUI Lang. */
  program: string;
  /**
   * Whether images and pages from outside AiHub load by themselves, or wait for the operator's click.
   * They load only in views by staff that hold no personal data.
   */
  outside: "load" | "ask";
  createdAt: string;
  updatedAt: string;
}

/** `POST /api/views/data`: a dashboard fetches with one of the read-only data tools. */
export interface ViewDataRequest {
  tool: string;
  args?: Record<string, unknown>;
  viewId?: string;
}

/** `PUT /api/policy`: the operator writes the policy. */
export interface WritePolicyRequest {
  body: string;
}

/** `PATCH /api/routines/:id`: a scheduled routine runs on weekends too, or on weekdays only. */
/** `PATCH /api/routines/:id`: runs on weekends too, or is turned off. Only the standup can be turned off. */
export interface UpdateRoutineRequest {
  weekends?: boolean;
  paused?: boolean;
}

/** `PUT /api/notes/<path>`: the operator writes a note. */
export interface WriteNoteRequest {
  body: string;
}
