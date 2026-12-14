import type {
  ApproveTeamRequest,
  ChiefPermissions,
  TeamProposal,
  AccessResponse,
  AccountSignInResponse,
  Agent,
  ApproveProposalRequest,
  ApproveServiceRequest,
  ChatRequest,
  ChatMessage,
  ChatResponse,
  CloseItemRequest,
  DaemonEvent,
  Item,
  Meeting,
  ModelChoice,
  ModelsResponse,
  Note,
  OfficeDefault,
  NoteSummary,
  OpenChatResponse,
  PolicyVersion,
  RuntimeStatus,
  Proposal,
  Routine,
  RunRoutineResponse,
  Service,
  ServiceSignInResponse,
  SourcePreview,
  OfficeChange,
  StaffChange,
  StateSnapshot,
  UpdateAgentRequest,
  UpdateRoutineRequest,
  ViewDataRequest,
  WebGrant,
  WriteNoteRequest,
  AddProjectRequest,
  Project,
  ProjectAccess,
  ProjectDiffResponse,
  ProjectWork,
  AnswerAskRequest,
  ApiProviderStatus,
  Ask,
  Mandate,
  MandateInput,
  ProviderTestResult,
  ProvidersResponse,
  Receipt,
  SetProviderRequest,
} from "@aihub/shared";
import type { ConnectionStatus } from "./state.ts";

export class ApiError extends Error {
  constructor(
    message: string,
    /** The HTTP status, or 0 when the daemon could not be reached. */
    readonly status: number,
    /** True when the daemon has no such endpoint yet, as opposed to no such record. */
    readonly unsupported = false,
  ) {
    super(message);
  }
}

