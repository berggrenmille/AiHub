import { useState } from "react";
import type { ModelOption, OfficeChange, OfficeChangeBefore, OfficeChangeDetail } from "@aihub/shared";
import { errorText } from "../api.ts";
import { formatDateTime } from "../format.ts";
import { describeModel } from "../lib/models.ts";
import { Icon } from "./Icon.tsx";
import { PolicyDiff } from "./PolicyCard.tsx";
import "./change-card.css";

// An office change the Chief of Staff made or asked for (DESIGN.md › Office changes). One made within
// what the operator lets her decide shows as a receipt: a sentence, and an undo. One outside it is the
// same card waiting: a sentence, and approve. The detail opens on request.

/** What a chat needs to draw these cards. */
export interface ChangeCards {
  changes: OfficeChange[];
  /** The operator approves every staff change themselves, so a card can offer to stop asking. */
  asksEveryTime: boolean;
  approve(changeId: number, options?: { unsafe?: boolean; always?: boolean }): Promise<void>;
  decline(changeId: number): Promise<void>;
  undo(changeId: number): Promise<void>;
}

const STATUS: Record<OfficeChange["status"], { label: string; icon: "check" | "hourglass" | "close" | "refresh" }> = {
  applied: { label: "Done", icon: "check" },
  approved: { label: "Done, with your approval", icon: "check" },
  pending: { label: "Waiting for you", icon: "hourglass" },
  declined: { label: "Declined", icon: "close" },
  undone: { label: "Undone", icon: "refresh" },
};

const PROJECT_WORDS = { read: "may read the files", edit: "may read and change the files", run: "may read and change the files and run commands" } as const;

interface ChangeCardProps {
  change: OfficeChange | undefined;
  /** The chat message that carried the card. */
  intro: string;
  authorName: string;
  models: ModelOption[] | null;
  cards: ChangeCards;
}

export function ChangeCard({ change, intro, authorName, models, cards }: ChangeCardProps) {
  const [busy, setBusy] = useState<"approve" | "decline" | "undo" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ticked, setTicked] = useState(false);
  const [always, setAlways] = useState(false);

  if (!change) {
    return (
      <div className="card change-card">
        <p>{intro}</p>
        <p className="muted small">This change is no longer on file.</p>
      </div>
    );
  }

  const act = async (which: "approve" | "decline" | "undo") => {
    setBusy(which);
    setError(null);
    try {
      if (which === "approve") await cards.approve(change.id, { unsafe: ticked, always });
      else if (which === "decline") await cards.decline(change.id);
      else await cards.undo(change.id);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(null);
    }
  };

  const status = STATUS[change.status];
  const waiting = change.status === "pending";
  const made = change.status === "applied" || change.status === "approved";
  return (
    <article className={`card change-card change-${change.status}`} aria-label={`${status.label}: ${change.headline}`}>
      <p className="change-status">
        <Icon name={status.icon} size={14} /> {status.label}
        {!waiting && change.decidedAt && <span className="muted"> · {formatDateTime(change.decidedAt)}</span>}
      </p>
      <h3 className="change-headline">{change.headline}.</h3>
      <p className="change-reason">{change.reason}</p>
      {waiting && change.waitsBecause && <p className="muted small">{change.waitsBecause}</p>}
      {change.status === "undone" && change.outcome && <p className="muted small">{change.outcome}</p>}
      {waiting && change.fromSourceData && (
        <p className="callout warn">
          <Icon name="warning" size={16} /> {authorName} asked for this in a chat that had taken in data from your sources or the web. Check that it is a change you want.
        </p>
      )}
      {waiting && change.unsafe && (
        <label className="change-tick permission-unsafe">
          <input type="checkbox" checked={ticked} disabled={busy !== null} onChange={(event) => setTicked(event.target.checked)} />
          <span>
            <strong>Allow this unsafe grant</strong>
            <span className="block small muted">{change.unsafe}</span>
          </span>
        </label>
      )}
      <details className="change-detail">
        <summary>What changes</summary>
        <ChangeDetail change={change} models={models} />
      </details>
      {waiting && (
        <>
          {cards.asksEveryTime && !change.unsafe && (
            <label className="change-tick">
              <input type="checkbox" checked={always} disabled={busy !== null} onChange={(event) => setAlways(event.target.checked)} />
              <span>
                Don't ask me again for changes like this
                <span className="block small muted">{authorName} makes them herself from now on, and you get a receipt with an undo.</span>
              </span>
            </label>
          )}
          <div className="button-row">
            <button type="button" className="button primary" disabled={busy !== null || (change.unsafe !== null && !ticked)} onClick={() => void act("approve")}>
              <Icon name="check" size={16} /> {busy === "approve" ? "Approving…" : "Approve"}
            </button>
            <button type="button" className="button ghost" disabled={busy !== null} onClick={() => void act("decline")}>
              {busy === "decline" ? "Declining…" : "Decline"}
            </button>
          </div>
        </>
      )}
      {made && (
        <div className="button-row">
          <button type="button" className="button ghost" disabled={busy !== null} onClick={() => void act("undo")}>
            {busy === "undo" ? "Undoing…" : "Undo"}
          </button>
        </div>
      )}
      {error && (
        <p className="form-error small" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

/** Each staff member, with how they stood before and how the change leaves them. */
function ChangeDetail({ change, models }: { change: OfficeChange; models: ModelOption[] | null }) {
  const detail = change.change;
  return (
    <ul className="plain-list change-targets">
      {change.targets.map((target) => (
        <li key={target.agentId}>
          <strong>{target.agentName}</strong>
          {detail.kind === "instructions" && target.before.kind === "instructions" ? (
            <div className="staff-change-detail">
              {detail.scope !== undefined && detail.scope !== target.before.scope && (
                <>
                  <p className="eyebrow">Scope</p>
                  <PolicyDiff before={target.before.scope} after={detail.scope} />
                </>
              )}
              {detail.standingInstructions !== undefined && detail.standingInstructions !== target.before.standingInstructions && (
                <>
                  <p className="eyebrow">Standing instructions</p>
                  <PolicyDiff before={target.before.standingInstructions} after={detail.standingInstructions} />
                </>
              )}
            </div>
          ) : (
            <span className="block small muted">
              Before: {stood(target.before, models)}. After: {leaves(detail, models)}.
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function web(grant: { sites: string[]; live?: boolean } | null): string {
  if (!grant) return "no web search";
  const search = grant.live ? "live web search" : "web search";
  return grant.sites.length ? `${search} on ${grant.sites.join(", ")}` : search;
}

function runsOn(model: string | null, effort: string | null, models: ModelOption[] | null): string {
  if (model === null) return effort ? `the office default, ${effort} reasoning` : "the office default";
  return describeModel(model, effort, models);
}

function stood(before: OfficeChangeBefore, models: ModelOption[] | null): string {
  switch (before.kind) {
    case "web":
      return web(before.grant);
    case "model":
      return runsOn(before.model, before.effort, models);
    case "project":
      return before.access ? PROJECT_WORDS[before.access] : "no access";
    case "instructions":
      return "their earlier instructions";
  }
}

function leaves(detail: OfficeChangeDetail, models: ModelOption[] | null): string {
  switch (detail.kind) {
    case "web":
      return web(detail.grant);
    case "model":
      return runsOn(detail.model, detail.effort, models);
    case "project":
      return detail.access ? `${PROJECT_WORDS[detail.access]} in ${detail.projectName}` : `no access to ${detail.projectName}`;
    case "instructions":
      return "new instructions";
  }
}
