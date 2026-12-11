import { useId } from "react";
import type { Look } from "../../lib/avatar.ts";
import type { Presence } from "../../lib/presence.ts";
import { cx } from "../../ui/cx.ts";
import { Figure, TypingHands, type Pose } from "./Figure.tsx";
import s from "./office.module.css";

// A workstation in its 160 × 150 frame: chair, the person, a rounded desk, keyboard, lamp, mug and
// a monitor turned toward its owner, with a mark for where they stand. Redrawn from
// docs/v2/mock/art.js. Badges reach above the frame, so the SVG doesn't clip.

const POSES: Record<Presence, Pose> = {
  idle: "rest",
  queued: "rest",
  collecting: "holding",
  working: "typing",
  reviewing: "clipboard",
  waiting_for_access: "rest",
  waiting_for_approval: "raised",
  done: "rest",
  failed: "slumped",
};

const SCREENS: Record<Presence, string> = {
  idle: "var(--k-screen-off)",
  queued: "#5b6e8c",
  collecting: "#9ee6b8",
  working: "#8fd3ff",
  reviewing: "#c9b8ff",
  waiting_for_access: "#ffcf70",
  waiting_for_approval: "#ffb36b",
  done: "#8ff0b0",
  failed: "#ff9b9b",
};

const INK = "#0e1726";

/** A cue beside the state for what an assignment has someone doing. */
export type Cue = "answering" | "waiting_on_team" | "toolsmith" | null;

interface WorkstationProps {
  look: Look;
  presence: Presence;
  talking: boolean;
  /** The Chief of Staff's desk gets a plant. */
  grand?: boolean;
  /** Up and away, at a colleague's desk or in a meeting: the chair stays empty. */
  away?: boolean;
  /** A temporary worker's lanyard, in their supervisor's colour. */
  lanyard?: string;
  cue?: Cue;
}

export function Workstation({ look, presence, talking, grand = false, away = false, lanyard, cue = null }: WorkstationProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const screen = SCREENS[presence];
  // A screen that is off, or locked, doesn't light the desk.
  const glow = presence === "idle" || presence === "waiting_for_access" ? null : screen;
  const pose = POSES[presence];
  return (
    <svg className={s.workstation} viewBox="0 0 160 150" aria-hidden="true" focusable="false">
      <defs>
        {glow && (
          <radialGradient id={`glow-${id}`}>
            <stop offset="0%" stopColor={glow} style={{ stopOpacity: "var(--k-screen-glow)" }} />
            <stop offset="100%" stopColor={glow} stopOpacity={0} />
          </radialGradient>
        )}
        <radialGradient id={`lamp-${id}`}>
          <stop offset="0%" stopColor="#ffd98a" stopOpacity={0.6} />
          <stop offset="100%" stopColor="#ffd98a" stopOpacity={0} />
        </radialGradient>
        <clipPath id={`screen-${id}`}>
          <rect x={102.5} y={56.5} width={35} height={23} rx={2} />
        </clipPath>
      </defs>

      <ellipse cx={80} cy={143} rx={76} ry={7} fill="#000" style={{ opacity: "var(--k-shade)" }} />
      <ellipse className={s.lampPool} cx={38} cy={94} rx={52} ry={30} fill={`url(#lamp-${id})`} />
      {glow && <ellipse className={s.screenGlow} cx={114} cy={68} rx={50} ry={42} fill={`url(#glow-${id})`} />}

      <rect x={43} y={40} width={54} height={64} rx={17} fill="var(--k-chair)" />
      <rect x={48} y={45} width={44} height={52} rx={13} fill="var(--k-chair-hi)" opacity={0.55} />

      {!away && (
        <g transform="translate(70 92) scale(1.24) translate(-70 -92)">
          <Figure look={look} pose={pose} talking={talking} frown={presence === "failed" || presence === "waiting_for_access"} lanyard={lanyard} />
        </g>
      )}

      <rect x={2} y={89} width={156} height={16} rx={8} fill="var(--k-desk-top)" />
      <rect x={6} y={90.5} width={148} height={3} rx={1.5} fill="#fff" opacity={0.22} />
      <rect x={9} y={103} width={142} height={37} rx={7} fill="var(--k-desk-front)" />

      {pose === "typing" && !away && <TypingHands look={look} />}
      <rect x={55} y={93.5} width={30} height={5.5} rx={1.6} fill="#eef1f6" stroke="#b4bcc9" strokeWidth={0.5} />

      <rect x={12} y={87.5} width={13} height={3.4} rx={1.7} fill="#5b6472" />
      <path d="M18.5 88 L22.5 73 L31 69" stroke="#5b6472" strokeWidth={2} fill="none" strokeLinecap="round" />
      <path d="M26.5 64.5 L37.5 69 L32 75 Z" fill="var(--k-lamp)" />

      <rect x={36} y={81} width={10.5} height={10.5} rx={2.4} fill={look.accent} />
      <path d="M46.5 83.5 Q51 86 46.5 89" stroke={look.accent} strokeWidth={1.9} fill="none" />
      {presence === "idle" && !away && (
        <g className={s.steam} stroke="var(--k-steam)" strokeWidth={1} fill="none" strokeLinecap="round" opacity={0.7}>
          <path d="M39.4 78 q-1.6 -3 0 -5.5 q1.6 -2.5 0 -5" />
          <path d="M43.6 78 q-1.6 -3 0 -5.5 q1.6 -2.5 0 -5" />
        </g>
      )}

      {grand && (
        <g>
          <rect x={140} y={79} width={11} height={12} rx={2.5} fill="#b0643f" />
          <path d="M145.5 79 Q138 69 141 62 M145.5 79 Q146.5 66 151 60 M145.5 79 Q153 71 155.5 68" stroke="#3f9a5a" strokeWidth={2.6} fill="none" strokeLinecap="round" />
        </g>
      )}

      <g transform="translate(0 16.9) skewY(-8)">
        <rect x={116} y={78} width={6} height={12} fill="#596273" />
        <ellipse cx={119} cy={90.5} rx={9.5} ry={2} fill="#596273" />
        <rect x={99} y={53} width={42} height={30} rx={4} fill="#232833" />
        <rect x={102.5} y={56.5} width={35} height={23} rx={2} fill={screen} />
        <g clipPath={`url(#screen-${id})`}>
          <ScreenContent presence={presence} />
        </g>
      </g>

      {!away && <StateMark presence={presence} />}
      <CueMark cue={cue} />
    </svg>
  );
}

