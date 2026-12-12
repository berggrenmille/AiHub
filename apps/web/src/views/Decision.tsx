import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { minute, timeLabel, conflict, decisionPlan, parseView, type DecisionPlan } from "@aihub/views";
import type { View } from "@aihub/shared";
import { saveDraft } from "../api.ts";
import { Drafts, Saved, useReviewEdits } from "./Drafts.tsx";
import s from "./Decision.module.css";

interface Review {
  plan: DecisionPlan;
  view: View;
  time: string;
  select(time: string): void;
  read: boolean;
  reveal(): void;
  busy: boolean;
  setBusy(value: boolean): void;
  edits: Record<string, string>;
  edit(body: string): void;
}
const Context = createContext<Review | null>(null);

export function ReviewProvider({ view, children }: { view: View; children: ReactNode }) {
  const plan = useMemo(() => {
    if (!view.program.includes("ReplyDraft")) return null;
    try { return decisionPlan(parseView(view.program)); } catch { return null; }
  }, [view.program]);
  const [state, update] = useReviewEdits(view);
  const time = state.time ?? plan?.schedule?.options[0] ?? "";
  const read = state.read ?? (!plan?.schedule || !plan.message);
  const saved = useContext(Drafts).find(draft => draft.viewId === view.id ||
    (view.decisionItemId && draft.decisionItemId === view.decisionItemId));
  if (!plan) return children;
  if (saved) return <Saved draft={saved} />;
  return <Context.Provider value={{
    plan, view, time, select: time => update({time}), read, reveal: () => update({read: true}),
    busy: !!state.busy, setBusy: busy => update({busy}), edits: state.edits ?? {},
    edit: body => update({edits: { ...state.edits, [time]: body }}),
  }}>
    {children}
  </Context.Provider>;
}

export function ScheduleView() {
  const review = useContext(Context);
  const slot = review?.plan.schedule;
  if (!review || !slot) return null;
  const { time, plan, select, read, busy } = review;
  const reason = conflict(plan, time, read);
  const start = minute(slot.start);
  const end = minute(slot.end);
  const from = Math.min(start, ...slot.options.map(minute));
  const until = Math.max(end, ...slot.options.map(t => minute(t) + slot.minutes));
  const position = (left: number, right: number) => ({
    marginLeft: `${100 * (left - from) / (until - from)}%`,
    width: `${100 * (right - left) / (until - from)}%`,
  });
  const finish = minute(time) + slot.minutes;
  return <section className={s.review} aria-label="Schedule comparison">
    <div className={s.row}><strong>{slot.fixed}</strong><span>{slot.start} – {slot.end}</span></div>
    <div className={s.track}><i style={position(start, end)} /></div>
    <div className={s.track}><i data-conflict={!!reason} style={position(minute(time), finish)} /></div>
    <div className={s.row}><strong>{slot.meeting}</strong><span>{time} – {timeLabel(finish)}</span></div>
    <div className={s.options} role="group" aria-label="Proposed start time">
      {slot.options.map(t => <button key={t} aria-pressed={t === time} disabled={busy} onClick={() => select(t)}>{t}</button>)}
    </div>
    <span role="status" data-conflict={!!reason}>{reason ?? `${slot.minutes} min · Fits the schedule${read ? "." : " so far."}`}</span>
  </section>;
}

export function EvidenceView() {
  const review = useContext(Context);
  const message = review?.plan.message;
  if (!review || !message) return null;
  return review.read ? <blockquote className={s.quote}><strong>{message.from}</strong> “{message.excerpt}”</blockquote>
    : <button className={s.read} onClick={review.reveal}>Read reply from {message.from} ↗</button>;
}

export function DraftView() {
  const review = useContext(Context);
  const [error, setError] = useState("");
  if (!review) return <p>Draft unavailable. Ask for a new comparison.</p>;
  const { view, plan, time, read, busy, setBusy } = review;
  const body = review.edits[time] ?? plan.draft.body.replaceAll("{time}", time);
  async function save() {
    setBusy(true);
    setError("");
    try {
      await saveDraft(view.id, { time, body, updatedAt: view.updatedAt });
      setBusy(false);
    } catch (err) {
      setBusy(false);
      setError(String(err));
    }
  }
  return <div className={s.review}>
    <label>Reply to {plan.draft.to}
      <textarea rows={2} value={body} maxLength={4000} disabled={busy}
        onChange={event => review.edit(event.target.value)} />
    </label>
    {error && <p role="alert">{error}</p>}
    <div className={s.row}>
      <small>{read ? "Local only · Nothing sent or moved" : "Read the reply before saving"}</small>
      <button className={s.primary} disabled={busy || !body.trim() || !read || !!conflict(plan, time)} onClick={save}>
        {busy ? "Saving…" : "Save draft"}
      </button>
    </div>
  </div>;
}
