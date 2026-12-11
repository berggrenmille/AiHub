import { useEffect, useId, useMemo, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import {
  AUTHORITY_LEVELS,
  type Agent,
  type Ask,
  type AuthorityLevel,
  type Mandate,
  type MandateHours,
  type MandateInput,
  type MandateReach,
  type MandateRule,
  type MandateTrigger,
  type ModelOption,
  type Project,
  type Receipt,
  type Responsibility,
  type Run,
  type Service,
  type SourceConnection,
  type Space,
} from "@aihub/shared";
import { errorText, listReceipts } from "../api.ts";
import { formatLongDate } from "../format.ts";
import { lookFor } from "../lib/avatar.ts";
import { hoursText, LEVEL_NAMES, mandateName, mergeReceipts, parseCap, reachText, ruleId, STATUS_LABELS, suggestionsFor, triggerText } from "../lib/kontor.ts";
import { modelName } from "../lib/models.ts";
import { formatUsd } from "../lib/money.ts";
import { presenceOf } from "../lib/presence.ts";
import { Workstation } from "../components/office/Station.tsx";
import { Button } from "../ui/Button.tsx";
import { Chip } from "../ui/Chip.tsx";
import { Face } from "../ui/Face.tsx";
import { Field, TextArea, TextInput } from "../ui/Field.tsx";
import { LEVEL_MEANING } from "../ui/LevelPill.tsx";
import { Select } from "../ui/Select.tsx";
import { Switch } from "../ui/Switch.tsx";
import { useToast } from "../ui/Toast.tsx";
import { cx } from "../ui/cx.ts";
import { ReceiptList } from "./Receipts.tsx";
import s from "./MandatePage.module.css";

// One mandate on one screen (docs/v2/01-vision.md › Mandates): the job, the level, the caps, the May
// and Never rules, what it reaches, when it runs, when its holder may ask, the last eight receipts,
// and Vera's suggestion to widen or narrow it. Every part is edited in place and saved with PATCH.

const LAST = 8;

export interface MandateActions {
  update(mandateId: string, patch: Partial<MandateInput>): Promise<void>;
  setRunning(mandateId: string, running: boolean): Promise<void>;
  run(mandateId: string): Promise<string>;
  undo(receiptId: string): Promise<void>;
  answer(askId: string, optionId: string, text?: string): Promise<void>;
}

interface MandatePageProps {
  mandate: Mandate;
  agents: Agent[];
  spaces: Space[];
  responsibilities: Responsibility[];
  receipts: Receipt[];
  asks: Ask[];
  runs: Record<string, Run>;
  connections: SourceConnection[];
  services: Service[];
  projects: Project[];
  models: ModelOption[] | null;
  chief: Agent | null;
  now: number;
  nameOf(agentId: string): string;
  actions: MandateActions;
  onBack(): void;
  onTalk(agentId: string): void;
  /** Opens the holder's profile, where their model is changed. */
  onOpenProfile(agentId: string): void;
  onSelectAgent(agentId: string): void;
}

export function MandatePage(props: MandatePageProps) {
  const { mandate, agents, actions, now } = props;
  const holder = agents.find((agent) => agent.id === mandate.holderId) ?? null;
  const holderName = props.nameOf(mandate.holderId);
  const space = props.spaces.find((candidate) => candidate.id === mandate.spaceId) ?? null;
  const name = mandateName(mandate, props.responsibilities, agents);
  const toast = useToast();
  const patch = (changes: Partial<MandateInput>) => actions.update(mandate.id, changes);

  // The last eight from the daemon, kept current by the stream's receipts.
  const [paged, setPaged] = useState<Receipt[]>([]);
  useEffect(() => {
    let stale = false;
    listReceipts({ mandateId: mandate.id, limit: LAST }).then(
      (list) => !stale && setPaged(list),
      () => undefined,
    );
    return () => {
      stale = true;
    };
  }, [mandate.id]);
  const last = useMemo(
    () => mergeReceipts(props.receipts.filter((receipt) => receipt.mandateId === mandate.id), paged).slice(0, LAST),
    [props.receipts, paged, mandate.id],
  );
  const suggestions = useMemo(() => suggestionsFor(mandate.id, props.asks), [props.asks, mandate.id]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = (work: () => Promise<unknown>, done?: (result: unknown) => void) => {
    setBusy(true);
    setError(null);
    work().then(
      (result) => {
        setBusy(false);
        done?.(result);
      },
      (failure: unknown) => {
        setBusy(false);
        setError(errorText(failure));
      },
    );
  };

  const ended = mandate.status === "ended";
  const model = holder?.model ? modelName(holder.model, props.models) : null;

  return (
    <section className={s.page} aria-labelledby="mandate-title">
      <div className={s.main}>
        <button type="button" className={s.back} onClick={props.onBack}>
          ← Mandates
        </button>
        <header className={s.head}>
          <div className={s.pod} aria-hidden="true">
            <Chip className={s.podTag}>{name}</Chip>
            {holder && <Workstation look={lookFor(holder.avatar)} presence={presenceOf(holder, props.runs, now)} talking={false} />}
          </div>
          <div className={s.headText}>
            <h1 id="mandate-title" className={s.title}>
              {name}
              {mandate.status !== "active" && <Chip tone="plain">{STATUS_LABELS[mandate.status]}</Chip>}
            </h1>
            <p className={s.byline}>
              Held by{" "}
              <button type="button" className={s.inline} onClick={() => props.onSelectAgent(mandate.holderId)}>
                {holderName}
              </button>{" "}
              since {formatLongDate(mandate.createdAt).replace(/^\w+ /, "")}
              {space && ` in ${space.name}`}.{model && ` Runs on ${model}.`}
            </p>
            <div className={s.actions}>
              {holder && <Button onClick={() => props.onTalk(holder.id)}>Talk to {holderName}</Button>}
              {!ended && (
                <Button disabled={busy} onClick={() => act(() => actions.setRunning(mandate.id, mandate.status !== "active"))}>
                  {mandate.status === "active" ? "Pause" : "Resume"}
                </Button>
              )}
              {!ended && (
                <Button disabled={busy || mandate.status !== "active"} onClick={() => act(() => actions.run(mandate.id), (message) => toast({ title: String(message || `${holderName} is on it`) }))}>
                  Run now
                </Button>
              )}
              {holder && <Button onClick={() => props.onOpenProfile(holder.id)}>Change model</Button>}
            </div>
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
          </div>
        </header>

        <JobRow mandate={mandate} onSave={patch} />

        <Section label="Authority">
          <LevelChoice level={mandate.level} disabled={ended} onChoose={(level) => patch({ level })} />
        </Section>

        <CapsRow mandate={mandate} space={space} onSave={patch} />

        <RulesRow effect="may" mandate={mandate} services={props.services} onSave={patch} />
        <RulesRow effect="never" mandate={mandate} services={props.services} onSave={patch} />

        <ReachRow mandate={mandate} connections={props.connections} services={props.services} projects={props.projects} onSave={patch} />

        <TriggersRow mandate={mandate} connections={props.connections} onSave={patch} />

        <HoursRow mandate={mandate} holderName={holderName} onSave={patch} />
      </div>

      <aside className={s.side} aria-label="Receipts and suggestions">
        <h2 className={s.sideHeading}>Last {LAST} receipts</h2>
        {last.length === 0 ? (
          <p className={s.muted}>None yet.</p>
        ) : (
          <ReceiptList label={`Last ${LAST} receipts`} receipts={last} agents={agents} nameOf={props.nameOf} onUndo={actions.undo} hideWho now={now} />
        )}
        {suggestions.map((ask) => (
          <Suggestion key={ask.id} ask={ask} chief={props.chief} onAnswer={actions.answer} />
        ))}
      </aside>
    </section>
  );
}

/** A labelled row of the mandate, with an Edit button that swaps the value for its form. */
function Section({ label, children, edit }: { label: string; children: ReactNode; edit?: { editing: boolean; onEdit(): void } }) {
  return (
    <div className={s.row}>
      <h2 className={s.key}>{label}</h2>
      <div className={s.value}>{children}</div>
      {edit && !edit.editing && (
        <Button variant="quiet" size="s" className={s.edit} onClick={edit.onEdit} aria-label={`Edit ${label.toLowerCase()}`}>
          Edit
        </Button>
      )}
    </div>
  );
}

/** Save and Cancel under a row's form, and what went wrong. */
function FormButtons({ busy, error, onCancel, save = "Save" }: { busy: boolean; error: string | null; onCancel(): void; save?: string }) {
  return (
    <>
      <div className={s.formButtons}>
        <Button type="submit" variant="primary" size="s" disabled={busy}>
          {busy ? "Saving…" : save}
        </Button>
        <Button size="s" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** Saving state for one row's form. */
function useSave(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = (work: Promise<void>) => {
    setBusy(true);
    setError(null);
    work.then(
      () => {
        setBusy(false);
        onDone();
      },
      (failure: unknown) => {
        setBusy(false);
        setError(errorText(failure));
      },
    );
  };
  return { busy, error, setError, save };
}

function JobRow({ mandate, onSave }: { mandate: Mandate; onSave(patch: Partial<MandateInput>): Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [purpose, setPurpose] = useState(mandate.purpose);
  const [instructions, setInstructions] = useState(mandate.instructions);
  const { busy, error, setError, save } = useSave(() => setEditing(false));
  const open = () => {
    setPurpose(mandate.purpose);
    setInstructions(mandate.instructions);
    setEditing(true);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!purpose.trim()) return setError("Say what the mandate is for, in one sentence.");
    save(onSave({ purpose: purpose.trim(), instructions: instructions.trim() }));
  };
  return (
    <Section label="Job" edit={{ editing, onEdit: open }}>
      {editing ? (
        <form className={s.form} onSubmit={submit}>
          <Field label="What it is for">{(field) => <TextInput {...field} value={purpose} maxLength={300} onChange={(event) => setPurpose(event.target.value)} autoFocus />}</Field>
          <Field label="Standing instructions" hint="What the holder reads before each run.">
            {(field) => <TextArea {...field} rows={5} value={instructions} maxLength={4000} onChange={(event) => setInstructions(event.target.value)} />}
          </Field>
          <FormButtons busy={busy} error={error} onCancel={() => setEditing(false)} />
        </form>
      ) : (
        <>
          <p className={s.text}>{mandate.purpose}</p>
          {mandate.instructions && <p className={cx(s.text, s.muted, s.prewrap)}>{mandate.instructions}</p>}
        </>
      )}
    </Section>
  );
}

/** The four levels side by side, the current one filled. Arrow keys move between them. */
function LevelChoice({ level, disabled, onChoose }: { level: AuthorityLevel; disabled: boolean; onChoose(level: AuthorityLevel): Promise<void> }) {
  const [pending, setPending] = useState<AuthorityLevel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = pending ?? level;
  const choose = (next: AuthorityLevel) => {
    if (next === level || disabled) return;
    setPending(next);
    setError(null);
    onChoose(next).then(
      () => setPending(null),
      (failure: unknown) => {
        setPending(null);
        setError(errorText(failure));
      },
    );
  };
  const onKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = AUTHORITY_LEVELS[(index + step + AUTHORITY_LEVELS.length) % AUTHORITY_LEVELS.length]!;
    choose(next);
    (event.currentTarget.parentElement?.children[AUTHORITY_LEVELS.indexOf(next)] as HTMLElement | undefined)?.focus();
  };
  return (
    <>
      <div className={s.levels} role="radiogroup" aria-label="Authority level">
        {AUTHORITY_LEVELS.map((candidate, index) => (
          <button
            key={candidate}
            type="button"
            role="radio"
            aria-checked={candidate === shown}
            tabIndex={candidate === shown ? 0 : -1}
            className={cx(s.level, candidate === shown && s.on)}
            disabled={disabled}
            onClick={() => choose(candidate)}
            onKeyDown={(event) => onKey(event, index)}
          >
            <b>{LEVEL_NAMES[candidate]}</b>
            {LEVEL_MEANING[candidate]}
          </button>
        ))}
      </div>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function CapsRow({ mandate, space, onSave }: { mandate: Mandate; space: Space | null; onSave(patch: Partial<MandateInput>): Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [daily, setDaily] = useState("");
  const [payment, setPayment] = useState("");
  const [currency, setCurrency] = useState("SEK");
  const { busy, error, setError, save } = useSave(() => setEditing(false));
  const open = () => {
    setDaily(mandate.dailyCapUsd === null ? "" : mandate.dailyCapUsd.toFixed(2));
    setPayment(mandate.spendCap ? String(mandate.spendCap.amount) : "");
    setCurrency(mandate.spendCap?.currency ?? "SEK");
    setEditing(true);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const cap = parseCap(daily);
    if (!cap.ok) return setError(cap.error);
    let spendCap: Mandate["spendCap"] = null;
    if (payment.trim()) {
      const amount = Number(payment.trim().replace(/\s/g, "").replace(",", "."));
      if (!Number.isFinite(amount) || amount < 0) return setError("The most one payment may be, as a number, or empty for none.");
      if (!/^[A-Za-z]{3}$/.test(currency.trim())) return setError("A currency code such as SEK, EUR or USD.");
      spendCap = { amount, currency: currency.trim().toUpperCase() };
    }
    save(onSave({ dailyCapUsd: cap.value, spendCap }));
  };
  const parts: string[] = [];
  if (mandate.spendCap) parts.push(`${mandate.spendCap.amount.toLocaleString("en-GB")} ${mandate.spendCap.currency} a payment.`);
  parts.push(mandate.dailyCapUsd === null ? "No daily cap of its own." : `${formatUsd(mandate.dailyCapUsd)} a day for the model.`);
  return (
    <Section label="Caps" edit={{ editing, onEdit: open }}>
      {editing ? (
        <form className={s.form} onSubmit={submit}>
          <div className={s.pair}>
            <Field label="A day, for the model" hint="In dollars. Empty: only the space's cap applies.">
              {(field) => <TextInput {...field} inputMode="decimal" value={daily} onChange={(event) => setDaily(event.target.value)} autoFocus />}
            </Field>
            <Field label="One payment at most" hint="For a spend mandate. Empty: none.">
              {(field) => <TextInput {...field} inputMode="decimal" value={payment} onChange={(event) => setPayment(event.target.value)} />}
            </Field>
            <Field label="Currency">{(field) => <TextInput {...field} className={s.short} maxLength={3} value={currency} onChange={(event) => setCurrency(event.target.value)} />}</Field>
          </div>
          <FormButtons busy={busy} error={error} onCancel={() => setEditing(false)} />
        </form>
      ) : (
        <>
          <p className={s.text}>{parts.join(" ")}</p>
          <p className={cx(s.text, s.muted)}>
            Spent today {formatUsd(mandate.spentTodayUsd)}
            {mandate.dailyCapUsd !== null && ` of ${formatUsd(mandate.dailyCapUsd)}`}.
            {space && (space.dailyCapUsd === null ? ` ${space.name} has no daily cap.` : ` ${space.name} allows ${formatUsd(space.dailyCapUsd)} a day across its mandates.`)}
          </p>
        </>
      )}
    </Section>
  );
}

/** Operations a rule can name: each operation of the services the mandate reaches, or of every service. */
function operationChoices(mandate: Mandate, services: Service[]): Array<{ value: string; label: string }> {
  const reached = new Set(mandate.reach.flatMap((reach) => (reach.kind === "service" ? [reach.serviceId] : [])));
  const pool = services.filter((service) => service.status === "connected" || reached.has(service.id));
  const shown = reached.size ? pool.filter((service) => reached.has(service.id)) : pool;
  const choices: Array<{ value: string; label: string }> = [];
  for (const service of shown) {
    choices.push({ value: `service:${service.id}:*`, label: `Everything on ${service.name}` });
    for (const operation of service.operations) choices.push({ value: `service:${service.id}:${operation.name}`, label: `${service.name}: ${operation.title ?? operation.name}` });
  }
  return choices;
}

function RulesRow({ effect, mandate, services, onSave }: { effect: MandateRule["effect"]; mandate: Mandate; services: Service[]; onSave(patch: Partial<MandateInput>): Promise<void> }) {
  const rules = mandate.rules.filter((rule) => rule.effect === effect);
  const label = effect === "may" ? "May" : "Never";
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [operations, setOperations] = useState("");
  const [upTo, setUpTo] = useState<AuthorityLevel>("act");
  const [removing, setRemoving] = useState<string | null>(null);
  const { busy, error, setError, save } = useSave(() => {
    setAdding(false);
    setText("");
    setOperations("");
  });
  const listId = useId();
  const choices = operationChoices(mandate, services);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const ops = operations.split(/[\s,]+/).map((op) => op.trim()).filter(Boolean);
    if (!text.trim()) return setError(effect === "may" ? "Say what the holder may do, as they will read it." : "Say what the holder must never do, as they will read it.");
    if (!ops.length) return setError("Name at least one operation it covers.");
    const bad = ops.find((op) => !/^(aihub|service):[^*]*\*?$/.test(op));
    if (bad) return setError(`"${bad}" isn't an operation. Pick one from the list, or write service:<service>:<operation>.`);
    const rule: MandateRule = { id: ruleId(mandate.rules), effect, text: text.trim(), operations: ops, upTo: effect === "may" ? upTo : null };
    save(onSave({ rules: [...mandate.rules, rule] }));
  };
  const remove = (rule: MandateRule) => {
    setRemoving(rule.id);
    setError(null);
    onSave({ rules: mandate.rules.filter((candidate) => candidate.id !== rule.id) }).then(
      () => setRemoving(null),
      (failure: unknown) => {
        setRemoving(null);
        setError(errorText(failure));
      },
    );
  };

  return (
    <Section label={label}>
      {rules.length === 0 && !adding && <p className={cx(s.text, s.muted)}>{effect === "may" ? "Nothing beyond the level." : "No rule."}</p>}
      {rules.length > 0 && (
        <ul className={s.list}>
          {rules.map((rule) => (
            <li key={rule.id}>
              <span className={s.itemText}>
                {rule.text}
                {rule.upTo && <span className={s.muted}> · up to {LEVEL_NAMES[rule.upTo]}</span>}
              </span>
              <Button variant="quiet" size="s" disabled={removing !== null} onClick={() => remove(rule)} aria-label={`Remove "${rule.text}"`}>
                {removing === rule.id ? "Removing…" : "Remove"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form className={s.form} onSubmit={submit}>
          <Field label="Rule" hint="As the holder will read it.">
            {(field) => <TextInput {...field} value={text} maxLength={300} placeholder={effect === "may" ? "Send replies to existing customers" : "Delete mail"} onChange={(event) => setText(event.target.value)} autoFocus />}
          </Field>
          <div className={s.pair}>
            <Field label="Operations it covers" hint="Separate several with commas.">
              {(field) => (
                <>
                  <TextInput {...field} list={listId} value={operations} placeholder="service:svc_mail:send" onChange={(event) => setOperations(event.target.value)} />
                  <datalist id={listId}>
                    {choices.map((choice) => (
                      <option key={choice.value} value={choice.value} label={choice.label} />
                    ))}
                  </datalist>
                </>
              )}
            </Field>
            {effect === "may" && (
              <Field label="Up to">
                {(field) => <Select {...field} value={upTo} onValueChange={(value) => setUpTo(value as AuthorityLevel)} options={AUTHORITY_LEVELS.map((level) => ({ value: level, label: LEVEL_NAMES[level] }))} />}
              </Field>
            )}
          </div>
          <FormButtons busy={busy} error={error} onCancel={() => setAdding(false)} save="Add" />
        </form>
      ) : (
        <>
          <Button variant="quiet" size="s" className={s.add} onClick={() => setAdding(true)}>
            Add a {label} rule
          </Button>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </Section>
  );
}

type ReachKind = MandateReach["kind"];

function ReachRow(props: { mandate: Mandate; connections: SourceConnection[]; services: Service[]; projects: Project[]; onSave(patch: Partial<MandateInput>): Promise<void> }) {
  const { mandate, connections, services, projects, onSave } = props;
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<ReachKind>("connection");
  const [target, setTarget] = useState("");
  const [access, setAccess] = useState<"read" | "edit" | "run">("read");
  const [mode, setMode] = useState<"cached" | "indexed" | "live">("cached");
  const [removing, setRemoving] = useState<number | null>(null);
  const { busy, error, setError, save } = useSave(() => setAdding(false));
  const usable = services.filter((service) => service.status === "connected" || service.status === "signed_out");
  const kinds: Array<{ value: ReachKind; label: string }> = [
    ...(connections.length ? [{ value: "connection" as const, label: "A connection" }] : []),
    ...(usable.length ? [{ value: "service" as const, label: "A service" }] : []),
    ...(projects.length ? [{ value: "project" as const, label: "A project folder" }] : []),
    { value: "web", label: "The web" },
    { value: "notes", label: "The notes" },
  ];
  const targets =
    kind === "connection"
      ? connections.map((connection) => ({ value: connection.id, label: connection.label }))
      : kind === "service"
        ? usable.map((service) => ({ value: service.id, label: service.name }))
        : kind === "project"
          ? projects.map((project) => ({ value: project.id, label: project.name }))
          : [];
  const open = () => {
    const first = kinds[0]!.value;
    setKind(first);
    setTarget("");
    setAdding(true);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const chosen = target || targets[0]?.value || "";
    let reach: MandateReach;
    if (kind === "connection") {
      const connection = connections.find((candidate) => candidate.id === chosen);
      if (!connection) return setError("Pick a connection.");
      reach = { kind, connectionId: connection.id, label: connection.label.slice(0, 80) };
    } else if (kind === "service") {
      const service = services.find((candidate) => candidate.id === chosen);
      if (!service) return setError("Pick a service.");
      reach = { kind, serviceId: service.id, label: service.name.slice(0, 80), operations: service.operations.map((operation) => operation.name).slice(0, 50) };
    } else if (kind === "project") {
      const project = projects.find((candidate) => candidate.id === chosen);
      if (!project) return setError("Pick a project folder.");
      reach = { kind, projectId: project.id, label: project.name.slice(0, 80), access };
    } else if (kind === "web") {
      reach = { kind, label: "Web", mode, sites: [] };
    } else {
      reach = { kind, label: "Notes" };
    }
    save(onSave({ reach: [...mandate.reach, reach] }));
  };
  const remove = (index: number) => {
    setRemoving(index);
    setError(null);
    onSave({ reach: mandate.reach.filter((_, at) => at !== index) }).then(
      () => setRemoving(null),
      (failure: unknown) => {
        setRemoving(null);
        setError(errorText(failure));
      },
    );
  };

  return (
    <Section label="Reach">
      {mandate.reach.length === 0 && !adding && <p className={cx(s.text, s.muted)}>Nothing outside its own notes.</p>}
      {mandate.reach.length > 0 && (
        <ul className={s.list}>
          {mandate.reach.map((reach, index) => (
            <li key={`${reach.kind}-${index}`}>
              <span className={s.itemText}>{reachText(reach)}</span>
              <Button variant="quiet" size="s" disabled={removing !== null} onClick={() => remove(index)} aria-label={`Remove ${reach.label}`}>
                {removing === index ? "Removing…" : "Remove"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form className={s.form} onSubmit={submit}>
          <div className={s.pair}>
            <Field label="What">
              {(field) => (
                <Select
                  {...field}
                  value={kind}
                  onValueChange={(value) => {
                    setKind(value as ReachKind);
                    setTarget("");
                  }}
                  options={kinds}
                />
              )}
            </Field>
            {targets.length > 0 && (
              <Field label="Which">{(field) => <Select {...field} value={target || targets[0]!.value} onValueChange={setTarget} options={targets} />}</Field>
            )}
            {kind === "project" && (
              <Field label="Access">
                {(field) => (
                  <Select
                    {...field}
                    value={access}
                    onValueChange={(value) => setAccess(value as typeof access)}
                    options={[
                      { value: "read", label: "Read" },
                      { value: "edit", label: "Edit" },
                      { value: "run", label: "Run commands" },
                    ]}
                  />
                )}
              </Field>
            )}
            {kind === "web" && (
              <Field label="How">
                {(field) => (
                  <Select
                    {...field}
                    value={mode}
                    onValueChange={(value) => setMode(value as typeof mode)}
                    options={[
                      { value: "cached", label: "Cached pages" },
                      { value: "indexed", label: "Search index" },
                      { value: "live", label: "Live pages" },
                    ]}
                  />
                )}
              </Field>
            )}
          </div>
          <FormButtons busy={busy} error={error} onCancel={() => setAdding(false)} save="Add" />
        </form>
      ) : (
        <>
          <Button variant="quiet" size="s" className={s.add} onClick={open}>
            Add reach
          </Button>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </Section>
  );
}

function TriggersRow({ mandate, connections, onSave }: { mandate: Mandate; connections: SourceConnection[]; onSave(patch: Partial<MandateInput>): Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState<MandateTrigger["type"]>("schedule");
  const [days, setDays] = useState<"weekdays" | "daily">("weekdays");
  const [time, setTime] = useState("07:00");
  const [minutes, setMinutes] = useState("60");
  const [connectionId, setConnectionId] = useState("");
  const [removing, setRemoving] = useState<number | null>(null);
  const { busy, error, setError, save } = useSave(() => setAdding(false));
  const label = (id: string) => connections.find((connection) => connection.id === id)?.label;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    let trigger: MandateTrigger;
    if (type === "schedule") {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return setError("A time such as 07:00.");
      trigger = { type, days, time };
    } else if (type === "interval") {
      const every = Number(minutes);
      if (!Number.isInteger(every) || every < 5 || every > 7 * 24 * 60) return setError("Whole minutes, at least 5.");
      trigger = { type, minutes: every };
    } else if (type === "source") {
      const chosen = connectionId || connections[0]?.id;
      if (!chosen) return setError("Pick a connection.");
      trigger = { type, connectionId: chosen };
    } else {
      trigger = { type };
    }
    save(onSave({ triggers: [...mandate.triggers, trigger] }));
  };
  const remove = (index: number) => {
    setRemoving(index);
    setError(null);
    onSave({ triggers: mandate.triggers.filter((_, at) => at !== index) }).then(
      () => setRemoving(null),
      (failure: unknown) => {
        setRemoving(null);
        setError(errorText(failure));
      },
    );
  };
  const types = [
    { value: "schedule", label: "At a time" },
    { value: "interval", label: "Every so many minutes" },
    ...(connections.length ? [{ value: "source", label: "When a connection has something new" }] : []),
    { value: "on_request", label: "Only when asked" },
  ];

  return (
    <Section label="Runs">
      {mandate.triggers.length === 0 && !adding && <p className={cx(s.text, s.muted)}>Only when asked.</p>}
      {mandate.triggers.length > 0 && (
        <ul className={s.list}>
          {mandate.triggers.map((trigger, index) => (
            <li key={`${trigger.type}-${index}`}>
              <span className={s.itemText}>{triggerText(trigger, label)}</span>
              <Button variant="quiet" size="s" disabled={removing !== null} onClick={() => remove(index)} aria-label={`Remove "${triggerText(trigger, label)}"`}>
                {removing === index ? "Removing…" : "Remove"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form className={s.form} onSubmit={submit}>
          <div className={s.pair}>
            <Field label="When">{(field) => <Select {...field} value={type} onValueChange={(value) => setType(value as MandateTrigger["type"])} options={types} />}</Field>
            {type === "schedule" && (
              <>
                <Field label="Days">
                  {(field) => (
                    <Select
                      {...field}
                      value={days}
                      onValueChange={(value) => setDays(value as typeof days)}
                      options={[
                        { value: "weekdays", label: "Weekdays" },
                        { value: "daily", label: "Every day" },
                      ]}
                    />
                  )}
                </Field>
                <Field label="Time">{(field) => <TextInput {...field} type="time" className={s.short} value={time} onChange={(event) => setTime(event.target.value)} />}</Field>
              </>
            )}
            {type === "interval" && (
              <Field label="Minutes">{(field) => <TextInput {...field} inputMode="numeric" className={s.short} value={minutes} onChange={(event) => setMinutes(event.target.value)} />}</Field>
            )}
            {type === "source" && (
              <Field label="Connection">
                {(field) => <Select {...field} value={connectionId || connections[0]!.id} onValueChange={setConnectionId} options={connections.map((connection) => ({ value: connection.id, label: connection.label }))} />}
              </Field>
            )}
          </div>
          <FormButtons busy={busy} error={error} onCancel={() => setAdding(false)} save="Add" />
        </form>
      ) : (
        <>
          <Button variant="quiet" size="s" className={s.add} onClick={() => setAdding(true)}>
            Add a trigger
          </Button>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </Section>
  );
}

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function HoursRow({ mandate, holderName, onSave }: { mandate: Mandate; holderName: string; onSave(patch: Partial<MandateInput>): Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [limited, setLimited] = useState(false);
  const [days, setDays] = useState<number[]>([]);
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("21:00");
  const { busy, error, setError, save } = useSave(() => setEditing(false));
  const open = () => {
    setLimited(mandate.hours !== null);
    setDays(mandate.hours?.days ?? [1, 2, 3, 4, 5]);
    setStart(mandate.hours?.start ?? "08:00");
    setEnd(mandate.hours?.end ?? "21:00");
    setEditing(true);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!limited) return save(onSave({ hours: null }));
    if (!(start < end)) return setError("The hours start before they end, on the same day.");
    if (!days.length) return setError("Pick at least one day.");
    const hours: MandateHours = { timezone: mandate.hours?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, days: [...days].sort(), start, end };
    save(onSave({ hours }));
  };
  return (
    <Section label="Asks you" edit={{ editing, onEdit: open }}>
      {editing ? (
        <form className={s.form} onSubmit={submit}>
          <Switch checked={limited} onCheckedChange={setLimited} label="Only at set hours" />
          {limited && (
            <>
              <fieldset className={s.days}>
                <legend className={s.legend}>Days</legend>
                {WEEK.map((day) => (
                  <label key={day} className={s.day}>
                    <input type="checkbox" checked={days.includes(day)} onChange={(event) => setDays((current) => (event.target.checked ? [...current, day] : current.filter((d) => d !== day)))} />
                    {DAY_SHORT[day]}
                  </label>
                ))}
              </fieldset>
              <div className={s.pair}>
                <Field label="From">{(field) => <TextInput {...field} type="time" className={s.short} value={start} onChange={(event) => setStart(event.target.value)} />}</Field>
                <Field label="To">{(field) => <TextInput {...field} type="time" className={s.short} value={end} onChange={(event) => setEnd(event.target.value)} />}</Field>
              </div>
            </>
          )}
          <FormButtons busy={busy} error={error} onCancel={() => setEditing(false)} />
        </form>
      ) : (
        <p className={s.text}>
          {mandate.hours ? `${hoursText(mandate.hours)}. Outside them ${holderName} waits, unless it is urgent.` : `${holderName} may ask at any hour.`}
        </p>
      )}
    </Section>
  );
}

/** Vera's suggestion to widen or narrow the mandate, with her buttons. */
function Suggestion({ ask, chief, onAnswer }: { ask: Ask; chief: Agent | null; onAnswer: MandateActions["answer"] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const primary = ask.options.find((option) => option.effect !== "decline")?.id;
  return (
    <section className={s.suggestion} aria-label={`${chief?.name ?? "Vera"} suggests`}>
      {chief && <Face look={lookFor(chief.avatar)} size={52} />}
      <div>
        <h2 className={s.sideHeading}>{chief?.name ?? "Vera"} suggests</h2>
        <p className={s.text}>{ask.question}</p>
        <div className={s.formButtons}>
          {ask.options.map((option) => (
            <Button
              key={option.id}
              variant={option.id === primary ? "primary" : "secondary"}
              disabled={busy !== null}
              onClick={() => {
                setBusy(option.id);
                setError(null);
                onAnswer(ask.id, option.id).catch((failure: unknown) => {
                  setBusy(null);
                  setError(errorText(failure));
                });
              }}
            >
              {busy === option.id ? "Answering…" : option.label}
            </Button>
          ))}
        </div>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
