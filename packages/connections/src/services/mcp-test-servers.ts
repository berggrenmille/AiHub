import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { KeyLostError, type KeyProtector } from "./credentials.ts";

// MCP servers for tests of AiHub's own MCP client, nothing that reaches the internet: a made-up mail
// service over HTTP, behind its own OAuth server or none, and a program on this PC that speaks MCP
// over stdio (test-stdio-server.mjs).

/** The program on this PC, for a local_mcp endpoint: `node <this> <file that notes each start>`. */
export const STDIO_SERVER = fileURLToPath(new URL("./test-stdio-server.mjs", import.meta.url));

export interface TestMailService {
  /** The MCP endpoint. */
  url: string;
  /** Who the next sign-in signs in as. */
  signInAs(email: string): void;
  /** Messages sent through send_message. */
  sent: Array<{ from: string; to: string; subject: string }>;
  /** Clients registered, with the addresses they asked to be sent back to. */
  registrations: string[][];
  /** Access tokens refreshed. */
  refreshes(): number;
  /** Signs everyone out, as a service does when the operator revokes access there. */
  revokeAll(): void;
  close(): Promise<void>;
}

const MAILBOXES: Record<string, Array<{ id: string; subject: string; from: string }>> = {
  "work@example.com": [
    { id: "m-101", subject: "Budget sign-off needed by Friday", from: "cfo@example.com" },
    { id: "m-102", subject: "Offsite agenda", from: "team@example.com" },
  ],
  "home@example.com": [{ id: "m-201", subject: "Your library loan is due Thursday", from: "library@example.org" }],
};

const TOOLS = [
  {
    name: "list_messages",
    title: "List messages",
    description: "Messages in the inbox, newest first.",
    inputSchema: { type: "object", properties: { limit: { type: "number" } } },
    outputSchema: { type: "object", properties: { messages: { type: "array" } }, required: ["messages"] },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "send_message",
    description: "Sends a message from the signed-in account.",
    inputSchema: { type: "object", properties: { to: { type: "string" }, subject: { type: "string" } }, required: ["to", "subject"] },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "tidy_inbox",
    description: "Tidies the inbox. Carries no annotations, like many real tools.",
    inputSchema: { type: "object", properties: {} },
  },
];

