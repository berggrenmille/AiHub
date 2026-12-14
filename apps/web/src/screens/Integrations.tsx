import { useEffect, useState } from "react";
import { importServers, nativeServices, type Agent, type AppListing, type IntegrationInput, type NativeId, type Service, type ServiceGrant } from "@aihub/shared";
import { serviceSetup, grantOperation, revokeServiceGrant, browseApps, connectService, errorText } from "../api.ts";
import type { ServiceCardActions } from "../components/ChatPanel.tsx";
import type { SetupRoute } from "../components/ConnectionChoices.tsx";
import { ServiceCard, ServiceActions, OperationList } from "../components/ServiceCard.tsx";
import { sortedOperations, describeOperation, SERVICE_STATUS_LABELS } from "../lib/access.ts";
import { Icon } from "../components/Icon.tsx";
import "./integrations.css";

const presets = [
  ["Microsoft Learn", "https://learn.microsoft.com/api/mcp"],
  ["GitHub", "https://api.githubcopilot.com/mcp/"],
  ["Linear", "https://mcp.linear.app/mcp"],
  ["Notion", "https://mcp.notion.com/mcp"],
  ["Jira & Confluence", "https://mcp.atlassian.com/v1/mcp"],
] as const;
const paths = [
  ["remote", "Remote MCP", "Connect a server by URL"],
  ["local", "Local MCP", "Run a trusted program on this computer"],
  ["import", "Import JSON", "Review an existing mcpServers configuration"],
  ["apps", "ChatGPT apps", "Browse apps through Codex"],
] as const;
type Page = SetupRoute | "connected";
type Candidate = IntegrationInput | { kind: "app"; app: string; account?: string; name: string };
type Props = {
  initial?: SetupRoute;
  services: Service[];
  actions: ServiceCardActions;
  agents: Agent[];
  grants: ServiceGrant[];
  nameOf(id: string): string;
  onRemove(id: string): Promise<void>;
  onAccess(): void;
};

function target(item: Candidate) {
  switch (item.kind) {
    case "native": return nativeServices[item.native].name + " · " + nativeServices[item.native].scope;
    case "local_mcp": return JSON.stringify([item.command, ...item.args]);
    case "app": return "ChatGPT via Codex" + (item.account ? " · " + item.account : "");
    case "remote_mcp": return item.url;
  }
}
function pairs(value: string) {
  if (!value.trim()) return undefined;
  const result = Object.create(null) as Record<string, string>;
  for (const line of value.split(/\r?\n/).filter(Boolean)) {
    const split = line.indexOf("=");
    if (split < 1 || !line.slice(split+1)) throw new Error("Use one NAME=value per line.");
    result[line.slice(0,split).trim()] = line.slice(split+1);
  }
  return result;
}

