import { DirectAccounts } from "./direct.ts";
import type { ConnectionSecrets } from "@aihub/shared";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auth, extractWWWAuthenticateParams, UnauthorizedError, type OAuthClientProvider, type OAuthDiscoveryState } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { CallToolResultSchema, ErrorCode, LATEST_PROTOCOL_VERSION, McpError, type Tool } from "@modelcontextprotocol/sdk/types.js";
import type { ConnectorRuntime, RuntimeServiceTool, ServiceCallResult, ServiceEndpoint, ServiceInspection, SignInReturn } from "@aihub/runtimes/types";
import type { CredentialVault } from "./credentials.ts";

// AiHub's own MCP client (DESIGN.md › Connectors and capabilities). It starts the MCP servers that run
// on this PC and connects to those at an address, runs their sign-ins, keeps the sign-ins sealed in
// the credential vault, and calls tools from code. No model turn ever runs here: staff reach a
// service only through the gateway, which calls it here.

type LocalEndpoint = Extract<ServiceEndpoint, { kind: "local_mcp" }>;
type RemoteEndpoint = Extract<ServiceEndpoint, { kind: "remote_mcp" }>;
type McpEndpoint = LocalEndpoint | RemoteEndpoint;

/** What AiHub's MCP client offers: every service but ChatGPT apps, which stay with Codex. */
export type McpServiceConnectors = Omit<ConnectorRuntime, "apps">;

const DEFAULTS = {
  /** A program started with npx may download itself first. */
  connectMs: 60_000,
  listMs: 30_000,
  callMs: 120_000,
  signInMs: 10 * 60_000,
};
/** Most tools read from one server. */
const MAX_TOOLS = 1_000;
/** How much of what a program on this PC says on stderr is kept, to explain why it stopped. */
const STDERR_KEEP = 4_000;

/** What is kept, sealed, for one server's sign-in. */
interface SavedSignIn {
  /** The server it is for: kept with the sign-in, so it is never shown to another. */
  url: string;
  client?: OAuthClientInformationMixed;
  tokens?: OAuthTokens;
  /** When the access token runs out, in ms since the epoch. */
  expiresAt?: number | null;
  discovery?: OAuthDiscoveryState;
}

interface Connection {
  client: Client;
  /** The end of what the program said on stderr, for a local server. */
  said: () => string;
}

interface Slot {
  ready: Promise<Connection>;
  connection?: Connection;
}

interface PendingSignIn {
  endpoint: RemoteEndpoint;
  provider: ServerAuth;
  resourceMetadataUrl: URL | undefined;
  timer: NodeJS.Timeout;
  resolve: (result: { ok: boolean; error: string | null }) => void;
}

export interface McpConnectorsOptions {
  vault: CredentialVault;
  /** Where a service's sign-in page sends the browser back: the daemon's own callback address. */
  redirectUrl: string;
  /** AiHub's version, as it introduces itself to servers. */
  version: string;
  timeouts?: Partial<typeof DEFAULTS>;
}

export class McpConnectors implements McpServiceConnectors {
  readonly redirectUrl: string;
  private readonly timeouts: typeof DEFAULTS;
  private readonly slots = new Map<string, Slot>();
  private readonly pending = new Map<string, PendingSignIn>();
  /** A refresh under way, by server, which every call that needs it waits for. */
  private readonly refreshes = new Map<string, Promise<void>>();
  /** Writes to a server's saved sign-in, one after another. */
  private readonly writes = new Map<string, Promise<void>>();
  private workDir: string | null = null;
  private closed = false;
  private readonly direct: DirectAccounts;

  constructor(private readonly options: McpConnectorsOptions) {
    this.redirectUrl = options.redirectUrl;
    this.direct = new DirectAccounts(options.vault, options.redirectUrl);
    const given = Object.entries(options.timeouts ?? {}).filter(([, value]) => typeof value === "number");
    this.timeouts = { ...DEFAULTS, ...Object.fromEntries(given) };
  }

  async configure(endpoint: ServiceEndpoint, secrets: ConnectionSecrets) {
    const server = mcpOf(endpoint);
    await this.options.vault.write(`integration:${server.server}`, secrets);
  }

