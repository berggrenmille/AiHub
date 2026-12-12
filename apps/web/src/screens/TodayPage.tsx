import { useMemo, type ReactNode } from "react";
import type { Agent, Ask, Mandate, Receipt, Responsibility, Run, Spending } from "@aihub/shared";
import { formatAgo, formatLongDate } from "../format.ts";
import { lookFor } from "../lib/avatar.ts";
import { askOrder, heldAsks, knownCost, mandateName, mandatesOf, nextScheduled, receiptsSince, sinceEvening, spendByAgent } from "../lib/kontor.ts";
import { formatUsd, spendingLine } from "../lib/money.ts";
import type { Decision } from "../lib/today.ts";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Face } from "../ui/Face.tsx";
import { Row } from "../ui/Row.tsx";
import { AskCard, HeldAsk } from "./AskCard.tsx";
import { ReceiptList } from "./Receipts.tsx";
import s from "./TodayPage.module.css";

// Today (docs/v2/01-vision.md › What it looks like): the people who wait for the operator, each with
// a question and the buttons that answer it; asks held for their hours; then what was done since
// 18:00 yesterday, from the ledger. 1.0's items and briefing follow, until mandates take them over.
// Beside it: what runs next, and what each person has cost today.

/** How many of the night's receipts show before the link to the Ledger. */
const SHOWN = 8;
/** How many people the spending list names before it sums the rest. */
const NAMED = 4;

interface TodayPageProps {
  tour?: ReactNode;
  itemCount: number;
  reviewCount: number;
  asks: Ask[];
  receipts: Receipt[];
  mandates: Mandate[];
  responsibilities: Responsibility[];
  agents: Agent[];
  runs: Record<string, Run>;
  spending: Spending | null;
  /** 1.0's decisions in the Chief of Staff's chat, until they become asks. */
  decisions: Decision[];
  chiefName: string;
  now: number;
  nameOf(agentId: string): string;
  onAnswer(askId: string, optionId: string, text?: string): Promise<void>;
  onUndo(receiptId: string): Promise<void>;
  onSelectAgent(agentId: string): void;
  onOpenDecision(decision: Decision): void;
  onOpenLedger(): void;
  onOpenMandate(mandateId: string): void;
  /** 1.0's items and briefing. */
  children: ReactNode;
}

