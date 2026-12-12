import { useMemo, useState, type FormEvent } from "react";
import { ACTIVE_LEVELS, type Agent, type AuthorityLevel, type Mandate, type MandateInput, type Responsibility, type Space } from "@aihub/shared";
import { errorText } from "../api.ts";
import { lookFor } from "../lib/avatar.ts";
import { LEVEL_NAMES, mandateName, mandatesBySpace, STATUS_LABELS } from "../lib/kontor.ts";
import { formatUsd } from "../lib/money.ts";
import { Button } from "../ui/Button.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Face } from "../ui/Face.tsx";
import { Field, TextInput } from "../ui/Field.tsx";
import { LevelPill } from "../ui/LevelPill.tsx";
import { Select } from "../ui/Select.tsx";
import { cx } from "../ui/cx.ts";
import s from "./MandatesPage.module.css";

// Every mandate, by space, so one can be found; and a new one, from a holder, a purpose and a level.
// The daemon fills in the rest, and the mandate's own page edits it.

interface MandatesPageProps {
  mandates: Mandate[];
  spaces: Space[];
  agents: Agent[];
  responsibilities: Responsibility[];
  nameOf(agentId: string): string;
  /** A holder to start the new-mandate form with, such as from a person's panel. */
  newFor: string | null;
  onOpen(mandateId: string): void;
  onCreate(input: MandateInput): Promise<string>;
}

export function MandatesPage(props: MandatesPageProps) {
  const { mandates, spaces, agents, nameOf } = props;
  const groups = useMemo(() => mandatesBySpace(mandates, spaces), [mandates, spaces]);
  const [creating, setCreating] = useState(props.newFor !== null);

  return (
    <section className={s.page} aria-labelledby="mandates-title">
      <header className={s.head}>
        <h1 id="mandates-title" className={s.title}>
          Mandates
        </h1>
        {!creating && spaces.length > 0 && agents.length > 0 && (
          <Button variant="primary" onClick={() => setCreating(true)}>
            New mandate
          </Button>
        )}
      </header>

      {creating && <NewMandate {...props} onCancel={() => setCreating(false)} />}

      {spaces.length === 0 && mandates.length === 0 && <EmptyState title="No spaces yet." />}
      {spaces.length > 0 && mandates.length === 0 && !creating && <EmptyState title="No mandates yet." />}

      {groups.map(({ space, mandates: list }) => (
        <section key={space?.id ?? "unknown"} className={s.space} aria-label={space?.name ?? "Unknown space"}>
          <h2 className={s.spaceHeading}>
            {space?.name ?? "Unknown space"}
            <span className={s.cap}>{space ? (space.dailyCapUsd === null ? "No daily cap" : `${formatUsd(space.dailyCapUsd)} a day`) : ""}</span>
          </h2>
          {list.length === 0 ? (
            <p className={s.none}>No mandates in {space?.name ?? "it"}.</p>
          ) : (
            <ul className={s.list}>
              {list.map((mandate) => {
                const holder = agents.find((agent) => agent.id === mandate.holderId);
                const name = mandateName(mandate, props.responsibilities, agents);
                return (
                  <li key={mandate.id}>
                    <button type="button" className={cx(s.row, mandate.status !== "active" && s.quiet)} onClick={() => props.onOpen(mandate.id)}>
                      <span className={s.who}>
                        {holder && <Face look={lookFor(holder.avatar)} size={28} />}
                        <b>{nameOf(mandate.holderId)}</b>
                      </span>
                      <span className={s.what}>
                        <span className={s.name}>{name}</span>
                        {mandate.purpose !== name && <span className={s.purpose}>{mandate.purpose}</span>}
                      </span>
                      <LevelPill level={mandate.level} className={s.level} />
                      <span className={s.state}>{mandate.status === "active" ? "" : STATUS_LABELS[mandate.status]}</span>
                      <span className={s.money}>
                        {formatUsd(mandate.spentTodayUsd)}
                        {mandate.dailyCapUsd !== null && <span className={s.muted}> / {mandate.dailyCapUsd.toFixed(2)}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
    </section>
  );
}

function NewMandate({ agents, spaces, nameOf, newFor, onCreate, onOpen, onCancel }: MandatesPageProps & { onCancel(): void }) {
  const [holderId, setHolderId] = useState(newFor ?? agents.find((agent) => agent.role === "supervisor")?.id ?? agents[0]?.id ?? "");
  const [spaceId, setSpaceId] = useState(spaces[0]?.id ?? "");
  const [purpose, setPurpose] = useState("");
  const [weekly, setWeekly] = useState(false);
  const suggestWeekly = /\b(weekly|every week|each week|mondays?)\b/i.test(purpose);
  const [level, setLevel] = useState<AuthorityLevel>("prepare");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!purpose.trim()) return setError("Say what it is for, in one sentence.");
    setBusy(true);
    setError(null);
    onCreate({ holderId, spaceId, purpose: purpose.trim(), instructions: "", level, triggers: weekly ? [{ type: "schedule", days: "mondays", time: "09:00" }] : [] }).then(onOpen, (failure: unknown) => {
      setBusy(false);
      setError(errorText(failure));
    });
  };

  return (
    <form className={s.form} onSubmit={submit} aria-label="New mandate">
      <Field label="What it is for" hint="One sentence, such as: Keep the studio inbox answered and filed.">
        {(field) => <TextInput {...field} value={purpose} maxLength={300} onChange={(event) => setPurpose(event.target.value)} autoFocus />}
      </Field>
      <div className={s.pair}>
        <Field label="Held by">{(field) => <Select {...field} value={holderId} onValueChange={setHolderId} options={agents.map((agent) => ({ value: agent.id, label: nameOf(agent.id) }))} />}</Field>
        {spaces.length > 1 && <Field label="Space">{(field) => <Select {...field} value={spaceId} onValueChange={setSpaceId} options={spaces.map((space) => ({ value: space.id, label: space.name }))} />}</Field>}
        <Field label="Level">
          {(field) => <Select {...field} value={level} onValueChange={(value) => setLevel(value as AuthorityLevel)} options={ACTIVE_LEVELS.map((candidate) => ({ value: candidate, label: LEVEL_NAMES[candidate] }))} />}
        </Field>
      </div>
      <label>
        <input type="checkbox" checked={weekly} onChange={event => setWeekly(event.target.checked)} />
        {suggestWeekly ? " Suggested weekly schedule" : " Run weekly"} · Mondays at 09:00 Stockholm time
      </label>
      <p className={s.muted}>
        {spaces.length === 1 && `In ${spaces[0]!.name}. `}Starts with Notes access, no rules and no separate usage limit. {weekly ? "Runs while Kontor is available." : "Runs only when asked."}
      </p>
      <div className={s.buttons}>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Creating…" : "Create mandate"}
        </Button>
        <Button onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
