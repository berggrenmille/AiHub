import { memo } from "react";
import type { Daylight } from "../../lib/daylight.ts";
import { STATION, type OfficeLayout, type Rect } from "../../lib/layout.ts";
import s from "./office.module.css";
import { SpareDesk } from "./Station.tsx";

// The floor under everyone, redrawn from docs/v2/mock/art.js: the shell, plank floor, the top wall
// with windows on the sky at the hour it is, a whiteboard and a clock, the Chief of Staff's glass
// office, the lounge by the entrance, the pods, and the meeting room. Colours come from the tokens,
// so the same drawing is day or night. Those at the meeting table are drawn by MeetingRoom.

interface FloorPlanProps {
  layout: OfficeLayout;
  daylight: Daylight;
  /** Each occupied pod's colour (its supervisor's clothes), by pod ID. */
  podColors: Record<string, string>;
  /** The Chief of Staff's colour, for the rug in her office. */
  chiefColor: string;
  /** Local hour and minute for the wall clock. */
  clock: { hour: number; minute: number };
}

/** The sky at dawn and dusk; day and night skies come from the palette. */
const TWILIGHT: Partial<Record<Daylight["phase"], [string, string]>> = {
  dawn: ["#f7a07c", "#ffd9a8"],
  dusk: ["#5b4b9a", "#f08a6c"],
};

const WINDOW_W = 112;

