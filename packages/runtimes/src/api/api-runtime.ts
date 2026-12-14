import { checkView } from "@aihub/views";
import { randomUUID } from "node:crypto";
import {
  ContextUnavailableError,
  type AccountSignIn,
  type AgentRuntime,
  type ContextOptions,
  type ModelOption,
  type RunTurnOptions,
  type RuntimeAccount,
  type TurnBlocker,
  type TurnResult,
  type TurnUsage,
  type UsageLimits,
} from "../types.ts";
import { ContextFiles, type SavedContext } from "./contexts.ts";
import { causeOf } from "./http.ts";
import { effortDescription, isChatModel, providerInfo, qualify, unqualify, type CatalogModel, type ProviderInfo } from "./providers.ts";
import type { ProviderSettings } from "./settings.ts";
import { ApiCallError, type ApiProviderId, type ConversationItem, type Endpoint, type ModelRequest, type ModelResponse, type ProviderAdapter, type StreamSink, type ToolResultItem } from "./types.ts";

// Kontor's own agent loop, on a model provider's API (docs/v2/03-technical-plan.md › Runtimes). One
// instance runs one provider; the mixed runtime puts them beside Codex and Claude Code. A turn sends
// the context to the model, streams its answer, runs the tool calls it asks for through the gateway,
// and goes on until the model stops. It offers only the gateway's tools: no files, no shell, so it
// takes no project work.
//
// The stable part of every request comes first and never changes within a context: instructions,
// then tool definitions. The conversation follows. When it nears the model's window, the oldest turns
// are replaced by a short summary, between turns, so the stable prefix keeps caching.

export interface RetryPolicy {
  /** Tries after the first. */
  retries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  /** A Retry-After longer than this isn't waited for: the turn fails as busy. */
  maxRetryAfterMs: number;
}

export interface ApiRuntimeOptions {
  provider: ApiProviderId;
  settings: ProviderSettings;
  /** Where contexts are saved. Null keeps them in memory, so they don't outlive the process. */
  contextsDir: string | null;
  /** The vendor's wire format. Tests pass their own. */
  adapter?: ProviderAdapter;
  retry?: Partial<RetryPolicy>;
  /** A call that sends nothing for this long is dropped and tried again. */
  idleTimeoutMs?: number;
  /** Model calls one turn may make. */
  maxCalls?: number;
  /** The catalog in place of the provider's own, for tests. */
  catalog?: CatalogModel[];
  /** Hears about tool calls whose arguments didn't parse, for the eval script. */
  onMalformedToolCall?: (name: string, raw: string) => void;
}

const DEFAULT_RETRY: RetryPolicy = { retries: 4, baseDelayMs: 1_000, maxDelayMs: 30_000, maxRetryAfterMs: 60_000 };
/** The longest tool result passed to the model; a longer one is cut, and says so. */
const MAX_TOOL_RESULT_CHARS = 100_000;
/** Ephemeral contexts kept in memory at most. Each runs one background task. */
const MAX_EPHEMERAL = 200;
/** Trimming starts when the context would fill this share of the window, and cuts it to the second. */
const TRIM_AT = 0.7;
const TRIM_TO = 0.45;
const SUMMARY_CHARS = 6_000;
/** A rough measure: a token is about this many characters of English or JSON. */
const CHARS_PER_TOKEN = 3.5;
const LOCAL_CHECK_MS = 3_000;

interface Context extends SavedContext {
  ephemeral: boolean;
}

class Stopped extends Error {
  constructor(readonly why: "timeout" | "signal") {
    super(why === "timeout" ? "The turn ran out of time." : "The turn was stopped.");
  }
}

const ZERO: TurnUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };

function add(a: TurnUsage, b: TurnUsage): TurnUsage {
  return { inputTokens: a.inputTokens + b.inputTokens, cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens, outputTokens: a.outputTokens + b.outputTokens };
}

