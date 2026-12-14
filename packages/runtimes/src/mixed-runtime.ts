import {
  ContextUnavailableError,
  type AccountSignIn,
  type AgentRuntime,
  type ConnectorRuntime,
  type ContextOptions,
  type ModelOption,
  type ModelSetting,
  type RunProfile,
  type RunTurnOptions,
  type RuntimeAccount,
  type TurnResult,
  type UsageLimits,
} from "./types.ts";

// Runs each turn on the provider that runs its model: Kontor's own API runtime on Anthropic, OpenAI,
// Google and the rest, or Codex, or Claude Code (DESIGN.md › Architecture; docs/v2/03-technical-plan.md
// › Runtimes). No provider is special: staff pick their model on the profile card, the office default
// is whichever the operator chose or a connected provider's own, and any provider may be signed out.
// The connectors are Codex's when it is one of them: the daemon reaches ChatGPT apps through them,
// and MCP servers through its own client.
//
// A context lives with one provider: a Codex thread can't continue on Claude. A context's ID says
// which: the home provider's IDs carry no prefix, so threads saved before there were several still
// resume, and every other provider's carry its name. A turn whose model belongs to another provider
// gets ContextUnavailableError, and the office starts a new context from its records.
//
// Project work needs file and shell tools in a sandbox, which only Codex and Claude Code bring. A
// project run whose model belongs to a provider without them runs on one that has them: on the same
// model if that provider offers it under its bare name (Claude Sonnet 5.5 on Claude Code for
// anthropic/claude-sonnet-5-5), else on the provider's own default.

export interface Provider {
  /** The name AiHub shows, such as "Codex". */
  name: string;
  runtime: AgentRuntime;
  /** How its model IDs start, such as "claude-", to place a model before its catalog is read. */
  modelPrefix?: string;
  /** Its context IDs carry no prefix, and it runs models no provider claims. The first provider, if none says. */
  home?: boolean;
  /** False when it can't do project work (workspace and Trusted developer runs). */
  projects?: boolean;
}

const PROJECT_PROFILES: ReadonlySet<RunProfile> = new Set(["workspace", "trusted_developer"]);

export class MixedRuntime implements AgentRuntime {
  readonly connectors?: ConnectorRuntime;
  /** Each provider's models as last read, so a failed read doesn't move its staff elsewhere. */
  private readonly catalogs = new Map<Provider, ModelOption[]>();
  private readonly list: Provider[];
  private readonly home: Provider;
  /** Project contexts moved to a provider that can do project work, with the model they run on there. */
  private readonly moved = new Map<string, ModelSetting | null>();

  constructor(...providers: Provider[]) {
    if (!providers.length) throw new Error("A mixed runtime needs at least one provider");
    this.list = providers;
    this.home = providers.find((provider) => provider.home) ?? providers[0]!;
    this.connectors = providers.find((provider) => provider.runtime.connectors)?.runtime.connectors;
  }

  /** The providers, in the order AiHub lists them. */
  get providers(): string[] {
    return this.list.map((provider) => provider.name);
  }

  async startContext(options: ContextOptions & { ephemeral?: boolean }): Promise<string> {
    const placed = this.place(options);
    const id = this.idOf(placed.provider, await placed.provider.runtime.startContext({ ...options, model: placed.model }));
    if (placed.model !== options.model) this.moved.set(id, placed.model ?? null);
    return id;
  }

  async resumeContext(contextId: string, options: ContextOptions): Promise<void> {
    const { provider, id } = this.locate(contextId);
    const placed = options.model ? this.place(options) : { provider, model: options.model };
    if (placed.provider !== provider) throw new ContextUnavailableError(contextId, `it runs on ${provider.name}, and this turn runs on ${placed.provider.name}`);
    await provider.runtime.resumeContext(id, { ...options, model: placed.model });
    if (placed.model !== options.model) this.moved.set(contextId, placed.model ?? null);
  }

  async runTurn(contextId: string, options: RunTurnOptions): Promise<TurnResult> {
    const { provider, id } = this.locate(contextId);
    const model = this.moved.has(contextId) ? this.moved.get(contextId) : options.model;
    if (options.attachmentModel && model?.model !== options.attachmentModel) {
      throw new Error("Cannot send attachments to a fallback model. Check the selected model.");
    }
    const wanted = model ? this.providerFor(model) : provider;
    if (wanted !== provider) throw new ContextUnavailableError(contextId, `it runs on ${provider.name}, and this turn runs on ${wanted.name}`);
    const result = await provider.runtime.runTurn(id, { ...options, model });
    return { ...result, provider: provider.name };
  }

