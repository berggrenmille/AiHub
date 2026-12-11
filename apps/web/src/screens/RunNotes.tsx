import type { Receipt } from "@aihub/shared";
import { formatClock } from "../format.ts";
import { knownCost, LEVEL_NAMES, wasUndone } from "../lib/kontor.ts";
import { formatUsd } from "../lib/money.ts";
import { UndoControl } from "./Receipts.tsx";
import s from "./RunNotes.module.css";

// What a person did while the operator talked to them, written into the conversation under the run's
// last message: each receipt with its undo, then how many, at what level, for what cost.

export function RunNotes({ receipts, onUndo }: { receipts: Receipt[]; onUndo(receiptId: string): Promise<void> }) {
  if (receipts.length === 0) return null;
  const oldestFirst = [...receipts].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const levels = new Set(receipts.map((receipt) => receipt.level));
  const cost = knownCost(receipts);
  const count = `${receipts.length} action${receipts.length === 1 ? "" : "s"}`;
  const level = levels.size === 1 ? ` at the ${LEVEL_NAMES[receipts[0]!.level]} level` : "";
  return (
    <div className={s.notes}>
      <ul className={s.list} aria-label="What was done">
        {oldestFirst.map((receipt) => (
          <li key={receipt.id}>
            <time className={s.time} dateTime={receipt.at}>
              {formatClock(receipt.at)}
            </time>
            <span className={wasUndone(receipt) ? s.undone : undefined}>{receipt.summary}</span>
            <span className={s.undo}>
              <UndoControl receipt={receipt} onUndo={onUndo} />
            </span>
          </li>
        ))}
      </ul>
      <p className={s.sum}>
        {count}
        {level}
        {cost !== null && `, ${formatUsd(cost)}`}
      </p>
    </div>
  );
}