  async inspect(endpoint: ServiceEndpoint): Promise<ServiceInspection> {
    const server = mcpOf(endpoint);
    if (server.kind === "remote_mcp" && server.native) return this.direct.inspect(server);
    let connection: Connection;
    try {
      connection = await this.connection(server);
    } catch (error) {
      if (error instanceof UnauthorizedError) return { signedIn: false, tools: [], accounts: [], error: null };
      return { signedIn: null, tools: [], accounts: [], error: errorText(error) };
    }
    try {
      const tools = await this.listTools(connection.client);
      const signedIn = server.kind === "remote_mcp" && (await this.saved(server))?.tokens ? true : null;
      return { signedIn, tools: tools.map(toServiceTool), accounts: [], error: null };
    } catch (error) {
      this.drop(server, connection);
      if (error instanceof UnauthorizedError) return { signedIn: false, tools: [], accounts: [], error: null };
      return { signedIn: null, tools: [], accounts: [], error: errorText(error) };
    }
  }

  async call(endpoint: ServiceEndpoint, tool: string, args: Record<string, unknown>): Promise<ServiceCallResult> {
    const server = mcpOf(endpoint);
    if (server.kind === "remote_mcp" && server.native) return this.direct.call(server, tool, args);
    const connection = await this.connection(server);
    try {
      // Sent as is, without the client checking the answer against the tool's declared output:
      // AiHub reads what comes back as data either way, and many servers declare it loosely.
      const result = await connection.client.request({ method: "tools/call", params: { name: tool, arguments: args } }, CallToolResultSchema, { timeout: this.timeouts.callMs });
      return { ok: !result.isError, text: textOf(result.content), structured: result.structuredContent ?? null };
    } catch (error) {
      // The server answered, with an error of its own: the call failed, the connection didn't.
      if (error instanceof McpError && error.code !== ErrorCode.ConnectionClosed && error.code !== ErrorCode.RequestTimeout) {
        return { ok: false, text: error.message, structured: null };
      }
      // Anything else starts the connection afresh at the next call.
      this.drop(server, connection);
      throw error;
    }
  }

  /**
   * Starts a sign-in the operator asked for: the address of the service's sign-in page. The page
   * sends the browser back to AiHub's callback, which finishes it with finishSignIn.
   */
  async signIn(endpoint: ServiceEndpoint): Promise<{ url: string; done: Promise<{ ok: boolean; error: string | null }> }> {
    const server = mcpOf(endpoint);
    if (server.kind === "remote_mcp" && server.native) return this.direct.signIn(server);
    if (server.kind === "remote_mcp" && server.auth && server.auth !== "auto") throw new Error("This connection does not use OAuth.");
    if (server.kind !== "remote_mcp") throw new Error("A program on this PC needs no sign-in.");
    const challenge = await this.challenge(server);
    if (!challenge) throw new Error(`${server.url} doesn't ask for a sign-in.`);
    for (const [state, other] of this.pending) {
      if (other.endpoint.server === server.server) this.settle(state, { ok: false, error: "A newer sign-in took its place." });
    }
    const state = randomBytes(24).toString("base64url");
    const provider = new ServerAuth(this, server, state);
    await auth(provider, { serverUrl: server.url, resourceMetadataUrl: challenge.resourceMetadataUrl, scope: challenge.scope });
    if (!provider.authorizationUrl) throw new Error(`${server.url} gave no address to sign in at.`);
    let resolve!: PendingSignIn["resolve"];
    const done = new Promise<{ ok: boolean; error: string | null }>((settle) => (resolve = settle));
    const timer = setTimeout(() => this.settle(state, { ok: false, error: "It wasn't finished in time." }), this.timeouts.signInMs);
    timer.unref();
    this.pending.set(state, { endpoint: server, provider, resourceMetadataUrl: challenge.resourceMetadataUrl, timer, resolve });
    return { url: provider.authorizationUrl.toString(), done };
  }

  /** The service's sign-in page sent the browser back to AiHub: trade its code for the sign-in. */
  async finishSignIn(query: Record<string, string | undefined>): Promise<SignInReturn> {
    const state = query.state ?? "";
    if (state.startsWith("direct-")) return this.direct.finish(query);
    const pending = this.pending.get(state);
    if (!pending) return { ok: false, error: "AiHub didn't start this sign-in, or it has run out. Start it again from the service's card.", endpoint: null };
    // A sign-in finishes once: a second visit to the same address finds nothing.
    this.pending.delete(state);
    clearTimeout(pending.timer);
    const { endpoint } = pending;
    let outcome: { ok: boolean; error: string | null };
    if (query.error) outcome = { ok: false, error: query.error_description || query.error };
    else if (!query.code) outcome = { ok: false, error: "The service sent no sign-in code back." };
    else {
      try {
        const result = await auth(pending.provider, { serverUrl: endpoint.url, authorizationCode: query.code, resourceMetadataUrl: pending.resourceMetadataUrl });
        outcome = result === "AUTHORIZED" ? { ok: true, error: null } : { ok: false, error: "The service didn't accept the sign-in." };
      } catch (error) {
        outcome = { ok: false, error: errorText(error) };
      }
    }
    // The next call connects with the new sign-in.
    if (outcome.ok) this.reset(endpoint);
    pending.resolve(outcome);
    return { ...outcome, endpoint };
  }

