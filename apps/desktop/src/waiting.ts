import type { Ask, DaemonEvent, Proposal, StaffChange, StateSnapshot, TeamProposal } from "@aihub/shared";

// What waits for the operator, followed from the daemon's state and event stream, and the
// notification each new thing gets. Like 1.0's notifications and tray, the text says who and what
// kind, never what a source holds: it can show on a locked screen or over someone's shoulder.

export interface ShellNotification {
  title: string;
  body: string;
  /** A later notification with the same tag replaces this one. */
  tag: string;
  /** Where in the office a click leads. */
  path: string;
}

/**
 * What the office itself says outside the window, such as a briefing that is ready or a health check
 * that found problems, sent as a `notification` event. The daemon already keeps its text fit for a
 * locked screen.
 */
export function officeNotification(event: DaemonEvent): ShellNotification | null {
  if (event.type !== "notification") return null;
  const { title, body, tag, path } = event.notification;
  return { title, body, tag: tag ?? "office", path: path ?? "/" };
}

type Waiting ={ kind: "ask"; ask: Ask } | { kind: "proposal"; id: string; by: string };

const ASK_BODY: Record<Ask["kind"], string> = {
  outside_mandate: "Wants to do something its mandate doesn't cover.",
  cap_reached: "Reached today's spending cap.",
  question: "Needs an answer to go on.",
  widen: "Suggests widening a mandate.",
  narrow: "Suggests narrowing a mandate.",
};

export class WaitingList {
  private readonly names = new Map<string, string>();
  private readonly waiting = new Map<string, Waiting>();
  /** Everything the operator has been told about already, so a repeated event doesn't notify twice. */
  private readonly told = new Set<string>();
  /** While a snapshot loads, what it holds is only noted; load() decides what to announce. */
  private loading = false;

  /**
   * Starts over from a snapshot. The first one may sum up what already waits in one notification;
   * after a resync nothing is announced, since the operator heard about it before the stream broke.
   */
  load(snapshot: Pick<StateSnapshot, "agents" | "proposals" | "staffChanges"> & Partial<Pick<StateSnapshot, "asks" | "teams">>, announce: boolean): ShellNotification | null {
    this.names.clear();
    for (const agent of snapshot.agents) this.names.set(agent.id, agent.name);
    this.waiting.clear();
    this.loading = true;
    try {
      for (const ask of snapshot.asks ?? []) this.track(`ask:${ask.id}`, ask.status === "waiting" ? { kind: "ask", ask } : null);
      for (const proposal of snapshot.proposals) this.trackProposal(proposal);
      for (const change of snapshot.staffChanges) this.trackStaffChange(change);
      for (const team of snapshot.teams ?? []) this.trackTeam(team);
    } finally {
      this.loading = false;
    }

    const fresh = [...this.waiting.keys()].filter((key) => !this.told.has(key));
    for (const key of this.waiting.keys()) this.told.add(key);
    if (!announce || fresh.length === 0) return null;
    if (fresh.length === 1) return this.notificationFor(fresh[0]!);
    const asks = fresh.filter((key) => key.startsWith("ask:")).length;
    const proposals = fresh.length - asks;
    const body = [asks && `${asks} ${asks === 1 ? "ask" : "asks"}`, proposals && `${proposals} ${proposals === 1 ? "proposal" : "proposals"}`].filter(Boolean).join(", ");
    return { title: `${fresh.length} waiting for you`, body: `${body[0]!.toUpperCase()}${body.slice(1)}.`, tag: "waiting", path: "/" };
  }

  /** Follows one event. Returns the notification it calls for, if any. */
  apply(event: DaemonEvent): ShellNotification | null {
    switch (event.type) {
      case "agent":
        this.names.set(event.agent.id, event.agent.name);
        return null;
      case "ask":
        return this.track(`ask:${event.ask.id}`, event.ask.status === "waiting" ? { kind: "ask", ask: event.ask } : null);
      case "proposal":
        return this.trackProposal(event.proposal);
      case "staff_change":
        return this.trackStaffChange(event.change);
      case "team":
        return this.trackTeam(event.team);
      default:
        return null;
    }
  }

  /** How many things wait for the operator. */
  get count(): number {
    return this.waiting.size;
  }

  private trackProposal(proposal: Proposal) {
    return this.track(`proposal:${proposal.id}`, proposal.status === "pending" ? { kind: "proposal", id: proposal.id, by: proposal.proposedBy } : null);
  }

  private trackStaffChange(change: StaffChange) {
    return this.track(`staff_change:${change.id}`, change.status === "pending" ? { kind: "proposal", id: String(change.id), by: change.proposedBy } : null);
  }

  private trackTeam(team: TeamProposal) {
    return this.track(`team:${team.id}`, team.status === "pending" ? { kind: "proposal", id: team.id, by: team.proposedBy } : null);
  }

  private track(key: string, waiting: Waiting | null): ShellNotification | null {
    if (!waiting) {
      this.waiting.delete(key);
      return null;
    }
    this.waiting.set(key, waiting);
    if (this.loading || this.told.has(key)) return null;
    this.told.add(key);
    return this.notificationFor(key);
  }

  private notificationFor(key: string): ShellNotification {
    const waiting = this.waiting.get(key)!;
    if (waiting.kind === "ask") {
      const { ask } = waiting;
      const who = this.name(ask.agentId);
      return { title: ask.urgent ? `${who} asks, urgently` : `${who} asks`, body: ASK_BODY[ask.kind], tag: key, path: "/" };
    }
    return { title: "A proposal to approve", body: `From ${this.name(waiting.by)}.`, tag: key, path: "/" };
  }

  private name(agentId: string): string {
    return this.names.get(agentId) ?? "Someone on the staff";
  }
}

