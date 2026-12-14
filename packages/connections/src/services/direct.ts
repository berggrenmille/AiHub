import { randomBytes, createHash } from "node:crypto";
import { nativeServices, type ConnectionSecrets, type NativeId } from "@aihub/shared";
import type { ServiceEndpoint, RuntimeServiceTool, SignInReturn } from "@aihub/runtimes/types";
import type { CredentialVault } from "./credentials.ts";

type Remote = Extract<ServiceEndpoint, { kind: "remote_mcp" }>;
type Account = ConnectionSecrets & { access?: string; refresh?: string; expires?: number };
type Result = { ok: boolean; error: string | null };
interface Pending {
  endpoint: Remote;
  verifier: string;
  settle: (result: Result) => void;
}

const google = (id: NativeId) => id === "googleCalendar" || id === "gmail";
const microsoft = "https://login.microsoftonline.com/common/oauth2/v2.0/";
const key = (e: Remote) => `integration:${e.server}`;
const nonce = () => randomBytes(32).toString("base64url");
const calendar = (id: NativeId) => id === "outlook" || id === "googleCalendar";

function tool(id: NativeId): RuntimeServiceTool {
  const date = { type: "string", description: "ISO timestamp with timezone" };
  return {
    name: calendar(id) ? "list_events" : "list_messages",
    title: calendar(id) ? "Read calendar" : "Read message headers",
    description: calendar(id) ? "List up to 100 events on the primary calendar in a time range of up to 31 days." : "List metadata for up to 10 recent inbox messages. No bodies or attachments.",
    inputSchema: { type: "object", properties: calendar(id) ? { start: date, end: date } : {},
      required: calendar(id) ? ["start", "end"] : [], additionalProperties: false },
    outputSchema: null, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  };
}

/** Fixed read operations. Models never supply URLs, credentials, API paths or OAuth scopes. */
export class DirectAccounts {
  private pending = new Map<string, Pending>();
  private removed = new Set<string>();
  private refreshes = new Map<string, Promise<Account>>();

  constructor(private vault: CredentialVault, private redirect: string, private request: typeof fetch = fetch) {}

  private async account(e: Remote) {
    const saved = await this.vault.read<Account>(key(e));
    if (!saved?.clientId || !e.native || this.removed.has(e.server)) throw new Error("Missing registration. Reconnect in Integrations.");
    return saved;
  }

  async signIn(e: Remote) {
    const account = await this.account(e);
    const id = e.native!;
    const state = "direct-" + nonce();
    const verifier = nonce();
    const url = new URL(google(id) ? "https://accounts.google.com/o/oauth2/v2/auth" : microsoft + "authorize");
    url.search = new URLSearchParams({
      response_type: "code", client_id: account.clientId!, redirect_uri: this.redirect, state,
      code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      scope: nativeServices[id].scope + (google(id) ? "" : " offline_access"),
      ...(google(id) ? { access_type: "offline", prompt: "consent" } : { prompt: "select_account" }),
    }).toString();
    this.cancel(e.server);
    const done = new Promise<Result>(resolve => {
      const timer = setTimeout(() => {
        this.pending.delete(state);
        resolve({ ok: false, error: "Sign-in expired." });
      }, 600000);
      timer.unref();
      this.pending.set(state, { endpoint: e, verifier, settle: value => { clearTimeout(timer); resolve(value); } });
    });
    return { url: url.href, done };
  }

  async finish(query: Record<string, string | undefined>): Promise<SignInReturn> {
    const pending = this.pending.get(query.state!);
    if (!pending) return { ok: false, endpoint: null, error: "Unknown or expired sign-in." };
    this.pending.delete(query.state!);
    const { endpoint } = pending;
    let result: Result;
    try {
      if (!query.code || query.error) throw new Error();
      await this.exchange(endpoint, { grant_type: "authorization_code", code: query.code, code_verifier: pending.verifier, redirect_uri: this.redirect });
      result = { ok: true, error: null };
    } catch {
      result = { ok: false, error: "Sign-in failed. Check consent, application registration and the callback URL." };
    }
    pending.settle(result);
    return { ...result, endpoint };
  }

  private cancel(server?: string) {
    for (const [state, flow] of this.pending) {
      if (server && flow.endpoint.server !== server) continue;
      this.pending.delete(state);
      flow.settle({ ok: false, error: "Sign-in cancelled." });
    }
  }

