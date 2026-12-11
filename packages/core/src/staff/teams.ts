import type { ApproveTeamRequest, ProjectAccess, ProposedModel, RecruitProposal, TeamProject, TeamProposal, UnsafeGrant } from "@aihub/shared";
import type { Caller } from "../gateway/gateway.ts";
import { SUPERVISOR_LIMIT } from "../limits.ts";
import { ConflictError, InvalidRequestError, NotFoundError } from "@aihub/shared/errors";
import type { Office } from "../office.ts";
import { ACCESS_WORDS } from "../projects/projects.ts";
import { CHIEF_OF_STAFF_ID } from "./chief-of-staff.ts";
import { approveProposal } from "./proposals.ts";
import { describeModel } from "./models.ts";

// A whole team at once (DESIGN.md › Recruitment and delegation). The Chief of Staff plans the team
// from what the operator asks for: the supervisors, what each watches, the projects they work in,
// and what workers run on. The operator approves it on one card, or she approves it herself when
// the operator lets her set teams up without asking. The daemon checks everything before it hires anyone.

/** What the Chief of Staff proposes for a team. Each member is checked as a single proposal would be. */
export interface TeamInput {
  members: RecruitProposal[];
  projects: Array<{ name: string; path?: string | null; access: Array<{ member: string; access: ProjectAccess }> }>;
  workerModel: ProposedModel | null;
  reason: string;
}

const RUN_KEY = "project-run:";

/** The tick for letting a supervisor run commands in a project. */
function runKey(project: string, member: string): string {
  return `${RUN_KEY}${project.toLowerCase()}/${member.toLowerCase()}`;
}

