import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { InvalidRequestError } from "@aihub/shared/errors";
import { Office } from "../office.ts";
import { FakeRuntime } from "@aihub/runtimes/fake-runtime";
import { Store } from "../store/store.ts";
import { CHIEF_OF_STAFF_CONVERSATION_ID, CHIEF_OF_STAFF_ID } from "./chief-of-staff.ts";
import { approveTeam, declineTeam } from "./teams.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const member = (name: string, title: string) => ({
  profile: { name, title, description: `${title} work.`, workingStyle: "" },
  responsibility: { title, scope: `${title} in the operator's projects.` },
  source: null,
  model: { id: "fake-standard", effort: "high", why: "It takes judgment." },
  reason: `You asked for an ${title.toLowerCase()}.`,
});

/** A git repository with one commit, for a project. */
function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "aihub-team-app-"));
  dirs.push(dir);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  git("init", "--quiet", "--initial-branch=main");
  git("config", "user.name", "Operator");
  git("config", "user.email", "operator@example.test");
  writeFileSync(join(dir, "app.js"), "console.log('hi');\n");
  git("add", "app.js");
  git("commit", "--quiet", "-m", "Start");
  return dir;
}

function setUp() {
  const dir = mkdtempSync(join(tmpdir(), "aihub-teams-"));
  dirs.push(dir);
  const store = new Store(":memory:");
  const office = new Office({ store, runtime: new FakeRuntime(), vaultDir: dir, workDir: join(dir, "work") });
  office.start();
  const run = store.createRun({ agentId: CHIEF_OF_STAFF_ID, kind: "chat", title: "Reply in chat" });
  const caller = { agentId: CHIEF_OF_STAFF_ID, runId: run.id, profile: "conversation" as const };
  const propose = (input: object) => office.gateway.call(caller, { name: "aihub_propose_team", arguments: input });
  return { store, office, propose };
}

describe("Teams", () => {
  it("puts a whole team on one card, and approving it hires everyone, opens the projects, and sets workers", async () => {
    const { store, office, propose } = setUp();
    const app = repo();
    const proposed = await propose({
      members: [member("Erik", "Engineer"), member("Nora", "Reviewer")],
      projects: [
        { name: "My app", path: app, access: [{ member: "Erik", access: "run" }, { member: "Nora", access: "read" }] },
        { name: "Other app", access: [{ member: "Nora", access: "read" }] },
      ],
      workerModel: { id: "fake-light", effort: "medium", why: "Workers do bounded parts." },
      reason: "You asked for implementation and review.",
    });
    assert.equal(proposed.ok, true, proposed.text);
    assert.match(proposed.text, /one card for the whole team[\s\S]*pick the folder of Other app[\s\S]*One grant breaks/);
    const [team] = store.listTeams();
    assert.equal(team?.memberIds.length, 2);
    assert.deepEqual(team?.unsafe.map((grant) => grant.what), ["Erik runs commands in My app"]);
    const cards = store.recentMessages(10, CHIEF_OF_STAFF_CONVERSATION_ID);
    assert.deepEqual(cards.filter((message) => message.kind === "team").map((message) => message.refId), [team!.id]);
    assert.ok(!cards.some((message) => message.kind === "proposal"), "members have no cards of their own");

    // Every folder is checked before anyone is hired.
    await assert.rejects(approveTeam(office, team!.id, { members: {} }), (error: Error) => error instanceof InvalidRequestError && /Pick the folder of Other app/.test(error.message));
    assert.equal(store.getAgent("erik"), null);

    // The operator leaves Nora out, so the other project isn't opened, and doesn't tick running commands.
    const nora = team!.memberIds[1]!;
    const approved = await approveTeam(office, team!.id, { members: {}, leaveOut: [nora] });
    assert.equal(approved.status, "approved");
    assert.equal(store.getAgent("erik")?.role, "supervisor");
    assert.equal(store.getAgent("nora"), null);
    assert.equal(store.getProposal(nora)?.status, "declined");
    const [project] = office.projects.list();
    assert.equal(project?.name, "My app");
    assert.equal(store.projectAccessOf("erik", project!.id), "edit", "running commands needs its tick");
    assert.deepEqual(office.workerModel(), { model: "fake-light", effort: "medium" });
    assert.equal(
      store.recentMessages(1, CHIEF_OF_STAFF_CONVERSATION_ID)[0]?.body,
      "Erik joined. In My app, Erik may read and change the files. Running commands was left out for Erik in My app. Workers run on Fake Light, medium reasoning.",
    );
  });

  it("checks a folder the Chief of Staff was given before the card goes up", async () => {
    const { propose } = setUp();
    const outcome = await propose({ members: [member("Erik", "Engineer")], projects: [{ name: "App", path: "C:\\nowhere\\at\\all", access: [{ member: "Erik", access: "edit" }] }], reason: "Engineering." });
    assert.equal(outcome.ok, false);
    assert.match(outcome.text, /App: There is no folder at/);
  });

  it("sets the team up on the Chief of Staff's own when the operator lets her, unsafe grants only if they let her make those", async () => {
    const { store, office, propose } = setUp();
    const app = repo();
    office.setChiefPermissions({ lookIntoAccounts: false, setUpTeams: true, unsafeGrants: false });
    const outcome = await propose({
      members: [member("Erik", "Engineer")],
      projects: [{ name: "App", path: app, access: [{ member: "Erik", access: "run" }] }],
      reason: "Engineering.",
    });
    assert.equal(outcome.ok, true, outcome.text);
    assert.match(outcome.text, /so it's done/);
    const [team] = store.listTeams();
    assert.equal(team?.status, "approved");
    assert.equal(store.projectAccessOf("erik", office.projects.list()[0]!.id), "edit");

    office.setChiefPermissions({ lookIntoAccounts: false, setUpTeams: true, unsafeGrants: true });
    const other = repo();
    await propose({ members: [member("Nora", "Reviewer")], projects: [{ name: "Other", path: other, access: [{ member: "Nora", access: "run" }] }], reason: "Review." });
    const otherProject = office.projects.list().find((project) => project.name === "Other")!;
    assert.equal(store.projectAccessOf("nora", otherProject.id), "run");
  });

  it("leaves the card for the operator when something only they can give is missing", async () => {
    const { store, office, propose } = setUp();
    office.setChiefPermissions({ lookIntoAccounts: false, setUpTeams: true, unsafeGrants: true });
    const outcome = await propose({ members: [member("Erik", "Engineer")], projects: [{ name: "App", access: [{ member: "Erik", access: "edit" }] }], reason: "Engineering." });
    assert.match(outcome.text, /The card waits for the operator: the operator picks the folder of App/);
    assert.equal(store.listTeams()[0]?.status, "pending");
    const declined = declineTeam(office, store.listTeams()[0]!.id);
    assert.equal(declined.status, "declined");
    assert.equal(store.getProposal(declined.memberIds[0]!)?.status, "declined");
  });

  it("approves a single proposal on her own when she may", async () => {
    const { store, office } = setUp();
    office.setChiefPermissions({ lookIntoAccounts: false, setUpTeams: true, unsafeGrants: false });
    const run = store.createRun({ agentId: CHIEF_OF_STAFF_ID, kind: "chat", title: "Reply in chat" });
    const outcome = await office.gateway.call({ agentId: CHIEF_OF_STAFF_ID, runId: run.id, profile: "conversation" }, { name: "aihub_propose_supervisor", arguments: member("Erik", "Engineer") });
    assert.match(outcome.text, /Erik joined/);
    assert.equal(store.getAgent("erik")?.role, "supervisor");
  });
});