/** Shown when the daemon doesn't have an endpoint the UI already uses. */
export const UNSUPPORTED_MESSAGE = "This daemon can't do that yet. It arrives with a daemon update.";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, credentials: "same-origin" });
  } catch {
    throw new ApiError("Can't reach the Kontor daemon. Is it running?", 0);
  }
  if (!response.ok) {
    const failure = await failureOf(response);
    throw new ApiError(failure.unsupported ? UNSUPPORTED_MESSAGE : failure.text, response.status, failure.unsupported);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/**
 * The daemon's `{ error }` text when it sent one, otherwise the status. A 404 from a route the
 * daemon doesn't have comes from Fastify's own handler, `{ message: "Route POST:/x not found" }`,
 * which tells it apart from a 404 for a record that doesn't exist.
 */
async function failureOf(response: Response): Promise<{ text: string; unsupported: boolean }> {
  try {
    const body = (await response.json()) as { error?: unknown; message?: unknown };
    const unsupported = response.status === 404 && typeof body.message === "string" && /^Route \S+ not found$/.test(body.message);
    if (unsupported) return { text: body.message as string, unsupported };
    if (typeof body.error === "string") return { text: body.error, unsupported: false };
  } catch {
    // Not JSON, such as a proxy error while the daemon is down.
  }
  return { text: `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`, unsupported: false };
}

/** A message for an error from any API call. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function json(method: string, body: unknown): RequestInit {
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

/** Sets the token cookie that every other API call needs. */
export async function startSession(): Promise<void> {
  try {
    await request<{ ok: true }>("/api/session");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ApiError(`Couldn't start a session with the Kontor daemon: ${detail}`, error instanceof ApiError ? error.status : 0);
  }
}

export function loadState(): Promise<StateSnapshot> {
  return request<StateSnapshot>("/api/state");
}

/** Records the message and queues the reply. The reply itself arrives on the event stream. */
export function sendChat(body: ChatRequest): Promise<ChatResponse> {
  return request<ChatResponse>("/api/chat", json("POST", body));
}

/** Edits a staff member's profile. A name another staff member has answers 409. */
export function updateAgent(agentId: string, body: UpdateAgentRequest): Promise<Agent> {
  return request<Agent>(`/api/agents/${encodeURIComponent(agentId)}`, json("PATCH", body));
}

/** Gives a staff member web search, or with null takes it away. A site that isn't one answers 400. */
export function setWebGrant(agentId: string, web: WebGrant | null): Promise<Agent> {
  const path = `/api/agents/${encodeURIComponent(agentId)}/web`;
  return request<Agent>(path, web ? json("PUT", web) : json("DELETE", {}));
}

export function setTrustedDeveloper(agentId: string, enabled: boolean): Promise<Agent> {
  return request<Agent>(`/api/agents/${encodeURIComponent(agentId)}/trusted-developer`, json("PUT", { enabled }));
}

/** The models Codex offers. Answers 409 when Codex can't be asked. */
export function listModels(): Promise<ModelsResponse> {
  return request<ModelsResponse>("/api/models");
}

export function setOfficeDefault(officeDefault: OfficeDefault): Promise<ModelsResponse> {
  return request<ModelsResponse>("/api/settings/office-default", json("PUT", { officeDefault }));
}

/** What workers run on. Null for each to start on what its supervisor runs on. */
export function setWorkerModel(workerModel: ModelChoice | null): Promise<ModelsResponse> {
  return request<ModelsResponse>("/api/settings/worker-model", json("PUT", { workerModel }));
}

const accountPath = (provider: string, action: string) => `/api/accounts/${encodeURIComponent(provider)}/${action}`;

export function signInAccount(provider: string): Promise<AccountSignInResponse> {
  return request<AccountSignInResponse>(accountPath(provider, "sign-in"), { method: "POST" });
}

export function submitAccountCode(provider: string, code: string): Promise<void> {
  return request<void>(accountPath(provider, "code"), json("POST", { code }));
}

export function cancelAccountSignIn(provider: string): Promise<void> {
  return request<void>(accountPath(provider, "cancel"), { method: "POST" });
}

export function signOutAccount(provider: string): Promise<RuntimeStatus> {
  return request<RuntimeStatus>(accountPath(provider, "sign-out"), { method: "POST" });
}

/** Sets what a staff member runs on. Null follows the default; a model or level Codex doesn't offer answers 400. */
export function setAgentModel(agentId: string, choice: ModelChoice): Promise<Agent> {
  return request<Agent>(`/api/agents/${encodeURIComponent(agentId)}/model`, json("PUT", choice));
}

export function addProject(body: AddProjectRequest): Promise<Project> {
  return request<Project>("/api/projects", json("POST", body));
}

export function removeProject(projectId: string): Promise<void> {
  return request<void>(`/api/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" });
}

/** Gives a supervisor access to a project, or takes it away with null. Running commands needs `unsafe`. */
export function grantProject(projectId: string, agentId: string, access: ProjectAccess | null, unsafe = false): Promise<Project> {
  return request<Project>(`/api/projects/${encodeURIComponent(projectId)}/grants/${encodeURIComponent(agentId)}`, json("PUT", { access, ...(unsafe && { unsafe }) }));
}

export function projectDiff(assignmentId: string): Promise<ProjectDiffResponse> {
  return request<ProjectDiffResponse>(`/api/assignments/${encodeURIComponent(assignmentId)}/diff`);
}

export function mergeProjectWork(assignmentId: string): Promise<ProjectWork> {
  return request<ProjectWork>(`/api/assignments/${encodeURIComponent(assignmentId)}/merge`, { method: "POST" });
}

export function discardProjectWork(assignmentId: string): Promise<ProjectWork> {
  return request<ProjectWork>(`/api/assignments/${encodeURIComponent(assignmentId)}/discard`, { method: "POST" });
}

/** The URL of a note: its vault path, each segment encoded. */
export function noteUrl(path: string): string {
  return `/api/notes/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export function getNote(path: string): Promise<Note> {
  return request<Note>(noteUrl(path));
}

/** Writes a note as the operator. Profile notes answer 409: they follow the staff card. */
export function putNote(path: string, body: WriteNoteRequest): Promise<NoteSummary> {
  return request<NoteSummary>(noteUrl(path), json("PUT", body));
}

/** Opens the operator's general chat with a staff member, or finds the one already open. */
export function openChat(agentId: string): Promise<OpenChatResponse> {
  return request<OpenChatResponse>(`/api/agents/${encodeURIComponent(agentId)}/chat`, json("POST", {}));
}

/** Starts a chat on a topic with a staff member. Without a title, the first message names it. */
export function startTopic(agentId: string, title?: string): Promise<OpenChatResponse> {
  return request<OpenChatResponse>(`/api/agents/${encodeURIComponent(agentId)}/topics`, json("POST", title ? { title } : {}));
}

export function renameTopic(conversationId: string, title: string): Promise<OpenChatResponse> {
  return request<OpenChatResponse>(`/api/conversations/${encodeURIComponent(conversationId)}`, json("PATCH", { title }));
}

/** Calls a meeting the Chief of Staff chairs. Without participants, every supervisor comes. */
export function callMeeting(agenda: string, participantIds?: string[]): Promise<Meeting> {
  return request<Meeting>("/api/meetings", json("POST", participantIds ? { agenda, participantIds } : { agenda }));
}

/** The operator speaks in a meeting. After a conclusion, it sets the conclusion aside. */
export async function sayInMeeting(meetingId: string, text: string): Promise<ChatMessage> {
  return (await request<{ message: ChatMessage }>(`/api/meetings/${encodeURIComponent(meetingId)}/messages`, json("POST", { text }))).message;
}

/** Approves a meeting's conclusion: its tasks start, and the meeting ends. */
export function approveMeeting(meetingId: string, outcomeId: number): Promise<Meeting> {
  return request<Meeting>(`/api/meetings/${encodeURIComponent(meetingId)}/approve`, json("POST", { outcomeId }));
}

/** Ends a meeting without approving anything. */
export function endMeeting(meetingId: string): Promise<Meeting> {
  return request<Meeting>(`/api/meetings/${encodeURIComponent(meetingId)}/end`, json("POST", {}));
}

/** What a proposed source would read at a path. Nothing is created; a 400 says why it can't be read. */
export function previewProposal(proposalId: string, body: { sourcePath: string }): Promise<SourcePreview> {
  return request<SourcePreview>(`/api/proposals/${encodeURIComponent(proposalId)}/preview`, json("POST", body));
}

export function approveProposal(proposalId: string, body: ApproveProposalRequest): Promise<Proposal> {
  return request<Proposal>(`/api/proposals/${encodeURIComponent(proposalId)}/approve`, json("POST", body));
}

export function declineProposal(proposalId: string): Promise<Proposal> {
  return request<Proposal>(`/api/proposals/${encodeURIComponent(proposalId)}/decline`, json("POST", {}));
}

export function serviceSetup() {
  return request<{ callback: string; microsoft: boolean; google: boolean }>("/api/services/setup");
}

export function grantOperation(service: Service, agentId: string, operation: string, acknowledge: boolean) {
  return request<void>(`/api/services/${encodeURIComponent(service.id)}/grants`, json("POST", { agentId, operation, checkedAt: service.checkedAt, acknowledge }));
}

export function connectService(connection: import("@aihub/shared").IntegrationInput | { kind: "app"; app: string; account?: string }, confirmLocal = false) {
  return request<Service>("/api/services", json("POST", { connection, confirmLocal }));
}

export function browseApps() {
  return request<import("@aihub/shared").AppsResponse>("/api/services/apps");
}

export function approveService(serviceId: string, body: ApproveServiceRequest): Promise<Service> {
  return request<Service>(`/api/services/${encodeURIComponent(serviceId)}/approve`, json("POST", body));
}

export function declineService(serviceId: string): Promise<Service> {
  return request<Service>(`/api/services/${encodeURIComponent(serviceId)}/decline`, json("POST", {}));
}

/** Starts a sign-in to an MCP server: the address to open in the browser. The daemon finishes it when the service sends the browser back. */
export function signInService(serviceId: string): Promise<ServiceSignInResponse> {
  return request<ServiceSignInResponse>(`/api/services/${encodeURIComponent(serviceId)}/sign-in`, json("POST", {}));
}

/** Checks a service again, such as after connecting an app at ChatGPT. */
export function refreshService(serviceId: string): Promise<Service> {
  return request<Service>(`/api/services/${encodeURIComponent(serviceId)}/refresh`, json("POST", {}));
}

export function removeService(serviceId: string): Promise<Service> {
  return request<Service>(`/api/services/${encodeURIComponent(serviceId)}/remove`, json("POST", {}));
}

/** Takes one operation on a service away from a staff member. */
export function revokeServiceGrant(grantId: number): Promise<void> {
  return request<void>(`/api/service-grants/${grantId}`, { method: "DELETE" });
}

/** Takes a source away from a staff member. */
export function revokeSource(connectionId: string, agentId: string): Promise<void> {
  return request<void>(`/api/connections/${encodeURIComponent(connectionId)}/grants/${encodeURIComponent(agentId)}`, { method: "DELETE" });
}

/** Each staff member's tools for each kind of run. */
export function loadAccess(): Promise<AccessResponse> {
  return request<AccessResponse>("/api/access");
}

export function dismissItem(itemId: number, body: CloseItemRequest = {}): Promise<Item> {
  return request<Item>(`/api/items/${itemId}/dismiss`, json("POST", body));
}

export function resolveItem(itemId: number, body: CloseItemRequest): Promise<Item> {
  return request<Item>(`/api/items/${itemId}/resolve`, json("POST", body));
}

/** Writes the office policy. The same text as now answers 400. */
export function writePolicy(body: string): Promise<PolicyVersion> {
  return request<PolicyVersion>("/api/policy", json("PUT", { body }));
}

export function approvePolicy(policyId: number): Promise<PolicyVersion> {
  return request<PolicyVersion>(`/api/policy/${policyId}/approve`, json("POST", {}));
}

export function declinePolicy(policyId: number): Promise<PolicyVersion> {
  return request<PolicyVersion>(`/api/policy/${policyId}/decline`, json("POST", {}));
}

export function approveStaffChange(changeId: number, unsafe: string[] = []): Promise<StaffChange> {
  return request<StaffChange>(`/api/staff-changes/${changeId}/approve`, json("POST", { unsafe }));
}

export function declineStaffChange(changeId: number): Promise<StaffChange> {
  return request<StaffChange>(`/api/staff-changes/${changeId}/decline`, json("POST", {}));
}

/** Approves an office change that waited. `unsafe` is the tick for an unsafe grant; `always` stops her asking for changes like it. */
export function approveChange(changeId: number, options: { unsafe?: boolean; always?: boolean } = {}): Promise<OfficeChange> {
  return request<OfficeChange>(`/api/changes/${changeId}/approve`, json("POST", options));
}

export function declineChange(changeId: number): Promise<OfficeChange> {
  return request<OfficeChange>(`/api/changes/${changeId}/decline`, json("POST", {}));
}

/** Puts staff back as they stood before a change the Chief of Staff made. */
export function undoChange(changeId: number): Promise<OfficeChange> {
  return request<OfficeChange>(`/api/changes/${changeId}/undo`, json("POST", {}));
}

/** Starts the Chief of Staff's review of the staff. Its message and cards arrive in her chat. */
export async function runStaffReview(): Promise<void> {
  await request<{ started: boolean }>("/api/staff-review", json("POST", {}));
}

/** Has a scheduled routine run on weekends too, or on weekdays only. */
export function updateRoutine(routineId: string, body: UpdateRoutineRequest): Promise<Routine> {
  return request<Routine>(`/api/routines/${encodeURIComponent(routineId)}`, json("PATCH", body));
}

/** Starts a routine now. Its run arrives on the event stream. */
export function runRoutine(routineId: string): Promise<RunRoutineResponse> {
  return request<RunRoutineResponse>(`/api/routines/${encodeURIComponent(routineId)}/run`, json("POST", {}));
}

/** Runs one of a dashboard's read-only data tools. Arguments that don't fit the tool answer 400. */
export function viewData(body: ViewDataRequest): Promise<unknown> {
  return request<unknown>("/api/views/data", json("POST", body));
}

/** Removes a dashboard. A view under a message answers 409: it stays with the message. */
export function removeView(viewId: string): Promise<void> {
  return request<void>(`/api/views/${encodeURIComponent(viewId)}`, { method: "DELETE" });
}

export interface OfficeConnectionHandlers {
  onSnapshot(snapshot: StateSnapshot): void;
  onEvent(event: DaemonEvent): void;
  onStatus(status: ConnectionStatus, error: string | null): void;
}

/**
 * Follows the office: starts a session, loads `/api/state`, then follows `/api/events` from the
 * snapshot's last event (DESIGN.md › Architecture: load the current state before continuing the
 * stream). EventSource reconnects by itself and sends Last-Event-ID. On `resync`, or when the
 * browser gives up on the stream, this loads the state again and opens a new stream.
 * Returns a function that stops following.
 */
export function connectOffice(handlers: OfficeConnectionHandlers): () => void {
  let stopped = false;
  let source: EventSource | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let connectedOnce = false;

  const closeStream = () => {
    source?.close();
    source = null;
  };

  const retryLater = (error: unknown) => {
    if (stopped) return;
    failures++;
    handlers.onStatus(connectedOnce ? "reconnecting" : "connecting", error instanceof Error ? error.message : String(error));
    const delay = Math.min(1000 * 2 ** (failures - 1), 15_000);
    retryTimer = setTimeout(() => void load(true), delay);
  };

  const follow = (after: string) => {
    const events = new EventSource(`/api/events?after=${encodeURIComponent(after)}`);
    source = events;
    events.onopen = () => {
      failures = 0;
      connectedOnce = true;
      handlers.onStatus("connected", null);
    };
    events.onmessage = (message: MessageEvent<string>) => {
      let event: DaemonEvent;
      try {
        event = JSON.parse(message.data) as DaemonEvent;
      } catch {
        return;
      }
      if (event.type === "resync") {
        closeStream();
        handlers.onStatus("reconnecting", null);
        void load(false);
        return;
      }
      handlers.onEvent(event);
    };
    events.onerror = () => {
      if (events !== source) return;
      // CONNECTING means the browser is retrying by itself. CLOSED means it gave up, for example
      // after an HTTP error, so start over from the session.
      if (events.readyState === EventSource.CLOSED) {
        closeStream();
        retryLater(new Error("Lost the connection to the Kontor daemon."));
      } else {
        handlers.onStatus("reconnecting", null);
      }
    };
  };

  const load = async (withSession: boolean) => {
    try {
      if (withSession) await startSession();
      const snapshot = await loadState();
      if (stopped) return;
      handlers.onSnapshot(snapshot);
      follow(snapshot.lastEventId);
    } catch (error) {
      retryLater(error);
    }
  };

  handlers.onStatus("connecting", null);
  void load(true);

  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    closeStream();
  };
}

/** Approves a whole team on one card. */
export function approveTeam(teamId: string, body: ApproveTeamRequest): Promise<TeamProposal> {
  return request<TeamProposal>(`/api/teams/${encodeURIComponent(teamId)}/approve`, json("POST", body));
}

export function declineTeam(teamId: string): Promise<TeamProposal> {
  return request<TeamProposal>(`/api/teams/${encodeURIComponent(teamId)}/decline`, json("POST", {}));
}

/** Whether the Chief of Staff may look into a service to set staff up. */
export function answerChiefLook(serviceId: string, allowed: boolean): Promise<Service> {
  return request<Service>(`/api/services/${encodeURIComponent(serviceId)}/chief-look`, json("PUT", { allowed }));
}

/** What the Chief of Staff may do without asking. */
export function setChiefPermissions(permissions: ChiefPermissions): Promise<ChiefPermissions> {
  return request<ChiefPermissions>("/api/settings/chief-permissions", json("PUT", permissions));
}

// Kontor: mandates, the ledger, asks and model providers (packages/shared/src/kontor.ts).

/** `POST /api/mandates`. Only holder, space, purpose and level are needed; the daemon fills in the rest. */
export function createMandate(body: MandateInput): Promise<Mandate> {
  return request<Mandate>("/api/mandates", json("POST", body));
}

/** `PATCH /api/mandates/:id`, with only the fields that change. */
export function updateMandate(mandateId: string, patch: Partial<MandateInput>): Promise<Mandate> {
  return request<Mandate>(`/api/mandates/${encodeURIComponent(mandateId)}`, json("PATCH", patch));
}

export function setMandateRunning(mandateId: string, running: boolean): Promise<Mandate> {
  return request<Mandate>(`/api/mandates/${encodeURIComponent(mandateId)}/${running ? "resume" : "pause"}`, json("POST", {}));
}

/** Runs a mandate now. What its holder does arrives on the stream. */
export function runMandate(mandateId: string): Promise<{ message: string }> {
  return request<{ message: string }>(`/api/mandates/${encodeURIComponent(mandateId)}/run`, json("POST", {}));
}

/** One page of the ledger, newest first: older than `before`, a receipt's ID or a time. */
export function listReceipts(query: { mandateId?: string; before?: string; limit?: number } = {}): Promise<Receipt[]> {
  const params = new URLSearchParams();
  if (query.mandateId) params.set("mandateId", query.mandateId);
  if (query.before) params.set("before", query.before);
  if (query.limit) params.set("limit", String(query.limit));
  const search = params.toString();
  return request<Receipt[]>(`/api/receipts${search ? `?${search}` : ""}`);
}

export function undoReceipt(receiptId: string): Promise<Receipt> {
  return request<Receipt>(`/api/receipts/${encodeURIComponent(receiptId)}/undo`, json("POST", {}));
}

export function answerAsk(askId: string, body: AnswerAskRequest): Promise<Ask> {
  return request<Ask>(`/api/asks/${encodeURIComponent(askId)}/answer`, json("POST", body));
}

export function listProviders(): Promise<ProvidersResponse & { storage?: string }> {
  return request<ProvidersResponse>("/api/providers");
}

/** Saves a key or a local server's address. The key goes to the daemon and is never sent back. */
export function setProvider(provider: string, body: SetProviderRequest): Promise<ApiProviderStatus> {
  return request<ApiProviderStatus>(`/api/providers/${encodeURIComponent(provider)}`, json("PUT", body));
}

/** Forgets a provider's key and address. */
export function removeProvider(provider: string): Promise<ApiProviderStatus> {
  return request<ApiProviderStatus>(`/api/providers/${encodeURIComponent(provider)}`, { method: "DELETE" });
}

/** One small call to the provider, to see that the key or address works. */
export async function openSample() {
  const { url } = await request<{url: string}>("/api/sample", json("POST", {}));
  window.location.assign(url);
}

export function previewProvider(provider: string) {
  return request<ProviderTestResult>(`/api/providers/${encodeURIComponent(provider)}/preview`, json("POST", {}));
}

export function testProvider(provider: string): Promise<ProviderTestResult> {
  return request<ProviderTestResult>(`/api/providers/${encodeURIComponent(provider)}/test`, json("POST", {}));
}

export function saveDraft(id: string, input: import("@aihub/shared").DraftInput) {
  return request<import("@aihub/shared").LocalDraft>(`/api/views/${encodeURIComponent(id)}/draft`, json("POST", input));
}

export function officeWeek() {
  return request<import("@aihub/shared").OfficeWeek>("/api/receipts/week");
}
