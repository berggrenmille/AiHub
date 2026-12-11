import { useEffect, useMemo, useState } from "react";
import { AUTHORITY_LEVELS, type Agent, type AuthorityLevel, type Mandate, type Receipt, type ReceiptOutcome, type Responsibility, type Spending } from "@aihub/shared";
import { errorText, listReceipts } from "../api.ts";
import { filterReceipts, LEVEL_NAMES, mandateName, mergeReceipts, OUTCOME_LABELS, receiptsSince, startOfDay, type ReceiptFilter } from "../lib/kontor.ts";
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
    listReceipts({ before: oldest?.id, limit: PAGE, mandateId: filter.mandateId ?? undefined }).then(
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
