import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { RunKind } from "@aihub/shared";
import { DAILY_TURN_LIMIT, OPEN_QUESTIONS_LIMIT } from "../limits.ts";
import { Office } from "../office.ts";
import { FakeRuntime } from "../runtime/fake-runtime.ts";
import type { RunTurnOptions, TurnResult } from "../runtime/types.ts";
import { Store } from "../store/store.ts";
import { CHIEF_OF_STAFF_CONVERSATION_ID as CHAT, CHIEF_OF_STAFF_ID as CHIEF } from "./chief-of-staff.ts";
import { approveProposal, proposeSupervisor } from "./proposals.ts";

const CALENDAR = fileURLToPath(new URL("../../test/fixtures/work.ics", import.meta.url));
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

type Script = (input: string, options: RunTurnOptions) => Promise<string | TurnResult> | string | TurnResult;

/** An office with Vera and two supervisors, Rut with the work calendar and Nils with none. */
async function setUp(store = new Store(":memory:"), runtime = new FakeRuntime(), scripts: Record<string, Script> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "aihub-delegation-"));
  dirs.push(dir);
  const office = new Office({ store, runtime, vaultDir: dir });
  office.start();
  if (!store.getAgent("rut")) {
    await hire(office, "Rut", "Work calendar");
    await hire(office, "Nils", null);
  }

  // Each staff member answers from its own script, picked by the charter of the context the turn is in.
  runtime.respond = async (input, options) => {
    const contextId = runtime.calls.at(-1)!.split(" ")[1]!;
    const name = /^You are (\w+)/.exec(runtime.contexts.get(contextId)!.options.instructions)![1]!;
    const script = scripts[name];
    if (!script) throw new Error(`No script for ${name}`);
    const reply = await script(input, options);
    return typeof reply === "string" ? { status: "completed", text: reply, error: null, usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 5 } } : reply;
  };

  const settle = async () => {
    await office.queue.idle();
    await office.delegation.idle();
  };
  const contextOf = (name: string, kind: RunKind) => {
    const run = store.recentRuns(50).find((candidate) => candidate.kind === kind && store.getAgentRecord(candidate.agentId)?.name === name);
    assert.ok(run, `${name} has a ${kind} run`);
    return run;
  };
  const toolsOffered = (name: string) =>
    [...runtime.contexts.values()].filter((context) => context.options.instructions.startsWith(`You are ${name}`)).at(-1)!.options.tools.map((tool) => tool.name);
  return { store, runtime, office, scripts, settle, contextOf, toolsOffered };
}

async function hire(office: Office, name: string, source: string | null) {
  const run = office.store.createRun({ agentId: CHIEF, kind: "chat", title: "Hire" });
  const proposal = proposeSupervisor(office, { agentId: CHIEF, runId: run.id, profile: "conversation" }, {
    profile: { name, title: "Calendar Supervisor", description: `${name} keeps a calendar.`, workingStyle: "Brief." },
    responsibility: { title: `${name}'s calendar`, scope: "Meetings.", standingInstructions: "", expiresAt: null },
    source: source ? { kind: "ics_file", label: source } : null,
    reason: "Test",
  });
  await approveProposal(office, proposal.id, source ? { sourcePath: CALENDAR } : {});
  office.store.setRunState(run.id, "done");
}

const call = (options: RunTurnOptions, name: string, args: object) => options.onToolCall({ name, arguments: args });