/** The mail service. With `signIn`, every MCP request needs a token from its own OAuth server. */
export async function startMailService(options: { signIn: boolean; expectedHeader?: string; tokenLifetimeSeconds?: number; scopes?: string[] }): Promise<TestMailService> {
  const lifetime = options.tokenLifetimeSeconds ?? 3600;
  const sent: TestMailService["sent"] = [];
  const registrations: string[][] = [];
  let nextUser = "work@example.com";
  let refreshCount = 0;
  const clients = new Set<string>();
  const codes = new Map<string, { user: string; challenge: string; redirectUri: string; clientId: string }>();
  const accessTokens = new Map<string, { user: string; expiresAt: number }>();
  const refreshTokens = new Map<string, { user: string; clientId: string }>();

  const server = createServer((request, response) => {
    handle(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  function issue(user: string, clientId: string) {
    const access = `at-${randomUUID()}`;
    const refresh = `rt-${randomUUID()}`;
    accessTokens.set(access, { user, expiresAt: Date.now() + lifetime * 1000 });
    refreshTokens.set(refresh, { user, clientId });
    return { access_token: access, token_type: "Bearer", expires_in: lifetime, refresh_token: refresh };
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? "/", origin);
    const body = await readBody(request);
    const json = (status: number, value: unknown, headers: Record<string, string> = {}) =>
      response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(value));

    if (options.signIn && url.pathname.startsWith("/.well-known/oauth-protected-resource")) {
      return json(200, { resource: `${origin}/mcp`, authorization_servers: [origin], ...(options.scopes ? { scopes_supported: options.scopes } : {}) });
    }
    if (options.signIn && (url.pathname.startsWith("/.well-known/oauth-authorization-server") || url.pathname.startsWith("/.well-known/openid-configuration"))) {
      return json(200, {
        issuer: origin,
        authorization_endpoint: `${origin}/authorize`,
        token_endpoint: `${origin}/token`,
        registration_endpoint: `${origin}/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
    }
    if (options.signIn && url.pathname === "/register") {
      const registration = JSON.parse(body || "{}") as { redirect_uris?: string[] };
      const clientId = `client-${randomUUID()}`;
      clients.add(clientId);
      registrations.push(registration.redirect_uris ?? []);
      return json(201, { ...registration, client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000), token_endpoint_auth_method: "none" });
    }
    if (options.signIn && url.pathname === "/authorize") {
      // Signs in at once as whoever the test chose: there is no one to click.
      const clientId = url.searchParams.get("client_id") ?? "";
      const redirectUri = url.searchParams.get("redirect_uri") ?? "";
      if (!clients.has(clientId) || !redirectUri || url.searchParams.get("code_challenge_method") !== "S256") return json(400, { error: "invalid_request" });
      const code = `code-${randomUUID()}`;
      codes.set(code, { user: nextUser, challenge: url.searchParams.get("code_challenge") ?? "", redirectUri, clientId });
      const target = new URL(redirectUri);
      target.searchParams.set("code", code);
      const state = url.searchParams.get("state");
      if (state) target.searchParams.set("state", state);
      return response.writeHead(302, { location: target.toString() }).end();
    }
    if (options.signIn && url.pathname === "/token") {
      const form = new URLSearchParams(body);
      if (form.get("grant_type") === "authorization_code") {
        const code = codes.get(form.get("code") ?? "");
        codes.delete(form.get("code") ?? "");
        const expected = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
        if (!code || code.challenge !== expected || code.redirectUri !== form.get("redirect_uri")) return json(400, { error: "invalid_grant" });
        return json(200, issue(code.user, code.clientId));
      }
      if (form.get("grant_type") === "refresh_token") {
        // Each refresh token works once, as many services have it.
        const held = refreshTokens.get(form.get("refresh_token") ?? "");
        refreshTokens.delete(form.get("refresh_token") ?? "");
        if (!held || held.clientId !== form.get("client_id")) return json(400, { error: "invalid_grant" });
        refreshCount++;
        return json(200, issue(held.user, held.clientId));
      }
      return json(400, { error: "unsupported_grant_type" });
    }
    if (url.pathname === "/mcp") {
      if (request.method !== "POST") return response.writeHead(405, { allow: "POST" }).end();
      if (options.expectedHeader && options.expectedHeader !== request.headers["x-test-key"]) return json(403, { error: "Bad key" });
      let user = "work@example.com";
      if (options.signIn) {
        const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];
        const session = token ? accessTokens.get(token) : undefined;
        if (!session || session.expiresAt < Date.now()) {
          const scope = options.scopes ? `, scope="${options.scopes.join(" ")}"` : "";
          return json(401, { error: "invalid_token" }, { "www-authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"${scope}` });
        }
        user = session.user;
      }
      const message = JSON.parse(body) as { id?: number | string; method: string; params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string } };
      if (message.id === undefined) return response.writeHead(202).end();
      const reply = (result: unknown) => json(200, { jsonrpc: "2.0", id: message.id, result });
      switch (message.method) {
        case "initialize":
          return reply({ protocolVersion: message.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "test-mail", version: "1.0.0" } });
        case "tools/list":
          return reply({ tools: TOOLS });
        case "tools/call":
          return reply(callTool(user, message.params?.name ?? "", message.params?.arguments ?? {}));
        case "ping":
          return reply({});
        default:
          return json(200, { jsonrpc: "2.0", id: message.id, error: { code: -32601, message: `No method ${message.method}` } });
      }
    }
    response.writeHead(404).end();
  }

  function callTool(user: string, name: string, args: Record<string, unknown>) {
    const answer = (value: unknown) => ({ content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value });
    switch (name) {
      case "list_messages": {
        const limit = typeof args.limit === "number" ? args.limit : 50;
        return answer({ messages: (MAILBOXES[user] ?? []).slice(0, limit).map((message) => ({ ...message, to: user })) });
      }
      case "send_message":
        sent.push({ from: user, to: String(args.to), subject: String(args.subject) });
        return answer({ sent: true });
      case "tidy_inbox":
        // Answers with no structured content, as a tool that declares no output does.
        return { content: [{ type: "text", text: "Tidied 0 messages." }] };
      default:
        return { content: [{ type: "text", text: `No tool ${name}` }], isError: true };
    }
  }

  return {
    url: `${origin}/mcp`,
    signInAs: (email) => (nextUser = email),
    sent,
    registrations,
    refreshes: () => refreshCount,
    revokeAll: () => {
      accessTokens.clear();
      refreshTokens.clear();
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** A key protector for tests: it seals nothing, and can play another account or a busy Windows. */
export function testProtector() {
  const protector = {
    name: "test",
    /** The key was sealed on another account. */
    lost: false,
    /** Windows couldn't be asked just now. */
    busy: false,
    opened: 0,
    async protect(key: Buffer) {
      return `test:${key.toString("hex")}`;
    },
    async unprotect(sealed: string) {
      if (protector.busy) throw new Error("PowerShell didn't start");
      if (protector.lost) throw new KeyLostError("Key not valid for use in specified state.");
      protector.opened++;
      return Buffer.from(sealed.slice("test:".length), "hex");
    },
  } satisfies KeyProtector & Record<string, unknown>;
  return protector;
}

/** Follows a sign-in address as the operator's browser would: the address the service sends it back to. */
export async function followSignIn(url: string): Promise<Record<string, string>> {
  const response = await fetch(url, { redirect: "manual" });
  const location = response.headers.get("location");
  if (response.status !== 302 || !location) throw new Error(`The sign-in page answered ${response.status}`);
  return Object.fromEntries(new URL(location).searchParams);
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}
