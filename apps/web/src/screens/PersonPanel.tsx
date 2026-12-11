import { useMemo, type ReactNode } from "react";
import type { Agent, Mandate, ModelOption, Receipt, Responsibility, Run, SourceConnection } from "@aihub/shared";
import { ROLE_LABELS, STATE_LABELS } from "../format.ts";
import { lookFor } from "../lib/avatar.ts";
import { hoursText, mandateName, mandatesOf, spendByAgent, STATUS_LABELS, triggerText } from "../lib/kontor.ts";
import { modelName } from "../lib/models.ts";
import { formatUsd } from "../lib/money.ts";
import { currentRun, presenceOf } from "../lib/presence.ts";
import { Icon } from "../components/Icon.tsx";
import { Button } from "../ui/Button.tsx";
import { Chip } from "../ui/Chip.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Face } from "../ui/Face.tsx";
import { IconButton } from "../ui/IconButton.tsx";
import { LevelPill } from "../ui/LevelPill.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { ReceiptList } from "./Receipts.tsx";
import s from "./PersonPanel.module.css";

// A person, opened from the floor: a panel beside the office with their conversation, their mandate
// and their receipts (docs/v2/mock/kontor-person.html). It replaces the profile card as the thing a
// click opens; the card stays one button away, for their name, look, model and access.

export type PersonTab = "talk" | "mandate" | "ledger";

/** How many receipts the panel lists before the link to the Ledger. */
const SHOWN = 30;

interface PersonPanelProps {
  agent: Agent;
  agents: Agent[];
  mandates: Mandate[];
  responsibilities: Responsibility[];
  receipts: Receipt[];
  runs: Record<string, Run>;
  connections: SourceConnection[];
  models: ModelOption[] | null;
  now: number;
  tab: PersonTab;
  onTab(tab: PersonTab): void;
  /** The conversation with them: the chat, embedded. */
  conversation: ReactNode;
  nameOf(agentId: string): string;
  onUndo(receiptId: string): Promise<void>;
  onOpenMandate(mandateId: string): void;
  onNewMandate(agentId: string): void;
  onOpenLedger(agentId: string): void;
  onOpenProfile(): void;
  onClose(): void;
}

export function PersonPanel(props: PersonPanelProps) {
  const { agent, runs, now } = props;
  const look = lookFor(agent.avatar);
  const held = useMemo(() => mandatesOf(agent.id, props.mandates), [agent.id, props.mandates]);
  const theirs = useMemo(() => props.receipts.filter((receipt) => receipt.agentId === agent.id), [props.receipts, agent.id]);
  const spent = useMemo(() => spendByAgent(runs, now).find((entry) => entry.agentId === agent.id)?.usd ?? null, [runs, now, agent.id]);
  const run = currentRun(agent.id, runs);
  const doing = run?.title ?? STATE_LABELS[presenceOf(agent, runs, now)];
  const model = agent.model ? modelName(agent.model, props.models) : null;
  const status = [doing, model, spent !== null ? `${formatUsd(spent)} today` : null].filter(Boolean).join(". ");
  const main = held[0];
  const connectionLabel = (id: string) => props.connections.find((connection) => connection.id === id)?.label;

  return (
    <aside className={s.panel} aria-label={agent.name}>
      <header className={s.head}>
        <Face look={look} size={56} />
        <div className={s.headText}>
          <h2 className={s.name}>
            {agent.name}
            {main ? <Chip>{mandateName(main, props.responsibilities, props.agents)}</Chip> : <Chip tone="plain">{agent.title || ROLE_LABELS[agent.role]}</Chip>}
          </h2>
          <p className={s.status}>{status}.</p>
        </div>
        <Button size="s" onClick={props.onOpenProfile}>
          Profile
        </Button>
        <IconButton label={`Close ${agent.name}`} size="s" onClick={props.onClose}>
          <Icon name="close" size={16} />
        </IconButton>
      </header>
      <Tabs
        className={s.tabs}
        label={agent.name}
        value={props.tab}
        onValueChange={(value) => props.onTab(value as PersonTab)}
        tabs={[
          { id: "talk", label: "Talk", content: <div className={s.talk}>{props.conversation}</div> },
          {
            id: "mandate",
            label: "Mandate",
            content: (
              <div className={s.scroll}>
                {held.length === 0 ? (
                  <EmptyState
                    title={`${agent.name} holds no mandate.`}
                    detail="Without one, they work only when asked."
                    action={<Button onClick={() => props.onNewMandate(agent.id)}>Give {agent.name} a mandate</Button>}
                  />
                ) : (
                  held.map((mandate) => {
                    const name = mandateName(mandate, props.responsibilities, props.agents);
                    return (
                    <section key={mandate.id} className={s.mandate} aria-label={name}>
                      <h3 className={s.mandateName}>
                        {name}
                        <LevelPill level={mandate.level} />
                        {mandate.status !== "active" && <span className={s.muted}>{STATUS_LABELS[mandate.status]}</span>}
                      </h3>
                      {mandate.purpose !== name && <p className={s.text}>{mandate.purpose}</p>}
                      <dl className={s.facts}>
                        <dt>Spent today</dt>
                        <dd>
                          {formatUsd(mandate.spentTodayUsd)}
                          {mandate.dailyCapUsd !== null ? ` of ${formatUsd(mandate.dailyCapUsd)}` : ", no cap of its own"}
                        </dd>
                        {mandate.rules.some((rule) => rule.effect === "may") && (
                          <>
                            <dt>May</dt>
                            <dd>{mandate.rules.filter((rule) => rule.effect === "may").map((rule) => <p key={rule.id}>{rule.text}</p>)}</dd>
                          </>
                        )}
                        {mandate.rules.some((rule) => rule.effect === "never") && (
                          <>
                            <dt>Never</dt>
                            <dd>{mandate.rules.filter((rule) => rule.effect === "never").map((rule) => <p key={rule.id}>{rule.text}</p>)}</dd>
                          </>
                        )}
                        <dt>Runs</dt>
                        <dd>{mandate.triggers.length ? mandate.triggers.map((trigger) => triggerText(trigger, connectionLabel)).join("; ") : "When asked"}</dd>
                        <dt>Asks you</dt>
                        <dd>{hoursText(mandate.hours)}</dd>
                      </dl>
                      <Button onClick={() => props.onOpenMandate(mandate.id)}>Open the mandate</Button>
                    </section>
                    );
                  })
                )}
              </div>
            ),
          },
          {
            id: "ledger",
            label: "Ledger",
            content: (
              <div className={s.scroll}>
                {theirs.length === 0 ? (
                  <EmptyState title="No receipts yet." />
                ) : (
                  <ReceiptList label={`${agent.name}'s receipts`} receipts={theirs.slice(0, SHOWN)} agents={props.agents} nameOf={props.nameOf} onUndo={props.onUndo} hideWho now={now} />
                )}
                <Button variant="quiet" size="s" className={s.more} onClick={() => props.onOpenLedger(agent.id)}>
                  {theirs.length > SHOWN ? `All ${agent.name}'s receipts in the Ledger` : "Open in the Ledger"}
                </Button>
              </div>
            ),
          },
        ]}
      />
    </aside>
  );
}