  async forget(endpoint: ServiceEndpoint): Promise<void> {
    const server = mcpOf(endpoint);
    if (server.kind === "remote_mcp" && server.native) return this.direct.forget(server);
    this.reset(server);
    await this.writes.get(server.server);
    this.options.vault.delete(credentialName(server));
    this.options.vault.delete(`integration:${server.server}`);
  }

  async close(): Promise<void> {
    this.closed = true;
    this.direct.close();
    for (const state of [...this.pending.keys()]) this.settle(state, { ok: false, error: "AiHub stopped." });
    const open = [...this.slots.values()];
    this.slots.clear();
    await Promise.allSettled(open.map(async (slot) => (await slot.ready).client.close()));
    if (this.workDir) rmSync(this.workDir, { recursive: true, force: true });
  }

  // Connections ---------------------------------------------------------------------------------

  private connection(server: McpEndpoint): Promise<Connection> {
    if (this.closed) return Promise.reject(new Error("AiHub's service connections are closed."));
    const key = keyOf(server);
    const known = this.slots.get(key);
    if (known) return known.ready;
    const slot: Slot = { ready: this.open(server) };
    this.slots.set(key, slot);
    slot.ready.then(
      (connection) => {
        slot.connection = connection;
        // A program that stops, or a connection that closes, is started afresh at the next call.
        connection.client.onclose = () => {
          if (this.slots.get(key) === slot) this.slots.delete(key);
        };
      },
      () => {
        if (this.slots.get(key) === slot) this.slots.delete(key);
      },
    );
    return slot.ready;
  }

  private async open(server: McpEndpoint): Promise<Connection> {
    const client = new Client({ name: "AiHub", version: this.options.version }, { capabilities: {} });
    let said = "";
    let transport: Transport;
    const secrets = await this.options.vault.read<ConnectionSecrets>(`integration:${server.server}`);
    if (server.kind === "local_mcp") {
      // An empty folder, and only the environment the SDK deems safe: no keys from AiHub's own.
      const stdio = new StdioClientTransport({ command: server.command, args: server.args, env: secrets?.env, cwd: this.emptyDir(), stderr: "pipe" });
      if (!secrets?.env) stdio.stderr?.on("data", (chunk: Buffer) => (said = (said + chunk.toString("utf8")).slice(-STDERR_KEEP)));
      if (secrets?.env) stdio.stderr?.on("data", () => {});
      transport = stdio;
    } else {
      if (server.auth === "headers" && !secrets?.headers) throw new Error("Missing credentials. Reconnect this service.");
      transport = new StreamableHTTPClientTransport(new URL(server.url), {
        authProvider: !server.auth || server.auth === "auto" ? new ServerAuth(this, server, null) : undefined,
        requestInit: { headers: secrets?.headers, redirect: "error" },
      });
    }
    try {
      await client.connect(transport, { timeout: this.timeouts.connectMs });
    } catch (error) {
      await client.close().catch(() => {});
      if (secrets?.headers) throw new Error("Connection failed. Check the URL and authorization headers, then reconnect.");
      if (error instanceof UnauthorizedError) throw error;
      throw new Error(startFailure(server, error, said));
    }
    return { client, said: () => said };
  }

  private async listTools(client: Client): Promise<Tool[]> {
    const tools: Tool[] = [];
    let cursor: string | undefined;
    do {
      const page = await client.listTools(cursor ? { cursor } : undefined, { timeout: this.timeouts.listMs });
      tools.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor && tools.length < MAX_TOOLS);
    return tools.slice(0, MAX_TOOLS);
  }

  private drop(server: McpEndpoint, connection: Connection) {
    const key = keyOf(server);
    if (this.slots.get(key)?.connection === connection) this.slots.delete(key);
    void connection.client.close().catch(() => {});
  }

  private reset(server: McpEndpoint) {
    const key = keyOf(server);
    const slot = this.slots.get(key);
    if (!slot) return;
    this.slots.delete(key);
    void slot.ready.then((connection) => connection.client.close()).catch(() => {});
  }