export class ApiRuntime implements AgentRuntime {
  readonly info: ProviderInfo;
  private readonly adapter: ProviderAdapter;
  private readonly files: ContextFiles | null;
  private readonly contexts = new Map<string, Context>();
  private readonly running = new Set<string>();
  private readonly retry: RetryPolicy;
  private localModels: string[] | null = null;
  private closed = false;

  constructor(private readonly options: ApiRuntimeOptions) {
    const info = providerInfo(options.provider);
    if (!info) throw new Error(`AiHub doesn't know the provider ${options.provider}`);
    this.info = options.catalog ? { ...info, models: options.catalog } : info;
    this.adapter = options.adapter ?? info.adapter();
    this.files = options.contextsDir ? new ContextFiles(options.contextsDir) : null;
    this.retry = { ...DEFAULT_RETRY, ...options.retry };
    if (this.files) setImmediate(() => this.files?.prune());
  }

  /** The name AiHub shows, such as "Anthropic". */
  get name(): string {
    return this.info.name;
  }

  async startContext(options: ContextOptions & { ephemeral?: boolean }): Promise<string> {
    this.checkSupported(options);
    const id = randomUUID();
    const now = new Date().toISOString();
    const context: Context = {
      version: 1,
      id,
      provider: this.info.id,
      model: options.model ? this.vendorModel(options.model.model) : null,
      profile: options.profile,
      instructions: options.instructions,
      tools: options.tools,
      web: options.web ?? null,
      items: [],
      measured: null,
      createdAt: now,
      updatedAt: now,
      ephemeral: options.ephemeral ?? false,
    };
    this.contexts.set(id, context);
    if (context.ephemeral) this.forgetOldEphemeral();
    return id;
  }

  /** Takes up a saved context, from memory or its file. Its instructions and tools become the ones given. */
  async resumeContext(contextId: string, options: ContextOptions): Promise<void> {
    this.checkSupported(options);
    let context = this.contexts.get(contextId);
    if (context?.ephemeral) throw new ContextUnavailableError(contextId, "an ephemeral context can't be resumed");
    if (!context) {
      const saved = await this.files?.load(contextId);
      if (!saved) throw new ContextUnavailableError(contextId, "it isn't saved");
      if (saved.provider !== this.info.id) throw new ContextUnavailableError(contextId, `it ran on ${saved.provider}`);
      context = { ...saved, ephemeral: false };
      this.contexts.set(contextId, context);
    }
    context.profile = options.profile;
    context.instructions = options.instructions;
    context.tools = options.tools;
    context.web = options.web ?? null;
    if (options.model) context.model = this.vendorModel(options.model.model);
  }

