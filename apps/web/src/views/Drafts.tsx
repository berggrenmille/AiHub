import { createContext, useContext, useState, type ReactNode } from "react";
import type { LocalDraft, View } from "@aihub/shared";
import { undoReceipt } from "../api.ts";
import s from "./Decision.module.css";

export const Drafts = createContext<LocalDraft[]>([]);

type ReviewState = { time?: string; read?: boolean; edits?: Record<string, string>; busy?: boolean };
const ReviewEdits = createContext<{
  values: Record<string, ReviewState>;
  change(key: string, patch: ReviewState): void;
} | null>(null);

// Identical proposals can appear in both Today and a conversation. Keep edits in memory
// while navigating, isolated by the source and exact proposal. Never cache mail on disk.
export function DraftWorkspace({ drafts, children }: { drafts: LocalDraft[]; children: ReactNode }) {
  const [values, set] = useState<Record<string, ReviewState>>({});
  function change(key: string, patch: ReviewState) {
    set(current => ({ ...current, [key]: { ...current[key], ...patch } }));
  }
  return <Drafts.Provider value={drafts}>
    <ReviewEdits.Provider value={{ values, change }}>{children}</ReviewEdits.Provider>
  </Drafts.Provider>;
}

export function useReviewEdits(view: View) {
  const workspace = useContext(ReviewEdits);
  const [fallback, set] = useState<ReviewState>({});
  const key = view.decisionItemId ? `${view.decisionItemId}:${view.program}` : `${view.id}:${view.updatedAt}`;
  const change = (patch: ReviewState) => workspace ? workspace.change(key, patch) : set(current => ({ ...current, ...patch }));
  return [workspace?.values[key] ?? fallback, change] as const;
}

export function Saved({ draft }: { draft: LocalDraft }) {
  const [status, setStatus] = useState("");
  async function act(undo: boolean) {
    setStatus("Working…");
    try {
      if (undo) await undoReceipt(draft.receiptId);
      else await navigator.clipboard.writeText(draft.body);
      setStatus(undo ? "Reversed" : "Copied");
    } catch (error) {
      setStatus(String(error));
    }
  }
  return <div className={s.saved}>
    <strong>Draft saved for {draft.to}</strong> · Nothing sent
    <p>{draft.body}</p>
    <div className={s.row}>
      <button disabled={status === "Working…"} onClick={() => act(false)}>Copy reply</button>
      <button disabled={status === "Working…"} onClick={() => act(true)}>Undo</button>
      <span role="status">{status}</span>
    </div>
  </div>;
}

export function DraftShelf() {
  const drafts = useContext(Drafts);
  if (!drafts.length) return null;
  return <section aria-label="Local drafts">
    <Saved key={drafts[0]!.receiptId} draft={drafts[0]!} />
    {drafts.length > 1 && <details><summary>More local drafts ({drafts.length - 1})</summary>
      {drafts.slice(1).map(draft => <Saved key={draft.receiptId} draft={draft} />)}
    </details>}
  </section>;
}