  private emptyDir(): string {
    this.workDir ??= mkdtempSync(join(tmpdir(), "aihub-service-"));
    return this.workDir;
  }

  // Sign-ins ------------------------------------------------------------------------------------

  /**
   * Asks the server, without a sign-in, what it wants: null when it answers anyway, else where its
   * sign-in is described and the access it asks for, when it says.
   */
  private async challenge(server: RemoteEndpoint): Promise<{ resourceMetadataUrl?: URL; scope?: string } | null> {
    let response: Response;
    try {
      response = await fetch(server.url, {
        method: "POST", redirect: "error",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 0,
          method: "initialize",
          params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "AiHub", version: this.options.version } },
        }),
        signal: AbortSignal.timeout(this.timeouts.listMs),
      });
    } catch (error) {
      throw new Error(`AiHub couldn't reach ${server.url}: ${errorText(error)}`);
    }
    await response.body?.cancel().catch(() => {});
    if (response.status === 401) {
      const { resourceMetadataUrl, scope } = extractWWWAuthenticateParams(response);
      return { resourceMetadataUrl, scope };
    }
    if (response.ok) return null;
    // Some servers turn a stranger away another way: try the sign-in anyway.
    return {};
  }

  private settle(state: string, outcome: { ok: boolean; error: string | null }) {
    const pending = this.pending.get(state);
    if (!pending) return;
    this.pending.delete(state);
    clearTimeout(pending.timer);
    pending.resolve(outcome);
  }

  /** What is kept for a server's sign-in, or null. */
  async saved(server: RemoteEndpoint): Promise<SavedSignIn | null> {
    const saved = await this.options.vault.read<SavedSignIn>(credentialName(server));
    return saved && saved.url === server.url ? saved : null;
  }

  /** Changes what is kept for a server's sign-in, one change at a time. */
  save(server: RemoteEndpoint, change: (saved: SavedSignIn) => SavedSignIn): Promise<void> {
    const name = credentialName(server);
    const previous = this.writes.get(server.server) ?? Promise.resolve();
    const next = previous.then(async () => {
      const saved = (await this.saved(server)) ?? { url: server.url };
      await this.options.vault.write(name, change(saved));
    });
    const tracked = next.catch(() => {});
    this.writes.set(server.server, tracked);
    void tracked.then(() => {
      if (this.writes.get(server.server) === tracked) this.writes.delete(server.server);
    });
    return next;
  }

  /**
   * The tokens a request carries. When they have run out, one refresh runs first, and every request
   * that needs them waits for it: a refresh token works once, so two refreshing at once would lose it.
   */
  async currentTokens(server: RemoteEndpoint): Promise<OAuthTokens | undefined> {
    let saved = await this.saved(server);
    const running = this.refreshes.get(server.server);
    if (running) {
      await running;
      saved = await this.saved(server);
    } else if (saved?.tokens?.refresh_token && saved.expiresAt && Date.now() >= saved.expiresAt) {
      const refresh = auth(new ServerAuth(this, server, null, true), { serverUrl: server.url })
        .then(() => {})
        // A refresh that fails leaves the request to find the sign-in gone.
        .catch(() => {})
        .finally(() => this.refreshes.delete(server.server));
      this.refreshes.set(server.server, refresh);
      await refresh;
      saved = await this.saved(server);
    }
    return saved?.tokens;
  }
}

/**
 * One server's side of the OAuth flow, as the SDK asks for it. A sign-in the operator started holds
 * its state and the address to send them to; one made for calls only refreshes, and never sends
 * anyone anywhere.
 */
class ServerAuth implements OAuthClientProvider {
  /** The address the operator signs in at, once a sign-in they started has one. */
  authorizationUrl: URL | null = null;
  private verifier: string | null = null;

  constructor(
    private readonly owner: McpConnectors,
    private readonly server: RemoteEndpoint,
    private readonly signInState: string | null,
    /** The refresh itself, which reads the tokens as they are kept. */
    private readonly refreshing = false,
  ) {}

  get redirectUrl(): string {
    return this.owner.redirectUrl;
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "AiHub",
      redirect_uris: [this.owner.redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  }

  state(): string {
    return this.signInState ?? randomBytes(24).toString("base64url");
  }

  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    const client = (await this.owner.saved(this.server))?.client;
    // Registered for another address, such as before AiHub moved to another port: register again.
    const registered = client && "redirect_uris" in client && Array.isArray(client.redirect_uris) ? (client.redirect_uris as unknown[]) : null;
    if (registered && !registered.includes(this.owner.redirectUrl)) return undefined;
    return client;
  }

