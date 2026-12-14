import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Agent, Responsibility, StaffReader } from "@aihub/shared";
import { itemsWaiting } from "../../lib/today.ts";
import { clip, errandOf, type Errand } from "../../lib/assignments.ts";
import { hashSeed, lookFor, type Look } from "../../lib/avatar.ts";
import { daylightAt, stockholmTime } from "../../lib/daylight.ts";
import { layoutOffice, meetingSeats, STATION, type MeetingSeat, type Seat } from "../../lib/layout.ts";
import { runningMeeting } from "../../lib/meetings.ts";
import { asksWaiting, chiefNeedLine, needOf, type Need } from "../../lib/needs.ts";
import { bubbleText, currentRun, openItemCounts, presenceOf, speechOf, type Presence } from "../../lib/presence.ts";
import { plainText } from "../../lib/markdown.ts";
import { readersInHand } from "../../lib/sources.ts";
import { doorOffset, headOf, SEATED_HEAD, walkerAt } from "../../lib/walk.ts";
import { officeIsNew } from "../../lib/welcome.ts";
import { ROLE_LABELS, STATE_LABELS } from "../../format.ts";
import type { OfficeState } from "../../state.ts";
import { Chip } from "../../ui/Chip.tsx";
import { cx } from "../../ui/cx.ts";
import { FIGURE_HEAD, WalkingFigure } from "./Figure.tsx";
import { FloorPlan } from "./FloorPlan.tsx";
import { MeetingRoom } from "./MeetingRoom.tsx";
import s from "./office.module.css";
import { Workstation, type Cue } from "./Station.tsx";
import { QuestionThreads, useQuestionMoments, useReducedMotion, Visitor, type Answer, type Visit } from "./Visits.tsx";

interface OfficeFloorProps {
  state: OfficeState;
  now: number;
  /** Things waiting in the Chief of Staff's chat and on Today: proposals, staff changes, meetings and the like. */
  decisions: number;
  /** The person whose panel is open, ringed on the floor. */
  selectedId: string | null;
  onSelectAgent(agentId: string): void;
  onOpenChat(): void;
  onHire(): void;
  onOpenToday(responsibilityId?: string): void;
  onOpenMeeting(meetingId: string): void;
}

/** How long walking in or out of the door takes, in ms. Matches the CSS animations. */
const WALK_MS = 2200;
const MIN_SCALE = 0.55;
/** High enough that the floor fills a large window; the rest of the interface scales with it (lib/uiScale.ts). */
const MAX_SCALE = 2.5;

