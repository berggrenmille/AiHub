import type { ConnectorRuntime, RuntimeApp, ServiceEndpoint, SignInReturn } from "@aihub/runtimes/types";
import type { McpServiceConnectors } from "./mcp-connectors.ts";

// Where each kind of service is reached (DESIGN.md › Connectors and capabilities). MCP servers, on this
// PC or at an address, go through AiHub's own MCP client, whatever runtime staff run on. ChatGPT apps
// live on the operator's ChatGPT account, so only Codex reaches them.

export class OfficeConnectors implements ConnectorRuntime {
  constructor(
    private readonly options: {
      /** Codex's connectors, for ChatGPT apps; null when the office doesn't run Codex. */
      apps: ConnectorRuntime | null;
      mcp: McpServiceConnectors;
    },
  ) {}

  async configure(endpoint: ServiceEndpoint, secrets: import("@aihub/shared").ConnectionSecrets) {
    const target = this.route(endpoint);
    if (!target.configure) throw new Error("This connector cannot store credentials.");
    await target.configure(endpoint, secrets);
  }

  async apps(): Promise<RuntimeApp[]> {
    return this.appsRuntime().apps();
  }

  inspect(endpoint: ServiceEndpoint) {
    return this.route(endpoint).inspect(endpoint);
  }

  signIn(endpoint: ServiceEndpoint) {
    return this.route(endpoint).signIn(endpoint);
  }

  call(endpoint: ServiceEndpoint, tool: string, args: Record<string, unknown>) {
    return this.route(endpoint).call(endpoint, tool, args);
  }

  async finishSignIn(query: Record<string, string | undefined>): Promise<SignInReturn> {
    return this.options.mcp.finishSignIn?.(query) ?? { ok: false, error: "AiHub runs no sign-ins of its own.", endpoint: null };
  }

  async forget(endpoint: ServiceEndpoint): Promise<void> {
    if (endpoint.kind !== "app") await this.options.mcp.forget?.(endpoint);
  }

  async close(): Promise<void> {
    // Codex's side closes with the runtime.
    await this.options.mcp.close?.();
  }

  private route(endpoint: ServiceEndpoint): McpServiceConnectors {
    return endpoint.kind === "app" ? this.appsRuntime() : this.options.mcp;
  }

  private appsRuntime(): ConnectorRuntime {
    if (!this.options.apps) throw new Error("ChatGPT apps are reached through Codex, which this office doesn't run.");
    return this.options.apps;
  }
}