  forget(e: Remote) {
    this.removed.add(e.server);
    this.cancel(e.server);
    this.vault.delete(key(e));
  }

  close() { this.cancel(); }

  private async exchange(e: Remote, params: Record<string, string>): Promise<Account> {
    const current = await this.account(e);
    const { clientId, clientSecret } = current;
    const response = await this.request(google(e.native!) ? "https://oauth2.googleapis.com/token" : microsoft + "token", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
      body: new URLSearchParams({ client_id: clientId!, ...(clientSecret && { client_secret: clientSecret }), ...params }),
    });
    if (!response.ok) throw new Error("Signed out. Connect the account again.");
    const tokens = await response.json() as { access_token?: string; refresh_token?: string; expires_in?: number };
    if (!tokens.access_token || this.removed.has(e.server)) throw new Error("Signed out.");
    const saved = { clientId, clientSecret, access: tokens.access_token, refresh: tokens.refresh_token ?? params.refresh_token,
      expires: Date.now() + (tokens.expires_in ?? 3600) * 1000 };
    await this.vault.write(key(e), saved);
    if (this.removed.has(e.server)) this.vault.delete(key(e));
    return saved;
  }

  private async access(e: Remote) {
    const a = await this.account(e);
    if (a.access && (a.expires ?? 0) > Date.now() + 60000) return a.access;
    if (!a.refresh) return;
    let refreshing = this.refreshes.get(e.server);
    if (!refreshing) {
      refreshing = this.exchange(e, { grant_type: "refresh_token", refresh_token: a.refresh })
        .finally(() => this.refreshes.delete(e.server));
      this.refreshes.set(e.server, refreshing);
    }
    return (await refreshing).access;
  }

  async inspect(e: Remote) {
    const signedIn = !!(await this.access(e).catch(() => undefined));
    return { signedIn, tools: [tool(e.native!)], accounts: [], error: null };
  }

  async call(e: Remote, name: string, args: Record<string, unknown>) {
    const id = e.native!;
    if (this.removed.has(e.server) || name !== tool(id).name) throw new Error("Unknown direct operation.");
    const url = new URL(nativeServices[id].url);
    if (calendar(id)) {
      const start = Date.parse(String(args.start)), end = Date.parse(String(args.end));
      if (!(end > start && end - start <= 31 * 86400000)) throw new Error("Choose a date range of up to 31 days.");
      const from = new Date(start).toISOString(), until = new Date(end).toISOString();
      url.search = new URLSearchParams(id === "outlook" ?
        { startDateTime: from, endDateTime: until, "$top": "100", "$select": "id,subject,start,end,showAs,isCancelled", "$orderby": "start/dateTime" } :
        { timeMin: from, timeMax: until, singleEvents: "true", orderBy: "startTime", maxResults: "100", fields: "nextPageToken,items(id,summary,start,end,status,transparency)" }).toString();
    } else if (id === "gmail") {
      url.search = "maxResults=10&labelIds=INBOX";
    } else {
      url.pathname = "/v1.0/me/mailFolders/inbox/messages";
      url.search = "$top=10&$select=id,subject,from,receivedDateTime,isRead&$orderby=receivedDateTime%20desc";
    }
    const token = await this.access(e);
    if (!token) throw new Error("Signed out. Reconnect this account.");
    const get = async (target: URL) => {
      const response = await this.request(target, { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(20000) });
      if ([401,403].includes(response.status)) {
        const saved = await this.account(e);
        if (saved.access === token) {
          await this.vault.write(key(e), { clientId: saved.clientId, clientSecret: saved.clientSecret });
          if (this.removed.has(e.server)) this.vault.delete(key(e));
        }
        throw new Error("Unauthorized. Check account consent.");
      }
      if (!response.ok) throw new Error(`Account read failed (HTTP ${response.status}).`);
      return await response.json() as Record<string, unknown>;
    };
    const result = await get(url);
    let records = result.value ?? result.items ?? [];
    if (id === "gmail" && Array.isArray(result.messages)) {
      records = await Promise.all(result.messages.slice(0, 10).map(async message => {
        if (!/^[a-z0-9]+$/i.test(message.id)) throw new Error("Invalid message reference.");
        const detail = new URL(url);
        detail.pathname += "/" + message.id;
        detail.search = "format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&fields=id,payload(headers)";
        return get(detail);
      }));
    }
    return { ok: true, text: "Read complete.", structured: { records, more: !!(result.nextPageToken || result["@odata.nextLink"]) } };
  }
}
