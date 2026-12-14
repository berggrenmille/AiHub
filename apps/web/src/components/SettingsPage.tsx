import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon.tsx";
import { CountBadge, type Badge, type Theme } from "./Rail.tsx";

// Settings: one place for everything the operator sets up. Its sections are the office's own
// settings (day and night), the model accounts, the API keys, access, the office policy and the
// projects. The last four are the panels that used to open from the rail, shown here as pages.

export type SettingsSection = "general" | "models" | "keys" | "integrations" | "access" | "policy" | "projects";

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: IconName; title: string }> = [
  { id: "general", label: "General", icon: "settings", title: "General: day and night" },
  { id: "models", label: "Models", icon: "user", title: "Model accounts: sign in to Codex or Claude, and the office default" },
  { id: "keys", label: "API keys", icon: "key", title: "API keys for model providers, and local servers such as Ollama" },
  { id: "integrations", label: "Integrations", icon: "plug", title: "Accounts, MCP servers and apps" },
  { id: "access", label: "Access", icon: "lock", title: "Access: what staff can reach, and who holds it" },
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
  /** The open section's panel, for every section but General. */
  children: ReactNode;
}

export function SettingsPage({ section, onSection, badges, theme, onTheme, children }: SettingsPageProps) {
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
            </section>
          ) : (
            children
          )}
        </div>
      </div>
    </section>
  );
}