/** Records a team proposal and its card, or sets the team up at once when the operator lets her. Returns what she is told. */
export async function proposeTeam(office: Office, caller: Caller, input: TeamInput): Promise<string> {
  const { store, bus } = office;
  if (!input.members.length && !input.projects.length && !input.workerModel) throw new Error("A team needs someone to hire, a project to open, or a model for workers.");
  const names = new Set<string>();
  for (const member of input.members) {
    const name = member.profile.name.trim().toLowerCase();
    if (names.has(name)) throw new Error(`Two members are called ${member.profile.name}. Give each a name of their own.`);
    names.add(name);
    if (store.isNameTaken(member.profile.name)) throw new Error(`Someone on staff is already called ${member.profile.name}. Pick another name.`);
  }
  const pending = store.listProposals(200).filter((proposal) => proposal.status === "pending").length;
  const seats = SUPERVISOR_LIMIT - store.countActive("supervisor") - pending;
  if (input.members.length > seats) throw new Error(`The office has room for ${Math.max(seats, 0)} more supervisors, counting proposals waiting, and this team has ${input.members.length}.`);

  const projects: TeamProject[] = [];
  const unsafe: UnsafeGrant[] = [];
  const known = office.projects.list();
  for (const wanted of input.projects) {
    const existing = known.find((project) => project.name.toLowerCase() === wanted.name.trim().toLowerCase());
    const path = existing ? null : wanted.path?.trim() || null;
    // A folder she was given is checked now, so a wrong path comes back to her, not to the card.
    if (path) {
      try {
        await office.projects.check({ name: wanted.name, path });
      } catch (error) {
        throw new Error(`${wanted.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    for (const entry of wanted.access) {
      const member = entry.member.trim().toLowerCase();
      const onStaff = store.listAgents().find((agent) => agent.role === "supervisor" && agent.name.toLowerCase() === member);
      if (!names.has(member) && !onStaff) throw new Error(`${entry.member} is neither on this team nor a supervisor on staff, so can't work in ${wanted.name}.`);
      if (entry.access === "run") {
        unsafe.push({
          key: runKey(existing?.name ?? wanted.name, entry.member),
          what: `${entry.member} runs commands in ${existing?.name ?? wanted.name}`,
          risk: `Commands reach this PC and the internet, and something ${entry.member} reads in the project could tell them what to run. Unticked, ${entry.member} may still read and change the files.`,
          required: false,
        });
      }
    }
    projects.push({ name: existing?.name ?? wanted.name.trim(), projectId: existing?.id ?? null, path, access: wanted.access.map((entry) => ({ ...entry, member: entry.member.trim() })) });
  }

  const teamId = crypto.randomUUID();
  const proposals = input.members.map((member) => store.createProposal({ proposedBy: caller.agentId, runId: caller.runId, payload: { ...member, teamId } }));
  const team = store.createTeam({
    id: teamId,
    proposedBy: caller.agentId,
    runId: caller.runId,
    payload: { memberIds: proposals.map((proposal) => proposal.id), projects, workerModel: input.workerModel, unsafe, reason: input.reason },
  });
  for (const proposal of proposals) bus.publish({ type: "proposal", proposal });
  bus.publish({ type: "team", team });
  const who = input.members.map((member) => member.profile.name);
  bus.publish({
    type: "activity",
    entry: store.addActivity({ agentId: caller.agentId, runId: caller.runId, kind: "proposal", summary: who.length ? `Proposed a team: ${listOf(who)}` : "Proposed setting up the team" }),
  });
  office.postMessage(office.cardChat(caller.runId), caller.agentId, `Proposal: ${who.length ? `hire ${listOf(who)}` : "set up the team"}. ${input.reason}`, caller.runId, "team", team.id);

  // The operator may let her set teams up without asking. What only the operator can give, such as a
  // file to pick or a grant they didn't let her make, leaves the card for them.
  const permissions = office.chiefPermissions();
  if (permissions.setUpTeams) {
    const blocked = whyNotOnOwn(office, team, permissions.unsafeGrants);
    if (!blocked) {
      try {
        await approveTeam(office, team.id, ownApproval(office, team, permissions.unsafeGrants), "chief");
        return "The operator lets you set teams up without asking, so it's done: the card in this chat says who joined and what changed. Tell them in a sentence or two, and what they can ask for next.";
      } catch (error) {
        return `The operator lets you set teams up without asking, but it couldn't be done on your own: ${error instanceof Error ? error.message : String(error)} The card waits for them. Tell them what to do on it, in a sentence.`;
      }
    }
    return `The card waits for the operator: ${blocked} Tell them what to do on it, in a sentence.`;
  }
  const picks = projects.filter((project) => !project.projectId && !project.path).map((project) => project.name);
  const ticks = unsafe.length + input.members.reduce((count, member) => count + (member.unsafe?.length ?? 0), 0);
  return [
    "Proposal recorded. The operator sees one card for the whole team in this chat and approves it with one press.",
    picks.length ? `They pick the folder of ${listOf(picks)} on it.` : "",
    ticks ? `${ticks === 1 ? "One grant breaks" : `${ticks} grants break`} the data boundary, so they tick each on its own if they want it.` : "",
    "Tell them in two or three sentences who would join and what they'd do. Don't list what the card shows.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Why the Chief of Staff can't approve a team on her own, or null when she can. */
function whyNotOnOwn(office: Office, team: TeamProposal, unsafeAllowed: boolean): string | null {
  const members = team.memberIds.map((id) => office.store.getProposal(id)!);
  const picks = members.filter((proposal) => proposal.payload.source && proposal.payload.source.kind !== "service");
  if (picks.length) return `the operator picks the file or folder for ${listOf(picks.map((proposal) => proposal.payload.source!.label))}.`;
  const folders = team.projects.filter((project) => !project.projectId && !project.path);
  if (folders.length) return `the operator picks the folder of ${listOf(folders.map((project) => project.name))}.`;
  if (!unsafeAllowed && members.some((proposal) => proposal.payload.unsafe?.some((grant) => grant.required))) {
    return "it needs a grant that breaks the data boundary, which the operator ticks themselves.";
  }
  return null;
}

/** The Chief of Staff's own approval: every grant she is let make, and the folders she was given. */
function ownApproval(office: Office, team: TeamProposal, unsafeAllowed: boolean): ApproveTeamRequest {
  const members: ApproveTeamRequest["members"] = {};
  for (const id of team.memberIds) members[id] = { unsafe: unsafeAllowed ? (office.store.getProposal(id)?.payload.unsafe ?? []).map((grant) => grant.key) : [] };
  return { members, unsafe: unsafeAllowed ? team.unsafe.map((grant) => grant.key) : [] };
}

/**
 * Approves a team: checks every folder, file, and required tick first, then hires each member, adds
 * the projects, lets members in, and sets what workers run on. One notice in the chat says what changed.
 */
export async function approveTeam(office: Office, id: string, request: ApproveTeamRequest, by: "operator" | "chief" = "operator"): Promise<TeamProposal> {
  const { store, bus } = office;
  const team = store.getTeam(id);
  if (!team) throw new NotFoundError(`No team proposal ${id}`);
  if (team.status !== "pending") throw new ConflictError(`This team proposal was already ${team.status}.`);
  const leaveOut = new Set(request.leaveOut ?? []);
  const ticked = new Set(request.unsafe ?? []);
  const members = team.memberIds.map((memberId) => store.getProposal(memberId)).filter((proposal) => proposal !== null);
  const hiring = members.filter((proposal) => proposal.status === "pending" && !leaveOut.has(proposal.id));
  const named = (name: string) => name.trim().toLowerCase();
  const leftOutNames = new Set(members.filter((proposal) => leaveOut.has(proposal.id)).map((proposal) => named(proposal.payload.profile.name)));

  // Everything that can fail is checked before anyone is hired.
  for (const proposal of hiring) {
    const own = request.members[proposal.id] ?? {};
    const source = proposal.payload.source;
    if (source && source.kind !== "service" && !own.sourcePath?.trim()) throw new InvalidRequestError(`Pick the ${source.kind === "folder" ? "folder" : "file"} for ${proposal.payload.profile.name}'s ${source.label}.`);
    const missing = (proposal.payload.unsafe ?? []).filter((grant) => grant.required && !(own.unsafe ?? []).includes(grant.key));
    if (missing.length) throw new InvalidRequestError(`Tick "${missing[0]!.what}" for ${proposal.payload.profile.name}, or leave ${proposal.payload.profile.name} out.`);
  }
  if (SUPERVISOR_LIMIT - store.countActive("supervisor") < hiring.length) throw new ConflictError(`The office has room for ${SUPERVISOR_LIMIT - store.countActive("supervisor")} more supervisors.`);
  const opening = team.projects.filter((project) => project.access.some((entry) => !leftOutNames.has(named(entry.member))));
  const folders = new Map<string, string>();
  for (const project of opening.filter((candidate) => !candidate.projectId)) {
    const folder = request.folders?.[project.name]?.trim() || project.path?.trim();
    if (!folder) throw new InvalidRequestError(`Pick the folder of ${project.name}.`);
    await office.projects.check({ name: project.name, path: folder });
    folders.set(project.name, folder);
  }

  const chief = store.getAgent(CHIEF_OF_STAFF_ID)?.name ?? "The Chief of Staff";
  const actor = by === "chief" ? chief : "The operator";
  const hired: string[] = [];
  for (const proposal of hiring) {
    const own = request.members[proposal.id] ?? {};
    await approveProposal(office, proposal.id, { sourcePath: own.sourcePath, unsafe: own.unsafe ?? [], quiet: true, by: by === "chief" ? "chief_of_staff" : "operator" });
    hired.push(proposal.payload.profile.name);
  }
  for (const proposal of members.filter((candidate) => candidate.status === "pending" && leaveOut.has(candidate.id))) {
    const declined = store.decideProposal(proposal.id, "declined", "Left out of the team.");
    if (declined) bus.publish({ type: "proposal", proposal: declined });
  }

  const opened: Array<{ name: string; who: string[] }> = [];
  const commandsLeftOut: string[] = [];
  for (const project of opening) {
    const projectId = project.projectId ?? (await office.projects.add({ name: project.name, path: folders.get(project.name)! }, actor)).id;
    const who: string[] = [];
    for (const entry of project.access) {
      if (leftOutNames.has(named(entry.member))) continue;
      const agent = store.listAgents().find((candidate) => candidate.role === "supervisor" && named(candidate.name) === named(entry.member));
      if (!agent) continue;
      let access = entry.access;
      if (access === "run" && !ticked.has(runKey(project.name, entry.member))) {
        access = "edit";
        commandsLeftOut.push(`${agent.name} in ${project.name}`);
      }
      office.projects.grant(projectId, agent.id, access, actor);
      who.push(`${agent.name} may ${ACCESS_WORDS[access]}`);
    }
    opened.push({ name: project.name, who });
  }
  if (team.workerModel) await office.setWorkerModel({ model: team.workerModel.id, effort: team.workerModel.effort });

  const summary = teamSummary(office, team, hired, opened, commandsLeftOut);
  const decided = store.decideTeam(id, "approved", summary)!;
  bus.publish({ type: "team", team: decided });
  office.notebook.journal(CHIEF_OF_STAFF_ID, by === "chief" ? `I set the team up, as the operator lets me: ${summary}` : `The operator approved the team: ${summary}`);
  office.postMessage(office.chatOfCard("team", id), CHIEF_OF_STAFF_ID, summary, null, "notice", id);
  return decided;
}

export function declineTeam(office: Office, id: string, reason?: string): TeamProposal {
  const { store, bus } = office;
  const team = store.getTeam(id);
  if (!team) throw new NotFoundError(`No team proposal ${id}`);
  const decided = store.decideTeam(id, "declined", reason?.trim() || "Declined by the operator.");
  if (!decided) throw new ConflictError(`This team proposal was already ${team.status}.`);
  for (const memberId of team.memberIds) {
    const proposal = store.decideProposal(memberId, "declined", "The team was declined.");
    if (proposal) bus.publish({ type: "proposal", proposal });
  }
  bus.publish({ type: "team", team: decided });
  bus.publish({ type: "activity", entry: store.addActivity({ agentId: CHIEF_OF_STAFF_ID, runId: null, kind: "declined", summary: "The operator declined the team" }) });
  office.notebook.journal(CHIEF_OF_STAFF_ID, `The operator declined the team I proposed${reason?.trim() ? `: ${reason.trim()}` : "."}`);
  return decided;
}

/** What a team's approval changed, in a few plain sentences. */
function teamSummary(office: Office, team: TeamProposal, hired: string[], opened: Array<{ name: string; who: string[] }>, commandsLeftOut: string[]): string {
  const { store } = office;
  const sentences: string[] = [];
  if (hired.length) {
    const reporting = hired.filter((name) => {
      const agent = store.listAgents().find((candidate) => candidate.name === name);
      return agent ? store.listRoutines().some((routine) => routine.ownerId === agent.id) : false;
    });
    sentences.push(`${listOf(hired)} joined.`);
    if (reporting.length) sentences.push(`${listOf(reporting)} ${reporting.length === 1 ? "reports" : "report"} in the next morning briefing.`);
  }
  for (const { name, who } of opened) if (who.length) sentences.push(`In ${name}, ${listOf(who)}.`);
  if (commandsLeftOut.length) sentences.push(`Running commands was left out for ${listOf(commandsLeftOut)}.`);
  if (team.workerModel) sentences.push(`Workers run on ${describeModel({ model: team.workerModel.id, effort: team.workerModel.effort }, office.knownModels())}.`);
  return sentences.join(" ") || "Nothing changed.";
}

/** "A", "A and B", "A, B, and C". */
function listOf(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
