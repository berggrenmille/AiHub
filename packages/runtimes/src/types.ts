// The runtime interface (DESIGN.md › Architecture). The staff engine talks only to AgentRuntime,
// so Codex can be replaced for some or all runs without changing anything above this layer. The
// mixed runtime runs each turn on Codex or Claude, by the model it runs on.
import type { ModelOption, ProjectAccess, RunProfile } from "@aihub/shared";

export type { ModelOption, ProjectAccess, RunProfile };

/** The model and reasoning level for a turn. */
export interface ModelSetting {
  model: string;
  effort: string;
}

/** A gateway tool offered to the model. `inputSchema` is a JSON Schema object. */
export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ToolCall {
  name: string;
  arguments: unknown;
}

export interface ToolOutcome {
  ok: boolean;
  /** Text returned to the model. */
  text: string;
}

/**
 * Web search for a run (DESIGN.md › Authority and data boundaries). "indexed" answers from the
 * search service's own copy of the web and fetches nothing from the sites; "live" fetches pages
 * from the sites themselves.
 */
export interface WebAccess {
  mode: "cached" | "indexed" | "live";
  /** Limits search to these sites, such as "bbc.com". Empty allows any. */
  sites: string[];
}

export interface ContextOptions {
  profile: RunProfile;
  /** Developer instructions: the agent's charter and standing rules. */
  instructions: string;
  tools: ToolSpec[];
  /** Working directory for workspace or Trusted developer runs. */
  cwd?: string;
  /**
   * For a workspace run: how far it may go in `cwd`, a copy of one of the operator's projects
   * (DESIGN.md › Projects). read: read files. edit: also change them. run: also run commands.
   */
  projectAccess?: ProjectAccess;
  /** Web search, when the staff member holds it. Off when left out. */
  web?: WebAccess | null;
  /**
   * The model the context's turns run on. A runtime with several providers starts the context with the
   * one that runs this model; a context can't move to another provider.
   */
  model?: ModelSetting | null;
}

export type TurnEvent =
  | { type: "delta"; text: string }
  | { type: "tool_call"; name: string; arguments: unknown }
  /** The runtime asked for something AiHub never allows, such as running a command. */
  | { type: "blocked"; what: string }
  /** The run searched the web or opened a page. */
  | { type: "web"; query: string | null; url: string | null }
  /** Tokens used so far in the turn, for checking a money cap while it streams. Kontor. */
  | { type: "usage"; usage: TurnUsage; model: string | null };

export interface TurnUsage {
  /** Every input token, cached ones included. */
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

/**
 * Why a turn couldn't run, when waiting may fix it: the plan's usage is used up, Codex is signed
 * out, there is no connection, or the service is busy. Any other failure has no blocker.
 */
export type TurnBlocker = "usage" | "signed_out" | "offline" | "busy";

export interface TurnResult {
  status: "completed" | "failed" | "interrupted";
  /** The agent's final message. */
  text: string;
  error: string | null;
  usage: TurnUsage | null;
  /** Set when the turn failed for a reason waiting may fix. */
  blocker?: TurnBlocker | null;
  /** What the turn ran on, when the runtime says. A null effort is the model's default. */
  model?: { model: string; effort: string | null } | null;
  /** Who ran the turn, such as "Codex" or "Claude", when the runtime runs several. */
  provider?: string | null;
}

export interface RunTurnOptions {
  attachmentModel?: string;
  media?: import("@aihub/shared").MediaFile[];
  input: string;
  onToolCall: (call: ToolCall) => Promise<ToolOutcome>;
  onEvent?: (event: TurnEvent) => void;
  timeoutMs?: number;
  /** The model and reasoning level for this turn. The runtime's default when left out. */
  model?: ModelSetting | null;
  /** Stops the turn, such as when a money cap is reached while it streams. It ends "interrupted". Kontor. */
  signal?: AbortSignal;
}

export interface RuntimeAccount {
  signedIn: boolean;
  /** Human-readable description, such as the account email and plan. */
  detail: string;
  /** How the operator signs in, as a sentence, such as "Sign in to Codex from Models in Settings." */
  signIn?: string;
}

/**
 * A sign-in to a provider's account, started from AiHub (DESIGN.md › Architecture). The operator
 * finishes it on the provider's own page; AiHub never sees the password.
 */
export interface AccountSignIn {
  /** The provider's sign-in page, for the operator's browser. */
  url: string;
  /** The provider's page may end by showing a code for the operator to paste back. */
  takesCode: boolean;
  /** Settles once the sign-in finished, failed, or was cancelled. */
  done: Promise<{ ok: boolean; error: string | null }>;
  /** Hands over the code the provider's page showed. */
  submitCode?(code: string): void;
  cancel(): void;
}

export interface UsageLimits {
  /** Percent used of the plan's fullest usage window. */
  usedPercent: number;
  /** When that window resets. */
  resetsAt: Date | null;
  /** The plan can't run a turn until the window resets. */
  exhausted?: boolean;
}

/** Where a service is, for the runtime to reach it. */
export type ServiceEndpoint =
  | { kind: "app"; appId: string }
  | { kind: "remote_mcp"; server: string; url: string; native?: import("@aihub/shared").NativeId; auth?: "auto" | "headers" | "none" }
  | { kind: "local_mcp"; server: string; command: string; args: string[] };

/** A ChatGPT app on the runtime's sign-in. */
export interface RuntimeApp {
  id: string;
  name: string;
  description: string | null;
  connected: boolean;
  connectUrl: string | null;
}

/** A tool a service offers. */
export interface RuntimeServiceTool {
  name: string;
  title: string | null;
  description: string;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean } | null;
  inputSchema: unknown;
  outputSchema: unknown;
}