export function OfficeFloor({ state, now, decisions, selectedId, onSelectAgent, onOpenChat, onHire, onOpenToday, onOpenMeeting }: OfficeFloorProps) {
  const supervisorLimit = state.office?.supervisorLimit ?? 4;
  const hasMeeting = state.meetings.some(m => m.state === "running" || m.state === "waiting");
  const layout = useMemo(() => layoutOffice(state.agents, hasMeeting), [state.agents, hasMeeting]);
  const looks = useLooks(state.agents);
  const daylight = daylightAt(new Date(now));
  const local = stockholmTime(new Date(now));

  const responsibilityOf = useMemo(() => {
    const map = new Map<string, Responsibility>();
    for (const responsibility of state.responsibilities) {
      if (responsibility.status === "active" || !map.has(responsibility.ownerId)) map.set(responsibility.ownerId, responsibility);
    }
    return map;
  }, [state.responsibilities]);
  const itemCounts = useMemo(() => openItemCounts(state.items), [state.items]);
  const asks = useMemo(() => asksWaiting(state.asks), [state.asks]);

  // A pod wears its supervisor's clothes' colour, so pod and person read as one.
  const podColors = useMemo(() => {
    const colors: Record<string, string> = {};
    for (const pod of layout.pods) if (pod.supervisorId) colors[pod.id] = looks.get(pod.supervisorId)?.clothing ?? "#888";
    return colors;
  }, [layout.pods, looks]);
  const chief = state.agents.find((agent) => agent.role === "chief_of_staff");
  const newOffice = useMemo(() => officeIsNew(state), [state.agents, state.conversations, state.messages]);

  // A toolsmith at work: whoever is writing a reader or has just handed one in, and which one.
  const authoring = useMemo(() => readersInHand(state.readers), [state.readers]);

  // Temporary workers wear a lanyard in their supervisor's colour.
  const lanyards = useMemo(() => {
    const colors = new Map<string, string>();
    for (const agent of state.agents) {
      const color = agent.role === "worker" && agent.managerId ? looks.get(agent.managerId)?.clothing : undefined;
      if (color) colors.set(agent.id, color);
    }
    return colors;
  }, [state.agents, looks]);

  // The meeting under way, whose people sit at the meeting table, or the latest one waiting for the operator.
  const meeting = useMemo(() => runningMeeting(state.meetings) ?? state.meetings.find((candidate) => candidate.state === "waiting") ?? null, [state.meetings]);
  const live = meeting?.state === "running" ? meeting : null;
  const tableSeats = useMemo(() => {
    if (!live) return [];
    const here = new Set(state.agents.map((agent) => agent.id));
    if (!here.has(live.chairId)) return [];
    return meetingSeats(layout.meetingRoom, live.chairId, live.participantIds.filter((id) => id !== live.chairId && here.has(id)));
  }, [live, state.agents, layout.meetingRoom]);
  const inMeeting = useMemo(() => new Set(tableSeats.map((seat) => seat.agentId)), [tableSeats]);
  const speaker = useMemo(() => {
    if (!live) return null;
    const reply = Object.values(state.streaming).find((candidate) => candidate.conversationId === live.id && inMeeting.has(state.runs[candidate.runId]?.agentId ?? ""));
    return reply ? { agentId: state.runs[reply.runId]!.agentId, text: bubbleText(reply.text, tableSeats.length > 10 ? 100 : 140) } : null;
  }, [live, state.streaming, state.runs, inMeeting, tableSeats.length]);
  const gathering = useGathering(tableSeats, layout.seats, state.loaded);
  const nameOf = (agentId: string) => state.agents.find((agent) => agent.id === agentId)?.name ?? "Someone";

  const still = useReducedMotion();
  const seated = useMemo(() => new Set(layout.seats.map((seat) => seat.agentId)), [layout.seats]);
  const { visits, answers } = useQuestionMoments(state.assignments, seated, state.loaded, still);
  const { arriving, leaving } = useComings(state.agents, layout.seats, looks, lanyards, state.loaded);
  const { viewportRef, scale, compact } = useFitScale(layout.width, layout.height);

  const chiefSeat = chief ? layout.seats.find((seat) => seat.agentId === chief.id) : undefined;
  const chiefTalking = chief ? speechOf(chief.id, state.streaming, state.runs) !== null && !inMeeting.has(chief.id) : false;

  const waiting = itemsWaiting(state.items);
  const needFor = (agent: Agent, presence: Presence) => {
    const responsibility = responsibilityOf.get(agent.id);
    const count = responsibility ? itemCounts.get(responsibility.id)?.count ?? 0 : 0;
    const first = waiting.find(item => item.responsibilityId === responsibility?.id);
    const view = first && Object.values(state.views).find(v => v.decisionItemId === first.id);
    if (view && !asks.some(ask => ask.agentId === agent.id)) {
      return { text: view.program.includes("ScheduleChoice") ? "Review clash" : "Review reply", full: first.title, count, opens: "today" as const };
    }
    return needOf(agent.id, presence, asks, count);
  };
  const hire = chief && state.agents.filter(agent => agent.role === "supervisor").length < supervisorLimit;
  if (compact) return (
    <section className={s.compact} aria-label="Office floor" ref={viewportRef}>
      {meeting && <button className="button" onClick={() => onOpenMeeting(meeting.id)}>Join {meeting.title}</button>}
      {layout.seats.map(seat => {
        const agent = state.agents.find(a => a.id === seat.agentId);
        const look = looks.get(seat.agentId);
        if (!agent || !look) return null;
        const presence = presenceOf(agent, state.runs, now);
        const role = responsibilityOf.get(agent.id);
        const need = needFor(agent, presence);
        return <article key={agent.id} className={s.person} data-chief={agent === chief}>
          <button onClick={() => onSelectAgent(agent.id)}>
            <Workstation look={look} presence={presence} talking={false} grand={agent === chief} away={inMeeting.has(agent.id)} />
            <strong>{agent.name}</strong>
            <span>{role?.title ?? agent.title}</span>
            <small>{inMeeting.has(agent.id) ? "In a meeting" : STATE_LABELS[presence]}</small>
          </button>
          {agent === chief ? <button className="button" onClick={decisions ? () => onOpenToday() : onOpenChat}>{decisions ? chiefNeedLine(decisions) : `Chat with ${agent.name}`}</button>
            : need && <button className={s.mobileNeed} onClick={() => need.opens === "today" ? onOpenToday(role?.id) : onSelectAgent(agent.id)}>{need.text}</button>}
        </article>;
      })}
      {hire && <button className="button" aria-haspopup="dialog" onClick={onHire}>Plan a hire</button>}
    </section>
  );

  return (
    <section className={s.viewport} aria-label="Office floor" ref={viewportRef}>
      <div className={s.canvas} style={{ width: layout.width * scale, height: layout.height * scale }}>
        <div className={s.world} style={{ width: layout.width, height: layout.height, transform: `scale(${scale})`, "--zoom": scale } as CSSProperties}>
          <FloorPlan
            layout={layout}
            daylight={daylight}
            podColors={podColors}
            chiefColor={chief ? (looks.get(chief.id)?.clothing ?? "#888") : "#888"}
            clock={{ hour: Math.floor(local.hour), minute: Math.floor((local.hour % 1) * 60) }}
          />

          {hire && <button className={s.hire} style={{ left: layout.lounge.x + 54, top: layout.door.y - 56 }} aria-haspopup="dialog" onClick={onHire}><span aria-hidden="true">+ </span>Plan a hire</button>}
          {layout.pods.map((pod) => {
            if (!pod.supervisorId) return null;
            const responsibility = responsibilityOf.get(pod.supervisorId);
            const owner = state.agents.find((agent) => agent.id === pod.supervisorId);
            const label = responsibility?.title ?? owner?.title ?? "Team pod";
            return (
              <div key={pod.id} className={s.podTag} style={{ left: pod.x + 10, top: pod.y + 10, maxWidth: pod.w - 20 }} title={responsibility?.scope}>
                <Chip>{responsibility?.status === "ended" ? `${label}, ended` : label}</Chip>
              </div>
            );
          })}

          {selectedId &&
            (() => {
              const pod = layout.pods.find((candidate) => candidate.supervisorId === selectedId);
              const seat = layout.seats.find((candidate) => candidate.agentId === selectedId);
              const ring = pod ?? (seat?.size === "large" ? layout.chiefRoom : null);
              if (!ring && !seat) return null;
              const box = ring ?? { x: seat!.x, y: seat!.y, w: STATION[seat!.size].w, h: STATION[seat!.size].h };
              return <div className={s.ring} style={{ left: box.x - 4, top: box.y - 4, width: box.w + 8, height: box.h + 8 }} aria-hidden="true" />;
            })()}

          {layout.seats.map((seat) => {
            const agent = state.agents.find((candidate) => candidate.id === seat.agentId);
            const look = looks.get(seat.agentId);
            if (!agent || !look) return null;
            const presence = presenceOf(agent, state.runs, now);
            const run = currentRun(agent.id, state.runs);
            const meetingTitle = inMeeting.has(agent.id) ? live!.title : null;
            // At the meeting table, they talk there, and they aren't off visiting anyone.
            const speech = meetingTitle ? null : speechOf(agent.id, state.streaming, state.runs);
            const visit = meetingTitle ? null : (visits.find((candidate) => candidate.askerId === agent.id) ?? null);
            const answer = answers.find((candidate) => candidate.ownerId === agent.id) ?? null;
            const responsibility = responsibilityOf.get(agent.id);
            // The Chief of Staff's own bubble counts what waits in her chat; others say what they need themselves.
            const need = agent.role === "chief_of_staff" ? null : needFor(agent, presence);
            return (
              <StationButton
                key={agent.id}
                agent={agent}
                look={look}
                seat={seat}
                presence={presence}
                task={run?.title ?? null}
                errand={errandOf(agent.id, state.runs, state.assignments)}
                reader={authoring.get(agent.id) ?? null}
                visit={visit}
                meeting={meetingTitle}
                speech={speech && !visit ? bubbleText(speech.text, seat.size === "small" ? 90 : 150) : null}
                answer={answer}
                need={need}
                lanyard={lanyards.get(agent.id)}
                arriving={arriving.has(agent.id) ? { dx: layout.door.x - seat.x, dy: layout.door.y - seat.y } : null}
                onSelect={() => onSelectAgent(agent.id)}
                onOpenNeed={() => onOpenToday(responsibility?.id)}
              />
            );
          })}

          {meeting && <MeetingRoom room={layout.meetingRoom} meeting={meeting} seats={tableSeats} looks={looks} nameOf={nameOf} speaker={speaker} arriving={gathering} onOpen={onOpenMeeting} />}

          {still && <QuestionThreads assignments={state.assignments} seats={layout.seats} width={layout.width} height={layout.height} />}

          {visits.map((visit) => {
            if (inMeeting.has(visit.askerId)) return null;
            const from = layout.seats.find((seat) => seat.agentId === visit.askerId);
            const to = layout.seats.find((seat) => seat.agentId === visit.ownerId);
            const look = looks.get(visit.askerId);
            if (!from || !to || !look) return null;
            return <Visitor key={visit.id} visit={visit} look={look} from={from} to={to} lanyard={lanyards.get(visit.askerId)} />;
          })}

          {leaving.map((ghost) => {
            const box = walkerAt(ghost.seat);
            const { dx, dy } = doorOffset(ghost.seat, layout.door);
            return (
              <div
                key={`${ghost.agentId}-${ghost.since}`}
                className={cx(s.walker, s.leaving)}
                style={{ left: box.left, top: box.top, width: box.width, height: box.height, "--to-x": `${dx}px`, "--to-y": `${dy}px` } as CSSProperties}
                aria-hidden="true"
              >
                <WalkingFigure look={ghost.look} lanyard={ghost.lanyard} />
              </div>
            );
          })}

          {/* Over the Chief of Staff: what waits in her chat, or, in a new office, the first thing to tell her. */}
          {chief && chiefSeat && !chiefTalking && !inMeeting.has(chief.id) && (decisions > 0 || newOffice) && (
            <FloorBubble
              seat={chiefSeat}
              tone={decisions > 0 ? "ask" : "tag"}
              text={decisions > 0 ? chiefNeedLine(decisions) : `Tell ${chief.name} what to handle`}
              label={decisions > 0 ? `${chiefNeedLine(decisions)}. Open Today.` : `Tell ${chief.name} what to handle. Open her chat.`}
              onClick={decisions > 0 ? () => onOpenToday() : onOpenChat}
            />
          )}
        </div>
      </div>
    </section>
  );
}

