import type { ProviderStatus, RuntimeStatus, SourceConnection, Spending } from "@aihub/shared";
import type { Look } from "../lib/avatar.ts";
import { daylightAt, formatHour, stockholmTime } from "../lib/daylight.ts";
import { CONNECTION_STATUS_LABELS } from "../format.ts";
import type { ConnectionStatus } from "../state.ts";
import { cx } from "../ui/cx.ts";
import { Face } from "../ui/Face.tsx";
import { IconButton } from "../ui/IconButton.tsx";
import { SpendMeter } from "../ui/Money.tsx";
import { Popover } from "../ui/Popover.tsx";
import { Icon } from "./Icon.tsx";
import s from "./TopBar.module.css";

// The bar over every page. On the Office page it counts who is here and who is working. Everywhere it
// shows what waits for the operator, in the ask's orange; what was spent today against the cap, when
// the daemon reports spending; the Chief of Staff's chat; whether something is wrong; and the time.

interface TopBarProps {
  sample?: boolean;
  /** On the Office page: the staff list's toggle, and who is here. */
  floor: { rosterOpen: boolean; onToggleRoster(): void; supervisors: number; helpers: number; working: number } | null;
  /** Things waiting for the operator: asks, decisions, and items. Opens Today. */
  waiting: { count: number; onOpen(): void };
  /** Absent until the daemon reports spending; then nothing about money shows. */
  spending: Spending | null;
  chief: { name: string; look: Look | null; open: boolean; unread: number; onToggle(): void } | null;
  runtime: RuntimeStatus | null;
  /** Opens the panel where the operator signs in to model providers. */
  onOpenAccounts(): void;
  connection: ConnectionStatus;
  error: string | null;
  sources: SourceConnection[];
  now: number;
}