  async runTurn(contextId: string, turn: RunTurnOptions): Promise<TurnResult> {
    if (this.closed) throw new Error(`The ${this.name} runtime is closed`);
    const context = this.contexts.get(contextId);
    if (!context) throw new ContextUnavailableError(contextId, "it was not started or resumed by this runtime");
    if (this.running.has(contextId)) throw new Error(`Context ${contextId} already has a turn running`);
    const vendorModel = turn.model ? this.vendorModel(turn.model.model) : (context.model ?? this.defaultModel()?.id ?? null);
    if (!vendorModel) return this.failed(null, null, `${this.name} has no model to run. ${this.setupHint()}`, "signed_out");
    const catalog = this.catalogModel(vendorModel);
    const effort = turn.model?.effort && catalog?.efforts.includes(turn.model.effort) ? turn.model.effort : null;
    const model = { model: qualify(this.info.id, vendorModel), effort };

    const endpoint = await this.endpoint();
    if (!endpoint) return this.failed(model, null, `${this.name} isn't set up. ${this.setupHint()}`, "signed_out");

    this.running.add(contextId);
    context.model = vendorModel;
    const stop = new AbortController();
    const onSignal = () => stop.abort(new Stopped("signal"));
    if (turn.signal?.aborted) onSignal();
    turn.signal?.addEventListener("abort", onSignal, { once: true });
    const timer = turn.timeoutMs ? setTimeout(() => stop.abort(new Stopped("timeout")), turn.timeoutMs) : null;

    this.trim(context, catalog?.contextWindow ?? this.info.fallbackContextWindow, turn.input);
    const started = context.items.length;
    // Only the active turn carries binary data. Never copy it into the saved conversation.
    const message = { role: "user" as const, text: turn.input, ...(turn.media?.length && { media: turn.media }) };
    context.items.push(message);
    let usage: TurnUsage = ZERO;
    let live: TurnUsage = ZERO;
    let streamed = 0;
    const report = () => turn.onEvent?.({ type: "usage", usage: add(usage, live), model: model.model });
    const sink: StreamSink = {
      text: (delta) => {
        turn.onEvent?.({ type: "delta", text: delta });
        // Output is counted from the text until the provider says, so a cap can stop a long answer.
        const before = Math.floor(streamed / 400);
        streamed += delta.length;
        if (live.outputTokens < streamed / 4 && Math.floor(streamed / 400) > before) {
          live = { ...live, outputTokens: Math.ceil(streamed / 4) };
          report();
        }
      },
      usage: (reported) => {
        live = { ...reported, outputTokens: Math.max(reported.outputTokens, Math.ceil(streamed / 4)) };
        report();
      },
      web: (query, url) => turn.onEvent?.({ type: "web", query, url }),
    };

    let text = "";
    try {
      for (let calls = 0; ; calls++) {
        if (calls >= (this.options.maxCalls ?? 30)) {
          return this.failed(model, usage, `The turn made ${calls} model calls without finishing, so AiHub stopped it.`, null);
        }
        const request: ModelRequest = {
          model: vendorModel,
          effort,
          instructions: context.instructions,
          tools: context.tools,
          web: context.web,
          items: context.items,
          maxOutputTokens: this.info.maxOutputTokens,
        };
        live = ZERO;
        streamed = 0;
        const response = await this.call(endpoint, request, sink, stop.signal, (spent) => (usage = add(usage, spent)));
        usage = add(usage, response.usage);
        live = ZERO;
        context.measured = { inputTokens: response.usage.inputTokens, items: context.items.length };
        report();
        const toolCalls = response.toolCalls;
        context.items.push({ role: "assistant", text: response.text, toolCalls, ...(response.native !== undefined && { native: response.native }) });
        if (response.text) text = response.text;

        if (response.stop === "pause") continue;
        if (response.stop === "refusal") {
          return this.failed(model, usage, `The model declined to answer${response.refusal ? ` (${response.refusal})` : ""}.`, null);
        }
        if (response.stop === "max_tokens" && toolCalls.length) {
          // A tool call cut off mid-way may still parse, so none of this message's calls run.
          context.items.push({ role: "tool", results: toolCalls.map((call) => ({ id: call.id, name: call.name, ok: false, text: "Not run: your message was cut off at the output limit. Try again with a shorter call." })) });
          return this.failed(model, usage, "The model ran out of output tokens in the middle of a tool call.", null);
        }
        if (!toolCalls.length) return { status: "completed", text: response.text || text, error: null, usage, model };
        context.items.push({ role: "tool", results: await this.runTools(response, context.tools.map((tool) => tool.name), turn, stop.signal) });
      }
    } catch (error) {
      if (stop.signal.aborted) {
        const why = stop.signal.reason instanceof Stopped ? stop.signal.reason : new Stopped("signal");
        return { status: "interrupted", text: "", error: why.message, usage, model };
      }
      const failure = error instanceof ApiCallError ? error : new ApiCallError(causeOf(error), null);
      return this.failed(model, usage, `${this.name} couldn't answer: ${failure.message}`, blockerOf(failure, this.info.kind));
    } finally {
      if (timer) clearTimeout(timer);
      turn.signal?.removeEventListener("abort", onSignal);
      this.running.delete(contextId);
      delete message.media;
      this.settle(context, started);
      if (!context.ephemeral) await this.files?.save(this.saved(context)).catch((error: unknown) => console.warn(`Couldn't save context ${contextId}: ${causeOf(error)}`));
    }
  }

