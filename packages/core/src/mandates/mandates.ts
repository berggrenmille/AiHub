import {
  AUTHORITY_LEVELS,
  costOf,
  levelAtLeast,
  MODEL_PRICES,
  priceOf,
  type AnswerAskRequest,
  type Ask,
  type AskOption,
  type AuthorityLevel,
  type Mandate,
  type MandateRule,
  type MandateStatus,
  type OperationClass,
  type Receipt,
  type Run,
  type Space,
  type StateSnapshot,
  type Usage,
} from "@aihub/shared";
import { ConflictError, InvalidRequestError, NotFoundError } from "@aihub/shared/errors";
import { MandateTriggers } from "./triggers.ts";
import type { Caller, GatewayAuthority, GatewayTool, LedgerNote } from "../gateway/gateway.ts";
import type { Office, TaskOutcome } from "../office.ts";
import { CHIEF_OF_STAFF_ID } from "../staff/chief-of-staff.ts";
import { HOME_SPACE_ID, type HeldCall, type MandatePatch, type NewReceipt } from "../store/kontor.ts";
import type { AgentRecord } from "../store/store.ts";
import { localParts } from "@aihub/shared/time";
import { authorize, BUILT_IN_CLASSES, builtInKey, classifyServiceOperation, serviceKey } from "./classify.ts";
import { heldUntil } from "./hours.ts";
import { adoptLegacy } from "./migrate.ts";
import type { MandateInputBody, MandatePatchBody } from "./schema.ts";
import { registerBuiltInInverses, UndoRegistry, type Inverse } from "./undo.ts";

// Mandates in the daemon (docs/v2/01-vision.md › Mandates, Four levels, A receipt for everything).
// Every tool call a run makes is classified and checked against the run's mandate. Inside it, the
// call runs and leaves a receipt. Outside it, nothing runs: an ask waits for the operator, in their
// hours unless it is urgent. Money is counted per mandate and space for the local day, and a run
// stops at its cap. Runs with no mandate, such as chat with the operator, work as in 1.0.

/** What the gateway carries from the check before a call to the receipt after it. */
interface Ticket {
  caller: Caller;
  agent: AgentRecord;
  tool: string;
  input: Record<string, unknown>;
  operation: OperationClass;
  summary: string;
  action: string;
  /** A pure read: it is not receipted. */
  read: boolean;
  mandate: Mandate | null;
  inverse: Inverse | null;
  state: unknown;
}

/** A cap that applies to a run, and how much is left under it today. */
export interface CapLimit {
  scope: "mandate" | "space";
  id: string;
  name: string;
  capUsd: number;
  leftUsd: number;
}

/** Watches a streaming run's usage and stops it at the cap. */
export interface CapGuard {
  release(): void;
  readonly unpriced: boolean;
  signal: AbortSignal;
  usage(usage: Usage, model: string | null | undefined): void;
  /** The cap it stopped at, once it did. */
  readonly stopped: CapLimit | null;
}

/** What Vera asks to do to a mandate or space; it waits on an ask when it widens what's allowed. */
type ChiefAction =
  | { action: "create"; input: MandateInputBody }
  | { action: "change"; mandateId: string; patch: MandatePatchBody }
  | { action: "status"; mandateId: string; status: MandateStatus }
  | { action: "space"; spaceId: string | null; name: string; patch: { name?: string; dailyCapUsd?: number | null } };

/** What the operator can say to a call outside a mandate. */
export const OUTSIDE_OPTIONS: AskOption[] = [
  { id: "allow_once", label: "Allow once", effect: "allow_once" },
  { id: "decline", label: "Decline", effect: "decline" },
];

const LEVEL_WORDS: Record<AuthorityLevel, string> = {
  watch: "Watch: read and tell the operator",
  prepare: "Prepare: draft, sort and file inside the operator's accounts, with an undo",
  act: "Act: send and change things that reach other people",
  spend: "Legacy level. Payments are unavailable.",
};

const money = (usd: number) => `$${usd < 1 ? usd.toFixed(3).replace(/0$/, "") : usd.toFixed(2)}`;

export class Mandates implements GatewayAuthority<Ticket> {
  readonly undo = new UndoRegistry();

  /** When mandates run: the scheduler checks them on its tick. */
  readonly triggers: MandateTriggers;

  constructor(
    private readonly office: Office,
    private readonly now: () => Date = () => new Date(),
  ) {
    registerBuiltInInverses(this.undo);
    this.registerOwnInverses();
    this.triggers = new MandateTriggers(office, now);
  }

  private get store() {
    return this.office.store;
  }

  private get kontor() {
    return this.office.store.kontor;
  }

  // Reading --------------------------------------------------------------------------------

  /** The Kontor part of `/api/state`. */
  snapshot(): Pick<StateSnapshot, "spaces" | "mandates" | "receipts" | "asks" | "spending" | "prices"> {
    return {
      spaces: this.kontor.listSpaces(),
      mandates: this.kontor.listMandates(),
      receipts: this.kontor.listReceipts({ limit: 200 }),
      asks: this.kontor.openAsks(),
      spending: this.kontor.spending(),
      prices: [...MODEL_PRICES],
    };
  }

