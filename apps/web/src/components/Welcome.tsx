import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { AccountStatus, Agent } from "@aihub/shared";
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

/** The daemon rejects longer messages. */
const MAX_LENGTH = 20_000;

interface WelcomeProps {
  chief: Agent;
  /** Every model provider, or none before the daemon has said who is signed in. */
  accounts: AccountStatus[];
  signIn: AccountSignInActions;
  /** Sends the first message. The office opens once it is sent. */
  onSend(text: string): Promise<void>;
  onSkip(): void;
}

export function Welcome({ chief, accounts, signIn, onSend, onSkip }: WelcomeProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [setup, setSetup] = useState<"local" | "cloud">();
  const signedOut = signInNeeded(accounts);
  const blocked = signedOut.length > 0;

  useEffect(() => inputRef.current?.focus(), []);

  const submit = () => {
    const text = draft.trim();
    if (!text || sending || blocked) return;
    setSending(true);
    setError(null);
    onSend(text).catch((failure: unknown) => {
      setError(`Couldn't send it: ${errorText(failure)}`);
      setSending(false);
    });
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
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

        {(blocked || setup) && (
          <section className="welcome-signin" aria-labelledby="welcome-signin-title">
            <h2 id="welcome-signin-title">Choose how to run your office</h2>
            <div className="button-row">
              <button className="button primary" onClick={() => void openSample().catch(e => setError(errorText(e)))}>Try sample office</button>
              <button className="button" aria-pressed={setup === "local"} onClick={() => setSetup("local")}>Use local model</button>
              <button className="button" aria-pressed={setup === "cloud"} onClick={() => setSetup("cloud")}>Connect provider</button>
            </div>
            {setup && <ProvidersSection kind={setup} />}
            <p className="muted small">{blocked ? "Or use a Codex or Claude plan." : "Connected. Your request is ready below."}</p>
            <ul className="plain-list">
              {signedOut.filter(account => account.provider === "Codex" || account.provider === "Claude").map((account) => (
                <SignInRow key={account.provider} account={account} actions={signIn} />
              ))}
            </ul>
          </section>
        )}

        <form className="welcome-form" onSubmit={onSubmit}>
          <label htmlFor="welcome-input" className="welcome-label">
            What do you want handled?
          </label>
          <div className="welcome-box">
            <textarea
              id="welcome-input"
              ref={inputRef}
              rows={3}
              value={draft}
              maxLength={MAX_LENGTH}
              placeholder={`Tell ${chief.name} in your own words…`}
              aria-describedby="welcome-hint"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
            />
            <div className="welcome-box-foot">
              <p id="welcome-hint" className="muted small">
                {blocked ? `Connect a model above, and ${chief.name} can answer.` : "Enter sends. Shift+Enter starts a new line."}
              </p>
              <button type="submit" className="button primary" disabled={!draft.trim() || sending || blocked}>
                <Icon name="send" size={16} /> {sending ? "Sending…" : `Send to ${chief.name}`}
              </button>
            </div>
          </div>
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
