import {
  ContextUnavailableError,
  type AccountSignIn,
  type AgentRuntime,
  type ConnectorRuntime,
  type ContextOptions,
  type ModelOption,
  type ModelSetting,
  type RunTurnOptions,
  type RuntimeAccount,
  type TurnResult,
  type UsageLimits,
} from "./types.ts";

// Runs each turn on the provider that runs its model, such as Codex or Claude (DESIGN.md ›
// Architecture). No provider is special: staff pick their model on the profile card, the office
// default is whichever the operator chose or a connected provider's own, and any provider may be
// signed out. The connectors are Codex's when it is one of them: the daemon reaches ChatGPT apps
// through them, and MCP servers through its own client.
//
// A context lives with one provider: a Codex thread can't continue on Claude. A context's ID says
// which: the first provider's IDs carry no prefix, so threads saved before there were several still
// resume, and every other provider's carry its name. A turn whose model belongs to another provider
// gets ContextUnavailableError, and the office starts a new context from its records.

export interface Provider {
  /** The name AiHub shows, such as "Codex". */
  name: string;
  runtime: AgentRuntime;
  /** How its model IDs start, such as "claude-", to place a model before its catalog is read. */
  modelPrefix?: string;
}

export class MixedRuntime implements AgentRuntime {
  readonly connectors?: ConnectorRuntime;
  /** Each provider's models as last read, so a failed read doesn't move its staff elsewhere. */
  private readonly catalogs = new Map<Provider, ModelOption[]>();
  private readonly list: Provider[];

  constructor(...providers: Provider[]) {
    if (!providers.length) throw new Error("A mixed runtime needs at least one provider");
    this.list = providers;
    this.connectors = providers.find((provider) => provider.runtime.connectors)?.runtime.connectors;
  }

  /** The providers, in the order AiHub lists them. */
  get providers(): string[] {
    return this.list.map((provider) => provider.name);
  }

  async startContext(options: ContextOptions & { ephemeral?: boolean }): Promise<string> {
    const provider = this.providerFor(options.model);
    const id = await provider.runtime.startContext(options);
    return this.idOf(provider, id);
  }

  async resumeContext(contextId: string, options: ContextOptions): Promise<void> {
    const { provider, id } = this.locate(contextId, options.model);
    await provider.runtime.resumeContext(id, options);
  }

  async runTurn(contextId: string, options: RunTurnOptions): Promise<TurnResult> {
    const { provider, id } = this.locate(contextId, options.model);
    const result = await provider.runtime.runTurn(id, options);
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

  /** The provider that runs a model: the one whose catalog lists it, else whose IDs it is named like, else the first. */
  private providerFor(model: ModelSetting | null | undefined): Provider {
    if (!model) return this.list[0]!;
    return (
      this.list.find((provider) => this.catalogs.get(provider)?.some((option) => option.id === model.model)) ??
      this.list.find((provider) => provider.modelPrefix !== undefined && model.model.startsWith(provider.modelPrefix)) ??
      this.list[0]!
    );
  }

  private named(name: string | undefined): Provider {
    return this.list.find((provider) => provider.name === name) ?? this.list[0]!;
  }

  private prefixOf(provider: Provider): string {
    return provider === this.list[0] ? "" : `${provider.name.toLowerCase()}:`;
  }

  private idOf(provider: Provider, id: string): string {
    return `${this.prefixOf(provider)}${id}`;
  }

  /** The provider a context lives with and its own ID there; refused if the model belongs to another. */
  private locate(contextId: string, model: ModelSetting | null | undefined): { provider: Provider; id: string } {
    const provider = this.list.find((candidate) => candidate !== this.list[0] && contextId.startsWith(this.prefixOf(candidate))) ?? this.list[0]!;
    const wanted = model ? this.providerFor(model) : provider;
    if (wanted !== provider) throw new ContextUnavailableError(contextId, `it runs on ${provider.name}, and this turn runs on ${wanted.name}`);
    return { provider, id: contextId.slice(this.prefixOf(provider).length) };
  }
}