  get(id: string): Mandate {
    const mandate = this.kontor.getMandate(id);
    if (!mandate) throw new NotFoundError(`No mandate ${id}`);
    return mandate;
  }

  // Changing mandates and spaces ---------------------------------------------------------------

  /** Creates a mandate. Throws InvalidRequestError with what to fix. */
  create(input: MandateInputBody, by: Mandate["createdBy"]): Mandate {
    this.checkLimits(input);
    this.checkHolder(input.holderId);
    this.checkSpace(input.spaceId);
    const mandate = this.kontor.createMandate({
      spaceId: input.spaceId,
      holderId: input.holderId,
      purpose: input.purpose,
      instructions: input.instructions,
      level: input.level,
      rules: withIds(input.rules ?? []),
      reach: input.reach ?? [{ kind: "notes", label: "Notes" }],
      triggers: input.triggers ?? [{ type: "on_request" }],
      hours: input.hours ?? null,
      dailyCapUsd: input.dailyCapUsd ?? null,
      spendCap: input.spendCap ?? null,
      status: input.status ?? "active",
      createdBy: by,
      legacy: null,
    });
    this.publishMandate(mandate);
    this.activity(mandate.holderId, `${by === "operator" ? "The operator" : "Vera"} gave ${this.nameOf(mandate.holderId)} a mandate: ${mandate.purpose}`);
    return mandate;
  }

  private checkLimits(input: MandatePatchBody) {
    if (input.level === "spend" || input.spendCap || input.rules?.some(rule => rule.upTo === "spend")) {
      throw new InvalidRequestError("Payments are unavailable. Choose Watch, Prepare or Act.");
    }
  }

  update(id: string, patch: MandatePatchBody, by: "operator" | "chief_of_staff"): Mandate {
    const current = this.get(id);
    this.checkLimits(patch);
    if (patch.holderId !== undefined && patch.holderId !== current.holderId) this.checkHolder(patch.holderId);
    if (patch.spaceId !== undefined) this.checkSpace(patch.spaceId);
    const { rules, ...rest } = patch;
    const next: MandatePatch = { ...rest, ...(rules && { rules: withIds(rules) }) };
    const mandate = this.kontor.updateMandate(id, next)!;
    this.publishMandate(mandate);
    const what = patch.status && Object.keys(patch).length === 1 ? statusWord(patch.status) : "changed";
    this.activity(mandate.holderId, `${by === "operator" ? "The operator" : "Vera"} ${what} the mandate "${mandate.purpose}"`);
    return mandate;
  }

  setStatus(id: string, status: MandateStatus, by: "operator" | "chief_of_staff"): Mandate {
    const current = this.get(id);
    if (current.status === "ended") throw new ConflictError("This mandate has ended. Create a new one instead.");
    if (current.status === status) return current;
    return this.update(id, { status }, by);
  }

  createSpace(input: { name: string; dailyCapUsd: number | null }): Space {
    const space = this.kontor.createSpace(input);
    this.office.bus.publish({ type: "space", space });
    this.publishSpending();
    return space;
  }

  updateSpace(id: string, patch: { name?: string; dailyCapUsd?: number | null }): Space {
    const space = this.kontor.updateSpace(id, patch);
    if (!space) throw new NotFoundError(`No space ${id}`);
    this.office.bus.publish({ type: "space", space });
    this.publishSpending();
    return space;
  }

  /** Each supervisor's 1.0 responsibility, routine and grants that aren't a mandate yet become one. */
  adoptLegacy(by: Mandate["createdBy"] = "migration"): Mandate[] {
    const adopted = adoptLegacy(this.store, by);
    for (const mandate of adopted) this.publishMandate(mandate);
    return adopted;
  }

  /** The mandate a 1.0 responsibility became, so its briefing section runs under it. */
  forResponsibility(responsibilityId: string | null | undefined): Mandate | null {
    return responsibilityId ? this.kontor.mandateForResponsibility(responsibilityId) : null;
  }

  private checkHolder(holderId: string) {
    const holder = this.store.getAgentRecord(holderId);
    if (!holder || holder.status !== "active") throw new InvalidRequestError(`No one on staff has the id ${holderId}.`);
    if (holder.role === "worker") throw new InvalidRequestError(`${holder.name} is a worker, here for one task. Give the mandate to a supervisor or Vera.`);
  }

  private checkSpace(spaceId: string) {
    if (!this.kontor.getSpace(spaceId)) throw new InvalidRequestError(`There is no space ${spaceId}.`);
  }

  // The gateway: before and after each call ---------------------------------------------------