interface StationButtonProps {
  agent: Agent;
  look: Look;
  seat: Seat;
  presence: Presence;
  task: string | null;
  /** What an assignment has them doing, if anything. */
  errand: Errand | null;
  /** The reader they are writing or just handed in, for a toolsmith at work. */
  reader: StaffReader | null;
  /** Over at a colleague's desk with a question. */
  visit: Visit | null;
  /** The title of the meeting they are at, if any: their chair stays empty. */
  meeting: string | null;
  speech: string | null;
  /** An answer they just gave a colleague. */
  answer: Answer | null;
  /** What they need from the operator, for the bubble over the desk. */
  need: Need | null;
  lanyard?: string;
  arriving: { dx: number; dy: number } | null;
  onSelect(): void;
  onOpenNeed(): void;
}

const CUES: Record<Errand["kind"], Cue> = {
  answering: "answering",
  reviewing: null,
  waiting_on_team: "waiting_on_team",
  awaiting_answer: null,
};

/** Name-plate lines that are about something waiting for the operator, drawn in the ask's orange. */
const ASKING: ReadonlySet<Presence> = new Set(["waiting_for_access", "waiting_for_approval"]);

/**
 * What the station says the person is doing: the run, or what an assignment has them doing. The
 * name plate gets the short form; the label and tooltip get the whole line.
 */
