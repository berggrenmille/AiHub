import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { Office } from "../office.ts";
import { FakeRuntime } from "@aihub/runtimes/fake-runtime";
import { outsideCopy, projectTools } from "@aihub/runtimes/project-files";
import { Store } from "../store/store.ts";
import { CHIEF_OF_STAFF_ID } from "../staff/chief-of-staff.ts";
import { parseNumstat, slug } from "./projects.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });

/** A repository with one commit, on a branch called main. */
function repository(): string {
  const dir = tempDir("aihub-project-");
  git(dir, "init", "--quiet", "--initial-branch=main");
  git(dir, "config", "user.name", "Operator");
  git(dir, "config", "user.email", "operator@example.test");
  git(dir, "config", "core.autocrlf", "false");
  writeFileSync(join(dir, "README.md"), "# App\n");
  git(dir, "add", "README.md");
  git(dir, "commit", "--quiet", "-m", "Start");
  return dir;
}

function office() {
  const store = new Store(":memory:");
  const office = new Office({ store, runtime: new FakeRuntime(), vaultDir: tempDir("aihub-vault-"), workDir: tempDir("aihub-work-") });
  office.start();
  store.upsertAgent({ id: "rut", name: "Rut", title: "App Supervisor", description: "", workingStyle: "", role: "supervisor", managerId: CHIEF_OF_STAFF_ID, profile: "data", charter: "" });
  return { store, office };
}

/** A task Rut owns, as delegation records it. */
function task(store: Store, projectId: string, access: "read" | "edit" | "run" = "edit") {
  const assignment = store.createAssignment({
    kind: "task",
    requesterId: CHIEF_OF_STAFF_ID,
    ownerId: "rut",
    parentId: null,
    conversationId: null,
    responsibilityId: null,
    title: "Fix the README!",
    brief: "Add a line.",
    runBudget: 3,
  });
  return store.setProjectWork(assignment.id, { projectId, projectName: "App", access, branch: "", base: "", state: "starting", files: [], problem: null });
}

