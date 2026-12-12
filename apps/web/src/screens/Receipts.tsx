import { createContext, useContext, useState, type ReactNode } from "react";
import type { Agent, Receipt, Run, View, LocalDraft, Mandate } from "@aihub/shared";
import { errorText } from "../api.ts";
import { formatClock, formatShortWhen } from "../format.ts";
import { lookFor } from "../lib/avatar.ts";
import { canUndo, OUTCOME_LABELS, wasUndone } from "../lib/kontor.ts";
import { formatUsd } from "../lib/money.ts";
import { Button } from "../ui/Button.tsx";
import { Face } from "../ui/Face.tsx";
import { LevelPill } from "../ui/LevelPill.tsx";
import { cx } from "../ui/cx.ts";
import s from "./Receipts.module.css";

// Receipts as a ledger shows them: when, who, what, the level it ran at, its cost, and an undo where
// one exists. Today, the person panel, the mandate page and the Ledger all use this one list.

export const LedgerLinks = createContext<{
  dashboards: View[];
  drafts: LocalDraft[];
  runs: Record<string, Run>;
  mandates: Mandate[];
  openDashboard(id: string): void;
  followUp(agent: string, text: string): void;
} | null>(null);

export function DashboardLink({ runId, receipt }: { runId: string | null; receipt?: Receipt }) {
  const links = useContext(LedgerLinks);
  if (!links || (receipt && (receipt.operation !== "aihub:aihub_save_dashboard" || receipt.outcome !== "done" || wasUndone(receipt)))) return null;
  const matches = links.dashboards.filter(view => receipt
    ? view.agentId === receipt.agentId && receipt.summary.includes(`"${view.title}"`)
    : runId && view.runId === runId);
  return <>{matches.map(view => <button key={view.id} className="link-button" onClick={() => links.openDashboard(view.id)}>
    Open dashboard · {view.title}
  </button>)}</>;
}

function RecordDetail({ receipt }: { receipt: Receipt }) {
  const links = useContext(LedgerLinks);
  const run = receipt.runId && links?.runs[receipt.runId] || null;
  const draft = links?.drafts.find(d => d.receiptId === receipt.id);
  const job = links?.mandates.find(m => m.id === receipt.mandateId);
  const model = run?.model;
  const price = receipt.costUsd != null ? `Estimated share ${formatUsd(receipt.costUsd)}` :
    !model ? "No model cost recorded" : /^(ollama|lmstudio)\//.test(model) ? "Local model" :
    model.includes("/") ? "Cost unknown" : "Plan usage";
  return <div className={s.what}>
    <details className={s.detail}>
      <summary>{receipt.summary} <span className={s.outcome}>· {wasUndone(receipt) ? "Reversed" : OUTCOME_LABELS[receipt.outcome]}</span></summary>
      <div>
        {job && <p>{job.purpose}</p>}
        {receipt.operation === "kontor:local_draft" && <p>Operator action · Local drafts only. Calendar and external mailbox unchanged.</p>}
        {draft && <p>{draft.body}</p>}
        {run && <p>{run.title} · {run.state}{run.error && ` · ${run.error}`}</p>}
        <p>{model && `${model} · `}{price}</p>
        <small>{receipt.operation} · {new Date(receipt.at).toLocaleString()}</small>
        {links && !canUndo(receipt) && <p><button className="link-button" onClick={() =>
          links.followUp(receipt.agentId, `Please suggest a follow-up to “${receipt.summary}”. Wait for my review before taking any action.`)
        }>Create follow-up</button></p>}
      </div>
    </details>
    <DashboardLink receipt={receipt} runId={receipt.runId} />
  </div>;
}

interface ReceiptListProps {
  receipts: readonly Receipt[];
  agents: readonly Agent[];
  nameOf(agentId: string): string;
  onUndo(receiptId: string): Promise<void>;
  /** Opens the person, from their name. */
  onSelectAgent?(agentId: string): void;
  /** Dates for rows not from today, such as on the Ledger. */
  now?: number;
  /** Leaves out the who column, where the list is one person's. */
  hideWho?: boolean;
  /** A last row, such as the total. */
  footer?: ReactNode;
  label: string;
}

export function ReceiptList({ receipts, agents, nameOf, onUndo, onSelectAgent, now, hideWho = false, footer, label }: ReceiptListProps) {
  return (
    <div className={s.host}>
    <ul className={cx(s.list, hideWho && s.noWho)} aria-label={label}>
      {receipts.map((receipt) => {
        const agent = agents.find((candidate) => candidate.id === receipt.agentId);
        const name = nameOf(receipt.agentId);
        return (
          <li key={receipt.id} className={cx(s.row, wasUndone(receipt) && s.undone)}>
            <time className={s.time} dateTime={receipt.at}>
              {now === undefined ? formatClock(receipt.at) : formatShortWhen(receipt.at, new Date(now))}
            </time>
            {!hideWho && (
              <span className={s.who}>
                {agent && <Face look={lookFor(agent.avatar)} size={24} />}
                {onSelectAgent && agent ? (
                  <button type="button" className={s.name} onClick={() => onSelectAgent(agent.id)}>
                    {name}
                  </button>
                ) : (
                  <span className={s.name}>{name}</span>
                )}
              </span>
            )}
            <RecordDetail receipt={receipt} />
            <span className={s.level}>
              <LevelPill level={receipt.level} />
            </span>
            <span className={s.cost}>{receipt.costUsd === null ? "" : formatUsd(receipt.costUsd)}</span>
            <span className={s.undo}>
              <UndoControl receipt={receipt} onUndo={onUndo} />
            </span>
          </li>
        );
      })}
      {footer && <li className={cx(s.row, s.footer)}>{footer}</li>}
    </ul>
    </div>
  );
}

/** The undo for one receipt, while it can be used; afterwards, what came of it. */
export function UndoControl({ receipt, onUndo }: { receipt: Receipt; onUndo(receiptId: string): Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!receipt.undo) return null;
  if (!canUndo(receipt)) {
    if (receipt.undo.ok === false) return <span className={s.note}>Undo failed</span>;
    return null;
  }
  const word = receipt.undo.kind === "undo" ? "Undo" : "Make up for it";
  return (
    <>
      <Button
        variant="quiet"
        size="s"
        disabled={busy}
        title={receipt.undo.label}
        aria-label={`${word}: ${receipt.undo.label}`}
        onClick={() => {
          setBusy(true);
          setError(null);
          onUndo(receipt.id).then(
            () => setBusy(false),
            (failure: unknown) => {
              setError(errorText(failure));
              setBusy(false);
            },
          );
        }}
      >
        {busy ? "Undoing…" : word}
      </Button>
      {error && (
        <span className={s.error} role="alert">
          {error}
        </span>
      )}
    </>
  );
}