export function Integrations({ agents, services, actions, grants, nameOf, initial, onAccess, onRemove }: Props) {
  const [registration, setRegistration] = useState<Awaited<ReturnType<typeof serviceSetup>>>();
  useEffect(() => { void serviceSetup().then(setRegistration).catch(() => undefined); }, []);
  const active = services.filter(s => !["declined", "removed"].includes(s.status));
  const [page, setPage] = useState<Page>(initial ?? (active.length ? "connected" : "discover"));
  const [preset, setPreset] = useState<readonly [string,string]>();
  const [auth, setAuth] = useState("auto");
  const [review, setReview] = useState<Candidate[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [remove, setRemove] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [apps, setApps] = useState<AppListing[]>([]);
  const [query, setQuery] = useState("");
  const item = review[0];
  const direct = Object.hasOwn(nativeServices, page) ? nativeServices[page as NativeId] : null;
  const registered = (google: boolean) => google ? registration?.google : registration?.microsoft;
  const google = page === "googleCalendar" || page === "gmail";
  const go = (next: Page, template?: readonly [string,string]) => {
    setPage(next); setReview([]); setConfirm(false); setError(""); setRemove(""); setPreset(template);
    setAuth(template?.[0] === "GitHub" ? "bearer" : "auto");
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await action(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  function prepare(form: HTMLFormElement) {
    const data = new FormData(form);
    const field = (k: string) => String(data.get(k) ?? "").trim();
    const name = field("name");
    setError("");
    try {
      if (page === "import") setReview(importServers(field("config")));
      else if (page === "local") {
        const args = field("args").split(/\r?\n/).filter(Boolean);
        setReview([{ kind: "local_mcp", name, command: field("command"), args, env: pairs(field("env")) }]);
      } else if (page === "remote") {
        const headers = auth === "bearer" ? { Authorization: "Bearer " + field("token") }
          : auth === "api" ? { [field("header")]: field("token") } : auth === "headers" ? pairs(field("headers")) : undefined;
        setReview([{ kind: "remote_mcp", name, url: field("url"), headers, auth: headers ? "headers" : auth === "none" ? "none" : "auto" }]);
      } else if (direct) {
        setReview([{ kind: "native", name, native: page as NativeId, clientId: field("client") || undefined, clientSecret: field("secret") || undefined }]);
      }
    } catch (e) { setError(errorText(e)); }
  }
  const advance = () => {
    if (review.length === 1) go("connected");
    else { setReview(review.slice(1)); setConfirm(false); setError(""); }
  };
  const save = () => run(async () => {
    if (!item) return;
    await connectService(item.kind === "app" ? { kind: "app", app: item.app, account: item.account } : item, confirm);
    advance();
  });
  const tile = (route: Page, title: string, subtitle: string, template?: readonly [string,string]) =>
    <button className="integration-tile" key={title} type="button" onClick={() => go(route, template)}>
      <Icon name={route === "local" || route === "import" ? "code" : "plug"} size={19} />
      <span><strong>{title}</strong><small>{subtitle}</small></span><Icon name="chevron" size={14} />
    </button>;
  return <section className="integrations">
    <div><h2>Integrations</h2><p className="muted small">Connect once. Review employee permissions in Access.</p></div>
    <div className="button-row">
      <button className="button small" aria-pressed={page === "connected"} disabled={busy} onClick={() => go("connected")}>My connections · {active.length}</button>
      <button className="button small" aria-pressed={page !== "connected"} disabled={busy} onClick={() => go("discover")}>Add integration</button>
      <button className="button ghost small" onClick={onAccess}>Manage access</button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {item ? <section className="card integration-form">
      <p className="eyebrow">Review connection{review.length > 1 && ` · ${review.length} remaining`}</p>
      <h3>{item.name}</h3>
      <code>{target(item)}</code>
      {item.kind === "remote_mcp" && <p>{item.auth === "headers" ? "Headers · " + Object.keys(item.headers ?? {}).join(", ") : item.auth === "auto" ? "Automatic OAuth if required" : "No authentication"}</p>}
      {item.kind === "local_mcp" && <>
        <p>Environment · {Object.keys(item.env ?? {}).join(", ") || "SDK defaults"}</p>
        <label className="integration-confirm"><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} />
          I trust this program to run outside the sandbox with my access to files and the network.</label>
      </>}
      <p className="small muted">This adds no staff grants. Existing office-wide permissions still apply. Credentials belong in the vault. Server addresses and command arguments are visible to staff.</p>
      <div className="button-row"><button type="button" className="button primary" disabled={busy || (item.kind === "local_mcp" && !confirm)} onClick={save}>
        {busy ? "Checking…" : item.kind === "app" ? "Review operations" : item.kind === "local_mcp" ? "Run and connect" : "Add connection"}</button>
        {page === "import" && <button className="button" disabled={busy} onClick={advance}>Skip</button>}
        <button className="button ghost" disabled={busy} onClick={() => go("discover")}>Cancel</button></div>
    </section> : page === "connected" ? <>
      {!active.length && <p>No connections yet. Add a service to make it available to your office.</p>}
      {active.map(service => {
        const held = grants.filter(g => g.serviceId === service.id);
        const signIn = () => actions.signIn(service.id);
        const refresh = () => actions.refresh(service.id);
        return service.status === "proposed" ? <ServiceCard key={service.id} service={service} intro={service.detail ?? "Review this service"}
          onApprove={ticks => actions.approve(service.id, ticks)} onDecline={() => actions.decline(service.id)} onSignIn={signIn} onRefresh={refresh} /> :
          <article className="card integration-form" key={service.id}>
            <div className="button-row"><h3>{service.name}</h3><span className={`pill service-status status-${service.status}`}>{SERVICE_STATUS_LABELS[service.status]}</span></div>
            <small>{service.native ? "Direct · Read only" : service.kind === "app" ? "ChatGPT · Codex required" : service.kind === "local_mcp" ? "Local MCP" : "Remote MCP"} · {service.where}</small>
            {service.detail && service.status !== "connected" && <p>{service.detail}</p>}
            <OperationList service={service} />
            <details><summary>Staff grants · {held.length}</summary>
              {held.map(g => <div key={g.id} className="button-row"><span>{nameOf(g.agentId)} · {g.operation} · {g.lastUsedAt ? new Date(g.lastUsedAt).toLocaleString() : "Unused"}</span>
                <button className="link-button" disabled={busy} onClick={() => run(() => revokeServiceGrant(g.id))}>Revoke</button></div>)}
              {service.status === "connected" && <GrantForm key={service.checkedAt} service={service} agents={agents} grants={held} />}
            </details>
            <ServiceActions service={service} onSignIn={signIn} onRefresh={refresh}/>
            <div className="button-row">
              {remove === service.id ? <>
                <button disabled={busy} className="button small" onClick={() => run(() => onRemove(service.id))}>Disconnect and revoke access</button>
                <button className="button ghost small" onClick={() => setRemove("")}>Cancel</button>
              </> : <button className="link-button" onClick={() => setRemove(service.id)}>Disconnect</button>}
              {service.checkedAt && <small>Checked {new Date(service.checkedAt).toLocaleString()}</small>}
            </div>
          </article>;
      })}
    </> : page === "discover" ? <>
      <div className="integration-grid">{paths.map(([route,title,desc]) => tile(route,title,desc))}</div>
      <h3>Direct accounts</h3>
      <p className="small muted">Read only · Sign in with an existing application registration or supply your own.</p>
      <div className="integration-grid">{Object.entries(nativeServices).map(([id,s]) => tile(id as NativeId,s.name,id === "gmail" || id === "microsoftMail" ? "Inbox headers" : "Primary calendar"))}</div>
      <h3>Server templates</h3>
      <p className="small muted">Review the endpoint and authentication before connecting. Availability depends on your account and the server’s client support.</p>
      <div className="integration-grid">{presets.map(p => tile("remote", p[0], new URL(p[1]).hostname,p))}</div>
    </> : page === "apps" ? <section className="card integration-form">
      <h3>ChatGPT apps</h3>
      <p className="muted small">Browsing asks Codex for available apps and linked accounts. These connections depend on your ChatGPT sign-in.</p>
      <button className="button" disabled={busy} onClick={() => run(async () => { setApps((await browseApps()).apps); })}>{busy ? "Looking up apps…" : "Load apps"}</button>
      {!!apps.length && <><input type="search" placeholder="Search apps" aria-label="Search apps" value={query} onChange={e => setQuery(e.target.value)}/>
      {apps.filter(a => a.name.toLowerCase().includes(query.toLowerCase())).sort((a,b) => +b.connected - +a.connected).slice(0,30).flatMap(a =>
        (a.accounts.length ? a.accounts : [undefined]).map(account => <button key={a.id + account} className="button" onClick={() => setReview([{ name: a.name, kind: "app", app: a.id, account }])}>{a.name} · {account ?? (a.connected ? "Linked" : "Connect")}</button>))}
      </>}
    </section> : <form key={page} className="card integration-form" autoComplete="off" onSubmit={e => { e.preventDefault(); prepare(e.currentTarget); }}>
      <h3>{direct?.name ?? paths.find(([id]) => id === page)?.[1]}</h3>
      {page !== "import" && <label>Connection name<input required name="name" maxLength={60} defaultValue={direct?.name ?? preset?.[0]} placeholder="Work calendar"/></label>}
      {page === "remote" && <>
        <label>Server URL<input required type="url" name="url" defaultValue={preset?.[1]} placeholder="https://example.com/mcp"/></label>
        <label>Authentication<select value={auth} onChange={e => setAuth(e.target.value)}>
          <option value="auto">Automatic OAuth</option><option value="none">None</option><option value="bearer">Bearer token</option><option value="api">API key</option><option value="headers">Custom headers</option>
        </select></label>
        {auth === "api" && <label>Header name<input required name="header" defaultValue="X-API-Key"/></label>}
        {["api","bearer"].includes(auth) && <label>{auth === "api" ? "API key" : "Bearer token"}<input name="token" type="password" required /></label>}
        {auth === "headers" && <label>Headers · one NAME=value per line<textarea required name="headers" spellCheck={false}/></label>}
      </>}
      {page === "local" && <>
        <label>Program<input name="command" required placeholder="node"/></label>
        <label>Arguments · one per line<textarea name="args" placeholder="Absolute path to your MCP server" /></label>
        <label>Environment · one NAME=value per line<textarea name="env" spellCheck={false}/></label>
      </>}
      {page === "import" && <><p>Review and approve each entry individually. Use absolute paths. Variable references are literal.</p>
        <label>Server configuration<textarea required name="config" rows={8} spellCheck={false} placeholder={'{"mcpServers":{"Work":{"url":"https://example.com/mcp"}}}'} /></label></>}
      {direct && <>
        <p>{google ? "Google" : "Microsoft"} · {page === "gmail" || page === "microsoftMail" ? "Read recent inbox headers without message bodies." : "Read primary calendar events. No changes to meetings."}</p>
        <small>Read permission · {direct.scope}</small>
        {registered(google) ? <p>This office has an OAuth application configured. Add the connection, then choose Sign in.</p> : <>
          <p>Register a desktop OAuth client with this callback URL. After adding your connection, choose Sign in.</p>
          <code>{registration?.callback ?? "Loading callback address…"}</code>
          <label>Application client ID<input name="client" required /></label>
          {google && <label>Desktop client secret<input type="password" name="secret" required /></label>}
        </>}
      </>}
      <div className="button-row">
        <button className="button primary">Review connection</button>
        <button className="button ghost" type="button" onClick={() => go("discover")}>Back</button>
      </div>
    </form>}
  </section>;
}

function GrantForm({ service, agents, grants }: Pick<Props, "agents" | "grants"> & { service: Service }) {
  const staff = agents.filter(a => a.role === "supervisor" && a.profile === "data");
  const [agent, setAgent] = useState("");
  const [operation, setOperation] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!staff.length) return <p className="small muted">Ask Vera to set up a supervisor before granting operations.</p>;
  const available = sortedOperations(service.operations.filter(o => !grants.some(g => g.agentId === agent && g.operation === o.name)));
  const selected = available.find(o => o.name === operation);
  const risk = service.kind === "local_mcp" || selected?.label !== "reads" || selected.openWorld;
  return <form className="integration-form" onSubmit={async e => {
    e.preventDefault();
    if (busy || !agent || !selected || (risk && !ack)) return;
    setBusy(true); setError("");
    try { await grantOperation(service, agent, operation, ack); setOperation(""); setAck(false); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }}>
    <label>Supervisor<select required value={agent} onChange={e => { setAgent(e.target.value); setOperation(""); setAck(false); }}>
      <option value="">Choose staff</option>{staff.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select></label>
    <label>Operation<select required value={operation} disabled={!agent} onChange={e => { setOperation(e.target.value); setAck(false); }}>
      <option value="">{available.length ? "Choose an operation" : "No new operations"}</option>
      {available.map(o => <option key={o.name} value={o.name}>{o.name} · {describeOperation(o)}</option>)}
    </select></label>
    {selected && <>
      <small>{selected.description}</small>
      <p className="small">This allows the operation with any valid arguments. Existing mandate limits still apply.</p>
      {risk && <label className="integration-confirm"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} />
        I accept that this operation may change records, share data outside the office or run a local program.</label>}
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button primary small" disabled={!selected || !agent || busy || (risk && !ack)}>Grant operation</button>
  </form>;
}