export const FloorPlan = memo(function FloorPlan({ layout, daylight, podColors, chiefColor, clock }: FloorPlanProps) {
  const { width, height, wall, chiefRoom, lounge, meetingRoom, pods } = layout;
  const twilight = TWILIGHT[daylight.phase];
  const board = { x: Math.round(width * 0.469), w: 136 };
  const clockX = Math.round(width * 0.79);
  const windows = windowSpots(width, [
    [board.x, board.x + board.w],
    [clockX - 22, clockX + 22],
  ]);
  return (
    <svg className={s.floorplan} viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true" focusable="false">
      <defs>
        <pattern id="k-planks" width="128" height="30" patternUnits="userSpaceOnUse">
          <rect width="128" height="30" fill="var(--k-floor)" />
          <path d="M0 29.5 H128 M64 0 V15 M22 15 V30 M106 15 V30 M0 15 H128" stroke="var(--k-plank)" strokeWidth="1" />
        </pattern>
        <pattern id="k-carpet" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill="var(--k-carpet)" />
          <circle cx="4" cy="4" r="1" fill="var(--k-carpet-dot)" />
          <circle cx="12" cy="12" r="1" fill="var(--k-carpet-dot)" />
        </pattern>
        <pattern id="k-tiles" width="38" height="38" patternUnits="userSpaceOnUse">
          <rect width="38" height="38" fill="var(--k-tile)" />
          <path d="M0 37.5 H38 M37.5 0 V38" stroke="var(--k-tile-line)" strokeWidth="1" />
        </pattern>
        <linearGradient id="k-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={twilight?.[0] ?? "var(--k-sky-a)"} />
          <stop offset="100%" stopColor={twilight?.[1] ?? "var(--k-sky-b)"} />
        </linearGradient>
        <linearGradient id="k-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff6d6" style={{ stopOpacity: `calc(var(--k-sunbeam) * ${daylight.light})` }} />
          <stop offset="100%" stopColor="#fff6d6" stopOpacity={0} />
        </linearGradient>
        <clipPath id="k-room">
          <rect x={9} y={9} width={width - 18} height={height - 18} rx={14} />
        </clipPath>
      </defs>

      <rect width={width} height={height} rx={22} fill="var(--k-shell)" />
      <rect x={9} y={9} width={width - 18} height={height - 18} rx={14} fill="url(#k-planks)" />

      {/* The top wall: windows, the whiteboard, the clock. */}
      <rect x={9} y={9} width={width - 18} height={wall - 9} rx={12} fill="var(--k-wall)" />
      <rect x={9} y={wall - 7} width={width - 18} height={7} fill="var(--k-trim)" />
      <g clipPath="url(#k-room)">
        {windows.map((x) => (
          <g key={x}>
            <path d={`M${x} ${wall - 12} L${x - 34} ${wall + 150} L${x + WINDOW_W + 34} ${wall + 150} L${x + WINDOW_W} ${wall - 12} Z`} fill="url(#k-beam)" />
            <rect x={x} y={17} width={WINDOW_W} height={wall - 30} rx={6} fill="url(#k-sky)" stroke="var(--k-frame)" strokeWidth={4} />
            <path d={`M${x + WINDOW_W / 2} 19 V${wall - 15}`} stroke="var(--k-frame)" strokeWidth={3} />
          </g>
        ))}
        <SkyDetails phase={daylight.phase} windows={windows} wall={wall} />
      </g>
      <Whiteboard x={board.x} y={15} />
      <WallClock x={clockX} y={38} hour={clock.hour} minute={clock.minute} />

      {/* The Chief of Staff's glass office */}
      <rect x={chiefRoom.x} y={chiefRoom.y} width={chiefRoom.w} height={chiefRoom.h} rx={12} fill="url(#k-carpet)" />
      <ellipse cx={chiefRoom.x + chiefRoom.w / 2} cy={chiefRoom.y + 236} rx={chiefRoom.w * 0.45} ry={46} fill={chiefColor} style={{ opacity: "calc(0.26 + 0.08 * var(--k-night))" }} />
      <Bookshelf x={chiefRoom.x + 16} y={chiefRoom.y + 10} />
      <Plant x={chiefRoom.x + chiefRoom.w - 52} y={chiefRoom.y + 12} size={1.15} />
      <Armchair x={chiefRoom.x + 16} y={chiefRoom.y + chiefRoom.h - 58} />
      <GlassWalls room={chiefRoom} />

      {/* The lounge and the entrance */}
      <Lounge room={lounge} />
      <Door x={layout.door.x} y={height - 9} />

      {/* Pods: a rug in the supervisor's colour, or a vacant one kept for the next */}
      {pods.map((pod) =>
        pod.supervisorId ? (
          <g key={pod.id}>
            <rect x={pod.x} y={pod.y} width={pod.w} height={pod.h} rx={18} fill={podColors[pod.id] ?? "#888"} style={{ opacity: "var(--k-rug)" }} />
            <rect x={pod.x + 1} y={pod.y + 1} width={pod.w - 2} height={pod.h - 2} rx={17} fill="none" stroke={podColors[pod.id] ?? "#888"} strokeWidth={2} style={{ strokeOpacity: "var(--k-rug-edge)" }} />
            {pod.spareDesks.map((desk) => (
              <svg key={`${desk.x}-${desk.y}`} x={desk.x} y={desk.y} width={STATION.small.w} height={STATION.small.h} viewBox="0 0 160 150" overflow="visible">
                <SpareDesk />
              </svg>
            ))}
          </g>
        ) : (
          <g key={pod.id}>
            <rect x={pod.x + 1} y={pod.y + 1} width={pod.w - 2} height={pod.h - 2} rx={17} fill="none" stroke="var(--k-vacant)" strokeWidth={2} strokeDasharray="10 8" />
            <path d={`M${pod.x + pod.w / 2 - 9} ${pod.y + pod.h / 2 - 10} h18 M${pod.x + pod.w / 2} ${pod.y + pod.h / 2 - 19} v18`} stroke="var(--k-vacant)" strokeWidth={2.6} strokeLinecap="round" />
            <text x={pod.x + pod.w / 2} y={pod.y + pod.h / 2 + 22} textAnchor="middle" className={s.vacantLabel}>
              Vacant pod
            </text>
          </g>
        ),
      )}

      {/* The meeting room; the table and those at it are MeetingRoom's */}
      {meetingRoom.h > 0 && <g>
      <rect x={meetingRoom.x} y={meetingRoom.y} width={meetingRoom.w} height={meetingRoom.h} rx={14} fill="url(#k-carpet)" />
      <Plant x={meetingRoom.x + meetingRoom.w - 52} y={meetingRoom.y + meetingRoom.h - 58} size={1.05} />
      <MeetingWalls room={meetingRoom} />
      <text x={meetingRoom.x + 20} y={meetingRoom.y + meetingRoom.h - 14} className={s.roomLabel}>
        Meeting room
      </text></g>}

      {/* Night falls over everything a little */}
      <rect width={width} height={height} rx={22} fill="#0a0d18" style={{ opacity: "calc(0.18 * var(--k-night))" }} pointerEvents="none" />
    </svg>
  );
});

/** Windows along the top wall, a window's width and a gap apart, leaving the whiteboard and clock their wall. */
function windowSpots(width: number, taken: Array<[number, number]>): number[] {
  const spots: number[] = [];
  for (let x = 64; x + WINDOW_W < width - 40; x += 172) {
    if (taken.some(([from, to]) => x < to + 12 && x + WINDOW_W > from - 12)) continue;
    spots.push(x);
  }
  return spots;
}

