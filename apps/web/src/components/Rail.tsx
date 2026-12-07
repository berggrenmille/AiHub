import { useEffect, useId, useState } from "react";
import type { Look } from "../lib/avatar.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { Portrait } from "./office/Figure.tsx";

// The office's navigation, down the left edge. Three places come first: the office, Today, and the
// Chief of Staff's chat. The rest of the pages fold into one quiet group, and everything the operator
// sets up (models, access, policy, projects, the theme and the turn budget) is one Settings page.

export type Page = "office" | "today" | "chats" | "notes" | "dashboards" | "settings";
export type Theme = "dark" | "light";

interface RailProps {
  page: Page;
  onPage(page: Page): void;
  /** What waits for the operator on the Today page: items and decisions, and whether any item is urgent. */
  today: { waiting: number; urgent: boolean };
  /** The Chief of Staff's chat: whether it is on screen, and what she sent that the operator hasn't seen. */
  chief: { name: string; look: Look | null; open: boolean; unread: number; onToggle(): void };
  /** Staff messages the operator hasn't seen in everyone else's chats, and in meetings. */
  unread: number;
  /** Open and waiting assignments. */
  assignments: number;
  assignmentsOpen: boolean;
  onToggleAssignments(): void;
  /** What waits for the operator in Settings, across its sections. */
  settings: { count: number; urgent: boolean; label: string };
}

const MORE_KEY = "aihub.rail.more";

export function Rail(props: RailProps) {
  const { page, onPage, today, chief } = props;
  const moreId = useId();
  // The quiet group stays folded until the operator opens it, or goes to something inside it.
  const inside = page === "chats" || page === "notes" || page === "dashboards" || props.assignmentsOpen;
  const [more, setMore] = useState(() => {
    try {
      return localStorage.getItem(MORE_KEY) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (inside) setMore(true);
  }, [inside]);
  const toggleMore = () => {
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
      <button type="button" className="rail-item" aria-current={page === target ? "page" : undefined} onClick={() => onPage(target)} title={label}>
        <Icon name={icon} />
        <span className="rail-label">{label}</span>
        {badge && <CountBadge {...badge} />}
      </button>
    </li>
  );
  const panel = (open: boolean, onToggle: () => void, icon: IconName, label: string, title: string, badge?: Badge) => (
    <li>
      <button type="button" className="rail-item" aria-pressed={open} onClick={onToggle} title={title}>
        <Icon name={icon} />
        <span className="rail-label">{label}</span>
        {badge && <CountBadge {...badge} />}
      </button>
    </li>
  );

  return (
    <nav className="rail" aria-label="AiHub">
      <div className="rail-brand">
        <Logo />
        <span className="rail-label">AiHub</span>
      </div>
      <ul className="rail-group rail-primary">
        {link("office", "office", "Office")}
        {link("today", "sun", "Today", { count: today.waiting, tone: today.urgent ? "urgent" : "open", label: `${today.waiting} need${today.waiting === 1 ? "s" : ""} you${today.urgent ? ", some urgent" : ""}` })}
        <li>
          <button type="button" className="rail-item rail-chief" aria-pressed={chief.open} onClick={chief.onToggle} title={`Chat with ${chief.name}`}>
            {chief.look ? <Portrait look={chief.look} size={24} animated={false} /> : <Icon name="chat" />}
            <span className="rail-label">{chief.name}</span>
            <CountBadge count={chief.unread} tone="accent" label={`${chief.unread} unread`} />
          </button>
        </li>
      </ul>
      <div className={`rail-more${more ? " open" : ""}`}>
        <button
          type="button"
          className={`rail-item rail-more-toggle${inside && !more ? " holds-current" : ""}`}
          aria-expanded={more}
          aria-controls={moreId}
          onClick={toggleMore}
          title="More: chats, assignments, notes and dashboards"
        >
          <Icon name="more" />
          <span className="rail-label">More</span>
          {!more && <CountBadge count={props.unread} tone="accent" label={`${props.unread} unread in other chats`} />}
          <Icon name="chevron" size={14} className="rail-more-chevron" />
        </button>
        <ul id={moreId} className="rail-group rail-secondary" hidden={!more}>
          {link("chats", "chats", "Chats", { count: props.unread, tone: "accent", label: `${props.unread} unread` })}
          {panel(props.assignmentsOpen, props.onToggleAssignments, "task", "Assignments", "Assignments: questions and tasks between staff", {
            count: props.assignments,
            tone: "open",
            label: `${props.assignments} open`,
          })}
          {link("notes", "notes", "Notes")}
          {link("dashboards", "dashboard", "Dashboards")}
        </ul>
      </div>
      <ul className="rail-group rail-bottom">
        {link("settings", "settings", "Settings", props.settings.count > 0 ? { count: props.settings.count, tone: props.settings.urgent ? "urgent" : "open", label: props.settings.label } : undefined)}
      </ul>
    </nav>
  );
}

export interface Badge {
  count: number;
  tone?: "urgent" | "open" | "accent";
  /** What the count means, for screen readers. */
  label: string;
}

export function CountBadge({ count, tone, label }: Badge) {
  if (count <= 0) return null;
  return (
    <span className={`count-badge${tone ? ` tone-${tone}` : ""}`}>
      <span aria-hidden="true">{count}</span>
      <span className="visually-hidden">, {label}</span>
    </span>
  );
}

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="3" y="7" width="26" height="20" rx="5" fill="var(--accent)" />
      <rect x="7" y="11" width="7" height="6" rx="1.5" fill="var(--on-accent)" opacity="0.9" />
      <rect x="18" y="11" width="7" height="6" rx="1.5" fill="var(--on-accent)" opacity="0.9" />
      <rect x="13" y="19" width="6" height="8" rx="1.5" fill="var(--on-accent)" />
      <path d="M8 7 L16 2 L24 7" stroke="var(--accent)" strokeWidth="2.4" fill="none" strokeLinejoin="round" />
    </svg>
  );
}
