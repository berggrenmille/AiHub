import { MessageBox, useAttachments } from "./Attachments.tsx";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AccountStatus, Agent, ModelOption, OfficeDefault } from "@aihub/shared";
import { ProvidersSection } from "../screens/ProvidersSection.tsx";
import { openSample, errorText } from "../api.ts";
import { ROLE_LABELS } from "../format.ts";
import { lookFor } from "../lib/avatar.ts";
import { signInNeeded, WELCOME_EXAMPLES } from "../lib/welcome.ts";
import { AccountSigningIn, useAccountSignIn, type AccountSignInActions } from "./AccountSignIn.tsx";
import { Icon } from "./Icon.tsx";
import { Portrait } from "./office/Figure.tsx";
import { Logo } from "./Rail.tsx";

// The first encounter (DESIGN.md › The office experience): a new office opens on the Chief of Staff,
// not on an empty floor. She says who she is and asks what the operator wants handled; the first
// message lands in the office with her chat open. Signing in to a model provider, when none is,
// happens here too. The operator can look around first instead.


interface WelcomeProps {
  chief: Agent;
  /** Every model provider, or none before the daemon has said who is signed in. */
  accounts: AccountStatus[];
  models?: ModelOption[] | null;
  officeDefault: OfficeDefault | null;
  onDefault(choice: OfficeDefault): Promise<void>;
  onChiefModel(id: string): Promise<void>;
  onReload?(): Promise<ModelOption[]>;
  signIn: AccountSignInActions;
  /** Sends the first message. The office opens once it is sent. */
  onSend(text: string, upload?: import("@aihub/shared").ChatUpload): Promise<void>;
  onSkip(): void;
}

