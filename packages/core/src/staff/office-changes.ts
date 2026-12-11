import type { Agent, OfficeChange, OfficeChangeBefore, OfficeChangeDetail, OfficeChangeTarget, ProjectAccess, WebGrant } from "@aihub/shared";
import { ConflictError, InvalidRequestError, NotFoundError } from "@aihub/shared/errors";
import type { Caller } from "../gateway/gateway.ts";
import type { Office } from "../office.ts";
import { ACCESS_WORDS } from "../projects/projects.ts";
import { CHIEF_OF_STAFF_ID } from "./chief-of-staff.ts";
import { describeModel, modelChoiceProblem } from "./models.ts";
import { describeWeb, normalizeSites } from "./web.ts";

// Office changes (DESIGN.md › Office changes): what the operator can do to staff from the office,
// the Chief of Staff can do from chat, through the same office controls. Inside what the operator
// lets her decide, a change takes effect at once and leaves a receipt the operator can undo.
// Outside it, the same change waits on a card. The office decides which, never her instructions.

/** A change as the Chief of Staff asks for it. */
export type StaffChangeAsk =
  | { kind: "web"; grant: WebGrant | null }
  | { kind: "model"; model: string | null; effort: string | null }
  | { kind: "instructions"; scope?: string; standingInstructions?: string }
  | { kind: "project"; project: string; access: ProjectAccess | null };

export interface StaffChangeInput {
  /** Staff by name. */
  staff: string[];
  change: StaffChangeAsk;
  reason: string;
}

/** One change covers at most this many staff. */
export const CHANGE_STAFF_LIMIT = 16;

const OPERATOR = "The operator";

/**
 * Called by the Chief of Staff's tool. Checks the whole change before anything moves, then makes it
 * or leaves it on a card for the operator. Returns what she is told.
 */
export async function changeStaff(office: Office, caller: Caller, input: StaffChangeInput): Promise<string> {
  const { store, bus } = office;
  const detail = await detailOf(office, input.change);
  const staff = staffNamed(office, input.staff);
  const all = staff.map((agent) => ({ agentId: agent.id, agentName: agent.name, before: beforeOf(office, agent, detail) }));
  const targets = all.filter((target) => !standsAs(office, target.agentId, detail));
  const already = all.filter((target) => !targets.includes(target)).map((target) => target.agentName);
  if (!targets.length) throw new Error(`Nothing to change: ${list(already)} ${already.length === 1 ? "already stands" : "already stand"} that way.`);

  const headline = headlineOf(office, detail, targets.map((target) => target.agentName));
  const unsafe = unsafeOf(detail);
  const waits = whyItWaits(office, caller, detail, unsafe !== null);
  const record = { change: detail, targets, headline, reason: input.reason, proposedBy: caller.agentId, runId: caller.runId, fromSourceData: caller.sourceData === true, unsafe };
  const skipped = already.length ? ` ${list(already)} already stood that way, so nothing changed there.` : "";

  if (waits) {
    const change = store.createOfficeChange({ ...record, waitsBecause: waits.operator, status: "pending", outcome: null });
    bus.publish({ type: "change", change });
    bus.publish({ type: "activity", entry: store.addActivity({ agentId: caller.agentId, runId: caller.runId, kind: "proposal", summary: `Proposed: ${headline}` }) });
    office.postMessage(office.cardChat(caller.runId), caller.agentId, `Waiting for you: ${headline}. ${input.reason}`, caller.runId, "change", String(change.id), change.fromSourceData);
    return `Not done yet: ${waits.chief} The operator sees a card in this chat and approves it with one press.${skipped} Tell them in a sentence what you asked for and why it waits.`;
  }

  const by = nameOf(office, caller.agentId);
  await applyAll(office, detail, targets, by);
  const outcome = `${headline}. In effect from ${targets.length === 1 ? "their" : "each one's"} next run.`;
  const change = store.createOfficeChange({ ...record, waitsBecause: null, status: "applied", outcome });
  bus.publish({ type: "change", change });
  office.postMessage(office.cardChat(caller.runId), caller.agentId, `Done: ${headline}. ${input.reason}`, caller.runId, "change", String(change.id), change.fromSourceData);
  office.notebook.journal(caller.agentId, `I made a change for the operator: ${lower(headline)}.`);
  return `Done: ${headline}. It is in effect from their next run, and the operator has a receipt in this chat with an undo.${skipped} Tell them in a sentence what you did.`;
}