function SkyDetails({ phase, windows, wall }: { phase: Daylight["phase"]; windows: number[]; wall: number }) {
  if (phase === "night") {
    return (
      <g>
        {windows.flatMap((x, index) =>
          [0, 1, 2].map((star) => (
            <circle key={`${x}-${star}`} className={s.star} cx={x + 14 + ((index * 23 + star * 31) % 84)} cy={24 + ((index * 7 + star * 11) % (wall - 44))} r={1 + (star % 2) * 0.5} fill="#fff" opacity={0.85} />
          )),
        )}
        {windows[1] !== undefined && <circle cx={windows[1] + 84} cy={31} r={7} fill="#f4f1de" />}
      </g>
    );
  }
  if (phase === "day") {
    return (
      <g>
        {windows[2] !== undefined && <circle cx={windows[2] + 28} cy={31} r={8} fill="#fff1a8" />}
        {windows.map((x, index) => (index % 2 === 0 ? <ellipse key={x} cx={x + 74} cy={37} rx={16} ry={5} fill="#fff" opacity={0.85} /> : null))}
      </g>
    );
  }
  return null;
}

function WallClock({ x, y, hour, minute }: { x: number; y: number; hour: number; minute: number }) {
  const minuteAngle = minute * 6;
  const hourAngle = (hour % 12) * 30 + minute * 0.5;
  return (
    <g>
      <circle cx={x} cy={y} r={19} fill="#f8fafc" stroke="var(--k-frame)" strokeWidth={3.5} />
      <path d={`M${x} ${y} V${y - 10}`} stroke="#1e293b" strokeWidth={2.4} strokeLinecap="round" transform={`rotate(${hourAngle} ${x} ${y})`} />
      <path d={`M${x} ${y} V${y - 14}`} stroke="#1e293b" strokeWidth={1.5} strokeLinecap="round" transform={`rotate(${minuteAngle} ${x} ${y})`} />
      <circle cx={x} cy={y} r={1.8} fill="#ef4444" />
    </g>
  );
}

function Whiteboard({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width={136} height={42} rx={4} fill="#f8fafc" stroke="#94a3b8" strokeWidth={2} />
      <path d={`M${x + 12} ${y + 15} q13 -7 26 0 t26 0`} stroke="#3b82f6" strokeWidth={1.8} fill="none" />
      <path d={`M${x + 78} ${y + 11} h44 M${x + 78} ${y + 19} h34 M${x + 12} ${y + 29} h58`} stroke="#ef4444" strokeWidth={1.5} />
      <rect x={x + 104} y={y + 25} width={20} height={10} rx={2} fill="#fde68a" />
    </g>
  );
}

const SPINES = ["#e2566e", "#4f7cff", "#f0a33a", "#2bb3a3", "#8a63d2", "#d4b13a", "#3c9d4e", "#e07a3f", "#5a6b7d", "#c94f9b", "#2e8fc7"];

function Bookshelf({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width={150} height={46} rx={5} fill="var(--k-wood)" />
      <rect x={x + 4} y={y + 4} width={142} height={18} fill="#000" opacity={0.22} />
      <rect x={x + 4} y={y + 25} width={142} height={17} fill="#000" opacity={0.22} />
      {SPINES.map((color, index) => (
        <rect key={index} x={x + 7 + index * 12.5} y={y + 6 + (index % 3)} width={9} height={16 - (index % 3)} rx={1.2} fill={color} />
      ))}
      {SPINES.slice(0, 7).map((color, index) => (
        <rect key={`b${index}`} x={x + 9 + index * 19} y={y + 27 + (index % 2) * 2} width={12} height={13 - (index % 2) * 2} rx={1.2} fill={color} opacity={0.9} />
      ))}
    </g>
  );
}

function Plant({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <ellipse cx={16} cy={41} rx={16} ry={4} fill="#000" style={{ opacity: "var(--k-shade)" }} />
      <path d="M4 22 L28 22 L25 40 L7 40 Z" fill="#c7663f" />
      <rect x={3} y={19.5} width={26} height={5.5} rx={2.5} fill="#d97a50" />
      <ellipse cx={9} cy={10} rx={5.2} ry={11.5} transform="rotate(-32 9 10)" fill="#3f9a5a" />
      <ellipse cx={23} cy={10} rx={5.2} ry={11.5} transform="rotate(32 23 10)" fill="#3f9a5a" />
      <ellipse cx={16} cy={4.5} rx={4.8} ry={12.5} fill="#55b870" />
    </g>
  );
}

function Armchair({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width={60} height={48} rx={14} fill="#7a5c99" />
      <rect x={x + 8} y={y + 10} width={44} height={32} rx={10} fill="#9576b8" />
      <circle cx={x + 88} cy={y + 28} r={15} fill="var(--k-wood)" />
      <rect x={x + 83} y={y + 22} width={10} height={10} rx={2.2} fill="#f8fafc" />
    </g>
  );
}