const CONNECTION_LABELS: Record<ConnectionStatus, string> = {
  connecting: "Connecting…",
  connected: "Live",
  reconnecting: "Reconnecting…",
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function TopBar(props: TopBarProps) {
  const { floor, waiting, chief } = props;
  return (
    <header className={s.bar}>
      {props.sample && <strong className={s.sample}>Sample data</strong>}
      {floor && (
        <>
          <IconButton label={floor.rosterOpen ? "Hide the staff list" : "Show the staff list"} aria-pressed={floor.rosterOpen} onClick={floor.onToggleRoster} size="s">
            <Icon name="list" size={18} />
          </IconButton>
          <span className={s.fact}>
            <b>{floor.supervisors}</b> {floor.supervisors === 1 ? "supervisor" : "supervisors"}
            {floor.helpers > 0 && `, ${plural(floor.helpers, "helper", "helpers")}`}
          </span>
          <span className={s.fact}>
            <b>{floor.working}</b> working
          </span>
        </>
      )}
      {waiting.count > 0 && (
        <button type="button" className={s.need} onClick={waiting.onOpen}>
          {waiting.count} need{waiting.count === 1 ? "s" : ""} you
        </button>
      )}
      <span className={s.end}>
        <Health runtime={props.runtime} onOpenAccounts={props.onOpenAccounts} connection={props.connection} error={props.error} sources={props.sources} />
        <SpendMeter spending={props.spending} className={s.spend} />
        <Clock now={props.now} />
        {chief && (
          <button type="button" className={s.chief} aria-pressed={chief.open} onClick={chief.onToggle} title={`Chat with ${chief.name} (Ctrl+K)`} aria-keyshortcuts="Control+K">
            {chief.look ? <Face look={chief.look} size={26} /> : <Icon name="chat" size={18} />}
            <span>{chief.name}</span>
            {chief.unread > 0 && (
              <span className={s.unread}>
                <span aria-hidden="true">{chief.unread}</span>
                <span className="visually-hidden">, {chief.unread} unread</span>
              </span>
            )}
          </button>
        )}
      </span>
    </header>
  );
}

interface Problem {
  tone: "bad" | "warn";
  label: string;
}

/** The providers staff run on, or Codex alone from a daemon that doesn't name them. */
function providersOf(runtime: RuntimeStatus): ProviderStatus[] {
  return runtime.providers ?? [{ provider: "Codex", signedIn: runtime.signedIn, unavailable: false, detail: runtime.detail, signIn: null }];
}

/**
 * A chip for what is wrong: a model provider signed out, the event stream lost, a source failing.
 * When everything works it isn't there; the status line for screen readers still says so.
 */
function Health({
  runtime,
  onOpenAccounts,
  connection,
  error,
  sources,
}: {
  runtime: RuntimeStatus | null;
  onOpenAccounts(): void;
  connection: ConnectionStatus;
  error: string | null;
  sources: SourceConnection[];
}) {
  const failing = sources.filter((source) => source.status !== "connected");
  const problems: Problem[] = [];
  for (const provider of runtime ? providersOf(runtime) : []) {
    if (!provider.signedIn) problems.push({ tone: "bad", label: provider.unavailable ? `${provider.provider} unreachable` : `${provider.provider} signed out` });
  }
  if (connection !== "connected") problems.push({ tone: "warn", label: CONNECTION_LABELS[connection] });
  if (failing.length) problems.push({ tone: failing.some((source) => source.status === "failed") ? "bad" : "warn", label: `${plural(failing.length, "source", "sources")} failing` });
  const bad = problems.some((problem) => problem.tone === "bad");
  const more = problems.length > 1 ? ` +${problems.length - 1}` : "";

  return (
    <>
      <p className="visually-hidden" role="status">
        {problems.length ? `Office status: ${problems.map((problem) => problem.label).join(", ")}` : runtime ? "Office status: all working" : ""}
      </p>
      {problems.length > 0 && (
        <Popover
          label="What is wrong"
          trigger={
            <button type="button" className={cx(s.health, bad ? s.bad : s.warn)}>
              <span className={s.dot} aria-hidden="true" />
              <span className={s.healthText}>
                {problems[0]!.label}
                {more}
              </span>
            </button>
          }
        >
          <div className={s.healthPanel}>
            <h2 className={s.healthTitle}>Office status</h2>
            <ul className={s.healthList}>
              {runtime === null ? (
                <li>
                  <b>Models</b> <span className={s.muted}>Checking the sign-in…</span>
                </li>
              ) : (
                providersOf(runtime).map((provider) => (
                  <li key={provider.provider}>
                    <b>{provider.provider}</b> <span className={s.muted}>{provider.signedIn ? "Signed in" : provider.unavailable ? "Unreachable" : "Signed out"}</span>
                    {!provider.signedIn && !provider.unavailable && (
                      <p>
                        Staff on {provider.provider} can't work until it is signed in.{" "}
                        <button type="button" className={s.link} onClick={onOpenAccounts}>
                          Sign in or move them
                        </button>
                      </p>
                    )}
                    {provider.detail && <p className={s.muted}>{provider.detail}</p>}
                  </li>
                ))
              )}
              <li>
                <b>This page</b> <span className={s.muted}>{CONNECTION_LABELS[connection]}</span>
                {error && <p className={s.muted}>{error}</p>}
              </li>
              {failing.length > 0 && (
                <li>
                  <b>Sources</b>
                  <ul className={s.healthList}>
                    {failing.map((source) => (
                      <li key={source.id}>
                        {source.label} <span className={s.muted}>{CONNECTION_STATUS_LABELS[source.status]}</span>
                        <p className={s.muted}>{source.detail ?? (source.path ? source.path : "No file chosen yet.")}</p>
                      </li>
                    ))}
                  </ul>
                </li>
              )}
            </ul>
          </div>
        </Popover>
      )}
    </>
  );
}

function Clock({ now }: { now: number }) {
  const date = new Date(now);
  const daylight = daylightAt(date);
  const local = stockholmTime(date);
  const sun = daylight.sunrise !== null && daylight.sunset !== null ? ` Sunrise ${formatHour(daylight.sunrise)}, sunset ${formatHour(daylight.sunset)}.` : "";
  return (
    <time className={s.clock} title={`Stockholm time.${sun}`}>
      {formatHour(Math.floor(local.hour * 60) / 60)}
    </time>
  );
}
