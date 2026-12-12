import { useId, useState, type FormEvent } from "react";
import type { Agent, Ask, AskOption } from "@aihub/shared";
import { errorText } from "../api.ts";
import { formatClock, formatShortWhen } from "../format.ts";
import { lookFor, shade, type Look } from "../lib/avatar.ts";
import { Figure, STANDING, type Pose } from "../components/office/Figure.tsx";
import { Button } from "../ui/Button.tsx";
import { Face } from "../ui/Face.tsx";
import { TextInput } from "../ui/Field.tsx";
import { cx } from "../ui/cx.ts";
import s from "./AskCard.module.css";

// One ask, as Today shows it: the person on their feet with a hand up, whose it is, the question, and
// the buttons that answer it. A held ask is a row: it surfaces at its holder's asking hours, and can
// be answered early.

interface AskProps {
  ask: Ask;
  agent: Agent | undefined;
  name: string;
  /** The mandate it falls under, by name. */
  mandate: string | null;
  now: number;
  onAnswer(askId: string, optionId: string, text?: string): Promise<void>;
  onSelectAgent?(agentId: string): void;
}

/** A standing person, for an ask: hand up while it waits. */
export function StandingPerson({ look, pose, height }: { look: Look; pose: Pose; height: number }) {
  const trousers = shade(look.clothingShade, 0.35);
  return (
    <svg viewBox={`${STANDING.x} ${STANDING.y} ${STANDING.w} ${STANDING.h}`} width={(height * STANDING.w) / STANDING.h} height={height} aria-hidden="true" focusable="false">
      <ellipse cx={70} cy={133.5} rx={21} ry={4} fill="#000" style={{ opacity: "var(--k-shade)" }} />
      <rect x={56.5} y={98} width={12} height={33} rx={5} fill={trousers} />
      <ellipse cx={61.5} cy={131.5} rx={8} ry={3.8} fill="#2a2230" />
      <rect x={71.5} y={98} width={12} height={33} rx={5} fill={trousers} />
      <ellipse cx={78.5} cy={131.5} rx={8} ry={3.8} fill="#2a2230" />
      <Figure look={look} pose={pose} still />
    </svg>
  );
}

/** The option a person most likely means, drawn as the main button: the first that isn't a no. */
function primaryOf(options: AskOption[]): string | null {
  return options.find((option) => option.effect !== "decline")?.id ?? null;
}

export function AskCard({ ask, agent, name, mandate, now, onAnswer, onSelectAgent }: AskProps) {
  const look = lookFor(agent?.avatar ?? ask.agentId);
  const titleId = useId();
  return (
    <article className={s.ask} aria-labelledby={titleId}>
      <div className={s.figure}>
        <StandingPerson look={look} pose={ask.kind === "question" ? "holding" : "raised"} height={118} />
      </div>
      <div className={s.body}>
        <p className={s.who}>
          {onSelectAgent && agent ? (
            <button type="button" className={s.whoLink} onClick={() => onSelectAgent(agent.id)}>
              {name}
            </button>
          ) : (
            name
          )}
          {mandate && `, ${mandate}`}
          <span className={s.when}>
            {" "}
            · {formatShortWhen(ask.at, new Date(now))}
            {ask.urgent && " · Urgent"}
          </span>
        </p>
        <h3 id={titleId} className={s.question}>
          {ask.question}
        </h3>
        <Answers ask={ask} onAnswer={onAnswer} />
      </div>
    </article>
  );
}

/** A held ask in one row, with when it surfaces and its buttons, small. */
export function HeldAsk({ ask, agent, name, mandate, now, onAnswer }: AskProps) {
  return (
    <li className={s.held}>
      <Face look={lookFor(agent?.avatar ?? ask.agentId)} size={28} />
      <div className={s.heldText}>
        <p className={s.heldQuestion}>{ask.question}</p>
        <p className={s.who}>
          {name}
          {mandate && `, ${mandate}`} · {ask.heldUntil ? `Surfaces ${surfacing(ask.heldUntil, now)}` : "Held until the asking hours"}
        </p>
        <Answers ask={ask} onAnswer={onAnswer} size="s" />
      </div>
    </li>
  );
}

function surfacing(iso: string, now: number): string {
  const when = formatShortWhen(iso, new Date(now));
  return when.includes(":") ? `at ${when}` : `${when} at ${formatClock(iso)}`;
}

/** The ask's buttons. A reply option opens a line to write in first. */
function Answers({ ask, onAnswer, size = "m" }: { ask: Ask; onAnswer: AskProps["onAnswer"]; size?: "s" | "m" }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [replying, setReplying] = useState<AskOption | null>(null);
  const [text, setText] = useState("");
  const inputId = useId();
  const primary = primaryOf(ask.options);

  const answer = (option: AskOption, reply?: string) => {
    setBusy(option.id);
    setError(null);
    onAnswer(ask.id, option.id, reply).catch((failure: unknown) => {
      setError(`Couldn't answer: ${errorText(failure)}`);
      setBusy(null);
    });
  };

  if (ask.options.length === 0) return <p className={s.need}>No answers offered. Reply in the chat.</p>;

  if (replying) {
    const send = (event: FormEvent) => {
      event.preventDefault();
      if (text.trim()) answer(replying, text.trim());
    };
    return (
      <form className={s.reply} onSubmit={send}>
        <label htmlFor={inputId} className={s.replyLabel}>
          Your answer
        </label>
        <TextInput id={inputId} value={text} maxLength={2000} onChange={(event) => setText(event.target.value)} autoFocus />
        <div className={s.buttons}>
          <Button type="submit" variant="primary" size={size} disabled={busy !== null || !text.trim()}>
            {busy ? "Sending…" : "Send"}
          </Button>
          <Button size={size} onClick={() => setReplying(null)} disabled={busy !== null}>
            Back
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

  return (
    <>
      {ask.preview && <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 240, overflowY: "auto", fontSize: 13 }}>{ask.preview}</pre>}
      <div className={cx(s.buttons, size === "s" && s.small)}>
        {ask.options.filter(o => o.effect !== "allow_always" && (ask.levelNeeded !== "spend" || o.effect === "decline")).map((option) => (
          <Button
            key={option.id}
            variant={option.id === primary ? "primary" : "secondary"}
            size={size}
            disabled={busy !== null}
            onClick={() => (option.effect === "reply" ? setReplying(option) : answer(option))}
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
    </>
  );
}
