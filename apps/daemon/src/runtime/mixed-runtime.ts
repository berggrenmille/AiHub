import {
  ContextUnavailableError,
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

// Runs each turn on Codex or Claude, by the model it runs on (DESIGN.md › Architecture). Staff pick
// their model on the profile card, so one office can have the Chief of Staff on Claude and a
// supervisor on Codex. The primary runs the office default, and staff whose model the catalog
// can't place. The runtime's connectors are the primary's: the daemon reaches ChatGPT apps through them.
//
// A context lives with one provider: a Codex thread can't continue on Claude. A context's ID says
// which: the secondary's IDs carry its prefix, and IDs without one belong to the primary, so threads
// saved before there was a second provider resume as before. A turn whose model belongs to the
// other provider gets ContextUnavailableError, and the office starts a new context from its records.

export interface Provider {
  /** The name AiHub shows, such as "Codex". */
  name: string;
  runtime: AgentRuntime;
  /** How its model IDs start, such as "claude-", to place a model before its catalog is read. */
  modelPrefix?: string;
}

export class MixedRuntime implements AgentRuntime {
  readonly connectors?: ConnectorRuntime;
  /** The secondary's models as last read, so a failed read doesn't move its staff to the default. */
  private secondaryModels: ModelOption[] = [];
  private readonly prefix: string;

  constructor(
    private readonly primary: Provider,
    private readonly secondary: Provider,
  ) {
    this.connectors = primary.runtime.connectors;
    this.prefix = `${secondary.name.toLowerCase()}:`;
  }

  /** The providers, primary first. */
  get providers(): string[] {
    return [this.primary.name, this.secondary.name];
  }

  async startContext(options: ContextOptions & { ephemeral?: boolean }): Promise<string> {
    const provider = this.providerFor(options.model);
    const id = await provider.runtime.startContext(options);
    return provider === this.secondary ? `${this.prefix}${id}` : id;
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
   * Both catalogs, the primary's first. Without the primary's there is no office default, so its
   * failure fails the read; the secondary's last good list stands in for a failed read of its own.
   */
  async models(): Promise<ModelOption[]> {
    const [primary, secondary] = await Promise.allSettled([this.primary.runtime.models(), this.secondary.runtime.models()]);
    if (primary.status === "rejected") throw primary.reason;
    if (secondary.status === "fulfilled") this.secondaryModels = secondary.value.map((model) => ({ ...model, provider: this.secondary.name, isDefault: false }));
    return [...primary.value.map((model) => ({ ...model, provider: model.provider ?? this.primary.name })), ...this.secondaryModels];
  }

  account(provider?: string): Promise<RuntimeAccount> {
    return this.named(provider).runtime.account();
  }

  usageLimits(provider?: string): Promise<UsageLimits | null> {
    return this.named(provider).runtime.usageLimits();
  }

  async close(): Promise<void> {
    await Promise.allSettled([this.primary.runtime.close(), this.secondary.runtime.close()]);
  }

  /** Whether the secondary runs this model: it is in its catalog, or named like its models. */
  private isSecondary(model: string): boolean {
    const { modelPrefix } = this.secondary;
    return this.secondaryModels.some((option) => option.id === model) || (modelPrefix !== undefined && model.startsWith(modelPrefix));
  }

  private providerFor(model: ModelSetting | null | undefined): Provider {
    return model && this.isSecondary(model.model) ? this.secondary : this.primary;
  }

  private named(name: string | undefined): Provider {
    return name === this.secondary.name ? this.secondary : this.primary;
  }

  /** The provider a context lives with and its own ID there; refused if the model belongs to the other. */
  private locate(contextId: string, model: ModelSetting | null | undefined): { provider: Provider; id: string } {
    const secondary = contextId.startsWith(this.prefix);
    const provider = secondary ? this.secondary : this.primary;
    const wanted = model ? this.providerFor(model) : provider;
    if (wanted !== provider) throw new ContextUnavailableError(contextId, `it runs on ${provider.name}, and this turn runs on ${wanted.name}`);
    return { provider, id: secondary ? contextId.slice(this.prefix.length) : contextId };
  }
}
