import { createContext, useContext, useState } from "react";
import type { LocalDraft } from "@aihub/shared";
import { undoReceipt } from "../api.ts";
import s from "./Decision.module.css";

export const Drafts = createContext<LocalDraft[]>([]);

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