function ScreenContent({ presence }: { presence: Presence }) {
  switch (presence) {
    case "working":
      return (
        <g className={s.codeScroll} stroke={INK} strokeOpacity={0.55} strokeWidth={1.4} strokeLinecap="round">
          {Array.from({ length: 10 }, (_, line) => (
            <path key={line} d={`M${105 + (line % 3) * 3} ${61 + line * 4} h${12 + ((line * 7) % 15)}`} />
          ))}
        </g>
      );
    case "collecting":
      return (
        <g fill={INK} fillOpacity={0.45}>
          <rect x={105} y={60} width={12} height={8} rx={1} />
          <rect x={120} y={60} width={14} height={2} rx={1} />
          <rect className={s.progress} x={105} y={72} width={29} height={2.4} rx={1.2} />
        </g>
      );
    case "reviewing":
      return <path d="M106 62 l1.6 1.6 l3 -3 M106 68 l1.6 1.6 l3 -3 M106 74 l1.6 1.6 l3 -3 M114 62.5 h17 M114 68.5 h13 M114 74.5 h15" stroke={INK} strokeOpacity={0.6} strokeWidth={1.3} fill="none" strokeLinecap="round" />;
    case "waiting_for_access":
      return (
        <g>
          <rect x={115} y={66} width={10} height={8} rx={1.4} fill={INK} opacity={0.6} />
          <path d="M116.8 66 v-2.5 a3.2 3.2 0 0 1 6.4 0 v2.5" stroke={INK} strokeOpacity={0.6} strokeWidth={1.4} fill="none" />
        </g>
      );
    case "waiting_for_approval":
      return (
        <g fill={INK} opacity={0.65}>
          <rect x={118.6} y={60} width={2.8} height={10} rx={1.2} />
          <circle cx={120} cy={74} r={1.6} />
        </g>
      );
    case "done":
      return <path d="M113 68 l4.5 4.5 l9 -9" stroke={INK} strokeOpacity={0.6} strokeWidth={2.2} fill="none" strokeLinecap="round" />;
    case "failed":
      return <path d="M115 62 l10 12 M125 62 l-10 12" stroke={INK} strokeOpacity={0.6} strokeWidth={2} strokeLinecap="round" />;
    case "queued":
      return (
        <g fill={INK} opacity={0.5}>
          <circle className={s.dot} cx={114} cy={68} r={1.6} />
          <circle className={s.dot} cx={120} cy={68} r={1.6} />
          <circle className={s.dot} cx={126} cy={68} r={1.6} />
        </g>
      );
    default:
      return null;
  }
}