/** The operator approves a change that waited. `ticked` allows an unsafe grant; `always` lets the Chief of Staff make such changes herself from now on. */
export async function approveOfficeChange(office: Office, id: number, options: { ticked?: boolean; always?: boolean } = {}): Promise<OfficeChange> {
  const { store, bus } = office;
  const pending = store.getOfficeChange(id);
  if (!pending) throw new NotFoundError(`No change ${id}`);
  if (pending.status !== "pending") throw new ConflictError(`This change was already ${said(pending.status)}.`);
  if (pending.unsafe && !options.ticked) throw new InvalidRequestError("This is an unsafe grant. Tick it to allow it, or decline.");
  if (pending.change.kind === "project" && !store.getProject(pending.change.projectId)) throw new ConflictError(`${pending.change.projectName} is no longer a project here. Ask for the change again.`);

  // The office may have moved on since this was proposed: work from how each one stands now.
  const here = pending.targets.flatMap((target) => {
    const agent = store.getAgent(target.agentId);
    return agent ? [{ ...target, before: beforeOf(office, agent, pending.change) }] : [];
  });
  const targets = here.filter((target) => !standsAs(office, target.agentId, pending.change));
  if (!here.length) throw new ConflictError("Everyone this change was for has left the office.");
  if (targets.length) await applyAll(office, pending.change, targets, OPERATOR);
  const headline = headlineOf(office, pending.change, here.map((target) => target.agentName));
  const approved = store.settleOfficeChange(id, ["pending"], "approved", `${headline}. In effect from the next run.`, here);
  if (!approved) throw new ConflictError("This change was already decided.");
  bus.publish({ type: "change", change: approved });
  bus.publish({ type: "activity", entry: store.addActivity({ agentId: approved.proposedBy, runId: null, kind: "approved", summary: `The operator approved: ${lower(headline)}` }) });
  office.notebook.journal(approved.proposedBy, `The operator approved my change: ${lower(headline)}.`);
  // "Don't ask me again" never covers an unsafe grant: those keep their own switch.
  if (options.always && !pending.unsafe && !office.chiefPermissions().manageStaff) office.setChiefPermissions({ ...office.chiefPermissions(), manageStaff: true });
  office.postMessage(office.chatOfCard("change", String(id)), approved.proposedBy, `You approved: ${lower(headline)}.`, null, "notice", String(id));
  return approved;
}

/** The operator declines a change that waited, optionally saying why. */
export function declineOfficeChange(office: Office, id: number, reason: string | null = null): OfficeChange {
  const { store, bus } = office;
  const pending = store.getOfficeChange(id);
  if (!pending) throw new NotFoundError(`No change ${id}`);
  const declined = store.settleOfficeChange(id, ["pending"], "declined", reason || "Declined by the operator.");
  if (!declined) throw new ConflictError(`This change was already ${said(pending.status)}.`);
  bus.publish({ type: "change", change: declined });
  bus.publish({ type: "activity", entry: store.addActivity({ agentId: declined.proposedBy, runId: null, kind: "declined", summary: `The operator declined: ${lower(declined.headline)}` }) });
  const why = reason ? `: ${reason}` : ".";
  office.notebook.journal(declined.proposedBy, `The operator declined my change to ${lower(declined.headline)}${why}`);
  office.postMessage(office.chatOfCard("change", String(id)), declined.proposedBy, `You declined: ${lower(declined.headline)}${why}`, null, "notice", String(id));
  return declined;
}

/**
 * The operator undoes a change that was made: each staff member goes back to how they stood before it.
 * Anyone changed again since is left as they are now, and the outcome says so.
 */
