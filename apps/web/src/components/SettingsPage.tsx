import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { DAILY_TURN_RANGE } from "@aihub/shared";
import { Icon, type IconName } from "./Icon.tsx";
import { CountBadge, type Badge, type Theme } from "./Rail.tsx";

// Settings: one place for everything the operator sets up. Its sections are the office's own
// settings (day and night, and the day's turn budget), the model accounts, access, the office policy and
// the projects. The last four are the panels that used to open from the rail, shown here as pages.

export type SettingsSection = "general" | "models" | "access" | "policy" | "projects";

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: IconName; title: string }> = [
  { id: "general", label: "General", icon: "settings", title: "General: day and night, and the day's turn budget" },
  { id: "models", label: "Models", icon: "user", title: "Model accounts: sign in to Codex or Claude, and the office default" },
  { id: "access", label: "Access", icon: "key", title: "Access: what staff can reach, and who holds it" },
  { id: "policy", label: "Policy", icon: "policy", title: "The office policy: rules every staff member works under" },
  { id: "projects", label: "Projects", icon: "code", title: "Projects: folders on this PC your supervisors may work in" },
];

const THEMES: Array<{ id: Theme; label: string }> = [
  { id: "auto", label: "Follow the sun over Stockholm" },
  { id: "day", label: "Always day" },
  { id: "night", label: "Always night" },
];

interface SettingsPageProps {
  section: SettingsSection;
  onSection(section: SettingsSection): void;
  /** What waits for the operator in each section. */
  badges: Partial<Record<SettingsSection, Badge>>;
  theme: Theme;
  onTheme(theme: Theme): void;
  /** The day's turn budget, or null before the office loads. */
  turnLimit: number | null;
  onTurnLimit(limit: number): Promise<void>;
  /** The open section's panel, for every section but General. */
  children: ReactNode;
}

export function SettingsPage({ section, onSection, badges, theme, onTheme, turnLimit, onTurnLimit, children }: SettingsPageProps) {
  return (
    <section className="view settings-view" aria-labelledby="settings-title">
      <header className="view-head">
        <div>
          <h1 id="settings-title">Settings</h1>
          <p className="muted">How the office is set up: what it runs on, what staff can reach, and the rules they work under.</p>
        </div>
      </header>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          <ul>
            {SECTIONS.map((entry) => {
              const badge = badges[entry.id];
              return (
                <li key={entry.id}>
                  <button type="button" className="settings-tab" aria-current={section === entry.id ? "true" : undefined} onClick={() => onSection(entry.id)} title={entry.title}>
                    <Icon name={entry.icon} />
                    <span>{entry.label}</span>
                    {badge && <CountBadge {...badge} />}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="settings-body">
          {section === "general" ? (
            <section className="card settings-general" aria-labelledby="settings-general-title">
              <h2 id="settings-general-title">General</h2>
              <fieldset className="theme-choice">
                <legend>Day and night</legend>
                {THEMES.map((option) => (
                  <label key={option.id}>
                    <input type="radio" name="theme" checked={theme === option.id} onChange={() => onTheme(option.id)} />
                    {option.label}
                  </label>
                ))}
              </fieldset>
              {turnLimit !== null && <TurnBudget limit={turnLimit} onSave={onTurnLimit} />}
            </section>
          ) : (
            children
          )}
        </div>
      </div>
    </section>
  );
}

/** The day's turn budget: every model turn counts, and background work waits for tomorrow once it runs out. */
function TurnBudget({ limit, onSave }: { limit: number; onSave(limit: number): Promise<void> }) {
  const [value, setValue] = useState(String(limit));
  const [state, setState] = useState<{ saving: boolean; error: string | null }>({ saving: false, error: null });
  useEffect(() => setValue(String(limit)), [limit]);
  const wanted = Number(value);
  const valid = Number.isInteger(wanted) && wanted >= DAILY_TURN_RANGE.min && wanted <= DAILY_TURN_RANGE.max;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || wanted === limit) return;
    setState({ saving: true, error: null });
    try {
      await onSave(wanted);
      setState({ saving: false, error: null });
    } catch (error) {
      setState({ saving: false, error: error instanceof Error ? error.message : "Couldn't save it." });
    }
  };
  return (
    <form className="turn-budget" onSubmit={submit}>
      <label htmlFor="turn-budget">Turns a day</label>
      <div className="turn-budget-row">
        <input
          id="turn-budget"
          type="number"
          inputMode="numeric"
          min={DAILY_TURN_RANGE.min}
          max={DAILY_TURN_RANGE.max}
          step={10}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-describedby="turn-budget-hint"
          aria-invalid={!valid}
        />
        <button type="submit" className="button small" disabled={!valid || wanted === limit || state.saving}>
          {state.saving ? "Saving…" : "Save"}
        </button>
      </div>
      <p id="turn-budget-hint" className="turn-budget-hint">
        {state.error ??
          (valid
            ? "For the whole office: briefings, chats, questions, and meetings. Background work waits for tomorrow once it runs out."
            : `A whole number from ${DAILY_TURN_RANGE.min} to ${DAILY_TURN_RANGE.max}.`)}
      </p>
    </form>
  );
}