  /** An operation's class and receipt line, from the tool and its arguments. */
  classify(tool: string, input: Record<string, unknown>): { operation: OperationClass; summary: string; action: string; read: boolean } {
    const entry = BUILT_IN_CLASSES[tool];
    if (entry === "service") {
      const name = String(input.service ?? "");
      const operationName = String(input.operation ?? "");
      const record = this.office.services.find(name);
      const serviceId = record?.id ?? name;
      const known = record?.tools.find((candidate) => candidate.name === operationName) ?? null;
      const operation = classifyServiceOperation(serviceId, operationName, known, this.undo.has(serviceKey(serviceId, operationName)));
      const on = `${operationName} on ${record?.name ?? name}`;
      return { operation, summary: `Called ${on}`, action: `call ${on}`, read: operation.level === "watch" && operation.reversal === "none" };
    }
    if (!entry) return { operation: { operation: builtInKey(tool), level: "act", reversal: "final" }, summary: `Used ${tool}`, action: `use ${tool}`, read: false };
    return {
      operation: { operation: builtInKey(tool), level: entry.level, reversal: entry.reversal },
      summary: entry.summary?.(input) ?? `Used ${tool}`,
      action: entry.action?.(input) ?? `use ${tool}`,
      read: !entry.summary && entry.level === "watch" && entry.reversal === "none",
    };
  }

  private inReach(mandate: Mandate, tool: string, input: Record<string, unknown>) {
    const { reach, holderId } = mandate;
    if (tool === "aihub_use_service" || tool === "aihub_look_into_service") {
      const service = this.office.services.find(String(input.service));
      return !!service && reach.some(r => r.kind === "service" && r.serviceId === service.id && r.operations.includes(String(input.operation)));
    }
    if (tool === "aihub_read_source") {
      const source = this.store.connectionsOf(holderId).find(c => c.label.toLowerCase() === String(input.source).toLowerCase());
      return reach.some(r => r.kind === "connection" && r.connectionId === source?.id);
    }
    if (["aihub_list_notes", "aihub_read_note", "aihub_write_note"].includes(tool)) return reach.some(r => r.kind === "notes");
    return true;
  }

  async before(caller: Caller, tool: GatewayTool, input: Record<string, unknown>, agent: AgentRecord, allowed: boolean) {
    const { operation, summary, action, read } = this.classify(tool.name, input);
    const run = this.store.getRun(caller.runId);
    const mandate = run?.mandateId ? this.kontor.getMandate(run.mandateId) : null;
    if (run?.mandateId && mandate?.status !== "active") {
      return { go: false as const, text: `The mandate this run works under is ${mandate ? statusWord(mandate.status) : "gone"}, so nothing more runs under it.` };
    }
    // A one-time approval lifts the level only. Scope, current grants and Never rules still apply.
    if (operation.level === "spend") return { go: false as const, text: "Payment operations are unavailable." };
    if (mandate) {
      if (mandate.holderId !== agent.id || mandate.level === "spend") return { go: false as const, text: "Review this mandate's holder and authority before continuing." };
      if (!this.inReach(mandate, tool.name, input)) {
        const text = "This operation is outside the mandate’s access. Review Reach and the holder’s grants.";
        this.receipt({ agentId: agent.id, mandateId: mandate.id, runId: caller.runId, operation: operation.operation, level: operation.level, reversal: operation.reversal, summary: text, outcome: "refused" });
        return { go: false as const, text };
      }
      const decision = authorize(mandate, operation);
      if (!decision.allowed && decision.reason === "never") {
        this.receipt({ agentId: agent.id, mandateId: mandate.id, runId: caller.runId, operation: operation.operation, level: operation.level, reversal: operation.reversal, summary: `Didn't ${action}: "${decision.rule.text}"`, outcome: "refused" });
        return { go: false as const, text: `Your mandate forbids this: "${decision.rule.text}". It did not run, and the operator sees that in the ledger.` };
      }
      if (!allowed && !decision.allowed) return { go: false as const, text: this.askOutside(caller, agent, mandate, operation, action, tool.name, input) };
    }
    const inverse = this.undo.find(operation.operation);
    let state: unknown = null;
    if (inverse?.capture && !read) {
      try {
        state = await inverse.capture(input, { office: this.office, caller, agent });
      } catch {
        state = null;
      }
    }
    return { go: true as const, ticket: { caller, agent, tool: tool.name, input, operation, summary, action, read, mandate, inverse, state } };
  }

  after(ticket: Ticket, outcome: { ok: true; ledger: LedgerNote } | { ok: false; error: string }) {
    if (ticket.read) return;
    const { caller, agent, operation, mandate, inverse } = ticket;
    const base = { agentId: agent.id, mandateId: mandate?.id ?? null, runId: caller.runId, operation: operation.operation, level: operation.level, reversal: operation.reversal };
    if (!outcome.ok) {
      this.receipt({ ...base, summary: `${ticket.summary}: failed. ${clip(outcome.error, 200)}`, outcome: "failed" });
      return;
    }
    let state = outcome.ledger.undo !== undefined ? outcome.ledger.undo : ticket.state;
    if (inverse?.settle) state = inverse.settle(state as never, ticket.input, { office: this.office, caller, agent });
    const undo = inverse && state !== null && state !== undefined ? { kind: inverse.kind, label: inverse.label(state as never), doneAt: null, ok: null } : null;
    this.receipt({ ...base, summary: outcome.ledger.summary ?? ticket.summary, outcome: "done", undo, undoState: undo ? state : undefined });
  }