export async function undoOfficeChange(office: Office, id: number): Promise<OfficeChange> {
  const { store, bus } = office;
  const made = store.getOfficeChange(id);
  if (!made) throw new NotFoundError(`No change ${id}`);
  if (made.status !== "applied" && made.status !== "approved") throw new ConflictError(made.status === "undone" ? "This change was already undone." : "This change was never made, so there is nothing to undo.");
  const back: OfficeChangeTarget[] = [];
  const left: string[] = [];
  for (const target of made.targets) {
    if (store.getAgent(target.agentId) && standsAs(office, target.agentId, made.change) && canRestore(office, target)) back.push(target);
    else left.push(target.agentName);
  }
  for (const target of back) await restore(office, made.change, target);
  const kept = left.length ? ` ${list(left)} ${left.length === 1 ? "was" : "were"} changed again since, or left, so nothing moved there.` : "";
  const outcome = back.length ? `Put back for ${list(back.map((target) => target.agentName))}.${kept}` : `Nothing to put back.${kept}`;
  const undone = store.settleOfficeChange(id, ["applied", "approved"], "undone", outcome);
  if (!undone) throw new ConflictError("This change was already undone.");
  bus.publish({ type: "change", change: undone });
  bus.publish({ type: "activity", entry: store.addActivity({ agentId: undone.proposedBy, runId: null, kind: "declined", summary: `The operator undid: ${lower(undone.headline)}` }) });
  // She learns from it: an undo is the operator saying they didn't want this.
  office.notebook.journal(undone.proposedBy, `The operator undid my change to ${lower(undone.headline)}. ${outcome}`);
  office.postMessage(office.chatOfCard("change", String(id)), undone.proposedBy, `You undid: ${lower(undone.headline)}. ${outcome}`, null, "notice", String(id));
  return undone;
}

/** Checks a change against the office as it is and fills in what the record keeps, such as the project's ID. Throws with what to fix. */
async function detailOf(office: Office, ask: StaffChangeAsk): Promise<OfficeChangeDetail> {
  switch (ask.kind) {
    case "web":
      return { kind: "web", grant: ask.grant ? { sites: normalizeSites(ask.grant.sites), ...(ask.grant.live && { live: true }) } : null };
    case "model": {
      const problem = modelChoiceProblem(await office.models(), { model: ask.model, effort: ask.effort });
      if (problem) throw new Error(`${problem} See aihub_list_models.`);
      return { kind: "model", model: ask.model, effort: ask.effort };
    }
    case "instructions":
      if (ask.scope === undefined && ask.standingInstructions === undefined) throw new Error("Give the new scope, the new standing instructions, or both.");
      return { kind: "instructions", ...(ask.scope !== undefined && { scope: ask.scope }), ...(ask.standingInstructions !== undefined && { standingInstructions: ask.standingInstructions }) };
    case "project": {
      const projects = office.projects.list();
      const project = projects.find((one) => one.name.toLowerCase() === ask.project.trim().toLowerCase());
      if (!project) {
        const names = projects.map((one) => one.name).join(", ");
        throw new Error(`There is no project called ${ask.project}.${names ? ` The projects: ${names}.` : " The office has no projects yet: add one with aihub_propose_team, by its folder."}`);
      }
      return { kind: "project", projectId: project.id, projectName: project.name, access: ask.access };
    }
  }
}

/** The active staff the names stand for, each once. Throws with the names there are. */
function staffNamed(office: Office, names: string[]): Agent[] {
  const agents = office.store.listAgents();
  const found = new Map<string, Agent>();
  for (const name of names) {
    const wanted = name.trim().toLowerCase();
    const agent = agents.find((one) => one.name.toLowerCase() === wanted || one.id === wanted);
    if (!agent) throw new Error(`Nobody on staff is called ${name}. On staff: ${agents.map((one) => one.name).join(", ")}.`);
    found.set(agent.id, agent);
  }
  if (found.size > CHANGE_STAFF_LIMIT) throw new Error(`One change covers at most ${CHANGE_STAFF_LIMIT} staff.`);
  return [...found.values()];
}