  async models(): Promise<ModelOption[]> {
    if (this.info.kind === "local") {
      if (!this.options.settings.enabled(this.info.id)) return [];
      const endpoint = await this.endpoint();
      if (!endpoint) return [];
      const ids = (await this.adapter.listModels(endpoint, AbortSignal.timeout(LOCAL_CHECK_MS))).filter(isChatModel);
      this.localModels = ids;
      const vision = await localVision(this.info.id, endpoint, ids);
      return ids.map((id, index) => ({
        ...this.option({ id, name: id, description: `Runs on this PC through ${this.name}. No cost per token.`, efforts: [], defaultEffort: "", contextWindow: this.info.fallbackContextWindow, isDefault: index === 0 }),
        ...(vision.has(id) && { images: true }),
      }));
    }
    if (!(await this.options.settings.apiKey(this.info.id))) return [];
    return this.info.models.map((model) => this.option(model));
  }

  async account(): Promise<RuntimeAccount> {
    const signIn = this.setupHint();
    if (this.info.kind === "local") {
      if (!this.options.settings.enabled(this.info.id)) return { signedIn: false, detail: `Not set up. ${signIn}`, signIn };
      const endpoint = (await this.endpoint())!;
      try {
        const ids = (await this.adapter.listModels(endpoint, AbortSignal.timeout(LOCAL_CHECK_MS))).filter(isChatModel);
        this.localModels = ids;
        if (!ids.length) return { signedIn: false, detail: `${this.name} at ${endpoint.baseUrl} has no models loaded.`, signIn };
        return { signedIn: true, detail: `${this.name} at ${endpoint.baseUrl}, ${ids.length} model${ids.length === 1 ? "" : "s"}, free`, signIn };
      } catch (error) {
        throw new Error(`${this.name} isn't answering at ${endpoint.baseUrl}: ${causeOf(error)}`);
      }
    }
    const endpoint = await this.endpoint();
    if (!endpoint) return { signedIn: false, detail: `No API key. ${signIn}`, signIn };
    const custom = this.options.settings.baseUrl(this.info.id);
    return { signedIn: true, detail: `API key saved, billed per token${custom ? `, through ${custom}` : ""}`, signIn };
  }

  /** Paid per token: there is no plan window to run out of. */
  async usageLimits(): Promise<UsageLimits | null> {
    return null;
  }

  async signIn(): Promise<AccountSignIn> {
    throw new Error(`${this.name} is set up with ${this.info.needsKey ? "an API key" : "its address"}, not a sign-in. ${this.setupHint()}`);
  }

  /** Forgets the key, or turns a local server off. Its staff's turns stop until it is set up again. */
  async signOut(): Promise<void> {
    if (this.info.needsKey) this.options.settings.deleteApiKey(this.info.id);
    else this.options.settings.setEnabled(this.info.id, false);
  }

