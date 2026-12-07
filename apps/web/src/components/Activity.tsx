import { useEffect, useMemo, useRef, useState } from "react";
import type { ActivityEntry } from "@aihub/shared";
import { activityLine, activityTone, formatDateTime, formatFeedTime } from "../format.ts";
import { tickerLines } from "../lib/ticker.ts";
import { briefingIn, MAX_TOASTS, toastWorthy, type ToastContext } from "../lib/toasts.ts";
import { Icon } from "./Icon.tsx";

// Activity as a ticker along the bottom, in plain words; toasts for what needs the operator; and the
// full log on demand, with every entry as the daemon wrote it.

interface TickerProps {
  entries: ActivityEntry[];
  agentName(agentId: string | null): string;
  onOpenLog(): void;
}

export function ActivityTicker({ entries, agentName, onOpenLog }: TickerProps) {
  // Who is doing what, in plain words; a run's numbers and its model stay in the log (lib/ticker.ts).
  const latest = useMemo(() => tickerLines(entries, agentName), [entries, agentName]);
  return (
    <footer className="ticker" aria-label="Latest activity">
      <button type="button" className="ticker-log" onClick={onOpenLog}>
        <Icon name="activity" size={16} /> Activity log
      </button>
      <ol className="ticker-items">
        {latest.length === 0 && <li className="muted">Quiet so far.</li>}
        {latest.map((line) => (
          <li key={line.id} className={`ticker-item tone-${activityTone(line.kind)} kind-${line.kind}`}>
            <span className="feed-marker" aria-hidden="true" />
            <time dateTime={line.at} title={formatDateTime(line.at)}>
              {formatFeedTime(line.at).slice(0, 5)}
            </time>
            {line.who && <span className="ticker-agent">{line.who}</span>}
            <span className="ticker-summary">{line.text}</span>
          </li>
        ))}
      </ol>
    </footer>
  );
}

export function ActivityLog({ entries, agentName, onClose }: { entries: ActivityEntry[]; agentName(agentId: string | null): string; onClose(): void }) {
  const now = new Date();
  return (
    <aside className="drawer activity-drawer" aria-labelledby="activity-title">
      <header className="drawer-head">
        <div className="drawer-title">
          <h2 id="activity-title">Activity</h2>
          <p className="muted small">Everything the office did, newest first</p>
        </div>
        <button type="button" className="icon-button" onClick={onClose} title="Close the activity log">
          <Icon name="close" />
          <span className="visually-hidden">Close the activity log</span>
        </button>
      </header>
      <div className="drawer-body">
        {entries.length === 0 ? (
          <p className="empty">Nothing has happened yet.</p>
        ) : (
          <ol className="feed">
            {entries.map((entry) => (
              <li key={entry.id} className={`feed-item tone-${activityTone(entry.kind)}`}>
                <span className="feed-marker" aria-hidden="true" />
                <div className="feed-text">
                  <p className="feed-meta">
                    <span className="feed-agent">{agentName(entry.agentId)}</span>
                    <time dateTime={entry.at} title={formatDateTime(entry.at)}>
                      {formatFeedTime(entry.at, now)}
                    </time>
                  </p>
                  <p className="feed-summary">{entry.summary}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  );
}

const TOAST_MS = 6000;

/**
 * Shows a toast for each new activity entry that needs the operator or went wrong (lib/toasts.ts).
 * Entries already there on load don't count. A burst shows the newest and folds the rest into a line
 * that opens the log.
 */
interface ToastsProps {
  entries: ActivityEntry[];
  loaded: boolean;
  agentName(agentId: string | null): string;
  context: ToastContext;
  onOpenLog(): void;
  onOpenToday(): void;
}

export function Toasts({ entries, loaded, agentName, context, onOpenLog, onOpenToday }: ToastsProps) {
  const seen = useRef<number | null>(null);
  const [toasts, setToasts] = useState<ActivityEntry[]>([]);
  // What is on screen changes often; the filter reads it as of each new entry.
  const latest = useRef(context);
  latest.current = context;

  useEffect(() => {
    if (!loaded) return;
    const newest = entries[0]?.id ?? 0;
    if (seen.current === null) {
      seen.current = newest;
      return;
    }
    const fresh = entries.filter((entry) => entry.id > seen.current! && toastWorthy(entry, latest.current)).reverse();
    seen.current = Math.max(seen.current, newest);
    if (fresh.length === 0) return;
    setToasts((current) => [...current, ...fresh]);
    // Not cleared when entries change again: each batch leaves on its own schedule.
    setTimeout(() => setToasts((current) => current.filter((toast) => !fresh.includes(toast))), TOAST_MS);
  }, [entries, loaded]);

  const shown = toasts.length > MAX_TOASTS ? toasts.slice(-(MAX_TOASTS - 1)) : toasts;
  const folded = toasts.length - shown.length;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {folded > 0 && (
        <div className="toast toast-more">
          <p>
            {folded} more {folded === 1 ? "update" : "updates"}
          </p>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setToasts([]);
              onOpenLog();
            }}
          >
            Open the activity log
          </button>
        </div>
      )}
      {shown.map((toast) => {
        const line = activityLine(agentName(toast.agentId), toast.summary);
        return (
          <div key={toast.id} className={`toast tone-${activityTone(toast.kind)} kind-${toast.kind}`}>
            <span className="feed-marker" aria-hidden="true" />
            <p>
              {line.who && <strong>{line.who}</strong>} {line.text}
              {briefingIn(toast, context) && (
                <>
                  {" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => {
                      setToasts((current) => current.filter((other) => other !== toast));
                      onOpenToday();
                    }}
                  >
                    Read it on Today
                  </button>
                </>
              )}
            </p>
            <button type="button" className="icon-button small" onClick={() => setToasts((current) => current.filter((other) => other !== toast))} title="Dismiss">
              <Icon name="close" size={14} />
              <span className="visually-hidden">Dismiss</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
