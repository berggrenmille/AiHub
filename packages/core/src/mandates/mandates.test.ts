import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import type { DaemonEvent, Mandate } from "@aihub/shared";
import { ConflictError } from "@aihub/shared/errors";
import { Office } from "../office.ts";
import { FAKE_MAIL_URL } from "@aihub/runtimes/fake-connectors";
import { FakeRuntime } from "@aihub/runtimes/fake-runtime";
import { unsafeKey } from "../services/catalog.ts";
import { CHIEF_OF_STAFF_ID } from "../staff/chief-of-staff.ts";
import { approveProposal } from "../staff/proposals.ts";
import { HOME_SPACE_ID } from "../store/kontor.ts";
import { Store } from "../store/store.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function waitFor(check: () => boolean, ms = 2_000) {
  const until = Date.now() + ms;
  while (!check()) {
    if (Date.now() > until) throw new Error("Timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function setUp(now = () => new Date("2026-12-11T09:00:00.000Z")) {
  const dir = mkdtempSync(join(tmpdir(), "aihub-mandates-"));
  dirs.push(dir);
  const store = new Store(":memory:", now);
  const runtime = new FakeRuntime();
  const office = new Office({ store, runtime, vaultDir: dir, now });
  office.start();
  const events: DaemonEvent[] = [];
  office.bus.subscribe(({ event }) => events.push(event));
  const chiefRun = store.createRun({ agentId: CHIEF_OF_STAFF_ID, kind: "chat", title: "Reply in chat" });
  const chief = { agentId: CHIEF_OF_STAFF_ID, runId: chiefRun.id, profile: "conversation" as const };
  return { store, runtime, office, events, chief, kontor: store.kontor, mail: runtime.connectors };
}

/** The fake mail service, connected, and Ines hired to search it and send from it. */
async function withInes(context: ReturnType<typeof setUp>) {
  const { office, chief } = context;
  const tool = (name: string, args: object) => office.gateway.call(chief, { name, arguments: args });
  assert.equal((await tool("aihub_propose_service", { kind: "remote_mcp", name: "Work mail", url: FAKE_MAIL_URL, reason: "Mail." })).ok, true);
  const service = office.services.find("Work mail")!;
  await office.services.approve(service.id);
  await office.services.signIn(service.id);
  await waitFor(() => office.store.getService(service.id)?.status === "connected");
  const proposed = await tool("aihub_propose_supervisor", {
    profile: { name: "Ines", title: "Mail", description: "Answers mail.", workingStyle: "" },
    responsibility: { title: "Inbox", scope: "New mail." },
    operations: [
      { service: "Work mail", operation: "search_messages", why: "To look up mail." },
      { service: "Work mail", operation: "send_message", why: "To reply." },
    ],
    model: { id: "fake-light", effort: "low", why: "Light work." },
    reason: "Mail.",
  });
  assert.equal(proposed.ok, true, proposed.text);
  await approveProposal(office, office.store.listProposals()[0]!.id, { unsafe: [unsafeKey.operations(service.id, "change")] });
  return { serviceId: service.id };
}

/** A mandate for Ines, and a run of hers under it. */
function underMandate(context: ReturnType<typeof setUp>, mandate: Partial<Mandate> = {}) {
  const created = context.office.mandates.create(
    { spaceId: HOME_SPACE_ID, holderId: "ines", purpose: "Keep the inbox answered.", instructions: "", level: "prepare", hours: null,
      reach: context.store.listServiceGrants("ines").map(g => ({ kind: "service", label: "Work mail", serviceId: g.serviceId, operations: [g.operation] })), ...mandate } as never,
    "operator",
  );
  const run = context.store.createRun({ agentId: "ines", kind: "assignment", title: "Inbox", mandateId: created.id });
  const caller = { agentId: "ines", runId: run.id, profile: "data" as const };
  const call = (name: string, args: object) => context.office.gateway.call(caller, { name, arguments: args });
  const send = (to = "anna@example.test") => call("aihub_use_service", { service: "Work mail", operation: "send_message", arguments: { to, subject: "Re: Q4", body: "Yes." } });
  return { mandate: created, run, caller, call, send };
}

describe("The gateway under a mandate", () => {
  it("runs what the mandate allows and asks about the rest, without running it", async () => {
    const context = setUp();
    const { kontor, mail, events } = context;
    const { serviceId } = await withInes(context);
    const { mandate, call, send } = underMandate(context);

    // A read inside the mandate runs, and a pure read isn't receipted.
    const search = await call("aihub_use_service", { service: "Work mail", operation: "search_messages", arguments: { query: "planning" } });
    assert.equal(search.ok, true, search.text);
    assert.equal(kontor.listReceipts({ mandateId: mandate.id }).length, 0);

    // Sending reaches other people: act, above the mandate's prepare. It doesn't run; an ask waits.
    const outside = await send();
    assert.equal(outside.ok, false);
    assert.match(outside.text, /needs act, and your mandate allows prepare, so it did not run\. AiHub asked the operator\./);
    assert.equal(mail.sent.length, 0);
    const [ask] = kontor.openAsks();
    assert.equal(ask?.kind, "outside_mandate");
    assert.equal(ask?.status, "waiting");
    assert.equal(ask?.operation, `service:${serviceId}:send_message`);
    assert.equal(ask?.levelNeeded, "act");
    assert.match(ask!.question, /Approve only this request/);
    assert.match(ask!.preview!, /anna@example.test/);
    assert.deepEqual(ask?.options.map((option) => option.effect), ["allow_once", "decline"]);
    assert.deepEqual(kontor.listReceipts({ mandateId: mandate.id }).map((receipt) => [receipt.outcome, receipt.summary]), [["asked", "Asked to call send_message on Work mail"]]);
    assert.ok(events.some((event) => event.type === "ask" && event.ask.id === ask!.id));
    assert.match((await send()).text, /already asked the operator about it/);
    assert.equal(kontor.openAsks().length, 1);

    // Allowed once: AiHub runs the held call as Ines asked, with a receipt at act.
    const answered = await context.office.mandates.answer(ask!.id, { optionId: "allow_once" });
    assert.equal(answered.status, "answered");
    assert.deepEqual(mail.sent.map((message) => message.to), ["anna@example.test"]);
    const [sent] = kontor.listReceipts({ mandateId: mandate.id });
    assert.deepEqual([sent!.outcome, sent!.level, sent!.reversal, sent!.summary, sent!.undo], ["done", "act", "final", "Called send_message on Work mail", null]);

    assert.equal((await send("erik@example.test")).ok, false);
    const [again] = kontor.openAsks();
    await assert.rejects(() => context.office.mandates.answer(again!.id, { optionId: "allow_always" }));
    context.office.mandates.update(mandate.id, { reach: [] }, "operator");
    await context.office.mandates.answer(again!.id, { optionId: "allow_once" });
    assert.equal(mail.sent.length, 1, "narrowing reach also revokes a pending call");
    assert.equal(kontor.listReceipts()[0]?.outcome, "refused");
    await assert.rejects(() => context.office.mandates.answer(again!.id, { optionId: "allow_once" }), ConflictError);
  });

  it("enforces the intersection of mandate scope and grants, and rejects payments", async () => {
    const context = setUp();
    await withInes(context);
    const { call, mandate } = underMandate(context, { reach: [] });
    assert.equal((await call("aihub_use_service", { service: "Work mail", operation: "search_messages", arguments: {} })).ok, false);
    assert.equal((await call("aihub_list_notes", {})).ok, false);
    assert.throws(() => context.office.mandates.update(mandate.id, { level: "spend" }, "operator"), /unavailable/);
    assert.match((await call("aihub_use_service", { service: "Work mail", operation: "payInvoice", arguments: {} })).text, /Payment/);
  });

  it("refuses what a never rule forbids, at any level", async () => {
    const context = setUp();
    const { serviceId } = await withInes(context);
    const { mandate, send } = underMandate(context, {
      level: "act",
      rules: [{ id: "no-send", effect: "never", text: "Never sends mail", operations: [`service:${serviceId}:send_*`], upTo: null }],
    });
    const refused = await send();
    assert.equal(refused.ok, false);
    assert.match(refused.text, /Your mandate forbids this: "Never sends mail"/);
    assert.equal(context.mail.sent.length, 0);
    assert.equal(context.kontor.openAsks().length, 0);
    assert.deepEqual(context.kontor.listReceipts({ mandateId: mandate.id }).map((receipt) => receipt.outcome), ["refused"]);
  });

  it("does nothing more under a paused mandate, and a declined ask runs nothing", async () => {
    const context = setUp();
    await withInes(context);
    const { mandate, send, call } = underMandate(context);
    assert.equal((await send()).ok, false);
    await context.office.mandates.answer(context.kontor.openAsks()[0]!.id, { optionId: "decline" });
    assert.equal(context.mail.sent.length, 0);

    context.office.mandates.setStatus(mandate.id, "paused", "operator");
    const paused = await call("aihub_write_note", { title: "Anna", body: "Prefers mornings." });
    assert.equal(paused.ok, false);
    assert.match(paused.text, /The mandate this run works under is paused/);
  });

  it("holds an ask outside the mandate's asking hours, and the scheduler's check lets it through when they start", async () => {
    let now = new Date("2026-12-11T19:00:00.000Z"); // Friday 20:00 in Stockholm.
    const context = setUp(() => now);
    await withInes(context);
    const { send } = underMandate(context, { hours: { timezone: "Europe/Stockholm", days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00" } });
    const held = await send();
    assert.match(held.text, /who sees it from 08:00 on, in their asking hours/);
    const [ask] = context.kontor.openAsks();
    assert.equal(ask?.status, "held");
    assert.equal(ask?.heldUntil, "2026-12-14T07:00:00.000Z");
    assert.deepEqual(context.office.mandates.releaseHeld(), []);
    now = new Date("2026-12-14T07:00:00.000Z");
    assert.deepEqual(context.office.mandates.releaseHeld().map((released) => released.status), ["waiting"]);
  });
});

describe("Receipts and undo", () => {
  it("receipts every call that isn't a pure read, and undoes a note write", async () => {
    const context = setUp();
    const { office, kontor, store } = context;
    store.upsertAgent({ id: "ines", name: "Ines", role: "supervisor", managerId: CHIEF_OF_STAFF_ID, profile: "data", charter: "" });
    const run = store.createRun({ agentId: "ines", kind: "chat", title: "Reply" });
    const call = (name: string, args: object) => office.gateway.call({ agentId: "ines", runId: run.id, profile: "data" }, { name, arguments: args });

    assert.equal((await call("aihub_write_note", { title: "Anna", body: "Runs Q4 planning.", mode: "replace" })).ok, true);
    assert.equal((await call("aihub_write_note", { title: "Anna", body: "Moved to Oslo.", mode: "replace" })).ok, true);
    assert.equal((await call("aihub_read_note", { title: "Anna" })).ok, true);
    const [second, first] = kontor.listReceipts();
    assert.equal(kontor.listReceipts().length, 2, "the read left no receipt");
    assert.deepEqual([second!.summary, second!.level, second!.reversal, second!.mandateId], ['Wrote the note "Anna"', "watch", "undo", null]);
    assert.deepEqual(second!.undo, { kind: "undo", label: 'Put "Anna" back as it was', doneAt: null, ok: null });
    assert.equal(first!.undo?.label, 'Remove the note "Anna"');

    const undone = await office.mandates.undoReceipt(second!.id);
    assert.equal(undone.outcome, "undone");
    assert.equal(undone.summary, 'The operator undid: wrote the note "Anna"');
    assert.match(office.notebook.read("Staff/ines/Anna.md")!.body, /Runs Q4 planning\./);
    assert.equal(kontor.getReceipt(second!.id)!.undo!.ok, true);
    await assert.rejects(() => office.mandates.undoReceipt(second!.id), /already undone/);

    await office.mandates.undoReceipt(first!.id);
    assert.equal(office.notebook.read("Staff/ines/Anna.md"), null);
    await assert.rejects(() => office.mandates.undoReceipt(undone.id), /no undo/);
  });
});

describe("Money caps", () => {
  /** A turn that streams usage on a priced model and stops when told to. */
  function streaming(runtime: FakeRuntime, steps: number[]) {
    runtime.respond = async (_input, options) => {
      let used = 0;
      for (const tokens of steps) {
        if (options.signal?.aborted) break;
        used = tokens;
        options.onEvent?.({ type: "usage", usage: { inputTokens: used, cachedInputTokens: 0, outputTokens: 0 }, model: "anthropic/claude-sonnet-5-5" });
        await new Promise((resolve) => setImmediate(resolve));
      }
      const usage = { inputTokens: used, cachedInputTokens: 0, outputTokens: 0 };
      if (options.signal?.aborted) return { status: "interrupted", text: "", error: "Stopped", usage, model: { model: "anthropic/claude-sonnet-5-5", effort: null } };
      return { status: "completed", text: "Done.", error: null, usage, model: { model: "anthropic/claude-sonnet-5-5", effort: null } };
    };
  }

  it("stops a run mid-stream at the mandate's cap, then refuses to start the next and asks to raise it", async () => {
    const context = setUp();
    const { office, kontor, runtime, store } = context;
    store.upsertAgent({ id: "ines", name: "Ines", role: "supervisor", managerId: CHIEF_OF_STAFF_ID, profile: "data", charter: "" });
    const mandate = office.mandates.create({ spaceId: HOME_SPACE_ID, holderId: "ines", purpose: "Sort mail", instructions: "", level: "prepare", dailyCapUsd: 0.05 }, "operator");
    // 10k, 20k, 30k input tokens on Sonnet 5.5 at $2 a million: $0.02, $0.04, $0.06.
    streaming(runtime, [10_000, 20_000, 30_000, 40_000]);

    const stopped = await office.mandates.startRun(mandate, "Test.");
    assert.equal(stopped.run.state, "failed");
    assert.equal(stopped.run.error, 'Stopped at today\'s cap of $0.05 for "Sort mail".');
    assert.ok(Math.abs(stopped.run.costUsd! - 0.06) < 1e-9);
    assert.ok(Math.abs(kontor.getMandate(mandate.id)!.spentTodayUsd - 0.06) < 1e-9);
    const [ask] = kontor.openAsks();
    assert.equal(ask?.kind, "cap_reached");
    assert.deepEqual(ask?.options.map((option) => option.label), ["Raise it to $1.05 a day", "Keep the cap"]);

    const turns = runtime.calls.filter((call) => call.startsWith("turn")).length;
    const refused = await office.mandates.startRun(mandate, "Test.");
    assert.equal(refused.run.state, "failed");
    assert.match(refused.run.error!, /cap of \$0\.05 for "Sort mail" is reached, so it didn't start/);
    assert.equal(runtime.calls.filter((call) => call.startsWith("turn")).length, turns, "no model turn ran");
    assert.equal(kontor.openAsks().length, 1, "one ask a day");

    await office.mandates.answer(ask!.id, { optionId: "raise_cap", text: "$0.50" });
    assert.equal(kontor.getMandate(mandate.id)!.dailyCapUsd, 0.5);
    streaming(runtime, [10_000]);
    assert.equal((await office.mandates.startRun(mandate, "Test.")).run.state, "done");
  });

  it("shares live estimates across parallel runs and releases the reservations", () => {
    const context = setUp();
    const { office, store } = context;
    store.upsertAgent({ id: "ines", name: "Ines", role: "supervisor", managerId: CHIEF_OF_STAFF_ID, profile: "data", charter: "" });
    office.mandates.updateSpace(HOME_SPACE_ID, { dailyCapUsd: 0.05 });
    const first = underMandate(context);
    const second = underMandate(context);
    const model = "anthropic/claude-sonnet-5-5";
    const a = office.mandates.guard(first.run, model)!;
    const b = office.mandates.guard(second.run, model)!;
    const usage = { inputTokens: 15000, cachedInputTokens: 0, outputTokens: 0 };
    a.usage(usage, model);
    assert.equal(a.signal.aborted, false);
    b.usage(usage, model);
    assert.equal(b.signal.aborted, true);
    a.release();
    b.release();
    assert.equal(office.mandates.capFor(null)?.leftUsd, 0.05);
    assert.throws(() => office.mandates.guard(first.run, "openai/unknown"), /Cannot estimate/);
  });

  it("counts runs on models without a price as nothing toward the cap", async () => {
    const context = setUp();
    const { office, store } = context;
    store.upsertAgent({ id: "ines", name: "Ines", role: "supervisor", managerId: CHIEF_OF_STAFF_ID, profile: "data", charter: "" });
    const mandate = office.mandates.create({ spaceId: HOME_SPACE_ID, holderId: "ines", purpose: "Sort mail", instructions: "", level: "prepare", dailyCapUsd: 0.01 }, "operator");
    for (let n = 0; n < 3; n++) assert.equal((await office.mandates.startRun(mandate, "Test.")).run.state, "done");
    assert.equal(store.kontor.getMandate(mandate.id)!.spentTodayUsd, 0);
  });

  it("holds background work without a mandate once the Home space's cap is spent", async () => {
    const context = setUp();
    const { office, store, kontor } = context;
    kontor.updateSpace(HOME_SPACE_ID, { dailyCapUsd: 0.01 });
    assert.equal(office.capReached(), false);
    kontor.addSpend(HOME_SPACE_ID, null, 0.02);
    assert.equal(office.capReached(), true);
    store.upsertAgent({ id: "ines", name: "Ines", role: "supervisor", managerId: CHIEF_OF_STAFF_ID, profile: "data", charter: "" });
    const outcome = await office.runTask({ agentId: "ines", kind: "report", title: "Check", instructions: "", input: "" });
    assert.match(outcome.run.error!, /cap of \$0\.01 for Home is reached/);
    assert.equal(kontor.openAsks()[0]?.kind, "cap_reached");
  });
});