  /** One free call, such as listing models, that proves the key and address work. */
  /** A synthetic tool call. No office context, gateway, history or side effects. */
  async preview() {
    try {
      const endpoint = await this.endpoint();
      if (!endpoint) return { ok: false, detail: "Configure the provider first." };
      const models = await this.models();
      const model = (models.find(m => m.isDefault) ?? models[0])?.id;
      if (!model) return { ok: false, detail: "Load a chat model first." };
      const result = await this.adapter.call(endpoint, {
        model: model.slice(model.indexOf("/") + 1), effort: null, maxOutputTokens: 512, web: null,
        instructions: 'Call preview once with this exact program: root = Stack([Text("Ready")])',
        items: [{ role: "user", text: "Show me Ready." }],
        tools: [{ name: "preview", description: "Preview a small OpenUI view.", inputSchema: {
          type: "object", properties: { program: { type: "string" } }, required: ["program"], additionalProperties: false,
        } }],
      }, { text() {}, usage() {}, web() {} }, AbortSignal.timeout(30_000));
      const call = result.toolCalls[0];
      const program = (call?.arguments as {program?: unknown} | null)?.program;
      if (result.toolCalls.length !== 1 || call?.name !== "preview" || typeof program !== "string" ||
          program.trim() !== 'root = Stack([Text("Ready")])' || checkView(program, { fetches: false }).problems.length) {
        return { ok: false, detail: `${model} answered but did not produce the requested OpenUI tool call.` };
      }
      return { ok: true, detail: `${model} produced a valid OpenUI tool call.` };
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : "The preview failed." };
    }
  }

  async check(): Promise<{ ok: boolean; detail: string }> {
    const endpoint = await this.endpoint(true);
    if (!endpoint) return { ok: false, detail: `No API key. ${this.setupHint()}` };
    try {
      if (this.info.kind === "local") {
        // A local server that answers but has no model downloaded can't run anything yet.
        const models = await this.adapter.listModels(endpoint, AbortSignal.timeout(15_000));
        if (models.length === 0) return { ok: false, detail: `${this.name} answered, but has no models yet. Download one in ${this.name}, then test again.` };
        return { ok: true, detail: `It answered with ${models.length} model${models.length === 1 ? "" : "s"}.` };
      }
      return { ok: true, detail: await this.adapter.check(endpoint, AbortSignal.timeout(15_000)) };
    } catch (error) {
      return { ok: false, detail: error instanceof ApiCallError || error instanceof Error ? error.message : String(error) };
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    this.contexts.clear();
  }

  /** The key and address, or null when the provider isn't set up. `anyway` reaches a local server that is off. */
  async endpoint(anyway = false): Promise<Endpoint | null> {
    const settings = this.options.settings;
    const baseUrl = settings.baseUrl(this.info.id) ?? this.info.defaultBaseUrl;
    if (this.info.kind === "local") return settings.enabled(this.info.id) || anyway ? { baseUrl, apiKey: (await settings.apiKey(this.info.id)) ?? null } : null;
    const apiKey = await settings.apiKey(this.info.id);
    return apiKey ? { baseUrl, apiKey } : null;
  }

  private setupHint(): string {
    return this.info.needsKey ? `Add an API key for ${this.name} under Models in Settings. ${this.info.keyHint}` : `Turn on ${this.name} under Models in Settings. ${this.info.keyHint}`;
  }

  /** One call to the model, tried again with backoff when the provider is busy or the network drops. */
  private async call(endpoint: Endpoint, request: ModelRequest, sink: StreamSink, stop: AbortSignal, spent: (usage: TurnUsage) => void): Promise<ModelResponse> {
    for (let attempt = 0; ; attempt++) {
      const attemptStop = new AbortController();
      const forward = () => attemptStop.abort(stop.reason);
      stop.addEventListener("abort", forward, { once: true });
      const idleMs = this.options.idleTimeoutMs ?? 120_000;
      let idle: ReturnType<typeof setTimeout> | null = null;
      const awake = () => {
        if (idle) clearTimeout(idle);
        idle = setTimeout(() => attemptStop.abort(new ApiCallError(`Nothing came back for ${Math.round(idleMs / 1000)} seconds`, null, "idle")), idleMs);
      };
      let reported: TurnUsage = ZERO;
      const watched: StreamSink = {
        text: (delta) => (awake(), sink.text(delta)),
        usage: (usage) => (awake(), (reported = usage), sink.usage(usage)),
        web: (query, url) => (awake(), sink.web(query, url)),
      };
      awake();
      try {
        return await this.adapter.call(endpoint, request, watched, attemptStop.signal);
      } catch (thrown) {
        // Input the provider took in before failing is billed: it counts.
        spent(reported);
        if (stop.aborted) throw stop.reason;
        const reason = attemptStop.signal.aborted ? attemptStop.signal.reason : thrown;
        const error = reason instanceof ApiCallError ? reason : new ApiCallError(causeOf(reason), null);
        const wait = this.delay(error, attempt);
        if (wait === null) throw error;
        await sleep(wait, stop);
      } finally {
        if (idle) clearTimeout(idle);
        stop.removeEventListener("abort", forward);
      }
    }
  }

  /** How long to wait before trying again, or null when it isn't worth it. */
  private delay(error: ApiCallError, attempt: number): number | null {
    if (!error.retryable || attempt >= this.retry.retries) return null;
    if (error.retryAfterSeconds !== null) {
      const asked = error.retryAfterSeconds * 1000;
      return asked > this.retry.maxRetryAfterMs ? null : asked;
    }
    const backoff = Math.min(this.retry.maxDelayMs, this.retry.baseDelayMs * 2 ** attempt);
    return backoff / 2 + Math.random() * (backoff / 2);
  }

  /** Runs the model's tool calls through the gateway, one at a time, in the order it asked. */
  private async runTools(response: ModelResponse, offered: string[], turn: RunTurnOptions, stop: AbortSignal): Promise<ToolResultItem[]> {
    const results: ToolResultItem[] = [];
    const known = new Set(offered);
    for (const call of response.toolCalls) {
      if (call.malformed) {
        this.options.onMalformedToolCall?.(call.name, String(call.arguments));
        results.push({ id: call.id, name: call.name, ok: false, text: "Your arguments weren't valid JSON, so the tool didn't run. Call it again with a JSON object." });
        continue;
      }
      if (stop.aborted) {
        results.push({ id: call.id, name: call.name, ok: false, text: "Not run: the turn was stopped." });
        continue;
      }
      if (!known.has(call.name)) {
        results.push({ id: call.id, name: call.name, ok: false, text: `There is no tool ${call.name}.` });
        continue;
      }
      turn.onEvent?.({ type: "tool_call", name: call.name, arguments: call.arguments });
      try {
        const outcome = await turn.onToolCall({ name: call.name, arguments: call.arguments });
        results.push({ id: call.id, name: call.name, ok: outcome.ok, text: clip(outcome.text) });
      } catch (error) {
        results.push({ id: call.id, name: call.name, ok: false, text: `The tool failed: ${causeOf(error)}` });
      }
    }
    return results;
  }

  private failed(model: TurnResult["model"], usage: TurnUsage | null, error: string, blocker: TurnBlocker | null): TurnResult {
    return { status: "failed", text: "", error, usage, model, blocker };
  }

  /**
   * Leaves the history in a shape the next turn can send: a turn the model never answered is taken
   * back, calls without results get one, and replays that bind to this turn are dropped.
   */
  private settle(context: Context, started: number) {
    const turnItems = context.items.slice(started);
    if (!turnItems.some((item) => item.role === "assistant")) {
      context.items.length = started;
      return;
    }
    const last = context.items.at(-1);
    if (last?.role === "assistant" && last.toolCalls.length) {
      context.items.push({ role: "tool", results: last.toolCalls.map((call) => ({ id: call.id, name: call.name, ok: false, text: "Not run: the turn ended first." })) });
    }
    if (!this.adapter.keepsNativeAcrossTurns) {
      for (const item of turnItems) if (item.role === "assistant") delete item.native;
    }
    context.updatedAt = new Date().toISOString();
  }

  /**
   * Keeps the context inside the model's window: when the next turn would pass TRIM_AT of it, the
   * oldest whole turns become one summary at the front, down to TRIM_TO. It happens rarely, so the
   * cached prefix holds between trims; instructions and tools are never touched.
   */
  private trim(context: Context, window: number, input: string) {
    const fixed = (context.instructions.length + JSON.stringify(context.tools).length) / CHARS_PER_TOKEN;
    const measure = (items: ConversationItem[]) => fixed + charsOf(items) / CHARS_PER_TOKEN;
    let estimate = measure(context.items) + input.length / CHARS_PER_TOKEN;
    // The provider's own count for what was sent last is better than the estimate.
    if (context.measured && context.measured.inputTokens > 0 && context.measured.items <= context.items.length) {
      estimate = context.measured.inputTokens + charsOf(context.items.slice(context.measured.items)) / CHARS_PER_TOKEN + input.length / CHARS_PER_TOKEN;
    }
    const usable = window - this.info.maxOutputTokens;
    if (estimate <= usable * TRIM_AT) return;
    const scale = estimate / Math.max(1, measure(context.items) + input.length / CHARS_PER_TOKEN);
    const starts = context.items.flatMap((item, index) => (item.role === "user" && index > 0 ? [index] : []));
    let cut = 0;
    for (const start of starts) {
      cut = start;
      const kept = context.items.slice(start);
      if ((measure(kept) + input.length / CHARS_PER_TOKEN) * scale <= usable * TRIM_TO) break;
    }
    if (!cut) return;
    const dropped = context.items.slice(0, cut);
    context.items = [{ role: "summary", text: summaryOf(dropped) }, ...context.items.slice(cut)];
    context.measured = null;
  }

  private checkSupported(options: ContextOptions) {
    if (options.profile === "workspace" || options.profile === "trusted_developer") {
      throw new Error(`${this.name} models run through the API runtime, which has no file or shell tools yet, so project work runs on Codex or Claude Code. Move this staff member to a Codex or Claude model for it.`);
    }
    if (options.web?.mode === "live") throw new Error("Live web search runs on Codex models for now. Move this staff member to a Codex model to keep it.");
    if (options.web && this.info.id !== "anthropic") {
      throw new Error(`Web search on ${this.name} models isn't available yet. Move this staff member to a Claude or Codex model to keep it.`);
    }
  }

  /** The vendor's model ID from the one staff picked. */
  private vendorModel(model: string): string {
    const own = unqualify(this.info.id, model);
    if (own === null) throw new Error(`${model} isn't a ${this.name} model`);
    return own;
  }

  private defaultModel(): CatalogModel | null {
    if (this.info.kind === "local") {
      const first = this.localModels?.[0];
      return first ? this.localModel(first) : null;
    }
    return this.info.models.find((model) => model.isDefault) ?? this.info.models[0] ?? null;
  }

  private catalogModel(id: string): CatalogModel | null {
    return this.info.models.find((model) => model.id === id) ?? (this.info.kind === "local" ? this.localModel(id) : null);
  }

  private localModel(id: string): CatalogModel {
    return { id, name: id, description: "", efforts: [], defaultEffort: "", contextWindow: this.info.fallbackContextWindow };
  }

  private option(model: CatalogModel): ModelOption {
    return {
      id: qualify(this.info.id, model.id),
      ...(this.info.kind === "cloud" && { images: true }),
      ...(["google", "anthropic"].includes(this.info.id) && { pdf: true }),
      name: model.name,
      description: model.description,
      efforts: model.efforts.map((effort) => ({ effort, description: effortDescription(effort) })),
      defaultEffort: model.defaultEffort,
      isDefault: model.isDefault ?? false,
      provider: this.name,
    };
  }

  private saved(context: Context): SavedContext {
    const { ephemeral: _ephemeral, ...saved } = context;
    return saved;
  }

  private forgetOldEphemeral() {
    const ephemeral = [...this.contexts.values()].filter((context) => context.ephemeral && !this.running.has(context.id));
    for (const context of ephemeral.slice(0, Math.max(0, ephemeral.length - MAX_EPHEMERAL))) this.contexts.delete(context.id);
  }
}