describe("Projects", () => {
  it("adds only the top folder of a git repository with a commit", async () => {
    const { office: o } = office();
    const plain = tempDir("aihub-plain-");
    await assert.rejects(o.projects.add({ name: "Plain", path: plain }), /isn't in git/);
    await assert.rejects(o.projects.add({ name: "Relative", path: "app" }), /full path/);
    const repo = repository();
    mkdirSync(join(repo, "src"));
    await assert.rejects(o.projects.add({ name: "Inner", path: join(repo, "src") }), /inside the project/);
    const project = await o.projects.add({ name: "App", path: repo });
    assert.equal(project.name, "App");
    await assert.rejects(o.projects.add({ name: "Again", path: repo }), /already the project App/);
    assert.deepEqual(o.snapshot().projects.map((candidate) => candidate.name), ["App"]);
  });

  it("lets only supervisors in, and takes access away", async () => {
    const { store, office: o } = office();
    const project = await o.projects.add({ name: "App", path: repository() });
    assert.throws(() => o.projects.grant(project.id, CHIEF_OF_STAFF_ID, "read"), /Only supervisors/);
    o.projects.grant(project.id, "rut", "edit");
    assert.equal(store.projectAccessOf("rut", project.id), "edit");
    assert.deepEqual(store.projectsOf("rut").map(({ project: p, access }) => [p.name, access]), [["App", "edit"]]);
    o.projects.grant(project.id, "rut", null);
    assert.equal(store.projectAccessOf("rut", project.id), null);
    assert.ok(store.recentActivity(10).some((entry) => entry.kind === "project" && entry.summary === "The operator let Rut read and change the files in App"));
  });

  it("works in a copy on a branch of its own, saves the changes for review, and merges them", async () => {
    const { store, office: o } = office();
    const repo = repository();
    const project = await o.projects.add({ name: "App", path: repo });
    o.projects.grant(project.id, "rut", "edit");
    const assignment = task(store, project.id);

    const started = store.setProjectWork(assignment.id, await o.projects.startWork(assignment, project.id));
    const workspace = o.projects.workspaceOf(started)!;
    assert.equal(workspace.access, "edit");
    assert.match(started.projectWork!.branch, /^aihub\/fix-the-readme-[0-9a-f]{4}$/);
    writeFileSync(join(workspace.cwd, "README.md"), "# App\nNow with a line.\n");
    writeFileSync(join(workspace.cwd, "NEW.md"), "New\n");
    // The operator's folder doesn't change while staff work.
    assert.equal(readFileSync(join(repo, "README.md"), "utf8"), "# App\n");

    const finished = await o.projects.finishWork(started);
    assert.equal(finished?.state, "review");
    assert.deepEqual(finished?.files, [
      { path: "NEW.md", added: 1, removed: 0 },
      { path: "README.md", added: 1, removed: 0 },
    ]);
    assert.ok(!existsSync(workspace.cwd), "the copy is removed once its changes are saved");
    store.setProjectWork(assignment.id, finished);
    const { diff, truncated } = await o.projects.diff(assignment.id);
    assert.equal(truncated, false);
    assert.match(diff, /\+Now with a line\./);

    // A folder with uncommitted changes isn't merged into.
    writeFileSync(join(repo, "README.md"), "# Mine\n");
    await assert.rejects(o.projects.merge(assignment.id), /changes that aren't committed/);
    git(repo, "checkout", "--", "README.md");

    const merged = await o.projects.merge(assignment.id);
    assert.equal(merged.state, "merged");
    assert.equal(readFileSync(join(repo, "README.md"), "utf8"), "# App\nNow with a line.\n");
    assert.equal(git(repo, "branch", "--list", "aihub/*").trim(), "");
    await assert.rejects(o.projects.merge(assignment.id), /aren't waiting for review/);
  });

  it("drops a copy that changed nothing, and discards changes on the operator's word", async () => {
    const { store, office: o } = office();
    const repo = repository();
    const project = await o.projects.add({ name: "App", path: repo });
    o.projects.grant(project.id, "rut", "edit");

    const quiet = task(store, project.id);
    const quietStarted = store.setProjectWork(quiet.id, await o.projects.startWork(quiet, project.id));
    assert.equal((await o.projects.finishWork(quietStarted))?.state, "no_changes");
    assert.equal(git(repo, "branch", "--list", "aihub/*").trim(), "");

    const busy = task(store, project.id);
    const busyStarted = store.setProjectWork(busy.id, await o.projects.startWork(busy, project.id));
    writeFileSync(join(o.projects.workspaceOf(busyStarted)!.cwd, "NEW.md"), "New\n");
    store.setProjectWork(busy.id, await o.projects.finishWork(busyStarted));
    assert.equal((await o.projects.discard(busy.id)).state, "discarded");
    assert.equal(git(repo, "branch", "--list", "aihub/*").trim(), "");
    assert.ok(!existsSync(join(repo, "NEW.md")));
  });

  it("stops a run in a project whose access was taken away", async () => {
    const { store, office: o } = office();
    const project = await o.projects.add({ name: "App", path: repository() });
    o.projects.grant(project.id, "rut", "read");
    const assignment = task(store, project.id, "read");
    const started = store.setProjectWork(assignment.id, await o.projects.startWork(assignment, project.id));
    assert.ok(o.projects.workspaceOf(started));
    o.projects.grant(project.id, "rut", null);
    assert.equal(o.projects.workspaceOf(started), null);
  });

  it("names branches and reads git's change counts", () => {
    assert.equal(slug("Fix the login page!"), "fix-the-login-page");
    assert.equal(slug("???"), "task");
    assert.deepEqual(parseNumstat("3\t1\tsrc/app.ts\0-\t-\tlogo.png\0" + "0\t0\t\0old.ts\0new.ts\0"), [
      { path: "src/app.ts", added: 3, removed: 1 },
      { path: "logo.png", added: null, removed: null },
      { path: "old.ts → new.ts", added: 0, removed: 0 },
    ]);
  });
});

describe("Project files on Claude", () => {
  it("gives the file tools the grant allows", () => {
    assert.deepEqual(projectTools("read"), ["Read", "Glob", "Grep"]);
    assert.deepEqual(projectTools("edit"), ["Read", "Glob", "Grep", "Edit", "Write"]);
    assert.deepEqual(projectTools("run"), ["Read", "Glob", "Grep", "Edit", "Write", "Bash"]);
  });

  it("holds every path to the copy", () => {
    const root = tempDir("aihub-copy-");
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src", "app.ts"), "");
    writeFileSync(join(root, ".git"), "gitdir: elsewhere");
    const outside = tempDir("aihub-outside-");

    assert.equal(outsideCopy(root, "Read", { file_path: join(root, "src", "app.ts") }), null);
    assert.equal(outsideCopy(root, "Read", { file_path: "src/app.ts" }), null);
    assert.equal(outsideCopy(root, "Write", { file_path: join(root, "src", "new", "file.ts") }), null);
    assert.equal(outsideCopy(root, "Glob", { pattern: "**/*.ts" }), null);
    assert.equal(outsideCopy(root, "Grep", { pattern: "TODO", path: "src", glob: "*.ts" }), null);

    assert.match(outsideCopy(root, "Read", { file_path: join(outside, "secret.txt") })!, /outside the project/);
    assert.match(outsideCopy(root, "Edit", { file_path: "../escape.ts" })!, /outside the project/);
    assert.match(outsideCopy(root, "Grep", { pattern: "x", path: outside })!, /outside the project/);
    assert.match(outsideCopy(root, "Glob", { pattern: "../**/*" })!, /reaches outside/);
    assert.match(outsideCopy(root, "Glob", { pattern: "C:/Users/**" })!, /reaches outside/);
    assert.match(outsideCopy(root, "Read", { file_path: ".git" })!, /Git's own files/);
    assert.match(outsideCopy(root, "Read", {})!, /names no file/);
  });

  it("follows links out of the copy and refuses them", (context) => {
    const root = tempDir("aihub-copy-");
    const outside = tempDir("aihub-outside-");
    writeFileSync(join(outside, "secret.txt"), "");
    try {
      symlinkSync(outside, join(root, "door"), "junction");
    } catch {
      return context.skip("this PC can't make links");
    }
    assert.match(outsideCopy(root, "Read", { file_path: "door/secret.txt" })!, /outside the project/);
    assert.match(outsideCopy(root, "Write", { file_path: "door/new.txt" })!, /outside the project/);
  });
});