  private askOutside(caller: Caller, agent: AgentRecord, mandate: Mandate, operation: OperationClass, what: string, tool: string, input: Record<string, unknown>): string {
    const already = this.kontor.findOpenAsk({ kind: "outside_mandate", mandateId: mandate.id, agentId: agent.id, operation: operation.operation });
    if (already) return `To ${what} is outside your mandate, and you already asked the operator about it. It waits for them; go on with what your mandate allows.`;
    const until = heldUntil(mandate.hours, this.now());
    const call: HeldCall = { tool, input, caller: { agentId: caller.agentId, runId: caller.runId, profile: caller.profile, sourceData: caller.sourceData } };
    const ask = this.kontor.addAsk({
      agentId: agent.id,
      mandateId: mandate.id,
      runId: caller.runId,
      kind: "outside_mandate",
      question: `${agent.name} wants to ${what}. “${mandate.purpose}” allows ${mandate.level}. Approve only this request?`,
      operation: operation.operation,
      levelNeeded: operation.level,
      urgent: false,
      options: OUTSIDE_OPTIONS,
      heldUntil: until?.toISOString() ?? null,
      call,
    });
    this.office.bus.publish({ type: "ask", ask });
    this.receipt({ agentId: agent.id, mandateId: mandate.id, runId: caller.runId, operation: operation.operation, level: operation.level, reversal: operation.reversal, summary: `Asked to ${what}`, outcome: "asked" });
    const when = until ? `, who sees it from ${clockOf(until, mandate.hours!.timezone)} on, in their asking hours` : "";
    return `To ${what} needs ${operation.level}, and your mandate allows ${mandate.level}, so it did not run. AiHub asked the operator${when}. If they allow it, AiHub runs it for you as you asked, and it shows in the ledger. Go on with what your mandate allows.`;
  }

  private receipt(input: NewReceipt): Receipt {
    const receipt = this.kontor.addReceipt(input);
    this.office.bus.publish({ type: "receipt", receipt });
    return receipt;
  }

  // Undo ----------------------------------------------------------------------------------------

  /** Runs a receipt's undo and writes an "undone" receipt. */
  async undoReceipt(id: string, by: "operator" | "chief_of_staff" = "operator"): Promise<Receipt> {
    const receipt = this.kontor.getReceipt(id);
    if (!receipt) throw new NotFoundError(`No receipt ${id}`);
    if (!receipt.undo) throw new ConflictError("This action has no undo.");
    if (receipt.undo.doneAt) throw new ConflictError("This action was already undone.");
    if (receipt.operation === "kontor:local_draft") {
      if (by !== "operator") throw new ConflictError("Only you can remove your draft.");
      const { removed, marked, undone } = this.store.transaction(() => {
        const removed = this.store.removeDraft(id);
        const marked = this.kontor.markUndone(id, true);
        if (!removed || !marked) throw new ConflictError("This draft was already removed.");
        const undone = this.kontor.addReceipt({
          agentId: receipt.agentId, mandateId: receipt.mandateId, runId: receipt.runId, operation: receipt.operation,
          level: "prepare", outcome: "undone", reversal: "none", summary: "Removed the local draft. Nothing sent.", undoes: id,
        });
        return { removed, marked, undone };
      });
      const { bus } = this.office;
      bus.publish({ type: "receipt", receipt: marked });
      bus.publish({ type: "receipt", receipt: undone });
      bus.publish({ type: "draft", viewId: removed.viewId, draft: null });
      const view = this.store.getView(removed.viewId);
      if (view) bus.publish({ type: "view", view });
      if (removed.itemId) bus.publish({ type: "item", item: this.store.getItem(removed.itemId)! });
      return undone;
    }
    const inverse = this.undo.find(receipt.operation);
    const state = this.kontor.undoStateOf(id);
    if (!inverse || state === null) throw new ConflictError("AiHub no longer knows how to undo this.");
    const base = { agentId: receipt.agentId, mandateId: receipt.mandateId, runId: receipt.runId, operation: receipt.operation, level: receipt.level, reversal: receipt.reversal, undoes: id };
    try {
      await inverse.run(state as never, this.office);
    } catch (error) {
      const marked = this.kontor.markUndone(id, false);
      if (marked) this.office.bus.publish({ type: "receipt", receipt: marked });
      this.receipt({ ...base, summary: `Couldn't undo: ${lowerFirst(receipt.summary)}. ${clip(errorText(error), 200)}`, outcome: "failed" });
      throw new ConflictError(`The undo failed: ${errorText(error)}`);
    }
    const marked = this.kontor.markUndone(id, true);
    if (!marked) throw new ConflictError("This action was already undone.");
    this.office.bus.publish({ type: "receipt", receipt: marked });
    const who = by === "operator" ? "The operator" : "Vera";
    const undone = this.receipt({ ...base, summary: `${who} undid: ${lowerFirst(receipt.summary)}`, outcome: "undone" });
    this.office.notebook.journal(receipt.agentId, `${who} undid what I did: ${lowerFirst(receipt.summary)}.`);
    return undone;
  }

