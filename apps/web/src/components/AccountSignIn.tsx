import { useState, type FormEvent } from "react";
import type { AccountSignInResponse, AccountStatus } from "@aihub/shared";
import { errorText } from "../api.ts";

// Signing in to a model provider, for the model accounts panel and the first encounter: the
// provider's own page takes the password in a new tab, and Kontor waits for it to finish.

export interface AccountSignInActions {
  onSignIn(provider: string): Promise<AccountSignInResponse>;
  onSubmitCode(provider: string, code: string): Promise<void>;
  onCancel(provider: string): Promise<void>;
}

export interface AccountSignIn {
  /** What is in progress, such as "sign-in" or "code", or null. */
  busy: string | null;
  error: string | null;
  code: string;
  setCode(code: string): void;
  /** Runs one action at a time, keeps its error, and says whether it worked. */
  run(what: string, action: () => Promise<unknown>): Promise<boolean>;
  /** Opens the provider's page in a new tab. Call it from the click itself. */
  signIn(): Promise<void>;
  reopen(): void;
  submitCode(event: FormEvent): Promise<void>;
  cancel(): Promise<boolean>;
}

export function useAccountSignIn(account: AccountStatus, { onSignIn, onSubmitCode, onCancel }: AccountSignInActions): AccountSignIn {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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
  const submitCode = async (event: FormEvent) => {
    event.preventDefault();
    if (await run("code", () => onSubmitCode(provider, code))) setCode("");
  };
  const cancel = () => run("cancel", () => onCancel(provider));

  return { busy, error, code, setCode, run, signIn, reopen, submitCode, cancel };
}

/** A sign-in under way: the way back to the provider's page, the code it may show, and a way out. */
export function AccountSigningIn({ account, flow }: { account: AccountStatus; flow: AccountSignIn }) {
  const { provider, signingIn } = account;
  if (!signingIn) return null;
  return (
    <div className="account-signing">
      <p className="small">
        Finish signing in on {provider}'s page.{" "}
        <button type="button" className="link-button" onClick={flow.reopen}>
          Open the page again
        </button>
      </p>
      {signingIn.takesCode && (
        <form className="account-code" onSubmit={(event) => void flow.submitCode(event)}>
          <label className="small" htmlFor={`code-${provider}`}>
            If the page shows a code, paste it here
          </label>
          <div className="button-row">
            <input id={`code-${provider}`} value={flow.code} onChange={(event) => flow.setCode(event.target.value)} autoComplete="off" spellCheck={false} maxLength={500} />
            <button type="submit" className="button primary small" disabled={!flow.code.trim() || flow.busy !== null}>
              {flow.busy === "code" ? "Checking…" : "Finish"}
            </button>
          </div>
        </form>
      )}
      <button type="button" className="button ghost small" disabled={flow.busy !== null} onClick={() => void flow.cancel()}>
        Cancel the sign-in
      </button>
    </div>
  );
}
