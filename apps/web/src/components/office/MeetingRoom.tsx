import type { CSSProperties } from "react";
import { MEETING_ROUNDS, type Meeting } from "@aihub/shared";
import { hashSeed, type Look } from "../../lib/avatar.ts";
import { meetingTable, type MeetingSeat, type Rect } from "../../lib/layout.ts";
import { MEETING_STATUS_LABELS, meetingStatus } from "../../lib/meetings.ts";
import { cx } from "../../ui/cx.ts";
import { Figure } from "./Figure.tsx";
import s from "./office.module.css";

// The meeting room under the hall: while a meeting runs, those in it sit along the one long table,
// the chair in the middle, and whoever is speaking talks there. The screen on the wall says what is
// under way, or that the conclusion waits for the operator.

interface MeetingRoomProps {
  room: Rect;
  /** The meeting under way, or the latest one waiting for the operator. */
  meeting: Meeting | null;
  /** Places at the table, only while the meeting runs. */
  seats: MeetingSeat[];
  looks: Map<string, Look>;
  nameOf(agentId: string): string;
  /** Who is speaking now, with what they say so far. */
  speaker: { agentId: string; text: string } | null;
  /** Who just came in, with how far their desk is, to walk in from it. */
  arriving: Map<string, { dx: number; dy: number }>;
  onOpen(meetingId: string): void;
}

const EMPTY_CHAIRS = 8;

export function MeetingRoom({ room, meeting, seats, looks, nameOf, speaker, arriving, onOpen }: MeetingRoomProps) {
  const status = meeting ? meetingStatus(meeting) : null;
  const live = status === "live";
  const table = meetingTable(room);
  const tableW = table.right - table.left;
  const tableTop = table.y - room.y;
  const spacing = seats.length > 1 ? seats[1]!.x - seats[0]!.x : 96;
  const floor = live && meeting ? (meeting.queue[0] ?? null) : null;
  const speakerSeat = speaker ? seats.find((seat) => seat.agentId === speaker.agentId) : undefined;

  const content = (
    <>
      <span className={cx(s.meetingScreen, status === "needs_you" && s.meetingScreenAsk)} aria-hidden="true">
        {meeting && status ? (
          <>
            <span className={s.meetingScreenState}>{MEETING_STATUS_LABELS[status]}</span>
            <span className={s.meetingScreenTitle}>{meeting.title}</span>
            <span className={s.meetingScreenLine}>
              {live ? `Round ${meeting.round} of ${MEETING_ROUNDS}` : status === "needs_you" ? "The conclusion waits for you" : "Say something to carry on"}
            </span>
          </>
        ) : (
          <span className={s.meetingScreenIdle}>No meeting</span>
        )}
      </span>

      {!live && (
        <svg className={s.meetingFurniture} style={{ left: table.left - room.x, top: tableTop - 46, width: tableW, height: 46 }} viewBox={`0 0 ${tableW} 46`} aria-hidden="true">
          {Array.from({ length: EMPTY_CHAIRS }, (_, index) => {
            const x = (tableW / EMPTY_CHAIRS) * (index + 0.5);
            return <rect key={index} x={x - 20} y={6} width={40} height={44} rx={12} fill="var(--k-chair)" />;
          })}
        </svg>
      )}

      {live &&
        seats.map((seat) => {
          const look = looks.get(seat.agentId);
          if (!look) return null;
          const from = arriving.get(seat.agentId);
          const style: CSSProperties & Record<string, string | number> = {
            left: seat.x - room.x,
            top: seat.y - room.y,
            width: 100 * seat.scale,
            height: 100 * seat.scale,
            "--delay": `-${hashSeed(seat.agentId) % 5000}ms`,
          };
          if (from) {
            style["--from-x"] = `${from.dx}px`;
            style["--from-y"] = `${from.dy}px`;
          }
          const talking = speaker?.agentId === seat.agentId;
          return (
            <span key={seat.agentId} className={cx(s.meetingSeat, from && s.arriving, seat.agentId === floor && s.hasFloor)} style={style} aria-hidden="true">
              <svg viewBox="20 20 100 100" width="100%" height="100%" overflow="visible">
                <rect x={43} y={40} width={54} height={64} rx={17} fill="var(--k-chair)" />
                <rect x={48} y={45} width={44} height={52} rx={13} fill="var(--k-chair-hi)" opacity={0.55} />
                <Figure look={look} pose={talking ? "raised" : "rest"} talking={talking} />
              </svg>
            </span>
          );
        })}

      <svg className={s.meetingFurniture} style={{ left: table.left - room.x, top: tableTop, width: tableW, height: 40 }} viewBox={`0 0 ${tableW} 40`} aria-hidden="true">
        <ellipse cx={tableW / 2} cy={38} rx={tableW / 2} ry={5} fill="#000" style={{ opacity: "var(--k-shade)" }} />
        <rect x={0} y={0} width={tableW} height={16} rx={8} fill="var(--k-desk-top)" />
        <rect x={6} y={14} width={tableW - 12} height={22} rx={6} fill="var(--k-desk-front)" />
        {!live && <rect x={tableW * 0.42} y={3} width={16} height={8} rx={1.5} fill="#f8fafc" transform={`rotate(-6 ${tableW * 0.42 + 8} 7)`} />}
      </svg>

      {live &&
        seats.map((seat) => (
          <span
            key={`name-${seat.agentId}`}
            className={cx(s.meetingName, seat.agentId === meeting?.chairId && s.meetingChair)}
            style={{ left: seat.x - room.x + 50 * seat.scale - spacing / 2, top: tableTop + 17, width: spacing }}
            aria-hidden="true"
          >
            <span>{nameOf(seat.agentId)}</span>
          </span>
        ))}

      {speaker && speakerSeat && (
        <span className={cx(s.speech, s.meetingSpeech)} style={{ left: speakerSeat.x - room.x + 50 * speakerSeat.scale, bottom: room.h - (speakerSeat.y - room.y + 6) }} aria-hidden="true">
          {speaker.text}
          <span className={s.caret} />
        </span>
      )}
    </>
  );

  const box = { left: room.x, top: room.y, width: room.w, height: room.h };
  if (!meeting || !status) {
    return (
      <div className={s.meetingRoom} style={box} aria-hidden="true">
        {content}
      </div>
    );
  }
  const who = seats.map((seat) => nameOf(seat.agentId)).join(", ");
  const label = live
    ? `Meeting: ${meeting.title}. Round ${meeting.round}${floor ? `, ${nameOf(floor)} has the floor` : ""}. At the table: ${who}. Open the meeting.`
    : `Meeting: ${meeting.title}. ${status === "needs_you" ? "The conclusion waits for you." : "Paused."} Open the meeting.`;
  return (
    <button type="button" className={s.meetingRoom} style={box} aria-label={label} title={meeting.title} onClick={() => onOpen(meeting.id)}>
      {content}
    </button>
  );
}
