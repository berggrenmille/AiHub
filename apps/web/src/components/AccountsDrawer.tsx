import { useEffect, useId, useState, type FormEvent } from "react";
import type { AccountSignInResponse, AccountStatus, Agent, ModelChoice, ModelOption, OfficeDefault, RuntimeStatus } from "@aihub/shared";
import { errorText } from "../api.ts";
import { defaultModel, resolveChoice } from "../lib/models.ts";
import { Icon } from "./Icon.tsx";

// Model accounts (DESIGN.md › Architecture): the operator signs in to each provider staff can run on,
// such as Codex and Claude, and picks the office default. No provider is required: the office runs on
// whichever is signed in. The provider's own page takes the password; AiHub never sees it.

interface AccountsDrawerProps {
  runtime: RuntimeStatus | null;
  agents: Agent[];
  models: ModelOption[] | null;
  officeDefault: OfficeDefault | null;
  /** What workers run on, or null for each to start on its supervisor's model. */
  workerModel: ModelChoice | null;
  onLoadModels(): Promise<unknown>;
  onSignIn(provider: string): Promise<AccountSignInResponse>;
  onSubmitCode(provider: string, code: string): Promise<void>;
  onCancel(provider: string): Promise<void>;
  onSignOut(provider: string): Promise<void>;
  onSetDefault(choice: OfficeDefault): Promise<void>;
  onSetWorkerModel(choice: ModelChoice | null): Promise<void>;
  onSetModel(agentId: string, model: string): Promise<void>;
  onClose(): void;
}

/** Every provider, or those staff run on from a daemon that doesn't list the rest. */
export function accountsOf(runtime: RuntimeStatus | null): AccountStatus[] {
  if (!runtime) return [];
  return runtime.accounts ?? (runtime.providers ?? []).map((provider) => ({ ...provider, inUse: true, manageable: false, signingIn: null }));
}

export function AccountsDrawer(props: AccountsDrawerProps) {
  const { runtime, agents, models, officeDefault, onLoadModels } = props;
  const id = useId();
  const accounts = accountsOf(runtime);

  useEffect(() => {
    if (models === null) void onLoadModels().catch(() => undefined);
  }, [models, onLoadModels]);

  const providerOf = (agent: Agent) => (models ? resolveChoice(agent, models)?.option.provider : undefined);
  const staffOn = (provider: string) => agents.filter((agent) => providerOf(agent) === provider);
  const office = models ? defaultModel(models) : null;

  return (
    <aside className="drawer accounts-drawer" aria-labelledby={`${id}-title`}>
      <header className="drawer-head">
        <span className="drawer-icon" aria-hidden="true">
          <Icon name="user" size={20} />
        </span>
        <div className="drawer-title">
          <h2 id={`${id}-title`}>Model accounts</h2>
          <p className="muted small">The plans your staff run on. Sign in to one or more; none is required.</p>
        </div>
        <button type="button" className="icon-button" onClick={props.onClose} title="Close model accounts">
          <Icon name="close" />
          <span className="visually-hidden">Close model accounts</span>
        </button>
      </header>
      <div className="drawer-body accounts-body">
        {runtime === null ? (
          <p className="muted">Asking the providers who is signed in…</p>
        ) : (
          <ul className="plain-list account-list">
            {accounts.map((account) => (
              <AccountRow
                key={account.provider}
                account={account}
                staff={staffOn(account.provider)}
                runsDefault={office?.provider === account.provider}
                {...props}
                accounts={accounts}
                office={office}
              />
            ))}
          </ul>
        )}
        <OfficeDefaultPicker accounts={accounts} models={models} officeDefault={officeDefault} office={office} onSetDefault={props.onSetDefault} />
        <WorkerModelPicker accounts={accounts} models={models} workerModel={props.workerModel} onSet={props.onSetWorkerModel} />
        <p className="muted tiny">Each provider's own page takes your password, in your browser. AiHub keeps the sign-in in its own folder, apart from your personal Codex or Claude Code.</p>
      </div>
    </aside>
  );
}

interface AccountRowProps extends AccountsDrawerProps {
  account: AccountStatus;
  /** Staff who run on this provider now. */
  staff: Agent[];
  /** The office default runs on it. */
  runsDefault: boolean;
  accounts: AccountStatus[];
  office: ModelOption | null;
}