/** Sorts a failure into what waiting may fix: a refused key, spent credit, a busy service, no connection. */
export function blockerOf(error: ApiCallError, kind: ProviderInfo["kind"]): TurnBlocker | null {
  if (error.kind !== "http") return "offline";
  const status = error.status ?? 0;
  if (status === 401 || status === 403) return kind === "local" ? null : "signed_out";
  if (status === 402 || error.code === "insufficient_quota" || /credit balance|billing|quota/i.test(error.message)) return "usage";
  if (status === 429 || status === 408 || status >= 500) return "busy";
  return null;
}

function clip(text: string): string {
  return text.length <= MAX_TOOL_RESULT_CHARS ? text : `${text.slice(0, MAX_TOOL_RESULT_CHARS)}\n[AiHub cut this result at ${MAX_TOOL_RESULT_CHARS} characters.]`;
}

function charsOf(items: ConversationItem[]): number {
  let chars = 0;
  for (const item of items) {
    if (item.role === "tool") for (const result of item.results) chars += result.text.length + 40;
    else chars += item.text.length + 20;
    if (item.role === "assistant") for (const call of item.toolCalls) chars += call.name.length + (JSON.stringify(call.arguments ?? null)?.length ?? 0) + 40;
  }
  return chars;
}

/** What dropped turns asked and answered, briefly, newest last, inside a fixed budget. */
function summaryOf(dropped: ConversationItem[]): string {
  const lines: string[] = [];
  const short = (text: string, length: number) => (text.length <= length ? text : `${text.slice(0, length)}…`);
  for (const item of dropped) {
    if (item.role === "summary") lines.push(item.text.replace(/^[^\n]*\n/, ""));
    else if (item.role === "user") lines.push(`Asked: ${short(item.text.trim(), 300)}`);
    else if (item.role === "assistant" && item.text.trim()) lines.push(`Answered: ${short(item.text.trim(), 300)}`);
    else if (item.role === "assistant" && item.toolCalls.length) lines.push(`Used: ${item.toolCalls.map((call) => call.name).join(", ")}`);
  }
  let body = lines.join("\n");
  if (body.length > SUMMARY_CHARS) body = `…${body.slice(body.length - SUMMARY_CHARS)}`;
  return `Earlier turns of this conversation were left out to fit the model's context window. In brief:\n${body}`;
}