/** How a staff member stands now, for what this change touches. Throws when the change can't apply to them. */
function beforeOf(office: Office, agent: Agent, detail: OfficeChangeDetail): OfficeChangeBefore {
  const { store } = office;
  switch (detail.kind) {
    case "web":
      return { kind: "web", grant: store.webGrantOf(agent.id) };
    case "model": {
      const record = store.getAgentRecord(agent.id)!;
      return { kind: "model", model: record.model, effort: record.effort };
    }
    case "instructions": {
      const responsibility = store.activeResponsibilityOf(agent.id);
      if (!responsibility) throw new Error(`${agent.name} has no responsibility of their own to give instructions for.`);
      return { kind: "instructions", responsibilityId: responsibility.id, scope: responsibility.scope, standingInstructions: responsibility.standingInstructions };
    }
    case "project":
      if (agent.role !== "supervisor") throw new Error(`${agent.name} doesn't work in projects: only supervisors do, and they bring in workers themselves.`);
      return { kind: "project", access: store.projectAccessOf(agent.id, detail.projectId) };
  }
}

/** Whether a staff member already stands as the change would leave them. */
function standsAs(office: Office, agentId: string, detail: OfficeChangeDetail): boolean {
  const { store } = office;
  switch (detail.kind) {
    case "web":
      return sameWeb(store.webGrantOf(agentId), detail.grant);
    case "model": {
      const record = store.getAgentRecord(agentId);
      return record?.model === detail.model && record.effort === detail.effort;
    }
    case "instructions": {
      const responsibility = store.activeResponsibilityOf(agentId);
      if (!responsibility) return false;
      return (detail.scope ?? responsibility.scope) === responsibility.scope && (detail.standingInstructions ?? responsibility.standingInstructions) === responsibility.standingInstructions;
    }
    case "project":
      return store.projectAccessOf(agentId, detail.projectId) === detail.access;
  }
}

function sameWeb(a: WebGrant | null, b: WebGrant | null): boolean {
  if (!a || !b) return a === b;
  return Boolean(a.live) === Boolean(b.live) && a.sites.length === b.sites.length && a.sites.every((site) => b.sites.includes(site));
}

/** Makes the change for everyone, or for nobody: if one fails, those already done go back. */
async function applyAll(office: Office, detail: OfficeChangeDetail, targets: OfficeChangeTarget[], by: string) {
  const done: OfficeChangeTarget[] = [];
  try {
    for (const target of targets) {
      await applyTo(office, target.agentId, detail, by);
      done.push(target);
    }
  } catch (error) {
    for (const target of done) await restore(office, detail, target).catch(() => {});
    throw error;
  }
}

/** One staff member, through the same office controls the operator's panels use. */
async function applyTo(office: Office, agentId: string, detail: OfficeChangeDetail, by: string) {
  switch (detail.kind) {
    case "web":
      office.setWebGrant(agentId, detail.grant, by);
      return;
    case "model":
      await office.setModel(agentId, { model: detail.model, effort: detail.effort }, by);
      return;
    case "instructions": {
      const responsibility = office.store.activeResponsibilityOf(agentId);
      if (!responsibility) throw new ConflictError("Their responsibility has ended.");
      setInstructions(office, agentId, responsibility.id, { scope: detail.scope ?? responsibility.scope, standingInstructions: detail.standingInstructions ?? responsibility.standingInstructions }, by);
      return;
    }
    case "project":
      office.projects.grant(detail.projectId, agentId, detail.access, by);
      return;
  }
}

/** Whether what a change put back still has somewhere to go, such as a responsibility that hasn't ended. */
function canRestore(office: Office, target: OfficeChangeTarget): boolean {
  if (target.before.kind !== "instructions") return true;
  return office.store.isResponsibilityActive(target.before.responsibilityId);
}