export function TodayPage(props: TodayPageProps) {
  const { agents, mandates, responsibilities, now, nameOf } = props;
  const waiting = useMemo(() => askOrder(props.asks), [props.asks]);
  const held = useMemo(() => heldAsks(props.asks), [props.asks]);
  const since = sinceEvening(now);
  const done = useMemo(() => receiptsSince(props.receipts, since), [props.receipts, since]);
  const total = knownCost(done);
  const next = useMemo(() => nextScheduled(mandates, now), [mandates, now]);
  const spent = useMemo(() => spendByAgent(props.runs, now), [props.runs, now]);
  const line = spendingLine(props.spending);
  const actionable = waiting.length + props.decisions.length + props.reviewCount;
  const items = props.itemCount - props.reviewCount;
  const count = actionable + items;

  const agentOf = (agentId: string) => agents.find((agent) => agent.id === agentId);
  const mandateById = (mandateId: string | null) => (mandateId ? mandates.find((mandate) => mandate.id === mandateId) : undefined);
  const nameOfMandate = (mandate: Mandate | undefined) => (mandate ? mandateName(mandate, responsibilities, agents) : null);
  const heldMandate = (agentId: string) => nameOfMandate(mandatesOf(agentId, mandates)[0]);

  return (
    <section className={s.page} aria-labelledby="today-title">
      <div className={s.main}>
        <h1 id="today-title" className={s.title}>
          Today <small>{formatLongDate(new Date(now).toISOString()).replace(/ \d{4}$/, "")}</small>
        </h1>

        <section aria-labelledby="waiting-title">
          <h2 id="waiting-title" className={s.heading}>
            Waiting for you <Badge count={count} tone="ask" label={`${count} waiting`} />
            {count > 0 && <span className={s.count}>{actionable} decision{actionable === 1 ? "" : "s"} · {items} item{items === 1 ? "" : "s"}</span>}
          </h2>
          {count === 0 && <EmptyState title="Nobody is waiting for you." />}
          {waiting.map((ask) => (
            <AskCard
              key={ask.id}
              ask={ask}
              agent={agentOf(ask.agentId)}
              name={nameOf(ask.agentId)}
              mandate={nameOfMandate(mandateById(ask.mandateId))}
              now={now}
              onAnswer={props.onAnswer}
              onSelectAgent={props.onSelectAgent}
            />
          ))}
          {props.decisions.length > 0 && (
            <div className={s.decisions} role="group" aria-label={`In ${props.chiefName}'s chat`}>
              {props.decisions.map((decision) => (
                <Row key={decision.key} onClick={() => props.onOpenDecision(decision)} meta={formatAgo(decision.createdAt, now)} trailing={<span className={s.open}>Open</span>}>
                  {decision.title}
                </Row>
              ))}
            </div>
          )}
        </section>

        {props.children}
        {held.length > 0 && (
          <section aria-labelledby="held-title">
            <h2 id="held-title" className={s.heading}>
              Held for their hours <span className={s.count}>{held.length}</span>
            </h2>
            <ul className={s.plain}>
              {held.map((ask) => (
                <HeldAsk key={ask.id} ask={ask} agent={agentOf(ask.agentId)} name={nameOf(ask.agentId)} mandate={nameOfMandate(mandateById(ask.mandateId))} now={now} onAnswer={props.onAnswer} />
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="done-title">
          <h2 id="done-title" className={s.heading}>
            Recent activity {done.length > 0 && <span className={s.count}>{done.length}</span>}
          </h2>
          {done.length === 0 ? (
            <p className={s.none}>Nothing yet.</p>
          ) : (
            <ReceiptList
              label="Recent activity"
              receipts={done.slice(0, SHOWN)}
              agents={agents}
              nameOf={nameOf}
              onUndo={props.onUndo}
              onSelectAgent={props.onSelectAgent}
              footer={
                done.length > SHOWN || total !== null ? (
                  <>
                    {done.length > SHOWN ? (
                      <Button variant="quiet" size="s" onClick={props.onOpenLedger}>
                        {done.length - SHOWN} more
                      </Button>
                    ) : (
                      <span />
                    )}
                    <span>{total === null ? "" : formatUsd(total)}</span>
                  </>
                ) : undefined
              }
            />
          )}
        </section>

      </div>

      {(props.tour || next.length > 0 || line || spent.length > 0) && (
        <aside className={s.side} aria-label="Next and spent today">
          {props.tour}
          {next.length > 0 && (
            <section aria-labelledby="next-title">
              <h2 id="next-title" className={s.heading}>
                Next
              </h2>
              <ul className={s.table}>
                {next.map(({ mandate, time }) => (
                  <li key={mandate.id}>
                    <span className={s.muted}>{time}</span>
                    <b>{nameOf(mandate.holderId)}</b>
                    <button type="button" className={s.link} onClick={() => props.onOpenMandate(mandate.id)}>
                      {nameOfMandate(mandate)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(line || spent.length > 0) && (
            <section aria-labelledby="spent-title">
              <h2 id="spent-title" className={s.heading}>
                Estimated today
              </h2>
              <ul className={`${s.table} ${s.spent}`}>
                {spent.slice(0, NAMED).map(({ agentId, usd }) => {
                  const agent = agentOf(agentId);
                  return (
                    <li key={agentId}>
                      <span className={s.person}>
                        {agent && <Face look={lookFor(agent.avatar)} size={22} />}
                        <b>{nameOf(agentId)}</b>
                      </span>
                      <span className={s.muted}>{heldMandate(agentId) ?? ""}</span>
                      <span className={s.figure}>{formatUsd(usd)}</span>
                    </li>
                  );
                })}
                {spent.length > NAMED && (
                  <li>
                    <b>
                      {spent.length - NAMED} other{spent.length - NAMED === 1 ? "" : "s"}
                    </b>
                    <span />
                    <span className={s.figure}>{formatUsd(spent.slice(NAMED).reduce((sum, entry) => sum + entry.usd, 0))}</span>
                  </li>
                )}
              </ul>
              <p className={s.muted}>API estimates only. Plans and local models are separate. Usage reports can arrive after a limit is reached.</p>
              {line && <p className={s.total}>{line.cap === null ? `${line.spent}, no daily cap` : `${line.spent} of the $${line.cap} cap`}</p>}
            </section>
          )}
        </aside>
      )}
    </section>
  );
}