/** Glass on the hall side and toward the lounge, with a doorway into the lounge. */
function GlassWalls({ room }: { room: Rect }) {
  const right = room.x + room.w;
  const bottom = room.y + room.h;
  return (
    <path
      d={`M${right} ${room.y} V${bottom} M${room.x} ${bottom} H${room.x + 70} M${room.x + 142} ${bottom} H${right}`}
      stroke="var(--k-glass)"
      strokeWidth={5}
      strokeLinecap="round"
      fill="none"
    />
  );
}

/** Glass along the hall with a doorway toward its right end, and on both sides. */
function MeetingWalls({ room }: { room: Rect }) {
  const right = room.x + room.w;
  const bottom = room.y + room.h;
  return (
    <g stroke="var(--k-glass)" strokeWidth={5} strokeLinecap="round" fill="none">
      <path d={`M${room.x} ${room.y} H${right - 150} M${right - 78} ${room.y} H${right}`} />
      <path d={`M${room.x} ${room.y} V${bottom} M${right} ${room.y} V${bottom}`} opacity={0.7} />
    </g>
  );
}

function Lounge({ room }: { room: Rect }) {
  const { x, y, w, h } = room;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={12} fill="url(#k-tiles)" />
      {/* The coffee counter, the machine, two cups, the water cooler */}
      <rect x={x + 12} y={y + 12} width={w - 24} height={36} rx={8} fill="var(--k-wood)" />
      <rect x={x + 26} y={y + 2} width={36} height={38} rx={6} fill="#3f4654" />
      <rect x={x + 31} y={y + 8} width={26} height={10} rx={2.5} fill="#7dd3fc" opacity={0.85} />
      <rect x={x + 37} y={y + 25} width={14} height={10} rx={2.5} fill="#f8fafc" />
      <path className={s.coffeeSteam} d={`M${x + 44} ${y + 23} q-2 -4 0 -7`} stroke="#fff" strokeWidth={1.2} fill="none" opacity={0.6} />
      <rect x={x + 78} y={y + 19} width={12} height={15} rx={2.5} fill="#ff8a65" />
      <rect x={x + 96} y={y + 19} width={12} height={15} rx={2.5} fill="#4cc9f0" />
      <rect x={x + w - 66} y={y + 5} width={28} height={40} rx={5} fill="#e2e8f0" />
      <rect x={x + w - 61} y={y - 13} width={18} height={21} rx={7} fill="#7dd3fc" opacity={0.8} />
      {/* The rug, the sofa and its table */}
      <rect x={x + 16} y={y + 78} width={w - 32} height={132} rx={26} fill="#7a5c99" style={{ opacity: "calc(0.2 + 0.1 * var(--k-night))" }} />
      <rect x={x + 28} y={y + 90} width={176} height={60} rx={18} fill="#3e7c8c" />
      <rect x={x + 40} y={y + 101} width={72} height={40} rx={12} fill="#56a2b3" />
      <rect x={x + 120} y={y + 101} width={72} height={40} rx={12} fill="#56a2b3" />
      <rect x={x + 58} y={y + 160} width={116} height={28} rx={10} fill="var(--k-wood)" />
      <circle cx={x + 90} cy={y + 174} r={5.5} fill="#f8fafc" />
      <rect x={x + 122} y={y + 167} width={24} height={15} rx={2.5} fill="#fde68a" transform={`rotate(-8 ${x + 134} ${y + 174})`} />
      {/* Bean bags and a plant */}
      <ellipse cx={x + w - 56} cy={y + 236} rx={24} ry={18} fill="#e2566e" />
      <ellipse cx={x + w - 61} cy={y + 230} rx={13} ry={8} fill="#fff" opacity={0.18} />
      <ellipse cx={x + w - 26} cy={y + 262} rx={19} ry={15} fill="#f0a33a" />
      <Plant x={x + w - 54} y={y + 92} size={1.05} />
      <text x={x + w - 14} y={y + h - 14} textAnchor="end" className={s.roomLabel}>
        Lounge
      </text>
    </g>
  );
}

/** The entrance: a gap in the bottom wall, the door post, and a mat. */
function Door({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x + 2} y={y - 2} width={86} height={12} fill="var(--k-floor)" />
      <rect x={x + 12} y={y - 33} width={66} height={24} rx={6} fill="#a3541f" opacity={0.78} />
      <path d={`M${x + 2} ${y} V${y - 83}`} stroke="var(--k-trim)" strokeWidth={5} strokeLinecap="round" />
      <text x={x + 45} y={y - 43} textAnchor="middle" className={s.roomLabel}>
        Entrance
      </text>
    </g>
  );
}