function AccountRow({ account, staff, runsDefault, accounts, models, office, onSignIn, onSubmitCode, onCancel, onSignOut, onSetDefault, onSetModel }: AccountRowProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [code, setCode] = useState("");
  const { provider, signingIn } = account;

  const run = async (what: string, action: () => Promise<unknown>) => {
    setBusy(what);
    setError(null);
    try {
      await action();
      return true;
    } catch (failure) {
      setError(errorText(failure));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const signIn = async () => {
    // Opened now, while the click still counts, so the browser doesn't block it.
    const tab = window.open("", "_blank");
    setConfirming(false);
    const ok = await run("sign-in", async () => {
      const { url } = await onSignIn(provider);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      }
    });
    if (!ok) tab?.close();
  };
  const reopen = () => {
    if (signingIn) window.open(signingIn.url, "_blank", "noopener");
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await run("code", () => onSubmitCode(provider, code))) setCode("");
  };

  // Where staff on a provider that is signed out could go instead: another provider signed in.
  const elsewhere = accounts.find((other) => other.provider !== provider && other.signedIn);
  const target = elsewhere && models ? ((office?.provider === elsewhere.provider ? office : null) ?? defaultModel(models.filter((option) => option.provider === elsewhere.provider))) : null;
  const moveStaff = () =>
    run("move", async () => {
      if (!target) return;
      if (runsDefault) await onSetDefault({ provider: target.provider ?? elsewhere!.provider, model: null });
      // Staff with a model of their own on this provider move one by one; those on the default moved with it.
      for (const agent of staff) if (agent.model !== null) await onSetModel(agent.id, target.id);
    });

  const state = signingIn ? "Signing in…" : account.signedIn ? "Signed in" : account.unavailable ? "Unreachable" : "Signed out";
  const tone = signingIn ? "status-pending" : account.signedIn ? "status-connected" : "status-failed";
  const stuck = !account.signedIn && !signingIn && (staff.length > 0 || runsDefault);
  const using = staff.length ? `${staff.length} staff member${staff.length === 1 ? " runs" : "s run"} on ${provider}` : runsDefault ? `The office default runs on ${provider}` : `No one runs on ${provider}`;

  return (
    <li className="account-row">
      <div className="account-head">
        <strong>{provider}</strong> <span className={`pill ${tone}`}>{state}</span>
      </div>
      {(account.signedIn || account.unavailable) && <p className="muted small">{account.detail}</p>}
      <p className="small">{using}.</p>

      {stuck && (
        <div className="callout warn" role="status">
          <p className="small">
            {staff.length ? `They can't work until ${provider} is signed in.` : `Staff on the default can't work until ${provider} is signed in.`}
          </p>
          {target && (
            <button type="button" className="button small" disabled={busy !== null} onClick={() => void moveStaff()}>
              {busy === "move" ? "Moving…" : `Move them to ${target.name}`}
            </button>
          )}
        </div>
      )}

      {signingIn ? (
        <div className="account-signing">
          <p className="small">
            Finish signing in on {provider}'s page.{" "}
            <button type="button" className="link-button" onClick={reopen}>
              Open the page again
            </button>
          </p>
          {signingIn.takesCode && (
            <form className="account-code" onSubmit={(event) => void submit(event)}>
              <label className="small" htmlFor={`code-${provider}`}>
                If the page shows a code, paste it here
              </label>
              <div className="button-row">
                <input id={`code-${provider}`} value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" spellCheck={false} maxLength={500} />
                <button type="submit" className="button primary small" disabled={!code.trim() || busy !== null}>
                  {busy === "code" ? "Checking…" : "Finish"}
                </button>
              </div>
            </form>
          )}
          <button type="button" className="button ghost small" disabled={busy !== null} onClick={() => void run("cancel", () => onCancel(provider))}>
            Cancel the sign-in
          </button>
        </div>
      ) : !account.manageable ? (
        account.signIn && <p className="muted small">{account.signIn}</p>
      ) : confirming ? (
        <div className="callout" role="group" aria-label={`Sign out of ${provider}`}>
          <p className="small">
            Sign out of {provider}?{" "}
            {staff.length || runsDefault ? `${staff.length ? using : "Staff on the default"} and can't work until someone signs in again.` : "No one runs on it now."}
          </p>
          <div className="button-row">
            <button type="button" className="button danger small" disabled={busy !== null} onClick={() => void run("sign-out", () => onSignOut(provider)).then(() => setConfirming(false))}>
              {busy === "sign-out" ? "Signing out…" : "Sign out"}
            </button>
            <button type="button" className="button ghost small" disabled={busy !== null} onClick={() => setConfirming(false)}>
              Stay signed in
            </button>
          </div>
        </div>
      ) : (
        <div className="button-row">
          <button type="button" className={`button small${account.signedIn ? "" : " primary"}`} disabled={busy !== null} onClick={() => void signIn()}>
            {busy === "sign-in" ? "Opening…" : account.signedIn ? "Switch account" : "Sign in"}
          </button>
          {account.signedIn && (
            <button type="button" className="button ghost small" disabled={busy !== null} onClick={() => setConfirming(true)}>
              Sign out
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/** What staff without a model of their own run on: a provider's own default, or one model. */
function OfficeDefaultPicker({
  accounts,
  models,
  officeDefault,
  office,
  onSetDefault,
}: {
  accounts: AccountStatus[];
  models: ModelOption[] | null;
  officeDefault: OfficeDefault | null;
  office: ModelOption | null;
  onSetDefault(choice: OfficeDefault): Promise<void>;
}) {
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!models?.length) return null;

  const providers = [...new Set(models.map((option) => option.provider ?? "Codex"))];
  const current = officeDefault ?? (office ? { provider: office.provider ?? "Codex", model: null } : null);
  const value = current ? `${current.provider}\n${current.model ?? ""}` : "";
  const change = async (next: string) => {
    const [provider, model] = next.split("\n");
    setSaving(true);
    setError(null);
    try {
      await onSetDefault({ provider: provider!, model: model || null });
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="office-default" aria-labelledby={`${id}-label`}>
      <label id={`${id}-label`} htmlFor={id} className="field-label">
        Office default
      </label>
      <p className="muted small">What staff without a model of their own run on.</p>
      <select id={id} value={value} disabled={saving} onChange={(event) => void change(event.target.value)}>
        {providers.map((provider) => {
          const own = models.filter((option) => (option.provider ?? "Codex") === provider);
          const signedOut = accounts.find((account) => account.provider === provider)?.signedIn === false;
          return (
            <optgroup key={provider} label={signedOut ? `${provider} (signed out)` : provider}>
              <option value={`${provider}\n`}>{`${provider}'s own default${current?.provider === provider && !current.model && office ? `, now ${office.name}` : ""}`}</option>
              {own.map((option) => (
                <option key={option.id} value={`${provider}\n${option.id}`}>
                  {option.name}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/**
 * What workers run on: the model a supervisor runs on, or one model and reasoning level for every
 * worker, such as a strong model for the work itself while supervisors plan on another. It applies
 * to workers recruited from now on.
 */
function WorkerModelPicker({
  accounts,
  models,
  workerModel,
  onSet,
}: {
  accounts: AccountStatus[];
  models: ModelOption[] | null;
  workerModel: ModelChoice | null;
  onSet(choice: ModelChoice | null): Promise<void>;
}) {
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!models?.length) return null;

  const chosen = workerModel?.model ? models.find((option) => option.id === workerModel.model) : null;
  const providers = [...new Set(models.map((option) => option.provider ?? "Codex"))];
  const save = async (choice: ModelChoice | null) => {
    setSaving(true);
    setError(null);
    try {
      await onSet(choice);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSaving(false);
    }
  };
  const pickModel = (id: string) => {
    if (!id) return void save(null);
    const option = models.find((candidate) => candidate.id === id);
    // A level the new model lacks goes back to its default.
    const effort = workerModel?.effort && option?.efforts.some((level) => level.effort === workerModel.effort) ? workerModel.effort : null;
    void save({ model: id, effort });
  };

  return (
    <section className="office-default" aria-labelledby={`${id}-label`}>
      <label id={`${id}-label`} htmlFor={id} className="field-label">
        Workers
      </label>
      <p className="muted small">What workers run on when a supervisor brings them in for part of a task. Workers already at work keep theirs.</p>
      <div className="button-row">
        <select id={id} value={chosen?.id ?? ""} disabled={saving} onChange={(event) => pickModel(event.target.value)}>
          <option value="">What their supervisor runs on</option>
          {providers.map((provider) => {
            const signedOut = accounts.find((account) => account.provider === provider)?.signedIn === false;
            return (
              <optgroup key={provider} label={signedOut ? `${provider} (signed out)` : provider}>
                {models
                  .filter((option) => (option.provider ?? "Codex") === provider)
                  .map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
              </optgroup>
            );
          })}
        </select>
        {chosen && (
          <select
            aria-label="Workers' reasoning"
            value={workerModel?.effort ?? ""}
            disabled={saving}
            onChange={(event) => void save({ model: chosen.id, effort: event.target.value || null })}
          >
            <option value="">{`Its default (${chosen.defaultEffort})`}</option>
            {chosen.efforts.map((level) => (
              <option key={level.effort} value={level.effort}>
                {level.effort} reasoning
              </option>
            ))}
          </select>
        )}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
