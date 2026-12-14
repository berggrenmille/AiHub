import { useEffect, useRef, useState, type FormEvent } from "react";
import { errorText } from "../api.ts";
import { Icon } from "./Icon.tsx";

const examples = [
  ["Calendar", "Watch my calendar for clashes and suggest better times."],
  ["Inbox", "Triage client emails, flag urgent requests and draft replies for review."],
  ["Research", "Track new developments in my industry and share the most useful sources."],
] as const;

interface HireDialogProps {
  chief: string;
  onStart(title: string): Promise<string>;
  onSend(topicId: string, text: string): Promise<void>;
  onClose(): void;
}

export function HireDialog({ chief, onStart, onSend, onClose }: HireDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const topic = useRef<string | null>(null);
  const [work, setWork] = useState("");
  const [schedule, setSchedule] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    input.current?.focus();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending || !work.trim()) return;
    setSending(true);
    setError("");
    try {
      // Reuse the topic if the first send failed.
      topic.current ??= await onStart(`Hire · ${work.trim().slice(0, 100)}`);
      const request = [
        "Propose a new hire for my approval. Include their routine and the access they need.",
        work.trim(),
        schedule.trim() && `Check-ins requested — ${schedule.trim()}`,
      ].filter(Boolean).join("\n");
      await onSend(topic.current, request);
    } catch (failure) {
      setError(errorText(failure));
      setSending(false);
    }
  };

  return (
    <dialog ref={dialog} className="hire-dialog" aria-labelledby="hire-title"
      onCancel={event => { if (sending) event.preventDefault(); }} onClose={onClose}>
      <form onSubmit={submit}>
        <header>
          <Icon name="team" size={22} />
          <h2 id="hire-title">Plan a hire</h2>
          <button type="button" className="icon-button" disabled={sending} aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <p className="muted">{chief} will propose a role, routine and access for you to review in a new chat.</p>
        <div className="field">
          <label htmlFor="hire-work">What should they handle?</label>
          <textarea id="hire-work" rows={3} ref={input} value={work} required disabled={sending} maxLength={4000}
            placeholder="Describe the work you want to hand off…" onChange={event => setWork(event.target.value)} />
          {(!work || examples.some(([, text]) => text === work)) && <div className="button-row">
            {examples.map(([label, text]) => <button key={label} type="button" className="chip welcome-chip" aria-pressed={work === text}
              onClick={() => { setWork(text); input.current?.focus(); }}>{label}</button>)}
          </div>}
        </div>
        <div className="field">
          <label htmlFor="hire-schedule">When should they check in? <span className="muted">(optional)</span></label>
          <input type="text" id="hire-schedule" value={schedule} disabled={sending} maxLength={300}
            placeholder="Every weekday at 9 am" onChange={event => setSchedule(event.target.value)} />
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <footer className="button-row">
          <button type="button" className="button ghost" disabled={sending} onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={!work.trim() || sending}>
            {sending ? "Sending…" : `Ask ${chief} for a proposal`}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
