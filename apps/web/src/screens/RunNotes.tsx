import type { Receipt } from "@aihub/shared";
import { Icon } from "../components/Icon.tsx";
import { formatClock, formatDateTime } from "../format.ts";
import { canUndo, knownCost, LEVEL_NAMES, OUTCOME_LABELS, wasUndone } from "../lib/kontor.ts";
import { formatUsd } from "../lib/money.ts";
import { UndoControl } from "./Receipts.tsx";
import s from "./RunNotes.module.css";

function action(receipt: Receipt) {
  if (wasUndone(receipt)) return <s>{receipt.summary}</s>;
  const unsuccessful = receipt.outcome === "failed" || receipt.outcome === "refused";
  return <>{unsuccessful && <strong>{OUTCOME_LABELS[receipt.outcome]} · </strong>}{receipt.summary}</>;
}

export function RunNotes({ receipts, onUndo }: { receipts: Receipt[]; onUndo(receiptId: string): Promise<void> }) {
  if (!receipts.length) return null;
  const single = receipts.length === 1 ? receipts[0] : null;
  const oldestFirst = [...receipts].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const cost = knownCost(receipts);
  const attention = receipts.some(r => r.outcome === "failed" || r.outcome === "refused" || canUndo(r) || r.undo?.ok === false);
  return (
    <div className={s.notes}>
      <details open={!single && attention}>
        <summary>
          <Icon name="journal" size={16} />
          <span>
            <span className="visually-hidden">Ledger · </span>
            {single ? action(single) : `${receipts.length} actions${cost === null ? "" : ` · ${formatUsd(cost)}`}`}
          </span>
          <Icon className={s.arrow} name="chevron" size={14} />
        </summary>
        <ul aria-label="Action details">
          {oldestFirst.map(receipt => (
            <li key={receipt.id}>
              {!single && <p>{action(receipt)}</p>}
              <div className={s.meta}>
                <time dateTime={receipt.at} title={formatDateTime(receipt.at)}>{formatClock(receipt.at)}</time>
                <span>{wasUndone(receipt) ? "Undone" : OUTCOME_LABELS[receipt.outcome]}</span>
                <span>Access · {LEVEL_NAMES[receipt.level]}</span>
                {receipt.costUsd != null && <span>{formatUsd(receipt.costUsd)}</span>}
                {!single && <UndoControl receipt={receipt} onUndo={onUndo} />}
              </div>
            </li>
          ))}
        </ul>
      </details>
      {single && <UndoControl receipt={single} onUndo={onUndo} />}
    </div>
  );
}