export interface ServiceInspection {
  /** Whether the service is signed in: null when it needs no sign-in. */
  signedIn: boolean | null;
  tools: RuntimeServiceTool[];
  /** For an app: its linked accounts. */
  accounts: Array<{ linkId: string; name: string }>;
  /** Why the service couldn't be reached, or null. */
  error: string | null;
}

export interface ServiceCallResult {
  /** False when the service answered with an error. */
  ok: boolean;
  text: string;
  structured: unknown;
}

/**
 * Services that reach outside accounts (DESIGN.md › Connectors and capabilities). Calls run in code,
 * in a process where no model turn ever runs, so a model never holds a service.
 */
export interface ConnectorRuntime {
  configure?(endpoint: ServiceEndpoint, secrets: import("@aihub/shared").ConnectionSecrets): Promise<void>;
  /** The ChatGPT apps on the sign-in, connected or not. */
  apps(): Promise<RuntimeApp[]>;
  /** The tools a service offers, and whether it is signed in. */
  inspect(endpoint: ServiceEndpoint): Promise<ServiceInspection>;
  /** Starts a sign-in: the address for the operator's browser, and when it is done. */
  signIn(endpoint: ServiceEndpoint): Promise<{ url: string; done: Promise<{ ok: boolean; error: string | null }> }>;
  /** Calls a tool. For an app, the arguments name the linked account as `link_id`. Throws when the service can't be reached. */
  call(endpoint: ServiceEndpoint, tool: string, args: Record<string, unknown>): Promise<ServiceCallResult>;
  /**
   * Finishes a sign-in when the service's page sends the browser back to AiHub's own address, for
   * connectors that run sign-ins themselves rather than through Codex.
   */
  finishSignIn?(query: Record<string, string | undefined>): Promise<SignInReturn>;
  /** Drops what is kept for a service, such as its sign-in, once the operator removes it. */
  forget?(endpoint: ServiceEndpoint): Promise<void>;
  /** Stops what the connectors started, such as programs on this PC. */
  close?(): Promise<void>;
}

/** How a sign-in came back to AiHub. */
export interface SignInReturn {
  ok: boolean;
  error: string | null;
  /** The service it was for, when AiHub started it. */
  endpoint: ServiceEndpoint | null;
}

export interface AgentRuntime {
  /** Services, when the runtime can reach them. */
  readonly connectors?: ConnectorRuntime;
  /** Starts a context and returns its ID. Ephemeral contexts cannot be resumed. */
  startContext(options: ContextOptions & { ephemeral?: boolean }): Promise<string>;
  /** Resumes a saved context. Throws ContextUnavailableError when it cannot. */
  resumeContext(contextId: string, options: ContextOptions): Promise<void>;
  runTurn(contextId: string, options: RunTurnOptions): Promise<TurnResult>;
  /** The models runs can use. Each names its provider when the runtime runs several. */
  models(): Promise<ModelOption[]>;
  /** Who is signed in. A runtime with several providers answers for the one named, or its first. */
  account(provider?: string): Promise<RuntimeAccount>;
  /** The plan's usage. A runtime with several providers answers for the one named, or its first. */
  usageLimits(provider?: string): Promise<UsageLimits | null>;
  /** The providers a runtime with several runs, in the order AiHub lists them. */
  readonly providers?: string[];
  /** Starts signing in to the provider's account. A runtime with several providers signs in to the one named. */
  signIn?(provider?: string): Promise<AccountSignIn>;
  /** Signs out of the provider's account. Its runs stop until someone signs in again. */
  signOut?(provider?: string): Promise<void>;
  close(): Promise<void>;
}

export class ContextUnavailableError extends Error {
  constructor(contextId: string, cause: unknown) {
    super(`Context ${contextId} cannot be resumed: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}