/** Puts one staff member back as they stood before the change. */
async function restore(office: Office, detail: OfficeChangeDetail, target: OfficeChangeTarget) {
  const { before, agentId } = target;
  switch (before.kind) {
    case "web":
      office.setWebGrant(agentId, before.grant, OPERATOR);
      return;
    case "model":
      await office.setModel(agentId, { model: before.model, effort: before.effort }, OPERATOR);
      return;
    case "instructions":
      setInstructions(office, agentId, before.responsibilityId, { scope: before.scope, standingInstructions: before.standingInstructions }, OPERATOR);
      return;
    case "project":
      if (detail.kind === "project") office.projects.grant(detail.projectId, agentId, before.access, OPERATOR);
      return;
  }
}

function setInstructions(office: Office, agentId: string, responsibilityId: string, text: { scope: string; standingInstructions: string }, by: string) {
  const { store, bus, notebook } = office;
  const updated = store.setResponsibilityText(responsibilityId, text);
  if (!updated) throw new ConflictError("That responsibility has ended.");
  bus.publish({ type: "responsibility", responsibility: updated });
  notebook.syncProfile(agentId);
  const name = store.getAgent(agentId)?.name ?? "A staff member";
  bus.publish({ type: "activity", entry: store.addActivity({ agentId, runId: null, kind: "approved", summary: `${by} gave ${name} new instructions for ${updated.title}` }) });
  notebook.journal(agentId, `${by} gave me new instructions for ${updated.title}. I work from them from my next run.`);
}

/** What could go wrong with an unsafe grant, or null for a change that keeps the data boundary (DESIGN.md › Authority and data boundaries). */
function unsafeOf(detail: OfficeChangeDetail): string | null {
  if (detail.kind === "web" && detail.grant?.live) return "Live search opens pages on the sites themselves, so something they read could send what they know out in an address.";
  if (detail.kind === "project" && detail.access === "run") return "Commands can't be held to the project's folder, so one could read or change anything your Windows account can.";
  return null;
}

/** Why a change waits for the operator, said to them and to the Chief of Staff, or null when she may make it herself. */
function whyItWaits(office: Office, caller: Caller, detail: OfficeChangeDetail, unsafe: boolean): { operator: string; chief: string } | null {
  const permissions = office.chiefPermissions();
  if (!permissions.manageStaff) return { operator: "You approve changes to your staff yourself.", chief: "the operator approves changes to staff themselves." };
  if (unsafe && !permissions.unsafeGrants) return { operator: "It is an unsafe grant, and those wait for your tick.", chief: "it is an unsafe grant, which the operator ticks themselves." };
  // New instructions are text a staff member obeys, so text from outside never becomes one unread.
  if (detail.kind === "instructions" && caller.sourceData) {
    return { operator: "This chat has taken in text from outside AiHub, so new instructions wait for you to read them.", chief: "this chat has taken in text from outside AiHub, and new instructions written after that wait for the operator to read them." };
  }
  return null;
}

/** What a change does, such as "Give Lina and Erik web search". */
function headlineOf(office: Office, detail: OfficeChangeDetail, names: string[]): string {
  const who = list(names);
  switch (detail.kind) {
    case "web":
      return detail.grant ? `Give ${who} ${describeWeb(detail.grant)}` : `Take web search away from ${who}`;
    case "model":
      return detail.model === null
        ? `Run ${who} on the office default`
        : `Run ${who} on ${describeModel({ model: detail.model, effort: detail.effort }, office.knownModels())}`;
    case "instructions":
      return `Give ${who} new instructions`;
    case "project":
      return detail.access ? `Let ${who} ${ACCESS_WORDS[detail.access]} in ${detail.projectName}` : `Take access to ${detail.projectName} away from ${who}`;
  }
}

function nameOf(office: Office, agentId: string): string {
  return office.store.getAgent(agentId)?.name ?? "The Chief of Staff";
}

/** "Lina", "Lina and Erik", "Lina, Erik and Nils". */
function list(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "nobody");
}

function lower(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function said(status: OfficeChange["status"]): string {
  return status === "applied" ? "made" : status;
}