/** Where they stand, over the head: a thought bubble, a lock, a magnifier, a tick, or a warning. */
function StateMark({ presence }: { presence: Presence }) {
  switch (presence) {
    case "queued":
      return (
        <g className={s.bob}>
          <circle cx={92} cy={22} r={2} fill="#f8fafc" />
          <circle cx={98} cy={15} r={3} fill="#f8fafc" />
          <ellipse cx={114} cy={6} rx={15} ry={10} fill="#f8fafc" />
          <circle className={s.dot} cx={108} cy={6} r={1.8} fill="#64748b" />
          <circle className={s.dot} cx={114} cy={6} r={1.8} fill="#64748b" />
          <circle className={s.dot} cx={120} cy={6} r={1.8} fill="#64748b" />
        </g>
      );
    case "waiting_for_access":
      // The lock is an ask: access waits for the operator, so it wears the one orange.
      return (
        <g className={s.pop}>
          <circle cx={106} cy={16} r={11} fill="var(--k-ask)" stroke="#fff" strokeWidth={1.6} />
          <path d="M102.4 15.5 v-2.8 a3.6 3.6 0 0 1 7.2 0 v2.8" stroke="#fff" strokeWidth={1.9} fill="none" />
          <rect x={100.4} y={15} width={11.2} height={8} rx={1.8} fill="#fff" />
        </g>
      );
    case "done":
      return (
        <g className={s.pop}>
          <circle cx={106} cy={16} r={11} fill="var(--k-done)" stroke="#fff" strokeWidth={1.6} />
          <path d="M100.6 16.2 l3.7 3.7 l6.4 -7" stroke="#fff" strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case "reviewing":
      return (
        <g className={s.bob}>
          <circle cx={108} cy={14} r={6.5} fill="none" stroke="var(--k-review)" strokeWidth={2.6} />
          <path d="M112.6 18.6 l5.4 5.4" stroke="var(--k-review)" strokeWidth={3.2} strokeLinecap="round" />
        </g>
      );
    case "failed":
      return (
        <g className={s.pop}>
          <path d="M106 4 L118 25 L94 25 Z" fill="var(--k-failed)" stroke="#fff" strokeWidth={1.6} strokeLinejoin="round" />
          <rect x={104.8} y={10.5} width={2.4} height={8} rx={1.1} fill="#fff" />
          <circle cx={106} cy={21.5} r={1.3} fill="#fff" />
        </g>
      );
    default:
      return null;
  }
}

/** Top left, clear of the state mark: answering a colleague, waiting on the team, or writing a reader. */
function CueMark({ cue }: { cue: Cue }) {
  switch (cue) {
    case "answering":
      return (
        <g className={s.bob}>
          <path d="M24 8 h24 a6 6 0 0 1 6 6 v10 a6 6 0 0 1 -6 6 h-13 l-6 6 v-6 h-5 a6 6 0 0 1 -6 -6 v-10 a6 6 0 0 1 6 -6 z" fill="#2e8fc7" stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
          <path d="M32.4 15.6 a3.6 3.6 0 1 1 5 3.3 c-1 .4 -1.4 1.2 -1.4 2.2 v.8" stroke="#fff" strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <circle cx={36} cy={25.6} r={1.4} fill="#fff" />
        </g>
      );
    case "waiting_on_team":
      return (
        <g>
          <circle cx={36} cy={20} r={11} fill="var(--k-review)" stroke="#fff" strokeWidth={1.5} />
          <g className={s.hourglass}>
            <path d="M31 13.5 h10 M31 26.5 h10 M32.5 13.5 c0 3.5 3 4.5 3 6.5 s-3 3 -3 6.5 M39.5 13.5 c0 3.5 -3 4.5 -3 6.5 s3 3 3 6.5" stroke="#fff" strokeWidth={1.6} fill="none" strokeLinecap="round" />
          </g>
        </g>
      );
    case "toolsmith":
      return (
        <g className={s.bob}>
          <circle cx={36} cy={20} r={11} fill="#2bb3a3" stroke="#fff" strokeWidth={1.5} />
          <path d="M30.6 25.4 L37.2 18.8" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
          <circle cx={39.4} cy={16.6} r={4.2} fill="#fff" />
          <path d="M40.4 15.6 L43.4 12.6" stroke="#2bb3a3" strokeWidth={2.4} strokeLinecap="round" />
        </g>
      );
    default:
      return null;
  }
}

/** An empty desk in a pod, kept for the next worker. */
export function SpareDesk() {
  return (
    <g className={cx(s.spareDesk)}>
      <ellipse cx={80} cy={143} rx={76} ry={7} fill="#000" style={{ opacity: "var(--k-shade)" }} />
      <rect x={43} y={40} width={54} height={64} rx={17} fill="var(--k-chair)" opacity={0.8} />
      <rect x={2} y={89} width={156} height={16} rx={8} fill="var(--k-desk-top)" />
      <rect x={9} y={103} width={142} height={37} rx={7} fill="var(--k-desk-front)" />
      <g transform="translate(0 16.9) skewY(-8)">
        <rect x={116} y={78} width={6} height={12} fill="#596273" />
        <rect x={99} y={53} width={42} height={30} rx={4} fill="#232833" />
        <rect x={102.5} y={56.5} width={35} height={23} rx={2} fill="var(--k-screen-off)" />
      </g>
    </g>
  );
}
