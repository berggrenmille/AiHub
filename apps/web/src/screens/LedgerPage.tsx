import { useEffect, useMemo, useState } from "react";
import { AUTHORITY_LEVELS, type Agent, type AuthorityLevel, type Mandate, type Receipt, type ReceiptOutcome, type Responsibility, type Spending } from "@aihub/shared";
import { errorText, listReceipts, officeWeek } from "../api.ts";
import { filterReceipts, LEVEL_NAMES, mandateName, mergeReceipts, OUTCOME_LABELS, receiptsSince, startOfDay, type ReceiptFilter } from "../lib/kontor.ts";
import { formatUsd } from "../lib/money.ts";
import { Button } from "../ui/Button.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { SpendMeter } from "../ui/Money.tsx";
import { Select } from "../ui/Select.tsx";
import { ReceiptList } from "./Receipts.tsx";
import s from "./LedgerPage.module.css";

// The ledger: every receipt, newest first, a page at a time from the daemon, filtered by person,
// mandate, level and outcome. What was spent today against the cap sits at the top.

const PAGE = 100;
const ALL = "all";
const OUTCOMES: ReceiptOutcome[] = ["done", "asked", "undone", "failed", "refused"];

interface LedgerPageProps {
  receipts: Receipt[];
  agents: Agent[];
  mandates: Mandate[];
  responsibilities: Responsibility[];
  spending: Spending | null;
  now: number;
  /** A person or mandate to open the ledger at. */
  initial: ReceiptFilter;
  nameOf(agentId: string): string;
  onUndo(receiptId: string): Promise<void>;
  onSelectAgent(agentId: string): void;
}

export function LedgerPage(props: LedgerPageProps) {
  const { agents, mandates, now, nameOf } = props;
  const [filter, setFilter] = useState<ReceiptFilter>(props.initial);
  useEffect(() => setFilter(props.initial), [props.initial]);
  // Older pages, asked for with `before`. The stream keeps the newest ones current.
  const [paged, setPaged] = useState<Receipt[]>([]);
  const [end, setEnd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A page asked for one mandate says nothing about where the others end.
  useEffect(() => setEnd(false), [filter.mandateId]);

  const all = useMemo(() => mergeReceipts(props.receipts, paged), [props.receipts, paged]);
  const shown = useMemo(() => filterReceipts(all, filter), [all, filter]);
  const today = useMemo(() => receiptsSince(all, startOfDay(now)).length, [all, now]);

  const older = () => {
    const oldest = all.at(-1);
    setLoading(true);
    setError(null);
    listReceipts({ before: oldest?.id, limit: PAGE }).then(
      (page) => {
        setPaged((current) => [...current, ...page]);
        if (page.length < PAGE) setEnd(true);
        setLoading(false);
      },
      (failure: unknown) => {
        setError(errorText(failure));
        setLoading(false);
      },
    );
  };

  // People who hold a mandate or left a receipt, by name.
  const people = useMemo(() => {
    const ids = new Set([...agents.map((agent) => agent.id), ...all.map((receipt) => receipt.agentId)]);
    return [...ids].map((id) => ({ value: id, label: nameOf(id) })).sort((a, b) => a.label.localeCompare(b.label));
  }, [agents, all, nameOf]);
  const set = (key: keyof ReceiptFilter) => (value: string) => setFilter((current) => ({ ...current, [key]: value === ALL ? null : value }));
  const filtered = Boolean(filter.agentId || filter.mandateId || filter.level || filter.outcome);

  return (
    <section className={s.page} aria-labelledby="ledger-title">
      <header className={s.head}>
        <h1 id="ledger-title" className={s.title}>
          Ledger
        </h1>
        <p className={s.facts}>
          <span>
            {today} receipt{today === 1 ? "" : "s"} today
          </span>
          <SpendMeter spending={props.spending} />
        </p>
      </header>

      <Week latest={props.receipts[0]} today={props.spending?.day} />
      <div className={s.filters} role="group" aria-label="Filters">
        <Select label="Person" value={filter.agentId ?? ALL} onValueChange={set("agentId")} options={[{ value: ALL, label: "Everyone" }, ...people]} />
        <Select
          label="Mandate"
          value={filter.mandateId ?? ALL}
          onValueChange={set("mandateId")}
          options={[{ value: ALL, label: "Every mandate" }, ...mandates.map((mandate) => ({ value: mandate.id, label: `${mandateName(mandate, props.responsibilities, agents)} (${nameOf(mandate.holderId)})` }))]}
        />
        <Select
          label="Level"
          value={filter.level ?? ALL}
          onValueChange={(value) => set("level")(value as AuthorityLevel | typeof ALL)}
          options={[{ value: ALL, label: "Every level" }, ...AUTHORITY_LEVELS.map((level) => ({ value: level, label: LEVEL_NAMES[level] }))]}
        />
        <Select label="Outcome" value={filter.outcome ?? ALL} onValueChange={set("outcome")} options={[{ value: ALL, label: "Every outcome" }, ...OUTCOMES.map((outcome) => ({ value: outcome, label: OUTCOME_LABELS[outcome] }))]} />
        {shown.length > 0 && <Button variant="quiet" size="s" onClick={() => download("receipts", shown)}>Export {shown.length} shown</Button>}
        {filtered && (
          <Button variant="quiet" size="s" onClick={() => setFilter({})}>
            Clear
          </Button>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState title={filtered ? "No receipts match." : "No receipts yet."} detail={filtered && !end ? "Older receipts may match: load them below." : undefined} />
      ) : (
        <ReceiptList label="Receipts" receipts={shown} agents={agents} nameOf={nameOf} onUndo={props.onUndo} onSelectAgent={props.onSelectAgent} now={now} />
      )}

      <div className={s.more}>
        {end ? (
          <p className={s.muted}>That is everything.</p>
        ) : (
          <Button onClick={older} disabled={loading}>
            {loading ? "Loading…" : "Older receipts"}
          </Button>
        )}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

function download(name: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `kontor-${name}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function Week({ latest, today }: { latest?: Receipt; today?: string }) {
  const [week, setWeek] = useState<import("@aihub/shared").OfficeWeek>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    officeWeek().then(data => {
      if (current) { setWeek(data); setFailed(false); }
    }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [latest, today]);
  if (failed) return <p role="status">Weekly totals unavailable.</p>;
  if (!week) return null;
  const { days } = week;
  const sum = (field: "saved" | "reversed" | "failed" | "estimatedUsd") => days.reduce((total, d) => total + d[field], 0);
  const max = Math.max(1, ...days.map(d => d.saved));
  const active = days.filter(d => d.saved > 0).length;
  return <details className={s.week}>
    <summary>Last 7 days · {sum("saved")} draft{sum("saved") === 1 ? "" : "s"} saved across {active} day{active === 1 ? "" : "s"}</summary>
    <div className={s.days}>
      {days.map(day => <div key={day.day} title={day.day}>
        <strong>{day.saved}</strong>
        <div><i style={{ height: `${100 * day.saved / max}%` }} /></div>
        <small>{day.day.slice(5)}</small>
      </div>)}
    </div>
    <p>{sum("reversed")} draft reversal{sum("reversed") === 1 ? "" : "s"} · {sum("failed")} failed action{sum("failed") === 1 ? "" : "s"} · {formatUsd(sum("estimatedUsd"))} estimated API usage</p>
    <Button size="s" onClick={() => download("week", week)}>Export totals only</Button>
    <p>Daily totals stay on this device. The weekly export excludes messages and names.</p>
  </details>;
}
