import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import {
  query as sdkQuery,
  type AccountInfo,
  type EffortLevel,
  type HookCallbackMatcher,
  type ModelInfo,
  type NonNullableUsage,
  type Options,
  type SDKAssistantMessageError,
  type SDKMessage,
  type SDKRateLimitInfo,
  type SDKResultMessage,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { CHECKED_TOOLS, outsideCopy, projectTools } from "./project-files.ts";
import {
  ContextUnavailableError,
  type AccountSignIn,
  type AgentRuntime,
  type ContextOptions,
  type ModelOption,
  type RunTurnOptions,
  type RuntimeAccount,
  type ToolSpec,
  type TurnBlocker,
  type TurnEvent,
  type TurnResult,
  type TurnUsage,
  type UsageLimits,
} from "./types.ts";

// AgentRuntime backed by the Claude Agent SDK, which runs the unmodified Claude Code program that
// ships with it, signed in with the operator's own Claude plan (DESIGN.md › Architecture). Each turn
// is one query: a new Claude Code process that runs the turn and exits. A context is a saved Claude
// Code session, resumed by its ID for the next turn.
//
// Runs are locked down like Codex's data and conversation runs (DESIGN.md › Authority and data
// boundaries): no built-in tools at all, so no shell, files, or web; no settings, CLAUDE.md, skills,
// plugins, or MCP servers from disk or the account; only the gateway's tools, which the model reaches
// through an MCP server inside this process; anything else is denied without asking; and an empty
// folder to work in.

/** The provider name AiHub shows for these models. */
export const CLAUDE = "Claude";
/** The in-process server that carries the gateway's tools. The model sees each as mcp__aihub__<name>. */
const SERVER = "aihub";
const EFFORTS: readonly EffortLevel[] = ["low", "medium", "high", "xhigh", "max"];
const EFFORT_DESCRIPTIONS: Record<EffortLevel, string> = {
  low: "Fastest, with the least thinking",
  medium: "Balances speed and thinking",
  high: "Thinks more, for complex work",
  xhigh: "Thinks longer, for long and hard tasks",
  max: "Thinks as long as it needs, using the most of the plan",
};
/** The models that think at medium unless told otherwise. Every other current model thinks at high. */
const MEDIUM_BY_DEFAULT = new Set(["claude-opus-5-5", "claude-haiku-5-5"]);
/** How long one read of the model list and account is reused, so asking for both starts one process. */
const PROBE_TTL_MS = 60_000;
export const CLAUDE_SIGN_IN = "Sign in to Claude from Models in Settings.";
/** How long the operator has to finish a sign-in in the browser. */
const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
/** How long Claude Code may take to show its sign-in page, or to sign out. */
const CLI_TIMEOUT_MS = 30_000;

/** A program to run, with the arguments that come before AiHub's own. */
export interface CliCommand {
  command: string;
  args: string[];
}

/** The Claude Code program that ships with the Agent SDK, for signing in and out. */
export function pinnedClaudeCommand(root: string): CliCommand {
  const platform = `${process.platform}-${process.arch}`;
  return { command: join(root, "node_modules", "@anthropic-ai", `claude-agent-sdk-${platform}`, process.platform === "win32" ? "claude.exe" : "claude"), args: [] };
}

export type QueryFunction = typeof sdkQuery;

export interface ClaudeRuntimeOptions {
  /** AiHub's own CLAUDE_CONFIG_DIR (.claude-home/), which holds the sign-in and saved sessions. */
  claudeHome: string;
  /**
   * The empty folder runs work in. Claude Code saves sessions by folder, so it must stay the same
   * across restarts for a session to resume. It sits outside any git repository.
   */
  runDir?: string;
  /** Extra environment variables for Claude Code. */
  env?: NodeJS.ProcessEnv;
  /** Starts a query. Tests pass a fake. */
  query?: QueryFunction;
  /** Claude Code's command line, for signing in and out. */
  cli?: CliCommand;
}

interface Session {
  options: ContextOptions;
  ephemeral: boolean;
  /** Claude Code has saved it, so the next turn resumes it instead of starting it. */
  saved: boolean;
}

interface TurnState {
  result: SDKResultMessage | null;
  error: SDKAssistantMessageError | null;
  /** A retry got no answer at all: the request never reached the service. */
  unanswered: boolean;
  model: string | null;
  /** Claude Code said something back, so it got as far as the session. */
  answered: boolean;
}

export class ClaudeRuntime implements AgentRuntime {
  private readonly sessions = new Map<string, Session>();
  private readonly running = new Set<string>();
  private readonly query: QueryFunction;
  private readonly runDir: string;
  private probed: { at: number; result: Promise<{ models: ModelInfo[]; account: AccountInfo }> } | null = null;
  /** The plan's usage as the last turn heard it. Claude Code reports it only while a turn runs. */
  private rateLimit: SDKRateLimitInfo | null = null;
  private closed = false;

  constructor(private readonly options: ClaudeRuntimeOptions) {
    this.query = options.query ?? sdkQuery;
    this.runDir = options.runDir ?? join(tmpdir(), "aihub-claude-run");
  }

  async startContext(options: ContextOptions & { ephemeral?: boolean }): Promise<string> {
    checkSupported(options);
    const id = randomUUID();
    this.sessions.set(id, { options, ephemeral: options.ephemeral ?? false, saved: false });
    return id;
  }

  /** Takes up a saved session. Whether Claude Code still has it shows on the next turn. */
  async resumeContext(contextId: string, options: ContextOptions): Promise<void> {
    checkSupported(options);
    const known = this.sessions.get(contextId);
    if (known?.ephemeral) throw new ContextUnavailableError(contextId, "an ephemeral session can't be resumed");
    this.sessions.set(contextId, { options, ephemeral: false, saved: true });
  }

  async runTurn(contextId: string, turnOptions: RunTurnOptions): Promise<TurnResult> {
    if (this.closed) throw new Error("The Claude runtime is closed");
    const session = this.sessions.get(contextId);
    if (!session) throw new ContextUnavailableError(contextId, "it was not started or resumed by this runtime");
    if (session.saved && session.ephemeral) throw new ContextUnavailableError(contextId, "an ephemeral session runs one turn");
    if (this.running.has(contextId)) throw new Error(`Session ${contextId} already has a turn running`);
    this.running.add(contextId);

    const abort = new AbortController();
    const timer = turnOptions.timeoutMs ? setTimeout(() => abort.abort(), turnOptions.timeoutMs) : null;
    const server = session.options.profile === "trusted_developer" ? null : gatewayServer(session.options.tools, turnOptions);
    const effort = turnOptions.model && EFFORTS.includes(turnOptions.model.effort as EffortLevel) ? (turnOptions.model.effort as EffortLevel) : undefined;
    const resuming = session.saved;
    const options: Options = {
      ...this.lockedDown(),
      abortController: abort,
      systemPrompt: session.options.instructions,
      ...(server && { mcpServers: { [SERVER]: { type: "sdk", name: SERVER, instance: server, ...(turnOptions.timeoutMs && { timeout: turnOptions.timeoutMs }) } } }),
      ...builtIns(session.options, turnOptions),
      includePartialMessages: true,
      persistSession: !session.ephemeral,
      ...(resuming ? { resume: contextId } : { sessionId: contextId }),
      ...(turnOptions.model && { model: turnOptions.model.model }),
      ...(effort && { effort }),
    };

    const turn: TurnState = { result: null, error: null, unanswered: false, model: null, answered: false };
    let failure: unknown = null;
    try {
      async function* multimodal(): AsyncGenerator<SDKUserMessage> {
        yield { type: "user", parent_tool_use_id: null, message: { role: "user", content: [
          { type: "text", text: turnOptions.input },
          ...turnOptions.media!.map(file => file.mime === "application/pdf"
            ? { type: "document" as const, source: { type: "base64" as const, media_type: file.mime, data: file.data } }
            : { type: "image" as const, source: { type: "base64" as const, media_type: file.mime, data: file.data } }),
        ] } };
      }
      for await (const message of this.query({ prompt: turnOptions.media?.length ? multimodal() : turnOptions.input, options })) this.observe(message, turn, turnOptions);
    } catch (error) {
      // After an error result the SDK throws it again; the result already says what happened.
      if (!turn.result) failure = error;
    } finally {
      if (timer) clearTimeout(timer);
      this.running.delete(contextId);
      await server?.close().catch(() => {});
    }
    if (turn.answered) session.saved = true;

    const model = turnOptions.model ? { model: turnOptions.model.model, effort: effort ?? null } : turn.model ? { model: turn.model, effort: null } : null;
    const usage = turn.result ? usageOf(turn.result.usage) : null;
    if (abort.signal.aborted) return { status: "interrupted", text: "", error: "The turn ran out of time.", usage, model };
    if (!turn.result) {
      return { status: "failed", text: "", error: `Claude Code didn't finish the turn: ${errorText(failure)}`, usage: null, model, blocker: blockerOf(turn, this.rateLimit) };
    }
    const result = turn.result;
    if (result.subtype === "success" && !result.is_error) return { status: "completed", text: result.result, error: null, usage, model };
    const error = result.subtype === "success" ? result.result : result.errors.join("; ") || result.subtype;
    if (resuming && /no conversation found/i.test(error)) throw new ContextUnavailableError(contextId, error);
    return { status: "failed", text: "", error, usage, model, blocker: blockerOf(turn, this.rateLimit) };
  }

  async models(): Promise<ModelOption[]> {
    const { models } = await this.probe();
    // "default" is another name for one of the models listed after it: the plan's own default.
    const planDefault = models.find((info) => info.value === "default")?.resolvedModel ?? null;
    const options = new Map<string, ModelOption>();
    for (const info of models) {
      if (info.value === "default") continue;
      const option = modelOption(info);
      if (!options.has(option.id)) options.set(option.id, { ...option, isDefault: option.id === planDefault });
    }
    return [...options.values()];
  }

  async account(): Promise<RuntimeAccount> {
    const { account } = await this.probe();
    const signIn = CLAUDE_SIGN_IN;
    if (account.apiProvider && account.apiProvider !== "firstParty") return { signedIn: true, detail: `Through ${account.apiProvider}`, signIn };
    if (account.apiKeySource && account.apiKeySource !== "none") return { signedIn: true, detail: `An API key from ${account.apiKeySource}, billed per token`, signIn };
    if (!account.email && (!account.tokenSource || account.tokenSource === "none")) {
      this.probed = null;
      return { signedIn: false, detail: `Not signed in. ${signIn}`, signIn };
    }
    const plan = account.subscriptionType ? `, ${account.subscriptionType} plan` : "";
    return { signedIn: true, detail: `${account.email ?? "unknown email"}${plan}`, signIn };
  }

  /**
   * The plan's usage, from what the last turn heard: Claude Code reports it only while a turn runs,
   * so before the first turn it is unknown.
   */
  async usageLimits(): Promise<UsageLimits | null> {
    return usageFrom(this.rateLimit);
  }

  /**
   * Signs in with the operator's Claude plan: Claude Code shows the sign-in page's address, and the
   * page either finishes the sign-in on this PC or shows a code for the operator to paste back.
   */
  async signIn(): Promise<AccountSignIn> {
    const child = this.cli(["auth", "login", "--claudeai"]);
    let finish!: (outcome: { ok: boolean; error: string | null }) => void;
    const done = new Promise<{ ok: boolean; error: string | null }>((resolve) => (finish = resolve));
    let cancelled = false;
    let timedOut = false;
    const deadline = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, SIGN_IN_TIMEOUT_MS);
    deadline.unref?.();
    const url = new Promise<string>((resolve, reject) => {
      const shown = setTimeout(() => {
        reject(new Error(`Claude Code didn't show a sign-in page.${child.tail()}`));
        child.kill();
      }, CLI_TIMEOUT_MS);
      // The address after "visit:" works from any browser and ends with a code to paste back. Another
      // address printed first is taken only if no such line follows it.
      let fallback: ReturnType<typeof setTimeout> | null = null;
      child.onLine((line) => {
        const found = /https:\/\/[^\s"'<>]+/.exec(line)?.[0];
        if (!found) return;
        if (/visit:/i.test(line)) {
          clearTimeout(shown);
          if (fallback) clearTimeout(fallback);
          resolve(found);
        } else {
          fallback ??= setTimeout(() => {
            clearTimeout(shown);
            resolve(found);
          }, 1_000);
        }
      });
      void child.exited.then(({ code, error }) => {
        clearTimeout(shown);
        clearTimeout(deadline);
        this.probed = null;
        reject(new Error(error ?? `Claude Code stopped before showing a sign-in page.${child.tail()}`));
        if (cancelled) finish({ ok: false, error: "The sign-in was cancelled." });
        else if (timedOut) finish({ ok: false, error: "The sign-in wasn't finished in time." });
        else if (code === 0) finish({ ok: true, error: null });
        else finish({ ok: false, error: error ?? `Claude Code couldn't sign in.${child.tail()}` });
      });
    });
    return {
      url: await url,
      takesCode: true,
      done,
      submitCode: (code) => child.write(`${code.trim()}\n`),
      cancel: () => {
        cancelled = true;
        child.kill();
      },
    };
  }

  /** Signs out of the Claude plan. Turns stop until someone signs in again. */
  async signOut(): Promise<void> {
    const child = this.cli(["auth", "logout"]);
    const timer = setTimeout(() => child.kill(), CLI_TIMEOUT_MS);
    const { code, error } = await child.exited;
    clearTimeout(timer);
    this.probed = null;
    if (code !== 0) throw new Error(error ?? `Claude Code couldn't sign out.${child.tail()}`);
  }

  async close(): Promise<void> {
    this.closed = true;
    this.sessions.clear();
  }

  /** Runs Claude Code's command line with AiHub's own CLAUDE_CONFIG_DIR, reading what it prints line by line. */
  private cli(args: string[]) {
    const cli = this.options.cli;
    if (!cli) throw new Error("AiHub can't run Claude Code's command line here. Sign in with `npm run claude -- auth login`.");
    mkdirSync(this.options.claudeHome, { recursive: true });
    const child = spawn(cli.command, [...cli.args, ...args], {
      env: { ...process.env, ...this.options.env, CLAUDE_CONFIG_DIR: this.options.claudeHome },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const lines: string[] = [];
    const listeners: Array<(line: string) => void> = [];
    let partial = "";
    const see = (raw: string) => {
      const line = raw.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").trim();
      if (!line) return;
      lines.push(line);
      if (lines.length > 20) lines.shift();
      for (const listener of listeners) listener(line);
    };
    const take = (chunk: Buffer) => {
      partial += chunk.toString("utf8");
      const parts = partial.split(/\r?\n/);
      partial = parts.pop() ?? "";
      for (const part of parts) see(part);
      // Claude Code asks for the code without ending the line, so a waiting prompt counts as a line.
      if (/> $/.test(partial)) {
        see(partial);
        partial = "";
      }
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.stdin.on("error", () => undefined);
    const exited = new Promise<{ code: number | null; error: string | null }>((resolve) => {
      child.on("error", (error) => resolve({ code: null, error: `Claude Code didn't start: ${error.message}` }));
      child.on("close", (code) => {
        if (partial) see(partial);
        resolve({ code, error: null });
      });
    });
    return {
      exited,
      onLine: (listener: (line: string) => void) => void listeners.push(listener),
      write: (text: string) => void child.stdin.write(text),
      kill: () => void child.kill(),
      tail: () => (lines.length ? ` It said: ${lines.slice(-3).join(" ")}` : ""),
    };
  }

  private lockedDown(): Options {
    mkdirSync(this.runDir, { recursive: true });
    mkdirSync(this.options.claudeHome, { recursive: true });
    return {
      cwd: this.runDir,
      env: { ...process.env, ...this.options.env, CLAUDE_CONFIG_DIR: this.options.claudeHome },
      tools: [],
      settingSources: [],
      strictMcpConfig: true,
      permissionMode: "dontAsk",
    };
  }

  /** The model list and account, read from a Claude Code process that runs no turn. */
  private probe(): Promise<{ models: ModelInfo[]; account: AccountInfo }> {
    if (this.closed) return Promise.reject(new Error("The Claude runtime is closed"));
    if (this.probed && Date.now() - this.probed.at < PROBE_TTL_MS) return this.probed.result;
    const result = (async () => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      // A prompt that never comes, so the process starts, answers, and runs no turn.
      async function* noPrompt(): AsyncGenerator<SDKUserMessage> {
        await held;
      }
      const probe = this.query({ prompt: noPrompt(), options: this.lockedDown() });
      try {
        const init = await probe.initializationResult();
        return { models: init.models, account: init.account };
      } finally {
        release();
        probe.close();
      }
    })();
    this.probed = { at: Date.now(), result };
    result.catch(() => {
      if (this.probed?.result === result) this.probed = null;
    });
    return result;
  }

  private observe(message: SDKMessage, turn: TurnState, options: RunTurnOptions) {
    switch (message.type) {
      case "system":
        if (message.subtype === "init") turn.model = message.model;
        // A retry without a status means no answer came back at all.
        if (message.subtype === "api_retry" && message.error_status === null) turn.unanswered = true;
        if (message.subtype === "permission_denied") options.onEvent?.({ type: "blocked", what: `use ${message.tool_name}` });
        return;
      case "stream_event":
        if (message.parent_tool_use_id === null && message.event.type === "content_block_delta" && message.event.delta.type === "text_delta") {
          options.onEvent?.({ type: "delta", text: message.event.delta.text });
        }
        return;
      case "user":
        for (const url of searchResultsOf(message.tool_use_result)) options.onEvent?.({ type: "web", query: null, url });
        return;
      case "assistant":
        turn.answered = true;
        if (message.error) turn.error = message.error;
        return;
      case "rate_limit_event":
        this.rateLimit = message.rate_limit_info;
        return;
      case "result":
        turn.answered = true;
        turn.result = message;
        return;
    }
  }
}

/** Live search opens pages, which Claude runs don't. A workspace run needs its copy and its grant. */
function checkSupported(options: ContextOptions) {
  if (options.profile === "workspace" && (!options.cwd || !options.projectAccess)) throw new Error("A workspace run needs a project copy to work in");
  if (options.web?.mode === "live") throw new Error("Live web search runs on Codex models for now. Move this staff member to a Codex model to keep it.");
}

const WEB_SEARCH = "WebSearch";

/**
 * Claude Code's own tools a run gets, besides the gateway's: web search for staff who hold it, and
 * for a project task the file tools its grant allows, working in its copy (DESIGN.md › Projects).
 */
function builtIns(context: ContextOptions, options: RunTurnOptions): Pick<Options, "allowedTools" | "tools" | "hooks" | "cwd" | "permissionMode" | "allowDangerouslySkipPermissions"> {
  if (context.profile === "trusted_developer") {
    return {
      cwd: context.cwd ?? homedir(),
      tools: projectTools("run"),
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
    };
  }
  const gateway = context.tools.map((tool) => `mcp__${SERVER}__${tool.name}`);
  const web = context.web ? webSearch(context.web, options) : null;
  const project = context.profile === "workspace" && context.cwd && context.projectAccess ? { cwd: context.cwd, tools: projectTools(context.projectAccess) } : null;
  const tools = [...(project?.tools ?? []), ...(web?.tools ?? [])];
  const hooks = [...(project ? [heldTo(project.cwd, options)] : []), ...(web?.hooks ?? [])];
  return {
    allowedTools: [...gateway, ...tools],
    ...(tools.length && { tools }),
    ...(hooks.length && { hooks: { PreToolUse: hooks } }),
    ...(project && { cwd: project.cwd }),
  };
}

/**
 * Holds the file tools to the project copy: it sees every call, and denies and records one that
 * reaches outside the copy. Other tools pass to their own checks.
 */
function heldTo(root: string, options: RunTurnOptions): HookCallbackMatcher {
  return {
    onFailure: "block",
    hooks: [
      async (input) => {
        if (input.hook_event_name !== "PreToolUse" || !CHECKED_TOOLS.includes(input.tool_name)) return {};
        const outside = outsideCopy(root, input.tool_name, input.tool_input);
        if (!outside) return {};
        options.onEvent?.({ type: "blocked", what: `use ${input.tool_name} outside the project: ${outside}` });
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `${outside} You work only in your copy of the project.` } };
      },
    ],
  };
}

/**
 * Claude Code's own web search, for a staff member who holds the grant (DESIGN.md › Authority and
 * data boundaries). It returns titles and addresses from Anthropic's search service and opens no page,
 * so no site sees the query; WebFetch, which would open pages, stays off. A hook holds every search to
 * the operator's sites and records it. If the hook fails, the search doesn't run.
 */
function webSearch(web: NonNullable<ContextOptions["web"]>, options: RunTurnOptions): { tools: string[]; hooks: HookCallbackMatcher[] } {
  const hold: HookCallbackMatcher = {
    matcher: WEB_SEARCH,
    onFailure: "block",
    hooks: [
      async (input) => {
        if (input.hook_event_name !== "PreToolUse") return {};
        const asked = typeof input.tool_input === "object" && input.tool_input !== null ? (input.tool_input as Record<string, unknown>) : {};
        const query = typeof asked.query === "string" ? asked.query : "";
        if (!query.trim()) {
          return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "A search needs words to look for." } };
        }
        // Only the query passes, with the operator's sites when there are any; the model's own lists don't.
        const updatedInput: Record<string, unknown> = { query, ...(web.sites.length && { allowed_domains: web.sites }) };
        options.onEvent?.({ type: "web", query, url: null } satisfies TurnEvent);
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput } };
      },
    ],
  };
  return { tools: [WEB_SEARCH], hooks: [hold] };
}