export function Welcome({ chief, accounts, models, officeDefault, onDefault, onChiefModel, onReload, signIn, onSend, onSkip }: WelcomeProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [setup, setSetup] = useState<"local" | "cloud">();
  const signedOut = signInNeeded(accounts);
  const [saving, setSaving] = useState(false);
  const [plans, setPlans] = useState(false);
  const connected = accounts.filter(a => a.signedIn);
  const available = (models ?? []).filter(m => connected.some(a => a.provider === m.provider));
  // An inherited provider default is a suggestion, not a choice the operator made.
  const inherited = available.find(m => m.isDefault);
  const saved = chief.model ?? officeDefault?.model;
  const selected = saved ? available.find(m => m.id === saved) : available.length === 1 ? inherited : undefined;
  const attachments = useAttachments(selected, chief.id);
  const blocked = !selected || saving;
  const hint = !accounts.length || signedOut.length ? `Connect a model above, and ${chief.name} can answer.`
    : saving ? "Saving your model…" : !selected ? `Choose a model for ${chief.name} before sending.` : undefined;
  const choose = async (id: string) => {
    const model = available.find(m => m.id === id);
    if (!model?.provider || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (chief.model) await onChiefModel(id);
      else await onDefault({ provider: model.provider, model: id });
    } catch (e) { setError(errorText(e)); }
    finally { setSaving(false); }
  };

  useEffect(() => {
    if (selected && document.activeElement === document.body) inputRef.current?.focus({ preventScroll: true });
  }, [selected]);

  const submit = () => {
    const text = draft.trim();
    if (!text || sending || blocked) return;
    setSending(true);
    setError(null);
    attachments.send(text, onSend).catch((failure: unknown) => {
      setError(`Couldn't send it: ${errorText(failure)}`);
      setSending(false);
    });
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };
  /** Puts an example in the box, for the operator to edit or send. */
  const fill = (text: string) => {
    setDraft(text);
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // After React has written the text, so the caret lands at its end.
    requestAnimationFrame(() => input.setSelectionRange(text.length, text.length));
  };

  return (
    <div className="app welcome-app">
      <header className="welcome-top">
        <span className="rail-brand">
          <Logo />
          <span>Kontor</span>
        </span>
      </header>
      <main className={`welcome${blocked ? " signing-in" : ""}`} aria-labelledby="welcome-title">
        <div className="welcome-intro">
          <span className="welcome-portrait">
            <Portrait look={lookFor(chief.avatar)} size={blocked ? 96 : 128} />
          </span>
          <p className="eyebrow">{chief.title || ROLE_LABELS[chief.role]}</p>
          <h1 id="welcome-title">Hi, I'm {chief.name}.</h1>
          <p className="welcome-lede">I run your office. Tell me what you want handled and I'll propose the staff for it. Nobody starts until you approve.</p>
        </div>

        <section className="welcome-signin" aria-labelledby="welcome-signin-title">
          <h2 id="welcome-signin-title">{connected.length ? `Which model should ${chief.name} use?` : "Choose how to run your office"}</h2>
          {connected.length > 0 && <>
            <div className="welcome-model">
              <select aria-labelledby="welcome-signin-title" aria-describedby="welcome-model-help"
                value={selected?.id ?? ""} disabled={saving || sending || !available.length}
                onChange={event => void choose(event.target.value)}>
                {!selected && <option value="" disabled>{available.length ? `Choose a model · ${connected.map(a => a.provider).join(" / ")}` : "Loading models…"}</option>}
                {connected.map(account => <optgroup key={account.provider} label={account.provider}>
                  {available.filter(m => m.provider === account.provider).map(m => <option key={m.id} value={m.id}>{account.provider} · {m.name}{!saved && m.isDefault ? " (current default)" : ""}</option>)}
                </optgroup>)}
              </select>
            </div>
            <p className="small muted" id="welcome-model-help">
              {selected?.description && <span className="model-description">{selected.description}</span>}
              {chief.model ? `This choice applies only to ${chief.name}.`
                : `${chief.name} and staff without their own model will use this choice. Change it in Settings → Models.`}
            </p>
            {!available.length && <button className="link-button" type="button" onClick={() => void onReload?.().catch(e => setError(errorText(e)))}>Refresh models</button>}
          </>}
          <div className="button-row">
            <button type="button" className="button small" aria-pressed={setup === "local"} onClick={() => setSetup(setup === "local" ? undefined : "local")}>Use local model</button>
            <button type="button" className="button small" aria-pressed={setup === "cloud"} onClick={() => setSetup(setup === "cloud" ? undefined : "cloud")}>Connect provider</button>
            {connected.length > 0 && accounts.some(a => !a.signedIn && ["Codex","Claude"].includes(a.provider)) &&
              <button type="button" className="button small" onClick={() => setPlans(!plans)}>Connect plan</button>}
            <button type="button" className="button small ghost" onClick={() => void openSample().catch(e => setError(errorText(e)))}>Try sample office</button>
          </div>
          {setup && <ProvidersSection kind={setup} />}
          {(!connected.length || plans) && <ul className="plain-list">
            {accounts.filter(a => !a.signedIn && ["Codex","Claude"].includes(a.provider)).map(account =>
              <SignInRow key={account.provider} account={account} actions={signIn} />)}
          </ul>}
          <p className="muted small">Model providers receive your messages and attachments.</p>
        </section>

        <form className="welcome-form" onSubmit={onSubmit} {...attachments.handlers}>
          <label htmlFor="welcome-input" className="welcome-label">
            What do you want handled?
          </label>
          <MessageBox
            attachments={attachments}
            id="welcome-input"
            inputRef={inputRef}
            placeholder={`Tell ${chief.name} in your own words…`}
            draft={draft}
            setDraft={setDraft}
            sendLabel={sending ? "Sending…" : `Send to ${chief.name}`}
            disabled={sending || blocked}
            hint={hint}
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="welcome-examples" role="group" aria-labelledby="welcome-examples-title">
            <p id="welcome-examples-title" className="muted small">
              Or start from one of these:
            </p>
            <ul>
              {WELCOME_EXAMPLES.map((example) => (
                <li key={example.label}>
                  <button type="button" className="chip welcome-chip" onClick={() => fill(example.text)}>
                    {example.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </form>

        <button type="button" className="welcome-skip" onClick={onSkip}>
          Look around first <Icon name="chevron" size={16} />
        </button>
      </main>
    </div>
  );
}

/** One provider the operator can sign in to, right here. */
function SignInRow({ account, actions }: { account: AccountStatus; actions: AccountSignInActions }) {
  const flow = useAccountSignIn(account, actions);
  const { provider } = account;
  return (
    <li className="welcome-account">
      <div className="welcome-account-head">
        <strong>{provider}</strong>
        {account.signingIn ? (
          <span className="pill status-pending">Signing in…</span>
        ) : account.manageable ? (
          <button type="button" className="button primary small" disabled={flow.busy !== null} onClick={() => void flow.signIn()}>
            {flow.busy === "sign-in" ? "Opening…" : `Sign in to ${provider}`}
          </button>
        ) : (
          <span className="pill status-failed">{account.unavailable ? "Unreachable" : "Signed out"}</span>
        )}
      </div>
      {account.signingIn ? <AccountSigningIn account={account} flow={flow} /> : !account.manageable && account.signIn && <p className="muted small">{account.signIn}</p>}
      {account.unavailable && account.detail && <p className="muted small">{account.detail}</p>}
      {flow.error && (
        <p className="form-error" role="alert">
          {flow.error}
        </p>
      )}
    </li>
  );
}
