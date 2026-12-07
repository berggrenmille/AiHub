import { useState } from "react";
import type { ChiefPermissions as Permissions } from "@aihub/shared";
import { errorText } from "../api.ts";
import { Icon } from "./Icon.tsx";

// What the Chief of Staff may do without asking (DESIGN.md › Authority and data boundaries), on her
// profile card. Changing how staff already here work is on from the start, since each change leaves a receipt
// with an undo; the rest are off until the operator turns them on. The daemon enforces them, not her prompt.

interface ChiefPermissionsProps {
  name: string;
  permissions: Permissions;
  onChange(permissions: Permissions): Promise<void>;
}

/** One switch flipped. The unsafe one goes off with the last of the two it depends on. */
function withChange(permissions: Permissions, key: keyof Permissions, on: boolean): Permissions {
  const next = { ...permissions, [key]: on };
  return next.setUpTeams || next.manageStaff ? next : { ...next, unsafeGrants: false };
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
      key: "manageStaff",
      label: "Change how staff already here work",
      detail: `Web search, what they run on, their instructions, and the projects they work in. You get a receipt in her chat each time, with an undo.`,
    },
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
      disabled: !permissions.setUpTeams && !permissions.manageStaff,
    },
  ];

  return (
    <section className="profile-section chief-permissions" aria-label={`What ${name} may do without asking`}>
      <h3>Without asking you</h3>
      <p className="muted small">What is off here, {name} asks you about on a card first. You can change these at any time.</p>
      <ul className="plain-list">
        {rows.map((row) => (
          <li key={row.key} className={row.unsafe ? "permission-unsafe" : undefined}>
            <label>
              <input
                type="checkbox"
                checked={permissions[row.key]}
                disabled={busy || row.disabled}
                onChange={(event) => void change(withChange(permissions, row.key, event.target.checked))}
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
