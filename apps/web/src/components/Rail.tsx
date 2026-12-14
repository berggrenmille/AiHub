import { useEffect, useId, useState } from "react";
import type { ThemeChoice } from "../lib/theme.ts";
import { cx } from "../ui/cx.ts";
import { Icon, type IconName } from "./Icon.tsx";
import s from "./Rail.module.css";

// The office's navigation, down the left edge, and along the bottom on a phone. Kontor's places come
// first: the office, Today, the mandates and the ledger. The rest of 1.0's pages fold into one quiet
// group, and everything the operator sets up, connections included, is one Settings page. The Chief
// of Staff's chat opens from the top bar, or with Ctrl+K.

export type Page = "office" | "today" | "mandates" | "ledger" | "chats" | "notes" | "dashboards" | "settings";
export type Theme = ThemeChoice;

interface RailProps {
  page: Page;
  onPage(page: Page): void;
  onIntegrations?(): void;
  /** What waits for the operator on the Today page. */
  today: { waiting: number };
  /** Staff messages the operator hasn't seen in everyone else's chats, and in meetings. */
  unread: number;
  /** Open and waiting assignments. */
  assignments: number;
  assignmentsOpen: boolean;
  onToggleAssignments(): void;
  /** What waits for the operator in Settings, across its sections. */
  settings: { count: number; label: string };
}

const MORE_KEY = "aihub.rail.more";

export function Rail(props: RailProps) {
  const { page, onPage, today } = props;
  const moreId = useId();
  const [phone, setPhone] = useState(() => matchMedia("(max-width: 640px)").matches);
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    const query = matchMedia("(max-width: 640px)");
    const change = () => { setPhone(query.matches); setSheet(false); };
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!sheet) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setSheet(false); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [sheet]);
  // The quiet group stays folded until the operator opens it, or goes to something inside it.
  const inside = page === "chats" || page === "notes" || (phone && page === "dashboards") || props.assignmentsOpen;
  const [expanded, setMore] = useState(() => {
    try {
      return localStorage.getItem(MORE_KEY) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (inside) setMore(true);
  }, [inside]);
  const more = phone ? sheet : expanded;
  const toggleMore = () => {
    if (phone) return setSheet(!sheet);
    const next = !more;
    setMore(next);
    try {
      localStorage.setItem(MORE_KEY, next ? "1" : "0");
    } catch {
      // Storage can be unavailable; the group still opens for this visit.
    }
  };
  const link = (target: Page, icon: IconName, label: string, badge?: Badge) => (
    <li>
      <button type="button" className={s.item} aria-current={page === target ? "page" : undefined} onClick={() => { setSheet(false); onPage(target); }} title={label}>
        <Icon name={icon} size={19} />
        <span className={s.label}>{label}</span>
        {badge && <CountBadge {...badge} />}
      </button>
    </li>
  );

  const integrations = props.onIntegrations && <li><button type="button" className={s.item} title="Integrations" onClick={() => { setSheet(false); props.onIntegrations?.(); }}>
    <Icon name="plug" size={19} /><span className={s.label}>Integrations</span>
  </button></li>;
  return (
    <nav className={s.rail} aria-label="Kontor">
      <div className={s.brand}>
        <Logo />
        <span className={s.label}>Kontor</span>
      </div>
      <ul className={s.group}>
        {link("office", "office", "Office")}
        {link("today", "sun", "Today", { count: today.waiting, tone: "ask", label: `${today.waiting} need${today.waiting === 1 ? "s" : ""} you` })}
        {link("mandates", "policy", "Mandates")}
        {link("ledger", "journal", "Ledger")}
        {!phone && integrations}
        {!phone && link("dashboards", "dashboard", "Dashboards")}
      </ul>
      {sheet && <button aria-label="Close more" className={s.backdrop} onClick={() => setSheet(false)} />}
      <div className={s.more}>
        <button
          type="button"
          className={cx(s.item, s.small, inside && !more && s.holdsCurrent)}
          aria-expanded={more}
          aria-controls={moreId}
          onClick={toggleMore}
          title="More: chats, assignments, notes and dashboards"
        >
          <Icon name="more" size={19} />
          <span className={s.label}>More</span>
          {!more && <CountBadge count={props.unread} label={`${props.unread} unread in chats`} />}
          <Icon name="chevron" size={14} className={cx(s.chevron, more && s.open)} />
        </button>
        <ul id={moreId} className={s.group} hidden={!more}>
          {link("chats", "chats", "Chats", { count: props.unread, label: `${props.unread} unread` })}
          <li>
            <button type="button" className={s.item} aria-pressed={props.assignmentsOpen} onClick={() => { setSheet(false); props.onToggleAssignments(); }} title="Assignments: questions and tasks between staff">
              <Icon name="task" size={19} />
              <span className={s.label}>Assignments</span>
              <CountBadge count={props.assignments} label={`${props.assignments} open`} />
            </button>
          </li>
          {link("notes", "notes", "Notes")}
          {phone && link("dashboards", "dashboard", "Dashboards")}
          {phone && integrations}
          {phone && link("settings", "settings", "Settings", props.settings)}
        </ul>
      </div>
      {!phone && <ul className={cx(s.group, s.bottom)}>
        {link("settings", "settings", "Settings", props.settings.count > 0 ? { count: props.settings.count, tone: "ask", label: props.settings.label } : undefined)}
      </ul>}
    </nav>
  );
}

export interface Badge {
  count: number;
  /** "ask" for things that wait for the operator, in orange; otherwise a plain count, such as unread messages. */
  tone?: "ask" | "plain";
  /** What the count means, for screen readers. */
  label: string;
}

export function CountBadge({ count, tone = "plain", label }: Badge) {
  if (count <= 0) return null;
  return (
    <span className={cx(s.badge, tone === "ask" && s.ask)}>
      <span aria-hidden="true">{count}</span>
      <span className="visually-hidden">, {label}</span>
    </span>
  );
}

/** A small house in the ask's orange: Kontor's mark. */
export function Logo() {
  return (
    <svg className={s.logo} viewBox="0 0 30 30" aria-hidden="true">
      <rect x="1" y="5" width="28" height="24" rx="7" fill="var(--k-ask)" />
      <path d="M6 6 L15 1 L24 6 Z" fill="var(--k-ask)" />
      <rect x="7" y="12" width="6" height="6" rx="1.6" fill="#fff" />
      <rect x="17" y="12" width="6" height="6" rx="1.6" fill="#fff" />
      <rect x="12" y="21" width="6" height="8" rx="1.6" fill="var(--k-ask-ink)" />
    </svg>
  );
}