  private registerOwnInverses() {
    const restore: Inverse<{ mandateId: string; before: MandatePatch }> = {
      kind: "undo",
      label: () => "Put the mandate back as it was",
      run: (state) => {
        this.kontor.updateMandate(state.mandateId, state.before);
        this.publishMandate(this.get(state.mandateId));
      },
    };
    this.undo.register<{ mandateId: string }>(builtInKey("aihub_create_mandate"), {
      kind: "undo",
      label: () => "End the mandate",
      run: (state) => void this.update(state.mandateId, { status: "ended" }, "operator"),
    });
    for (const tool of ["aihub_change_mandate", "aihub_pause_mandate", "aihub_resume_mandate"]) this.undo.register(builtInKey(tool), restore);
    this.undo.register<{ spaceId: string; before: { name: string; dailyCapUsd: number | null } }>(builtInKey("aihub_set_space"), {
      kind: "undo",
      label: () => "Put the space back as it was",
      run: (state) => void this.updateSpace(state.spaceId, state.before),
    });
  }

  // Asks ----------------------------------------------------------------------------------------

  /** The operator answers an ask. An allowed call runs now, under the asker's name, and leaves a receipt. */
  async answer(id: string, request: AnswerAskRequest): Promise<Ask> {
    const ask = this.kontor.getAsk(id);
    if (!ask) throw new NotFoundError(`No ask ${id}`);
    if (ask.status !== "waiting" && ask.status !== "held") throw new ConflictError(`This ask was already ${ask.status}.`);
    const option = ask.options.find((candidate) => candidate.id === request.optionId);
    if (!option) throw new InvalidRequestError(`Answer with one of: ${ask.options.map((candidate) => candidate.id).join(", ")}.`);
    const text = request.text?.trim() || null;
    const call = this.kontor.callOf(id);
    if (option.effect === "allow_always") throw new ConflictError("Review permanent rules in Mandates.");
    if (option.effect === "allow_once" && (!call || ask.levelNeeded === "spend")) {
      throw new ConflictError("This request is no longer actionable. Decline it and request a fresh preview.");
    }
    const answered = this.kontor.answerAsk(id, { optionId: option.id, text });
    if (!answered) throw new ConflictError("This ask was already answered.");
    this.office.bus.publish({ type: "ask", ask: answered });
    switch (option.effect) {
      case "allow_once":
        await this.runHeld(ask, call);
        break;
      case "raise_cap":
        this.raiseCap(ask, call, text);
        break;
      case "change_mandate":
        if (call?.tool === "@chief") this.apply(call.input as ChiefAction, "chief_of_staff");
        break;
      case "decline":
        this.office.notebook.journal(ask.agentId, `The operator declined: ${ask.question}${text ? ` They said: ${text}` : ""}`);
        break;
      case "reply":
        if (text) this.office.notebook.journal(ask.agentId, `The operator answered "${ask.question}": ${text}`);
        break;
    }
    return this.kontor.getAsk(id)!;
  }

  /** Asks whose asking hours have come show from now on. */
  releaseHeld(): Ask[] {
    const released = this.kontor.releaseHeldAsks();
    for (const ask of released) this.office.bus.publish({ type: "ask", ask });
    return released;
  }

  private async runHeld(ask: Ask, call: HeldCall | null) {
    if (!call || call.tool.startsWith("@")) return;
    const outcome = await this.office.gateway.call(call.caller, { name: call.tool, arguments: call.input }, { allowed: true });
    this.office.notebook.journal(
      ask.agentId,
      `The operator allowed what I asked: ${ask.question} ${outcome.ok ? "AiHub ran it." : `AiHub tried, and it failed: ${clip(outcome.text, 200)}`}`,
    );
  }

  private readonly inFlight = new Map<string, { space: string; mandate?: string; usd: number }>();

  /** The tightest cap on a run under this mandate (or none, for the Home space), with what is left today. */
  capFor(mandate: Mandate | null, excluding?: string): CapLimit | null {
    const limits: CapLimit[] = [];
    if (mandate?.dailyCapUsd !== null && mandate?.dailyCapUsd !== undefined) {
      limits.push({ scope: "mandate", id: mandate.id, name: `"${mandate.purpose}"`, capUsd: mandate.dailyCapUsd, leftUsd: mandate.dailyCapUsd - this.kontor.spentToday({ mandateId: mandate.id }) });
    }
    const space = this.kontor.getSpace(mandate?.spaceId ?? HOME_SPACE_ID);
    if (space && space.dailyCapUsd !== null) {
      limits.push({ scope: "space", id: space.id, name: space.name, capUsd: space.dailyCapUsd, leftUsd: space.dailyCapUsd - this.kontor.spentToday({ spaceId: space.id }) });
    }
    for (const [runId, reservation] of this.inFlight) {
      if (runId === excluding) continue;
      for (const limit of limits) {
        const owner = limit.scope === "space" ? reservation.space : reservation.mandate;
        if (owner === limit.id) limit.leftUsd -= reservation.usd;
      }
    }
    return limits.sort((a, b) => a.leftUsd - b.leftUsd)[0] ?? null;
  }

  /** Whether the Home space has spent its cap today, so background work without a mandate waits. */
  capReached(): boolean {
    const limit = this.capFor(null);
    return limit !== null && limit.leftUsd <= 0;
  }

  /** The Home space's cap, as a sentence for work that waits on it. */
  capReachedText(): string {
    const limit = this.capFor(null);
    return limit ? `Today's spending cap of ${money(limit.capUsd)} for ${limit.name} is reached.` : "Today's spending cap is reached.";
  }