/** The addresses a WebSearch result lists, from the tool's structured output. */
export function searchResultsOf(output: unknown): string[] {
  if (typeof output !== "object" || output === null || !Array.isArray((output as { results?: unknown }).results)) return [];
  const urls: string[] = [];
  for (const result of (output as { results: unknown[] }).results) {
    const content = typeof result === "object" && result !== null ? (result as { content?: unknown }).content : null;
    if (!Array.isArray(content)) continue;
    for (const item of content) {
      const url = typeof item === "object" && item !== null ? (item as { url?: unknown }).url : null;
      if (typeof url === "string" && /^https?:\/\//i.test(url)) urls.push(url);
    }
  }
  return urls;
}

/**
 * The gateway's tools as an MCP server inside this process, for one turn. Its schemas go to the model
 * as the gateway wrote them, and every call goes back through the gateway, which checks it.
 */
function gatewayServer(tools: ToolSpec[], options: RunTurnOptions): McpServer {
  const server = new McpServer({ name: SERVER, version: "1.0.0" }, { capabilities: { tools: {} } });
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  server.server.setRequestHandler(ListToolsRequestSchema, async () => ({
    // Always in the prompt, never behind tool search: these are the run's whole job.
    tools: tools.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema as never, _meta: { "anthropic/alwaysLoad": true } })),
  }));
  server.server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    if (!byName.has(name)) return { content: [{ type: "text", text: `There is no tool ${name}.` }], isError: true };
    options.onEvent?.({ type: "tool_call", name, arguments: args ?? {} });
    const outcome = await options.onToolCall({ name, arguments: args ?? {} });
    return { content: [{ type: "text", text: outcome.text }], isError: !outcome.ok };
  });
  return server;
}

