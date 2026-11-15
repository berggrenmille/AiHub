import { useState } from "react";
import type { Service } from "@aihub/shared";
import { errorText } from "../api.ts";
import { Icon } from "./Icon.tsx";

// The Chief of Staff asks to look into an account to set staff up herself, such as which projects
// it holds, instead of asking the operator (DESIGN.md › Recruitment and delegation). She may only use
// operations the service says only read and reach no one else. The answer comes back to her.

interface LookCardProps {
  service: Service | undefined;
  intro: string;
  chiefName: string;
  onAnswer(allowed: boolean): Promise<void>;
}

export function LookCard({ service, intro, chiefName, onAnswer }: LookCardProps) {
  const [busy, setBusy] = useState<"allow" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!service) {
    return (
      <div className="card proposal-card">
        <p>{intro}</p>
        <p className="muted small">This service is no longer on file.</p>
      </div>
    );
  }

  const answer = async (allowed: boolean) => {
    setBusy(allowed ? "allow" : "decline");
    setError(null);
    try {
      await onAnswer(allowed);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(null);
    }
  };

  const state = service.chiefLook;
  return (
    <article className="card look-card" aria-label={`${chiefName} asks to look into ${service.name}`}>
      <p className="look-head">
        <Icon name="lock" size={16} /> <strong>{intro}</strong>
      </p>
      <p className="small muted">
        She would only read, with what {service.name} says only reads and reaches no one else, so she can set staff up without asking you for details. What she reads stays in the office.
      </p>
      {state === "asked" ? (
        <div className="button-row">
          <button type="button" className="button primary small" disabled={busy !== null} onClick={() => void answer(true)}>
            {busy === "allow" ? "Allowing…" : "Allow"}
          </button>
          <button type="button" className="button ghost small" disabled={busy !== null} onClick={() => void answer(false)}>
            Not now
          </button>
        </div>
      ) : (
        <p className="small">
          <strong>{state === "allowed" ? "Allowed" : state === "declined" ? "Not now" : "Answered"}</strong>
          <span className="muted"> · Change it on {service.name}'s card in Access.</span>
        </p>
      )}
      {error && (
        <p className="form-error small" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}