  /** Before a background run starts: why it may not, with an ask raised, or null. */
  refuseStart(run: Run): string | null {
    const mandate = run.mandateId ? this.kontor.getMandate(run.mandateId) : null;
    const limit = this.capFor(mandate);
    if (!limit || limit.leftUsd > 0) return null;
    this.capReachedAsk(run, mandate, limit);
    return `Today's cap of ${money(limit.capUsd)} for ${limit.name} is reached, so it didn't start.`;
  }

  /** Reserve a first cent for priced background work, then replace it with each cumulative estimate.
   * Reporting can lag real charges, so the stop is best-effort. The durable ledger takes over on finish. */
  guard(run: Run, model?: string): CapGuard | null {
    const mandate = run.mandateId ? this.kontor.getMandate(run.mandateId) : null;
    const limit = this.capFor(mandate);
    if (!limit) return null;
    const isUnpriced = (id?: string | null) => !!id?.includes("/") && !/^(ollama|lmstudio)\//.test(id) && !priceOf(id);
    if (isUnpriced(model)) throw new Error("Cannot estimate this API model under a daily limit. Select a priced model.");
    if (limit.leftUsd <= 0) throw new Error("Other runs have reserved the remaining estimated budget.");
    const reservation = { space: mandate?.spaceId ?? HOME_SPACE_ID, mandate: mandate?.id,
      usd: priceOf(model) ? Math.min(0.01, limit.leftUsd) : 0 };
    this.inFlight.set(run.id, reservation);
    const controller = new AbortController();
    let stopped: CapLimit | null = null;
    let unpriced = false;
    return {
      signal: controller.signal,
      release: () => { this.inFlight.delete(run.id); },
      usage: (usage, actualModel) => {
        if (stopped || unpriced || !this.inFlight.has(run.id)) return;
        const id = actualModel ?? model;
        const cost = costOf(usage, priceOf(id));
        if (isUnpriced(id)) {
          unpriced = true;
          controller.abort();
          return;
        }
        if (cost === null) return;
        reservation.usd = Math.max(reservation.usd, cost);
        const current = this.capFor(mandate, run.id);
        if (!current || cost < current.leftUsd) return;
        stopped = current;
        controller.abort();
      },
      get unpriced() { return unpriced; },
      get stopped() { return stopped; },
    };
  }

  stoppedAtCap(run: Run, limit: CapLimit): string {
    const mandate = run.mandateId ? this.kontor.getMandate(run.mandateId) : null;
    this.capReachedAsk(run, mandate, limit);
    return `Stopped at today's cap of ${money(limit.capUsd)} for ${limit.name}.`;
  }

  private capReachedAsk(run: Run, mandate: Mandate | null, limit: CapLimit) {
    const since = `${this.kontor.today()}T00:00:00.000Z`;
    if (this.kontor.findOpenAsk({ kind: "cap_reached", mandateId: mandate?.id ?? null, since })) return;
    const to = Math.round(Math.max(limit.capUsd * 2, limit.capUsd + 1) * 100) / 100;
    const ask = this.kontor.addAsk({
      agentId: run.agentId,
      mandateId: mandate?.id ?? null,
      runId: run.id,
      kind: "cap_reached",
      question: `${limit.name} reached today's cap of ${money(limit.capUsd)}. ${this.nameOf(run.agentId)}'s run "${run.title}" ${run.state === "queued" ? "didn't start" : "stopped"}.`,
      urgent: false,
      options: [
        { id: "raise_cap", label: `Raise it to ${money(to)} a day`, effect: "raise_cap" },
        { id: "decline", label: "Keep the cap", effect: "decline" },
      ],
      heldUntil: heldUntil(mandate?.hours ?? null, this.now())?.toISOString() ?? null,
      call: { tool: "@cap", input: { scope: limit.scope, id: limit.id, to }, caller: { agentId: run.agentId, runId: run.id, profile: "data" } },
    });
    this.office.bus.publish({ type: "ask", ask });
  }

  private raiseCap(ask: Ask, call: HeldCall | null, text: string | null) {
    if (call?.tool !== "@cap") return;
    const { scope, id, to } = call.input as { scope: "mandate" | "space"; id: string; to: number };
    const asked = text ? Number(text.replace(/[^0-9.]/g, "")) : NaN;
    const cap = Number.isFinite(asked) && asked > 0 ? asked : to;
    if (scope === "mandate") this.update(id, { dailyCapUsd: cap }, "operator");
    else this.updateSpace(id, { dailyCapUsd: cap });
    this.activity(ask.agentId, `The operator raised the daily cap to ${money(cap)}`);
  }

  /** After a turn's cost is recorded: the top bar's money and the mandate's spend. */
  spent(run: Run) {
    if (run.costUsd === null || run.costUsd === undefined) return;
    this.publishSpending();
    if (run.mandateId) {
      const mandate = this.kontor.getMandate(run.mandateId);
      if (mandate) this.publishMandate(mandate);
    }
  }

  // Runs under a mandate ----------------------------------------------------------------------