function modelOption(info: ModelInfo): ModelOption {
  const id = info.resolvedModel ?? info.value;
  // Such as "Opus 5.5 · Best for everyday, complex tasks · $4/$20 per Mtok". The plan covers turns, so the price is left out.
  const [first, ...rest] = info.description.split(" · ");
  const named = first && first.startsWith(info.displayName);
  const efforts = (info.supportedEffortLevels ?? []).filter((level) => EFFORTS.includes(level));
  const preferred: EffortLevel = MEDIUM_BY_DEFAULT.has(id) ? "medium" : "high";
  return {
    id,
    name: `Claude ${named ? first : info.displayName}`,
    description: (named ? rest : [info.description]).filter((part) => !/per mtok/i.test(part)).join(" · "),
    efforts: efforts.map((effort) => ({ effort, description: EFFORT_DESCRIPTIONS[effort] })),
    defaultEffort: efforts.includes(preferred) ? preferred : (efforts[0] ?? ""),
    isDefault: false,
    provider: CLAUDE,
    images: true, pdf: true,
  };
}

/** Sorts a failed turn's cause into what waiting may fix, or null when it won't. */
export function blockerOf(turn: Pick<TurnState, "error" | "unanswered">, limit: SDKRateLimitInfo | null): TurnBlocker | null {
  switch (turn.error) {
    case "authentication_failed":
    case "oauth_org_not_allowed":
      return "signed_out";
    case "billing_error":
      return "usage";
    case "rate_limit":
      // The plan's own limit says rejected; otherwise the service is only asking to slow down.
      return limit?.status === "rejected" ? "usage" : "busy";
    case "overloaded":
    case "server_error":
      return "busy";
  }
  if (limit?.status === "rejected") return "usage";
  return turn.unanswered ? "offline" : null;
}

/** Claude counts cached input apart from the rest; AiHub's input count includes it, as Codex's does. */
function usageOf(usage: NonNullableUsage): TurnUsage {
  const cached = usage.cache_read_input_tokens ?? 0;
  return {
    inputTokens: usage.input_tokens + cached + (usage.cache_creation_input_tokens ?? 0),
    cachedInputTokens: cached,
    outputTokens: usage.output_tokens,
  };
}

/** The plan's usage from Claude Code's last report, or null before any. */
export function usageFrom(limit: SDKRateLimitInfo | null): UsageLimits | null {
  if (!limit) return null;
  // The report doesn't say its scale: a share up to 1 is read as a fraction, anything above as a percent.
  const utilization = limit.utilization ?? null;
  const usedPercent = utilization === null ? (limit.status === "rejected" ? 100 : 0) : Math.round(utilization <= 1 ? utilization * 100 : utilization);
  // Seconds since the epoch, or milliseconds if it is that large.
  const resetsAt = limit.resetsAt ? new Date(limit.resetsAt < 1e12 ? limit.resetsAt * 1000 : limit.resetsAt) : null;
  return { usedPercent, resetsAt, exhausted: limit.status === "rejected" };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