function statusLine(presence: Presence, task: string | null, errand: Errand | null, visit: Visit | null, reader: StaffReader | null, meeting: string | null): { plate: string; full: string } | null {
  const line = (plate: string, detail?: string | null) => ({ plate, full: detail ? `${plate}: ${detail}` : plate });
  if (meeting) return line("In a meeting", meeting);
  if (visit) return line(`Asking ${visit.ownerName}`, visit.title);
  if (!errand && reader) return line(reader.status === "drafting" ? `Writing the ${reader.name} reader` : `Handed in the ${reader.name} reader`);
  switch (errand?.kind) {
    case "answering":
      return line(`Answering ${errand.assignment.requesterName}`, errand.assignment.title);
    case "reviewing":
      return line("Reviewing", errand.assignment?.title ?? task);
    case "waiting_on_team": {
      const { total, settled } = errand.wait;
      const count = total > 0 ? `, ${settled} of ${total} in` : "";
      return { plate: `Waiting on the team${count}`, full: `Waiting on the team${count}: ${errand.wait.task.title}` };
    }
    case "awaiting_answer":
      return line(`Waiting for ${errand.assignment.ownerName}`, errand.assignment.title);
  }
  if (presence === "idle") return null;
  // A run's title says what they are doing better than its state; the state is the fallback.
  if (task && presence !== "done" && presence !== "failed" && !ASKING.has(presence)) return { plate: task, full: `${STATE_LABELS[presence]}: ${task}` };
  return line(STATE_LABELS[presence], task && presence !== "done" && presence !== "failed" ? task : null);
}