  /** Whether a mandate's own triggers start its runs, rather than the 1.0 briefing it came from. */
  drivenByBriefing(mandate: Mandate): boolean {
    const routineId = mandate.legacy?.routineId;
    return routineId ? this.store.getRoutine(routineId)?.trigger.type === "briefing" : false;
  }

  /** Starts a run of the mandate for its holder, such as on a trigger or when asked. */
  startRun(mandate: Mandate, why: string, input: { text: string; sourceData?: boolean } = { text: "" }): Promise<TaskOutcome> {
    if (mandate.status !== "active") throw new ConflictError(`The mandate is ${statusWord(mandate.status)}.`);
    const holder = this.store.getAgentRecord(mandate.holderId);
    if (!holder || holder.status !== "active") throw new ConflictError("The mandate's holder has left the office.");
    return this.office.runTask({
      agentId: holder.id,
      kind: "assignment",
      title: clip(mandate.purpose, 80),
      instructions: this.instructionsFor(mandate),
      input: [`It is ${new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "short", timeZone: mandate.hours?.timezone ?? "Europe/Stockholm" }).format(this.now())}. ${why}`, input.text].filter(Boolean).join("\n\n"),
      mandateId: mandate.id,
      sourceData: input.sourceData,
      responsibilityId: mandate.legacy?.responsibilityId ?? null,
    });
  }

  /** On request: the operator, Vera or a colleague asks for a run now. */
  runNow(id: string, by: string): string {
    const mandate = this.get(id);
    if (this.store.runningRunOf(mandate.id)) throw new ConflictError("A run of this mandate is already under way.");
    void this.startRun(mandate, `${by} asked for a run now.`).catch(() => {});
    return `${this.nameOf(mandate.holderId)} is on it.`;
  }

  /** What a mandate's run works under, in its instructions. */
  instructionsFor(mandate: Mandate): string {
    const rules = mandate.rules.map((rule) => `- ${rule.text}`);
    const limit = this.capFor(mandate);
    return [
      "You work under a mandate the operator gave you:",
      `Purpose: ${mandate.purpose}`,
      ...(mandate.instructions ? ["", mandate.instructions] : []),
      "",
      `How far you may go: ${LEVEL_WORDS[mandate.level]}.`,
      ...(rules.length ? ["Rules:", ...rules] : []),
      "Inside the mandate you act, and AiHub writes a receipt the operator can read and often undo. A call outside it doesn't run: AiHub asks the operator, and tells you so. Don't try another way around a refusal.",
      limit ? `Money left today: ${money(Math.max(0, limit.leftUsd))} of ${money(limit.capUsd)} for ${limit.name}. Estimates can lag provider charges.` : "",
      "When you are done, reply with a short summary of what you did and what needs the operator.",
    ]
      .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
      .join("\n")
      .trim();
  }

  // What Vera does to mandates, through her tools ---------------------------------------------------

  /**
   * Vera changes a mandate or a space the way the operator can. Within what the operator lets her
   * decide (managing staff), a change that doesn't widen what is allowed takes effect at once, with a
   * receipt the operator can undo. A change that widens it waits for the operator on an ask.
   */
  byChief(caller: Caller, action: ChiefAction, ledger: LedgerNote, reason: string): string {
    const widens = this.widening(action);
    if (!this.office.chiefPermissions().manageStaff || widens.length) {
      const why = widens.length ? `it ${widens.join(" and ")}` : "the operator decides changes to staff themselves";
      const ask = this.kontor.addAsk({
        agentId: caller.agentId,
        mandateId: "mandateId" in action ? action.mandateId : null,
        runId: caller.runId,
        kind: "widen",
        question: `Vera asks to ${this.describe(action)}. ${reason}`,
        urgent: false,
        options: [
          { id: "apply", label: "Make the change", effect: "change_mandate" },
          { id: "decline", label: "Not now", effect: "decline" },
        ],
        call: { tool: "@chief", input: action, caller: { agentId: caller.agentId, runId: caller.runId, profile: caller.profile } },
      });
      this.office.bus.publish({ type: "ask", ask });
      return `This waits for the operator, because ${why}. They see it with your reason; tell them in a sentence what you asked for.`;
    }
    const before = "mandateId" in action ? this.get(action.mandateId) : null;
    const done = this.apply(action, "chief_of_staff");
    if (action.action === "create") ledger.undo = { mandateId: done.id };
    else if (action.action === "space") ledger.undo = done.before ? { spaceId: done.id, before: done.before } : undefined;
    else if (before) ledger.undo = { mandateId: before.id, before: pickPatch(before) };
    ledger.summary = `${lowerFirst(this.describe(action)).replace(/^./, (first) => first.toUpperCase())}`;
    return `Done: ${lowerFirst(this.describe(action))}. The operator sees it in the ledger and can undo it.`;
  }

