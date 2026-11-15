import { useState } from "react";
import type { ChiefPermissions as Permissions } from "@aihub/shared";
import { errorText } from "../api.ts";
import { Icon } from "./Icon.tsx";

// What the Chief of Staff may do without asking (DESIGN.md › Authority and data boundaries), on her
// profile card. Each is off until the operator turns it on; the daemon enforces it, not her prompt.

interface ChiefPermissionsProps {
  name: string;
  permissions: Permissions;
  onChange(permissions: Permissions): Promise<void>;
}

export function ChiefPermissions({ name, permissions, onChange }: ChiefPermissionsProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (next: Permissions) => {
    setBusy(true);
    setError(null);
    try {
      await onChange(next);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  const rows: Array<{ key: keyof Permissions; label: string; detail: string; unsafe?: boolean; disabled?: boolean }> = [
    {
      key: "lookIntoAccounts",
      label: "Look into connected accounts",
      detail: `${name} only reads, with what each service says only reads, to set staff up herself.`,
    },
    {
      key: "setUpTeams",
      label: "Hire staff and set teams up",
      detail: `Without your approval: who joins, what they watch, the projects they work in, and what workers run on. You see what she did in her chat.`,
    },
    {
      key: "unsafeGrants",
      label: "Also grant what breaks the data boundary",
      detail: "Such as running commands in a project, or operations that change things or reach others. Something staff read could then make them act outside the office.",
      unsafe: true,
      disabled: !permissions.setUpTeams,
    },
  ];

  return (
    <section className="profile-section chief-permissions" aria-label={`What ${name} may do without asking`}>
      <h3>Without asking you</h3>
      <p className="muted small">While these are off, {name} asks you on a card first. You can change them at any time.</p>
      <ul className="plain-list">
        {rows.map((row) => (
          <li key={row.key} className={row.unsafe ? "permission-unsafe" : undefined}>
            <label>
              <input
                type="checkbox"
                checked={permissions[row.key]}
                disabled={busy || row.disabled}
                onChange={(event) => void change({ ...permissions, [row.key]: event.target.checked, ...(row.key === "setUpTeams" && !event.target.checked && { unsafeGrants: false }) })}
              />
              <span>
                <strong>{row.label}</strong>
                {row.unsafe && (
                  <span className="pill tiny unsafe-optional">
                    <Icon name="warning" size={12} /> Unsafe
                  </span>
                )}
                <span className="block small muted">{row.detail}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {error && (
        <p className="form-error small" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