/** Ends text with a full stop unless it already ends a sentence, such as a question's title. */
function sentence(text: string): string {
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

function StationButton({ agent, look, seat, presence, task, errand, reader, visit, meeting, speech, answer, need, lanyard, arriving, onSelect, onOpenNeed }: StationButtonProps) {
  const size = STATION[seat.size];
  const line = statusLine(presence, task, errand, visit, reader, meeting);
  const status = line?.full ?? null;
  const answered = answer ? `Just answered ${answer.requesterName}. ` : "";
  const label = `${agent.name}, ${agent.title || ROLE_LABELS[agent.role]}${agent.role === "worker" ? ", temporary worker" : ""}. ${sentence(status ?? "Idle")} ${answered}Open ${agent.name}.`;
  // A per-person offset so blinks and breaths don't run in step across the office.
  const style: CSSProperties & Record<string, string | number> = {
    left: seat.x,
    top: seat.y,
    width: size.w,
    height: size.h,
    "--s": size.w / 160,
    "--delay": `-${hashSeed(agent.id) % 5000}ms`,
  };
  if (arriving) {
    style["--from-x"] = `${arriving.dx}px`;
    style["--from-y"] = `${arriving.dy}px`;
  }
  const away = visit !== null || meeting !== null;
  const asking = ASKING.has(presence) && !away;
  return (
    <>
      <button
        type="button"
        className={cx(s.station, arriving && s.arriving, (speech || answer) && s.speaking, away && s.away)}
        data-presence={presence}
        data-size={seat.size}
        style={style}
        aria-label={label}
        title={`${agent.name}: ${status ?? "Idle"}`}
        onClick={onSelect}
      >
        <Workstation
          look={look}
          presence={presence}
          talking={speech !== null || answer !== null}
          grand={seat.size === "large"}
          away={away}
          lanyard={lanyard}
          cue={(errand ? CUES[errand.kind] : null) ?? (reader ? "toolsmith" : null)}
        />
        <span className={s.plate} aria-hidden="true">
          <span className={s.plateName}>{agent.name}</span>
          {seat.size !== "small" && <span className={cx(s.plateLine, asking && s.plateAsking)}>{line?.plate ?? (agent.title || ROLE_LABELS[agent.role])}</span>}
        </span>
        {speech ? (
          <span className={s.speech} aria-hidden="true">
            {speech}
            <span className={s.caret} />
          </span>
        ) : (
          answer && (
            <span className={cx(s.speech, s.answerBubble)} aria-hidden="true">
              <span className={s.answerTo}>To {answer.requesterName}</span>
              {clip(plainText(answer.text), seat.size === "small" ? 80 : 130)}
            </span>
          )
        )}
      </button>
      {need && !speech && !answer && !away && (
        <FloorBubble
          seat={seat}
          tone="ask"
          text={need.text}
          label={`${agent.name}: ${sentence(need.full)} ${need.opens === "person" ? `Open ${agent.name}.` : "Open Today."}`}
          onClick={need.opens === "person" ? onSelect : onOpenNeed}
        />
      )}
    </>
  );
}

/**
 * A bubble over a desk. In the ask's orange it says what waits for the operator and opens where to
 * answer it; the dark one is an invitation, such as the first thing to tell the Chief of Staff.
 */
function FloorBubble({ seat, tone, text, label, onClick }: { seat: Seat; tone: "ask" | "tag"; text: string; label: string; onClick(): void }) {
  const head = headOf(seat);
  // The tail's tip, just over the hair; the bubble stands on it (translate -50%, -100% in CSS).
  const top = head.y - (FIGURE_HEAD.r * SEATED_HEAD.scale + 6) * head.scale;
  return (
    <button
      type="button"
      className={cx(s.floorBubble, tone === "ask" ? s.bubbleAsk : s.bubbleTag)}
      style={{ left: head.x + 6, top, "--s": head.scale } as CSSProperties}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {tone === "ask" && (
        <span className={s.bubbleMark} aria-hidden="true">
          !
        </span>
      )}
      <span>{text}</span>
    </button>
  );
}

function useLooks(agents: Agent[]): Map<string, Look> {
  const cache = useRef(new Map<string, { seed: string; look: Look }>());
  return useMemo(() => {
    const looks = new Map<string, Look>();
    for (const agent of agents) {
      let entry = cache.current.get(agent.id);
      if (!entry || entry.seed !== agent.avatar) {
        entry = { seed: agent.avatar, look: lookFor(agent.avatar) };
        cache.current.set(agent.id, entry);
      }
      looks.set(agent.id, entry.look);
    }
    return looks;
  }, [agents]);
}

interface Ghost {
  agentId: string;
  look: Look;
  seat: Seat;
  lanyard?: string;
  since: number;
}

/**
 * Who is walking in or out. Staff on the roster when the office first loads are already seated;
 * anyone hired later walks in from the door, and anyone who leaves the roster, such as a worker
 * whose result was accepted, walks out to it.
 */
function useComings(agents: Agent[], seats: Seat[], looks: Map<string, Look>, lanyards: Map<string, string>, loaded: boolean) {
  const known = useRef<Map<string, Omit<Ghost, "agentId" | "since">> | null>(null);
  const [arriving, setArriving] = useState<Set<string>>(() => new Set());
  const [leaving, setLeaving] = useState<Ghost[]>([]);

  useEffect(() => {
    if (!loaded) return;
    const current = new Map<string, Omit<Ghost, "agentId" | "since">>();
    for (const seat of seats) {
      const look = looks.get(seat.agentId);
      if (look) current.set(seat.agentId, { look, seat, lanyard: lanyards.get(seat.agentId) });
    }
    const previous = known.current;
    known.current = current;
    if (!previous) return;
    const arrived = [...current.keys()].filter((id) => !previous.has(id));
    const left = [...previous.entries()].filter(([id]) => !current.has(id));
    const since = Date.now();
    if (arrived.length) {
      setArriving((set) => new Set([...set, ...arrived]));
      setTimeout(() => setArriving((set) => new Set([...set].filter((id) => !arrived.includes(id)))), WALK_MS);
    }
    if (left.length) {
      const ghosts = left.map(([agentId, entry]) => ({ agentId, ...entry, since }));
      setLeaving((list) => [...list, ...ghosts]);
      setTimeout(() => setLeaving((list) => list.filter((ghost) => !ghosts.includes(ghost))), WALK_MS);
    }
  }, [agents, seats, looks, lanyards, loaded]);

  return { arriving, leaving };
}

/**
 * Who just sat down at the meeting table, with how far their desk is, so they walk in from it. Those
 * already at the table when the office first loads are seated.
 */
function useGathering(tableSeats: MeetingSeat[], desks: Seat[], loaded: boolean): Map<string, { dx: number; dy: number }> {
  const known = useRef<Set<string> | null>(null);
  const [arriving, setArriving] = useState<Map<string, { dx: number; dy: number }>>(() => new Map());
  useEffect(() => {
    if (!loaded) return;
    const current = new Set(tableSeats.map((seat) => seat.agentId));
    const previous = known.current;
    known.current = current;
    if (!previous) return;
    const came = tableSeats.filter((seat) => !previous.has(seat.agentId));
    if (!came.length) return;
    const offsets = new Map<string, { dx: number; dy: number }>();
    for (const place of came) {
      const desk = desks.find((seat) => seat.agentId === place.agentId);
      if (!desk) continue;
      // From the head at the desk to the head at the table, which sits at (50, 21.4) in its 100 frame.
      const head = headOf(desk);
      offsets.set(place.agentId, { dx: head.x - (place.x + 50 * place.scale), dy: head.y - (place.y + (FIGURE_HEAD.y - 20) * place.scale) });
    }
    setArriving((map) => new Map([...map, ...offsets]));
    setTimeout(() => setArriving((map) => new Map([...map].filter(([id]) => !offsets.has(id)))), WALK_MS);
  }, [tableSeats, desks, loaded]);
  return arriving;
}

/** Scales the floor to fit its viewport, within limits; past the minimum, the viewport scrolls. */
function useFitScale(width: number, height: number) {
  const viewportRef = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(false);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const fit = () => {
      const style = getComputedStyle(viewport);
      const availableW = viewport.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
      const availableH = viewport.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
      setCompact(availableW < 760);
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(availableW / width, availableH / height)));
      setScale((current) => (Math.abs(current - next) < 0.005 ? current : next));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [width, height]);
  return { viewportRef, scale, compact };
}

export type { Presence };