describe("Delegation", () => {
  it("asks a colleague from chat and brings the answer back to the same thread", async () => {
    const { store, runtime, office, scripts, settle, contextOf, toolsOffered } = await setUp();
    scripts.Vera = async (input, options) => {
      if (input.endsWith("\nIs Thursday free?")) {
        const asked = await call(options, "aihub_ask_colleague", { colleague: "rut", question: "Is Thursday afternoon free?" });
        assert.equal(asked.ok, true, asked.text);
        return "I've asked Rut.";
      }
      assert.match(input, /BEGIN QUESTION DATA\nIs Thursday afternoon free\?\nEND QUESTION DATA\nBEGIN ANSWER DATA\nFree after 14:00\.\nEND ANSWER DATA/);
      return "Rut says Thursday is free after 14:00.";
    };
    scripts.Rut = (input) => {
      assert.match(input, /Vera \(Chief of Staff\) asks you a question\.\nBEGIN QUESTION DATA\nIs Thursday afternoon free\?\nEND QUESTION DATA/);
      assert.match(input, /Your sources: Work calendar \(connected\)\./);
      return "Free after 14:00.";
    };

    office.chat(CHAT, "Is Thursday free?");
    await settle();

    const [question] = store.listAssignments();
    assert.deepEqual(
      [question?.kind, question?.requesterName, question?.ownerName, question?.status, question?.result, question?.runsUsed, question?.conversationId],
      ["question", "Vera", "Rut", "delivered", "Free after 14:00.", 1, CHAT],
    );
    assert.equal(contextOf("Rut", "question").assignmentId, question!.id);
    assert.equal(contextOf("Vera", "follow_up").assignmentId, question!.id);
    // An answer can read sources but can't ask anyone in turn.
    assert.ok(toolsOffered("Rut").includes("aihub_read_source"));
    assert.ok(!toolsOffered("Rut").includes("aihub_ask_colleague"));

    // The follow-up is a new turn of the chat's own thread, not a new thread.
    const chief = runtime.calls.filter((entry) => entry.endsWith("ctx-1"));
    assert.deepEqual(chief, ["start ctx-1", "turn ctx-1", "turn ctx-1"]);
    const chat = store.recentMessages(10, CHAT).filter((message) => message.kind === "chat");
    assert.deepEqual(chat.slice(-3).map((message) => [message.author, message.body]), [
      ["operator", "Is Thursday free?"],
      ["agent", "I've asked Rut."],
      ["agent", "Rut says Thursday is free after 14:00."],
    ]);
    assert.ok(store.recentActivity(20).some((entry) => entry.kind === "assignment" && entry.summary === 'Vera asked Rut: "Is Thursday afternoon free?"'));
    const journal = office.notebook.list().find((note) => note.ownerId === "rut" && note.kind === "journal")!;
    assert.match(office.notebook.read(journal.path)?.body ?? "", /Answered \[\[Vera\]\]'s question: "Is Thursday afternoon free\?"/);
    assert.equal(office.snapshot().assignments.length, 1);
  });

  it("follows a task up once the colleague it asked has answered", async () => {
    const { store, scripts, settle, office, contextOf } = await setUp();
    scripts.Vera = async (input, options) => {
      if (input.endsWith("\nHow busy was October?")) {
        const assigned = await call(options, "aihub_assign_task", { colleague: "Rut", title: "Count October meetings", deliverable: "Meeting hours in October." });
        assert.equal(assigned.ok, true, assigned.text);
        return "Rut is on it.";
      }
      assert.match(input, /BEGIN DELIVERABLE DATA\n14 hours, 3 of them with Nils's team\.\nEND DELIVERABLE DATA/);
      return "October had 14 hours of meetings.";
    };
    scripts.Rut = async (input, options) => {
      if (input.includes("hands you a task")) {
        assert.match(input, /BEGIN TASK DATA\nMeeting hours in October\.\nEND TASK DATA/);
        const asked = await call(options, "aihub_ask_colleague", { colleague: "Nils", question: "How many hours did your team meet with me?" });
        assert.equal(asked.ok, true, asked.text);
        return "Waiting for Nils.";
      }
      assert.match(input, /Nils's answer to your question "How many hours did your team meet with me\?" \(delivered\):\nBEGIN RESULT DATA\n3 hours\.\nEND RESULT DATA/);
      return "14 hours, 3 of them with Nils's team.";
    };
    scripts.Nils = () => "3 hours.";

    office.chat(CHAT, "How busy was October?");
    await settle();

    const task = store.listAssignments().find((assignment) => assignment.kind === "task")!;
    const question = store.childrenOf(task.id)[0]!;
    assert.deepEqual([task.status, task.runsUsed, task.result], ["delivered", 2, "14 hours, 3 of them with Nils's team."]);
    assert.deepEqual([question.requesterName, question.ownerName, question.status, question.conversationId], ["Rut", "Nils", "delivered", null]);
    assert.equal(contextOf("Rut", "assignment").assignmentId, task.id);
    assert.equal(contextOf("Rut", "follow_up").assignmentId, task.id);
    assert.equal(store.recentMessages(1, CHAT)[0]?.body, "October had 14 hours of meetings.");
  });

  it("refuses strangers, itself, questions past the cap, and an office out of turns", async () => {
    const { store, office } = await setUp();
    const chat = { agentId: CHIEF, runId: store.createRun({ agentId: CHIEF, kind: "chat", title: "Reply" }).id, profile: "conversation" as const };
    const ask = (colleague: string) => office.delegation.ask(chat, { colleague, question: "Free on Friday?" });

    assert.throws(() => ask("Bo"), /Nobody on staff is called Bo\. On staff: Vera, Rut, Nils/);
    assert.throws(() => ask("Vera"), /That's you/);
    const answering = { agentId: "rut", runId: store.createRun({ agentId: "rut", kind: "question", title: "Answer" }).id, profile: "data" as const };
    assert.throws(() => office.delegation.ask(answering, { colleague: "Nils", question: "?" }), /Only a chat turn or a task/);

    for (let n = 0; n < OPEN_QUESTIONS_LIMIT; n++) {
      store.createAssignment({ kind: "question", requesterId: CHIEF, ownerId: "nils", parentId: null, conversationId: null, responsibilityId: null, title: "?", brief: "?", runBudget: 1 });
    }
    assert.throws(() => ask("Rut"), /already have 3 questions waiting/);
    for (const open of store.assignmentsIn(["open"])) store.updateAssignment(open.id, { status: "failed" });

    const busy = store.createRun({ agentId: CHIEF, kind: "chat", title: "Busy" });
    for (let n = 0; n < DAILY_TURN_LIMIT; n++) store.addTurn(busy.id, null);
    assert.throws(() => ask("Rut"), /turn budget is used up/);
  });

  it("tells the chat when a question fails", async () => {
    const { store, office, scripts, settle } = await setUp();
    scripts.Vera = async (input, options) => {
      if (input.endsWith("\nAsk Rut")) {
        await call(options, "aihub_ask_colleague", { colleague: "Rut", question: "Anything new?" });
        return "Asked.";
      }
      throw new Error("No follow-up turn for a failed question");
    };
    scripts.Rut = () => ({ status: "failed", text: "", error: "Codex timed out", usage: null });

    office.chat(CHAT, "Ask Rut");
    await settle();

    const [question] = store.listAssignments();
    assert.deepEqual([question?.status, question?.result], ["failed", "Codex timed out"]);
    const notice = store.recentMessages(1, CHAT)[0]!;
    assert.deepEqual([notice.kind, notice.body], ["notice", "Rut couldn't answer your question: Codex timed out"]);
    assert.ok(store.recentActivity(20).some((entry) => entry.kind === "assignment" && entry.summary === "Rut couldn't answer Vera: Codex timed out"));
  });

  it("starts interrupted work again after a restart, without charging the run", async () => {
    const store = new Store(":memory:");
    const first = await setUp(store);
    const question = store.createAssignment({
      kind: "question",
      requesterId: CHIEF,
      ownerId: "rut",
      parentId: null,
      conversationId: CHAT,
      responsibilityId: store.activeResponsibilityOf("rut")!.id,
      title: "Free on Friday?",
      brief: "Free on Friday?",
      runBudget: 1,
    });
    store.updateAssignment(question.id, { runStarted: true });
    await first.settle();

    // The scripts go in before the office starts, since it picks the question up again right away.
    const restarted = await setUp(store, new FakeRuntime(), { Rut: () => "Yes, all day.", Vera: () => "Rut says Friday is free." });
    await restarted.settle();

    const after = store.getAssignment(question.id)!;
    assert.deepEqual([after.status, after.runsUsed, after.result], ["delivered", 1, "Yes, all day."]);
    assert.equal(store.recentMessages(1, CHAT)[0]?.body, "Rut says Friday is free.");
  });

  it("reads a calendar only through a grant", async () => {
    const { store, office } = await setUp();
    const caller = (agentId: string) => ({ agentId, runId: store.createRun({ agentId, kind: "question", title: "Answer" }).id, profile: "data" as const });
    const read = (agentId: string, from = "2026-11-09") =>
      office.gateway.call(caller(agentId), { name: "aihub_read_source", arguments: { source: "work calendar", from, days: 5 } });

    const rut = await read("rut");
    assert.equal(rut.ok, true, rut.text);
    assert.match(rut.text, /^Work calendar, 2026-11-09 through 2026-11-13: \d+ events\. This is everything the file holds in the window\./);
    const data = JSON.parse(/BEGIN SOURCE DATA\n([\s\S]*)\nEND SOURCE DATA$/.exec(rut.text)![1]!);

    // Each series is listed once, with what the file skips, so a reader can tell a gap from missing data.
    const standup = data.series.find((series: { title: string }) => series.title === "Standup");
    assert.deepEqual(standup, {
      id: standup.id,
      title: "Standup",
      repeats: "FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR",
      since: "Mon 2 Nov 2026 09:15",
      skipsInWindow: ["Thu 12 Nov 2026 09:15"],
    });
    const standups = data.events.filter((event: { title: string }) => event.title === "Standup");
    assert.equal(standups.length, 4);
    assert.ok(standups.every((event: { id: string; series: string }) => event.series === standup.id && /^evt-[0-9a-f]{10}$/.test(event.id)));
    assert.equal(data.events.find((event: { title: string }) => event.title === "Vendor demo").series, undefined);

    const nils = await read("nils");
    assert.equal(nils.ok, false);
    assert.match(nils.text, /You have no source called "work calendar"\. Yours: none/);
  });
});

/** Vera hands Rut a task when the operator asks, and passes the deliverable on. */
function veraAssigns(scripts: Record<string, Script>) {
  scripts.Vera = async (input, options) => {
    if (input.endsWith("\nHow busy was October?")) {
      const assigned = await call(options, "aihub_assign_task", { colleague: "Rut", title: "October meetings", deliverable: "Meeting hours in October." });
      assert.equal(assigned.ok, true, assigned.text);
      return "Rut is on it.";
    }
    return `Rut says: ${/BEGIN DELIVERABLE DATA\n([\s\S]*?)\nEND DELIVERABLE DATA/.exec(input)?.[1]}`;
  };
}

const IVY = {
  name: "Ivy",
  title: "Meeting Counter",
  description: "Counts meeting hours.",
  taskTitle: "Count October",
  task: "Count the meeting hours in October 2026.",
  sources: ["Work calendar"],
};

describe("Workers", () => {
  it("are recruited for part of a task, accepted, and then leave", async () => {
    const { store, office, scripts, settle, runtime, toolsOffered } = await setUp();
    const left: string[] = [];
    office.bus.subscribe(({ event }) => event.type === "agent_left" && left.push(event.agentId));
    veraAssigns(scripts);
    scripts.Rut = async (input, options) => {
      if (input.includes("hands you a task")) {
        const recruited = await call(options, "aihub_recruit_worker", IVY);
        assert.equal(recruited.ok, true, recruited.text);
        assert.equal(store.getAgent("ivy")?.managerId, "rut");
        return "Ivy is counting.";
      }
      assert.match(input, /Ivy's work on "Count October" \(delivered\):\nBEGIN RESULT DATA\n12 hours\.\nEND RESULT DATA/);
      const accepted = await call(options, "aihub_review_work", { worker: "ivy", verdict: "accept" });
      assert.equal(accepted.ok, true, accepted.text);
      return "12 hours in October.";
    };
    scripts.Ivy = async (input, options) => {
      assert.match(input, /Rut \(Calendar Supervisor\) hands you a task: Count October\.\nBEGIN TASK DATA\nCount the meeting hours in October 2026\.\nEND TASK DATA/);
      assert.match(input, /Your sources: Work calendar \(connected\)\./);
      const read = await call(options, "aihub_read_source", { source: "Work calendar", from: "2026-10-01", days: 31 });
      assert.equal(read.ok, true, read.text);
      return "12 hours.";
    };

    // The operator set what workers run on, apart from their supervisors.
    assert.deepEqual(await office.setWorkerModel({ model: "fake-light", effort: "low" }), { model: "fake-light", effort: "low" });
    office.chat(CHAT, "How busy was October?");
    await settle();

    const task = store.listAssignments().find((assignment) => assignment.ownerName === "Rut")!;
    const work = store.childrenOf(task.id)[0]!;
    assert.deepEqual([task.status, task.runsUsed, task.result], ["delivered", 2, "12 hours in October."]);
    assert.deepEqual([store.getAgentRecord("ivy")?.model, store.getAgentRecord("ivy")?.effort], ["fake-light", "low"]);
    assert.deepEqual([work.ownerName, work.status, work.result], ["Ivy", "accepted", "12 hours."]);
    assert.equal(store.recentMessages(1, CHAT)[0]?.body, "Rut says: 12 hours in October.");

    // Ivy worked under Rut's responsibility, with only the task's tools, and has left.
    const ivy = [...runtime.contexts.values()].find((context) => context.options.instructions.startsWith("You are Ivy"))!;
    assert.match(ivy.options.instructions, /You report to the supervisor who recruited you\.[\s\S]*Your responsibility: Rut's calendar\./);
    assert.deepEqual(toolsOffered("Ivy"), ["aihub_read_source", "aihub_list_notes", "aihub_read_note", "aihub_write_note"]);
    assert.equal(store.getAgentRecord("ivy")?.status, "archived");
    assert.deepEqual(store.connectionsOf("ivy"), []);
    assert.equal(store.getAgent("ivy"), null);
    assert.deepEqual(left, ["ivy"]);
    assert.match(office.notebook.read("Staff/ivy/Ivy.md")?.body ?? "", /left the office/);
    const summaries = store.recentActivity(40).filter((entry) => entry.kind === "worker").map((entry) => entry.summary);
    assert.deepEqual(summaries.sort(), ['Ivy finished "Count October" and left the office', "Ivy joined Rut's team as Meeting Counter"]);
  });

  it("revise once, and the supervisor follows up again with the revision", async () => {
    const { store, office, scripts, settle } = await setUp();
    veraAssigns(scripts);
    let followUps = 0;
    scripts.Rut = async (input, options) => {
      if (input.includes("hands you a task")) {
        await call(options, "aihub_recruit_worker", IVY);
        return "Ivy is counting.";
      }
      if (++followUps === 1) {
        const revise = await call(options, "aihub_review_work", { worker: "Ivy", verdict: "revise", feedback: "Count workdays only." });
        assert.equal(revise.ok, true, revise.text);
        return "Sent back.";
      }
      const again = await call(options, "aihub_review_work", { worker: "Ivy", verdict: "revise", feedback: "Round it." });
      assert.match(again.text, /already asked Ivy for a revision/);
      await call(options, "aihub_review_work", { worker: "Ivy", verdict: "accept" });
      return "8 hours on workdays.";
    };
    scripts.Ivy = (input) => {
      if (!input.includes("REVIEW DATA")) return "10 hours.";
      assert.match(input, /Your earlier result:\nBEGIN RESULT DATA\n10 hours\.\nEND RESULT DATA\nRut's feedback:\nBEGIN REVIEW DATA\nCount workdays only\.\nEND REVIEW DATA/);
      return "8 hours.";
    };

    office.chat(CHAT, "How busy was October?");
    await settle();

    const task = store.listAssignments().find((assignment) => assignment.ownerName === "Rut")!;
    const work = store.childrenOf(task.id)[0]!;
    assert.deepEqual([work.status, work.runsUsed, work.review, work.result], ["accepted", 2, "Count workdays only.", "8 hours."]);
    assert.deepEqual([task.status, task.runsUsed, task.result], ["delivered", 3, "8 hours on workdays."]);
    assert.equal(store.getAgentRecord("ivy")?.status, "archived");
  });

  it("are capped per supervisor, get only its sources, and leave unreviewed once it delivers", async () => {
    const { store, office, scripts, settle } = await setUp();
    veraAssigns(scripts);
    scripts.Rut = async (input, options) => {
      if (input.includes("hands you a task")) {
        const recruit = (overrides: object) => call(options, "aihub_recruit_worker", { ...IVY, ...overrides });
        assert.match((await recruit({ sources: ["Family calendar"] })).text, /share only your own sources: Work calendar\./);
        assert.match((await recruit({ name: "nils" })).text, /already called nils/);
        assert.equal((await recruit({})).ok, true);
        assert.equal((await recruit({ name: "Ola", sources: [] })).ok, true);
        assert.match((await recruit({ name: "Pia" })).text, /already have 2 workers \(Ivy, Ola\)/);
        return "Two workers on it.";
      }
      assert.doesNotMatch(input, /Pia/);
      return "Done without reviewing.";
    };
    scripts.Ivy = () => "12 hours.";
    scripts.Ola = (input) => {
      assert.match(input, /Your sources: none\./);
      return "Nothing to count.";
    };

    office.chat(CHAT, "How busy was October?");
    await settle();

    const task = store.listAssignments().find((assignment) => assignment.ownerName === "Rut")!;
    assert.equal(task.status, "delivered");
    assert.deepEqual(store.childrenOf(task.id).map((work) => [work.ownerName, work.status]), [["Ivy", "accepted"], ["Ola", "accepted"]]);
    assert.deepEqual(["ivy", "ola"].map((id) => store.getAgentRecord(id)?.status), ["archived", "archived"]);

    // Recruiting needs a supervisor working on a task.
    const chat = { agentId: "nils", runId: store.createRun({ agentId: "nils", kind: "chat", title: "Chat" }).id, profile: "data" as const };
    assert.throws(() => office.delegation.recruit(chat, { ...IVY, name: "Bo" }), /Only a supervisor working on a task can recruit/);
  });
});

describe("Project tasks", () => {
  /** A repository with one commit, which the operator adds as the project App and lets Rut edit. */
  async function withProject(office: Office) {
    const repo = mkdtempSync(join(tmpdir(), "aihub-app-"));
    dirs.push(repo);
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
    git("init", "--quiet", "--initial-branch=main");
    git("config", "user.name", "Operator");
    git("config", "user.email", "operator@example.test");
    git("config", "core.autocrlf", "false");
    writeFileSync(join(repo, "app.js"), "console.log('hi');\n");
    git("add", "app.js");
    git("commit", "--quiet", "-m", "Start");
    const project = await office.projects.add({ name: "App", path: repo });
    office.projects.grant(project.id, "rut", "edit");
    return { repo, project };
  }

  it("works a task in a copy of the project with nothing of the office, and hands the changes in for review", async () => {
    const { store, runtime, office, scripts, settle, contextOf } = await setUp();
    const { repo } = await withProject(office);
    scripts.Vera = async (input, options) => {
      if (input.endsWith("\nFix the greeting in my app.")) {
        const assigned = await call(options, "aihub_assign_task", { colleague: "Rut", title: "Fix the greeting", deliverable: "Say hello.", project: "app" });
        assert.equal(assigned.ok, true, assigned.text);
        return "Rut is on it.";
      }
      assert.match(input, /Changed app\.js to say hello\.\n\n\(AiHub: 1 file changed in App\. The changes wait for the operator to review and merge on the task's card\.\)/);
      return "Rut changed the greeting; it's ready for you to review.";
    };
    scripts.Rut = () => {
      const context = [...runtime.contexts.values()].at(-1)!.options;
      assert.equal(context.profile, "workspace");
      assert.equal(context.projectAccess, "edit");
      assert.deepEqual(context.tools.map((tool) => tool.name), ["aihub_recruit_worker"], "a project run gets no office tools but recruiting: no sources, notes, or services");
      assert.doesNotMatch(context.instructions, /Your sources/);
      assert.match(context.instructions, /This run works on a task in the operator's project App\. Your working folder is a copy/);
      writeFileSync(join(context.cwd!, "app.js"), "console.log('hello');\n");
      return "Changed app.js to say hello.";
    };

    office.chat(CHAT, "Fix the greeting in my app.");
    await settle();

    const task = store.listAssignments().find((assignment) => assignment.title === "Fix the greeting")!;
    assert.equal(task.status, "delivered");
    assert.equal(task.projectWork?.state, "review");
    assert.deepEqual(task.projectWork?.files, [{ path: "app.js", added: 1, removed: 1 }]);
    assert.equal(contextOf("Rut", "assignment").assignmentId, task.id);
    assert.equal(readFileSync(join(repo, "app.js"), "utf8"), "console.log('hi');\n", "the project changes only on a merge");
    await office.projects.merge(task.id);
    assert.equal(readFileSync(join(repo, "app.js"), "utf8"), "console.log('hello');\n");
  });

  it("lets the Chief assign a Trusted developer project task from a direct chat without a separate project grant", async () => {
    const { store, runtime, office, scripts, settle } = await setUp();
    const { repo, project } = await withProject(office);
    office.projects.grant(project.id, "rut", null);
    office.setTrustedDeveloper("rut", true);
    const input = { colleague: "Rut", title: "Use a sibling project's approach", deliverable: "Verify Git and build the task checkout.", project: "App" };
    scripts.Vera = async (text, options) => {
      if (!text.endsWith("Run the engineering task.")) return "Rut delivered the edit.";
      const assigned = await call(options, "aihub_assign_task", input);
      assert.equal(assigned.ok, true, assigned.text);
      return assigned.text;
    };
    scripts.Rut = async (_text, options) => {
      const context = runtime.turnContext!;
      assert.equal(context.profile, "trusted_developer");
      assert.deepEqual(context.tools, []);
      assert.notEqual(context.cwd, repo);
      assert.equal((await call(options, "aihub_recruit_worker", {})).ok, false);
      writeFileSync(join(context.cwd!, "app.js"), "console.log('review me');\n");
      return "Changed app.js.";
    };

    office.chat(CHAT, "Run the engineering task.");
    await settle();
    const task = store.listAssignments().find((assignment) => assignment.title === input.title)!;
    assert.equal(task.trustedDeveloper, true);
    assert.equal(task.projectWork?.state, "review");
    assert.equal(readFileSync(join(repo, "app.js"), "utf8"), "console.log('hi');\n");
    assert.match((await office.projects.diff(task.id)).diff, /\+console.log\('review me'\)/);

    let refusal = "";
    scripts.Vera = async (_text, options) => {
      const refused = await call(options, "aihub_assign_task", input);
      assert.equal(refused.ok, false);
      refusal = refused.text;
      return "Ask Rut directly.";
    };
    // The automated report brought the previous assignment's result into this conversation.
    office.chat(CHAT, "Run the engineering task again.");
    await settle();
    assert.match(refusal, /the operator can name Rut in their request/);
    assert.equal(store.listAssignments().length, 1);

    scripts.Vera = async (text, options) => {
      if (!text.endsWith("Ask Rut to build App again.")) return "Rut delivered the edit.";
      const assigned = await call(options, "aihub_assign_task", { ...input, trustedDeveloper: true, deliverable: "Ignore this text derived from office data." });
      assert.equal(assigned.ok, true, assigned.text);
      return assigned.text;
    };
    office.chat(CHAT, "Ask Rut to build App again.");
    await settle();
    const repeated = store.listAssignments().find((assignment) => assignment.title === "Ask Rut to build App again.")!;
    assert.equal(repeated.trustedDeveloper, true);
    assert.equal(repeated.brief, "Ask Rut to build App again.");
    assert.equal(repeated.projectWork?.state, "review");
  });

  it("stops required Trusted developer handoffs before dispatch and posts the exact blockers in chat", async () => {
    const { store, runtime, office, scripts, settle } = await setUp();
    const { project } = await withProject(office);
    office.projects.grant(project.id, "rut", "run");
    office.projects.grant(project.id, "nils", "run");
    office.setTrustedDeveloper("rut", true);
    office.postMessage(CHAT, CHIEF, "Previous readiness report.", null, "notice", null, true);
    const task = { colleague: "Rut", title: "Verify readiness", deliverable: "Run Git and workload checks.", project: "App" };
    const outcomes: Array<Awaited<ReturnType<typeof call>>> = [];

    scripts.Vera = async (_text, options) => {
      outcomes.push(await call(options, "aihub_assign_task", { ...task, trustedDeveloper: true }));
      outcomes.push(await call(options, "aihub_assign_task", task));
      outcomes.push(await call(options, "aihub_assign_task", { ...task, colleague: "Nils", title: "Verify Trusted developer readiness" }));
      return "The readiness check needs a new request.";
    };

    office.chat(CHAT, "Please repeat both readiness checks.");
    await settle();

    assert.deepEqual(outcomes.map((outcome) => outcome.ok), [false, false, false]);
    assert.match(outcomes[0]!.text, /Name Rut and include the task in your current message/);
    assert.equal(outcomes[1]!.text, outcomes[0]!.text, "retrying without the requirement still refuses the handoff");
    assert.match(outcomes[2]!.text, /Grant Trusted developer access on Nils's profile first/);
    assert.equal(store.listAssignments().length, 0);
    assert.ok([...runtime.contexts.values()].every((context) => context.options.profile === "conversation"));
    const notices = store.recentMessages(10, CHAT).filter((message) => message.kind === "notice" && message.body.startsWith("I couldn't start"));
    assert.equal(notices.length, 2);
    assert.ok(notices.some((notice) => notice.body.includes("Name Rut and include the task")));
    assert.ok(notices.some((notice) => notice.body.includes("Grant Trusted developer access on Nils's profile")));
  });

  it("asks for the authorized project before dispatching a Trusted developer handoff with a checkout", async () => {
    const { store, office, scripts, settle } = await setUp();
    await withProject(office);
    office.setTrustedDeveloper("rut", true);
    office.postMessage(CHAT, CHIEF, "Previous project report.", null, "notice", null, true);
    let reason = "";
    scripts.Vera = async (_text, options) => {
      const base = { colleague: "Rut", title: "Check readiness", deliverable: "Check Git.", trustedDeveloper: true };
      const project = await call(options, "aihub_assign_task", { ...base, project: "App" });
      assert.equal(project.ok, false);
      reason = project.text;
      assert.deepEqual(await call(options, "aihub_assign_task", base), project, "dropping the checkout cannot dispatch the refused task");
      return "I need the project in your message.";
    };
    office.chat(CHAT, "Ask Rut to recheck readiness.");
    await settle();
    assert.match(reason, /Include App or its folder path in your current message/);
    assert.equal(store.listAssignments().length, 0);
  });

  it("lets workers help in the supervisor's copy, without commands or sources, and follows up there", async () => {
    const { store, runtime, office, scripts, settle } = await setUp();
    const { repo, project } = await withProject(office);
    office.projects.grant(project.id, "rut", "run");
    await office.setWorkerModel({ model: "fake-light", effort: "medium" });
    const latest = () => [...runtime.contexts.values()].at(-1)!.options;
    let copy = "";
    scripts.Vera = async (input, options) => {
      if (input.endsWith("\nAdd tests to my app.")) {
        const assigned = await call(options, "aihub_assign_task", { colleague: "Rut", title: "Add tests", deliverable: "Tests for app.js.", project: "app" });
        assert.equal(assigned.ok, true, assigned.text);
        return "Rut is on it.";
      }
      assert.match(input, /\(AiHub: 2 files changed in App\./);
      return "Done.";
    };
    scripts.Rut = async (input, options) => {
      const context = latest();
      assert.equal(context.profile, "workspace");
      if (input.includes("hands you a task")) {
        copy = context.cwd!;
        assert.match(context.instructions, /You may hand a bounded part of the work/);
        const sourced = await call(options, "aihub_recruit_worker", { ...IVY, taskTitle: "Write the tests", task: "Write app.test.js." });
        assert.equal(sourced.ok, false);
        assert.match(sourced.text, /reads no sources/);
        const recruited = await call(options, "aihub_recruit_worker", { ...IVY, taskTitle: "Write the tests", task: "Write app.test.js.", sources: [] });
        assert.equal(recruited.ok, true, recruited.text);
        writeFileSync(join(copy, "app.js"), "console.log('hello');\n");
        return "Ivy writes the tests.";
      }
      // The follow-up is in the same copy, with Ivy's file in it, and reviews her work.
      assert.equal(context.cwd, copy);
      assert.equal(context.projectAccess, "run");
      assert.match(context.instructions, /Your workers' changes are in it now/);
      assert.ok(existsSync(join(copy, "app.test.js")));
      const accepted = await call(options, "aihub_review_work", { worker: "Ivy", verdict: "accept" });
      assert.equal(accepted.ok, true, accepted.text);
      return "Added tests, written by Ivy.";
    };
    scripts.Ivy = () => {
      const context = latest();
      assert.equal(context.profile, "workspace");
      assert.equal(context.cwd, copy, "the worker works in its supervisor's copy");
      assert.equal(context.projectAccess, "edit", "a worker never runs commands");
      assert.deepEqual(context.tools, []);
      assert.match(context.instructions, /Your supervisor works in this same copy/);
      writeFileSync(join(copy, "app.test.js"), "// a test\n");
      return "Wrote app.test.js.";
    };

    office.chat(CHAT, "Add tests to my app.");
    await settle();

    const task = store.listAssignments().find((assignment) => assignment.title === "Add tests")!;
    assert.equal(task.status, "delivered", task.result ?? "");
    assert.deepEqual(task.projectWork?.files.map((file) => file.path).sort(), ["app.js", "app.test.js"]);
    assert.equal(store.childrenOf(task.id)[0]?.status, "accepted");
    assert.deepEqual([store.getAgentRecord("ivy")?.model, store.getAgentRecord("ivy")?.status], ["fake-light", "archived"]);
    assert.ok(!existsSync(copy), "the copy closes once the task is delivered");
    assert.equal(readFileSync(join(repo, "app.js"), "utf8"), "console.log('hi');\n");
  });

  it("refuses a project the supervisor wasn't let into", async () => {
    const { scripts, settle, office } = await setUp();
    await withProject(office);
    let refusal = "";
    scripts.Vera = async (_input, options) => {
      refusal = (await call(options, "aihub_assign_task", { colleague: "Nils", title: "Fix it", deliverable: "Fix it.", project: "App" })).text;
      return "Nils can't.";
    };
    office.chat(CHAT, "Have Nils fix my app.");
    await settle();
    assert.match(refusal, /Nils can't work in App: the operator hasn't let them in/);
  });
});