  /**
   * Every provider's models, each marked with its provider, and each provider's own default marked
   * as its runtime marks it. A provider whose read fails keeps its last good list; the read fails only
   * when no provider has ever answered.
   */
  async models(): Promise<ModelOption[]> {
    const reads = await Promise.allSettled(this.list.map((provider) => provider.runtime.models()));
    reads.forEach((read, index) => {
      const provider = this.list[index]!;
      if (read.status === "fulfilled") this.catalogs.set(provider, read.value.map((model) => ({ ...model, provider: provider.name })));
    });
    if (!this.catalogs.size) {
      const failure = reads.find((read): read is PromiseRejectedResult => read.status === "rejected");
      throw failure?.reason ?? new Error("No provider offers models");
    }
    return this.list.flatMap((provider) => this.catalogs.get(provider) ?? []);
  }

  account(provider?: string): Promise<RuntimeAccount> {
    return this.named(provider).runtime.account();
  }

  usageLimits(provider?: string): Promise<UsageLimits | null> {
    return this.named(provider).runtime.usageLimits();
  }

  signIn(provider?: string): Promise<AccountSignIn> {
    const { runtime, name } = this.named(provider);
    if (!runtime.signIn) return Promise.reject(new Error(`${name} can't be signed in to from AiHub`));
    return runtime.signIn();
  }

  signOut(provider?: string): Promise<void> {
    const { runtime, name } = this.named(provider);
    if (!runtime.signOut) return Promise.reject(new Error(`${name} can't be signed out of from AiHub`));
    return runtime.signOut();
  }

  async close(): Promise<void> {
    await Promise.allSettled(this.list.map((provider) => provider.runtime.close()));
  }

  /** The provider that runs a model: the one whose catalog lists it, else whose IDs it is named like, else the home provider. */
  private providerFor(model: ModelSetting | null | undefined): Provider {
    if (!model) return this.home;
    return (
      this.list.find((provider) => this.catalogs.get(provider)?.some((option) => option.id === model.model)) ??
      this.list.find((provider) => provider.modelPrefix !== undefined && model.model.startsWith(provider.modelPrefix)) ??
      this.home
    );
  }

  /** Where a new context runs, and on which model: its model's provider, unless that one can't do the project work asked. */
  private place(options: ContextOptions): { provider: Provider; model: ModelSetting | null | undefined } {
    const provider = this.providerFor(options.model);
    if (!PROJECT_PROFILES.has(options.profile) || provider.projects !== false) return { provider, model: options.model };
    const able = this.list.filter((candidate) => candidate.projects !== false);
    // None can: the model's own provider refuses the run and says why.
    if (!able.length) return { provider, model: options.model };
    const bare = options.model ? options.model.model.slice(options.model.model.indexOf("/") + 1) : null;
    const same = bare ? able.find((candidate) => this.catalogs.get(candidate)?.some((option) => option.id === bare)) : undefined;
    const option = same && this.catalogs.get(same)!.find((candidate) => candidate.id === bare);
    if (option && options.model) {
      const effort = option.efforts.some((level) => level.effort === options.model!.effort) ? options.model.effort : option.defaultEffort;
      return { provider: same!, model: { model: option.id, effort } };
    }
    return { provider: able.includes(this.home) ? this.home : able[0]!, model: null };
  }

  private named(name: string | undefined): Provider {
    return this.list.find((provider) => provider.name === name) ?? this.list[0]!;
  }

  private prefixOf(provider: Provider): string {
    return provider === this.home ? "" : `${provider.name.toLowerCase()}:`;
  }

  private idOf(provider: Provider, id: string): string {
    return `${this.prefixOf(provider)}${id}`;
  }

  /** The provider a context lives with, by its ID, and its own ID there. */
  private locate(contextId: string): { provider: Provider; id: string } {
    const provider = this.list.find((candidate) => candidate !== this.home && contextId.startsWith(this.prefixOf(candidate))) ?? this.home;
    return { provider, id: contextId.slice(this.prefixOf(provider).length) };
  }
}
