// What the operator set for each API provider: its key, kept sealed in the credential vault as
// `apikey:<provider>`, and its address and whether it is on, kept as a plain setting. Keys are never
// logged and never leave the daemon except to their own provider.
import type { ApiProviderId } from "./types.ts";

export interface ProviderSettings {
  apiKey(provider: ApiProviderId): Promise<string | null>;
  setApiKey(provider: ApiProviderId, apiKey: string): Promise<void>;
  deleteApiKey(provider: ApiProviderId): void;
  /** The address the operator gave, or null for the provider's own. */
  baseUrl(provider: ApiProviderId): string | null;
  setBaseUrl(provider: ApiProviderId, baseUrl: string | null): void;
  /** A local server counts as set up once the operator turned it on. */
  enabled(provider: ApiProviderId): boolean;
  setEnabled(provider: ApiProviderId, enabled: boolean): void;
}

/**
 * The credential vault (@aihub/connections' CredentialVault), as far as provider settings use it.
 * Declared here so runtimes don't depend on connections, which sit above them.
 */
export interface SecretVault {
  read<T>(name: string): Promise<T | null>;
  write(name: string, value: unknown): Promise<void>;
  delete(name: string): void;
}

/** Where plain settings live: the store's settings table. */
export interface SettingsTable {
  getSetting(key: string): string | null;
  setSetting(key: string, value: string): void;
}

interface Saved {
  baseUrl: string | null;
  enabled: boolean;
}

export const apiKeyName = (provider: ApiProviderId) => `apikey:${provider}`;
const settingName = (provider: ApiProviderId) => `api_provider:${provider}`;

export class VaultProviderSettings implements ProviderSettings {
  /** Keys as last read, so a turn doesn't open the vault each time. */
  private readonly keys = new Map<ApiProviderId, Promise<string | null>>();

  constructor(
    private readonly vault: SecretVault,
    private readonly table: SettingsTable,
  ) {}

  apiKey(provider: ApiProviderId): Promise<string | null> {
    let key = this.keys.get(provider);
    if (!key) {
      key = this.vault.read<{ apiKey?: unknown }>(apiKeyName(provider)).then((saved) => (typeof saved?.apiKey === "string" ? saved.apiKey : null));
      // A vault that couldn't open now is asked again next time.
      key.catch(() => this.keys.delete(provider));
      this.keys.set(provider, key);
    }
    return key;
  }

  async setApiKey(provider: ApiProviderId, apiKey: string): Promise<void> {
    this.keys.delete(provider);
    await this.vault.write(apiKeyName(provider), { apiKey });
    this.keys.set(provider, Promise.resolve(apiKey));
  }

  deleteApiKey(provider: ApiProviderId): void {
    this.vault.delete(apiKeyName(provider));
    this.keys.set(provider, Promise.resolve(null));
  }

  baseUrl(provider: ApiProviderId): string | null {
    return this.saved(provider).baseUrl;
  }

  setBaseUrl(provider: ApiProviderId, baseUrl: string | null): void {
    this.save(provider, { ...this.saved(provider), baseUrl });
  }

  enabled(provider: ApiProviderId): boolean {
    return this.saved(provider).enabled;
  }

  setEnabled(provider: ApiProviderId, enabled: boolean): void {
    this.save(provider, { ...this.saved(provider), enabled });
  }

  private saved(provider: ApiProviderId): Saved {
    try {
      const value = JSON.parse(this.table.getSetting(settingName(provider)) ?? "{}") as Partial<Saved>;
      return { baseUrl: typeof value.baseUrl === "string" ? value.baseUrl : null, enabled: value.enabled === true };
    } catch {
      return { baseUrl: null, enabled: false };
    }
  }

  private save(provider: ApiProviderId, value: Saved) {
    this.table.setSetting(settingName(provider), JSON.stringify(value));
  }
}

/** Settings held in memory, for tests and for the eval script, which takes keys from the environment. */
export class MemoryProviderSettings implements ProviderSettings {
  readonly keys = new Map<ApiProviderId, string>();
  readonly urls = new Map<ApiProviderId, string>();
  readonly on = new Set<ApiProviderId>();

  async apiKey(provider: ApiProviderId) {
    return this.keys.get(provider) ?? null;
  }
  async setApiKey(provider: ApiProviderId, apiKey: string) {
    this.keys.set(provider, apiKey);
  }
  deleteApiKey(provider: ApiProviderId) {
    this.keys.delete(provider);
  }
  baseUrl(provider: ApiProviderId) {
    return this.urls.get(provider) ?? null;
  }
  setBaseUrl(provider: ApiProviderId, baseUrl: string | null) {
    if (baseUrl === null) this.urls.delete(provider);
    else this.urls.set(provider, baseUrl);
  }
  enabled(provider: ApiProviderId) {
    return this.on.has(provider);
  }
  setEnabled(provider: ApiProviderId, enabled: boolean) {
    if (enabled) this.on.add(provider);
    else this.on.delete(provider);
  }
}