  async saveClientInformation(client: OAuthClientInformationMixed): Promise<void> {
    await this.owner.save(this.server, (saved) => ({ ...saved, client }));
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    // A sign-in the operator started is a fresh one, even over a sign-in that still works.
    if (this.signInState) return undefined;
    if (this.refreshing) return (await this.owner.saved(this.server))?.tokens;
    return this.owner.currentTokens(this.server);
  }

  async saveTokens(tokens: OAuthTokens): Promise<void> {
    // Refreshed a little early, so a request never sets out with a token about to run out.
    const lifetime = typeof tokens.expires_in === "number" ? tokens.expires_in * 1000 : null;
    const expiresAt = lifetime === null ? null : Date.now() + lifetime - Math.min(60_000, lifetime / 10);
    await this.owner.save(this.server, (saved) => ({ ...saved, tokens, expiresAt }));
  }

  redirectToAuthorization(authorizationUrl: URL): void {
    if (this.signInState) this.authorizationUrl = authorizationUrl;
  }

  saveCodeVerifier(codeVerifier: string): void {
    this.verifier = codeVerifier;
  }

  codeVerifier(): string {
    if (!this.verifier) throw new Error("No sign-in is under way.");
    return this.verifier;
  }

  async invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier" | "discovery"): Promise<void> {
    if (scope === "verifier") {
      this.verifier = null;
      return;
    }
    await this.owner.save(this.server, (saved) => {
      if (scope === "all") return { url: saved.url };
      if (scope === "client") return { ...saved, client: undefined };
      if (scope === "tokens") return { ...saved, tokens: undefined, expiresAt: null };
      return { ...saved, discovery: undefined };
    });
  }

  async discoveryState(): Promise<OAuthDiscoveryState | undefined> {
    return (await this.owner.saved(this.server))?.discovery;
  }

  async saveDiscoveryState(discovery: OAuthDiscoveryState): Promise<void> {
    await this.owner.save(this.server, (saved) => ({ ...saved, discovery }));
  }
}

// Helpers -----------------------------------------------------------------------------------------

function mcpOf(endpoint: ServiceEndpoint): McpEndpoint {
  if (endpoint.kind === "app") throw new Error("A ChatGPT app is reached through Codex, not AiHub's own connections.");
  return endpoint;
}

function keyOf(server: McpEndpoint): string {
  return JSON.stringify(server);
}

/** The vault's name for a server's sign-in. */
function credentialName(server: McpEndpoint): string {
  return `mcp:${server.server}`;
}

function toServiceTool(tool: Tool): RuntimeServiceTool {
  const { readOnlyHint, destructiveHint, openWorldHint } = tool.annotations ?? {};
  const hints = { readOnlyHint, destructiveHint, openWorldHint };
  const given = Object.fromEntries(Object.entries(hints).filter(([, value]) => typeof value === "boolean"));
  return {
    name: tool.name,
    title: tool.title ?? tool.annotations?.title ?? null,
    description: tool.description ?? "",
    annotations: Object.keys(given).length ? given : null,
    inputSchema: tool.inputSchema,
    outputSchema: tool.outputSchema ?? null,
  };
}

/** The text of a tool's answer: its text parts, and the text of resources it embeds. */
function textOf(content: ReadonlyArray<{ type: string; text?: unknown; resource?: unknown }>): string {
  return content
    .map((part) => {
      if (part.type === "text" && typeof part.text === "string") return part.text;
      const resource = part.resource as { text?: unknown } | undefined;
      if (part.type === "resource" && typeof resource?.text === "string") return resource.text;
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

/** Why a server couldn't be started or reached, in the operator's terms. */
function startFailure(server: McpEndpoint, error: unknown, said: string): string {
  // Windows runs a command it can't find through cmd.exe, which says so instead of failing to start.
  const missing = (error as NodeJS.ErrnoException).code === "ENOENT" || /is not recognized as an internal or external command|command not found/i.test(said);
  if (server.kind === "local_mcp" && missing) return `${server.command} isn't installed on this PC, or isn't on its PATH.`;
  const closed = error instanceof McpError && error.code === ErrorCode.ConnectionClosed;
  const what = closed ? (server.kind === "local_mcp" ? `${server.command} stopped as it started.` : "The server closed the connection.") : sentence(errorText(error));
  const last = said
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1);
  return last ? `${what} It said: ${last}` : what;
}

function sentence(text: string): string {
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