  private apply(action: ChiefAction, by: "operator" | "chief_of_staff"): { id: string; before?: { name: string; dailyCapUsd: number | null } } {
    switch (action.action) {
      case "create":
        return this.create(action.input, by === "operator" ? "operator" : "chief_of_staff");
      case "change":
        return this.update(action.mandateId, action.patch, by);
      case "status":
        return this.setStatus(action.mandateId, action.status, by);
      case "space": {
        const existing = action.spaceId ? this.kontor.getSpace(action.spaceId) : null;
        if (!existing) return this.createSpace({ name: action.name, dailyCapUsd: action.patch.dailyCapUsd ?? null });
        const before = { name: existing.name, dailyCapUsd: existing.dailyCapUsd };
        return { id: this.updateSpace(existing.id, action.patch).id, before };
      }
    }
  }

  /** How a change by Vera widens what is allowed, in words; empty when it doesn't. */
  private widening(action: ChiefAction): string[] {
    const reasons: string[] = [];
    const lifts = (rules: Array<{ effect: string; upTo: AuthorityLevel | null; operations: string[] }>, before: MandateRule[]) =>
      rules.some((rule) => rule.effect === "may" && !before.some((old) => old.effect === "may" && sameOps(old.operations, rule.operations) && levelAtLeast(old.upTo ?? "watch", rule.upTo ?? "watch")));
    const raisesCap = (before: number | null, after: number | null | undefined) => after !== undefined && before !== null && (after === null || after > before);
    if (action.action === "create") {
      if (!levelAtLeast("prepare", action.input.level)) reasons.push(`goes up to ${action.input.level}`);
      if (lifts(action.input.rules ?? [], [])) reasons.push("lets the holder do more than its level");
    } else if (action.action === "change") {
      const before = this.get(action.mandateId);
      const patch = action.patch;
      if (patch.level && AUTHORITY_LEVELS.indexOf(patch.level) > AUTHORITY_LEVELS.indexOf(before.level)) reasons.push(`raises the level to ${patch.level}`);
      if (patch.rules && lifts(patch.rules, before.rules)) reasons.push("lets the holder do more than its level");
      if (patch.rules && before.rules.some((rule) => rule.effect === "never" && !patch.rules!.some((next) => next.effect === "never" && sameOps(next.operations, rule.operations)))) reasons.push("drops a never rule");
      if (raisesCap(before.dailyCapUsd, patch.dailyCapUsd)) reasons.push("raises the daily cap");
      if (patch.spendCap !== undefined && before.spendCap && (!patch.spendCap || patch.spendCap.amount > before.spendCap.amount)) reasons.push("raises the spend cap");
      if (patch.reach && patch.reach.some((reach) => !before.reach.some((old) => JSON.stringify(old) === JSON.stringify(reach)))) reasons.push("reaches more");
    } else if (action.action === "space" && action.spaceId) {
      const before = this.kontor.getSpace(action.spaceId);
      if (before && raisesCap(before.dailyCapUsd, action.patch.dailyCapUsd)) reasons.push("raises the space's daily cap");
    }
    return reasons;
  }

  private describe(action: ChiefAction): string {
    switch (action.action) {
      case "create":
        return `give ${this.nameOf(action.input.holderId)} a mandate at ${action.input.level}: ${action.input.purpose}`;
      case "change":
        return `change the mandate "${this.kontor.getMandate(action.mandateId)?.purpose ?? action.mandateId}" (${Object.keys(action.patch).join(", ")})`;
      case "status":
        return `${action.status === "active" ? "resume" : action.status === "paused" ? "pause" : "end"} the mandate "${this.kontor.getMandate(action.mandateId)?.purpose ?? action.mandateId}"`;
      case "space":
        return action.spaceId ? `change the space ${action.name}${action.patch.dailyCapUsd !== undefined ? ` to a daily cap of ${action.patch.dailyCapUsd === null ? "none" : money(action.patch.dailyCapUsd)}` : ""}` : `set up the space ${action.name}`;
    }
  }

  // Publishing ----------------------------------------------------------------------------------

  private publishMandate(mandate: Mandate) {
    this.office.bus.publish({ type: "mandate", mandate });
  }

  publishSpending() {
    this.office.bus.publish({ type: "spending", spending: this.kontor.spending() });
  }

  private activity(agentId: string | null, summary: string) {
    this.office.bus.publish({ type: "activity", entry: this.store.addActivity({ agentId, runId: null, kind: "access", summary }) });
  }

  private nameOf(agentId: string): string {
    return this.store.getAgentRecord(agentId)?.name ?? (agentId === CHIEF_OF_STAFF_ID ? "Vera" : "A staff member");
  }
}

function withIds(rules: Array<Omit<MandateRule, "id" | "upTo"> & { id?: string; upTo?: AuthorityLevel | null }>): MandateRule[] {
  return rules.map((rule) => ({ id: rule.id ?? crypto.randomUUID(), effect: rule.effect, text: rule.text, operations: rule.operations, upTo: rule.effect === "may" ? (rule.upTo ?? null) : null }));
}

function pickPatch(mandate: Mandate): MandatePatch {
  const { id: _id, createdAt: _created, updatedAt: _updated, spentTodayUsd: _spent, createdBy: _by, legacy: _legacy, ...patch } = mandate;
  return patch;
}

function sameOps(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((operation) => b.includes(operation));
}

function statusWord(status: MandateStatus): string {
  return status === "active" ? "resumed" : status;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function clockOf(at: Date, timeZone: string): string {
  const { hour, minute } = localParts(at, timeZone);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