function sleep(ms: number, stop: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (stop.aborted) return reject(stop.reason);
    const timer = setTimeout(() => {
      stop.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    const cancel = () => {
      clearTimeout(timer);
      reject(stop.reason);
    };
    stop.addEventListener("abort", cancel, { once: true });
  });
}

// The OpenAI-compatible listing often omits vision. Only opt in after a positive native response.
async function localVision(provider: string, endpoint: Endpoint, ids: string[]) {
  const vision = new Set<string>();
  if (!ids.length || !/\/v1\/?$/.test(endpoint.baseUrl)) return vision;
  const root = endpoint.baseUrl.replace(/\/v1\/?$/, "");
  const signal = AbortSignal.timeout(1800);
  const headers = { "Content-Type": "application/json", ...(endpoint.apiKey && { Authorization: `Bearer ${endpoint.apiKey}` }) };
  if (provider === "lmstudio") {
    try {
      const result = await fetch(root + "/api/v1/models", { signal, headers, redirect: "error" });
      if (result.ok) {
        const { models } = await result.json() as { models: Array<{ key: string; capabilities?: { vision?: boolean }; loaded_instances?: { id: string }[] }> };
        for (const model of models) if (model.capabilities?.vision === true) {
          vision.add(model.key);
          for (const instance of model.loaded_instances ?? []) vision.add(instance.id);
        }
      }
    } catch { /* Older servers remain text-only. */ }
  } else if (provider === "ollama") {
    const queue = ids.values();
    await Promise.all(Array.from({ length: 3 }, async () => {
      for (const model of queue) {
        if (signal.aborted) break;
        try {
          const result = await fetch(root + "/api/show", { method: "POST", signal, headers, redirect: "error", body: JSON.stringify({ model }) });
          if (result.ok) {
            const { capabilities } = await result.json() as { capabilities?: string[] };
            if (Array.isArray(capabilities) && capabilities.includes("vision")) vision.add(model);
          }
        } catch { /* No capability declaration, no attachments. */ }
      }
    }));
  }
  return vision;
}
