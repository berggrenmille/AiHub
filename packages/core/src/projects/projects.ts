import { execFile } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Assignment, Project, ProjectAccess, ProjectDiffResponse, ProjectFileChange, ProjectWork } from "@aihub/shared";
import { InvalidRequestError, NotFoundError } from "@aihub/shared/errors";
import type { Office } from "../office.ts";

// Project folders (DESIGN.md › Projects). The operator registers a folder in git and gives staff
// access to it: to read, to edit, or also to run commands, which is unsafe. A task in a project
// works in a copy of its own, a git worktree on a branch of its own, so the operator's folder never
// changes until they merge. The project's own git hooks never run for AiHub.

const NAME_LIMIT = 60;
/** The most a diff shows on a card. */
const DIFF_LIMIT = 400_000;
const GIT_TIMEOUT_MS = 60_000;

export const ACCESS_WORDS: Record<ProjectAccess, string> = {
  read: "read the files",
  edit: "read and change the files",
  run: "read and change the files and run commands",
};

export class GitError extends Error {}

export class Projects {
  private readonly noHooks: string;

  constructor(
    private readonly office: Office,
    /** Where task copies live, outside every project. */
    private readonly workDir: string,
  ) {
    this.noHooks = join(workDir, ".no-hooks");
  }

  list(): Project[] {
    return this.office.store.listProjects();
  }

  /** Registers a folder. It must be the top of a git repository, so every task can get a copy. */
  async add(input: { name: string; path: string }, by: string = "The operator"): Promise<Project> {
    const { name, folder } = await this.check(input);
    const project = this.office.store.addProject(name, folder);
    this.changed(`${by} added the project ${name} (${folder})`);
    return project;
  }

  /** Whether a folder can be added as a project, and its real path. Throws with what to fix. */
  async check(input: { name: string; path: string }): Promise<{ name: string; folder: string }> {
    const name = input.name.trim();
    if (!name || name.length > NAME_LIMIT) throw new InvalidRequestError(`Give the project a name of 1 to ${NAME_LIMIT} characters.`);
    const given = input.path.trim();
    if (!isAbsolute(given)) throw new InvalidRequestError("Give the folder's full path, such as C:\\Projects\\my-app.");
    if (!existsSync(given) || !statSync(given).isDirectory()) throw new InvalidRequestError(`There is no folder at ${given}.`);
    const folder = realpathSync.native(given);
    let top: string;
    try {
      top = realpathSync.native((await this.git(folder, ["rev-parse", "--show-toplevel"])).trim());
    } catch {
      throw new InvalidRequestError(`${given} isn't in git. Staff work in a copy of the project that git makes, so run "git init" there and commit once first.`);
    }
    if (!samePath(top, folder)) throw new InvalidRequestError(`${given} is inside the project at ${top}. Add that folder instead.`);
    try {
      await this.git(folder, ["rev-parse", "--verify", "HEAD"]);
    } catch {
      throw new InvalidRequestError(`${given} has no commits yet. Commit once, so staff have a version to start from.`);
    }
    if (within(folder, this.workDir) || within(this.workDir, folder)) throw new InvalidRequestError("That folder holds AiHub's own copies. Pick another.");
    const taken = this.list().find((project) => samePath(project.path, folder) || project.name.toLowerCase() === name.toLowerCase());
    if (taken) throw new InvalidRequestError(samePath(taken.path, folder) ? `${given} is already the project ${taken.name}.` : `There is already a project called ${taken.name}.`);
    return { name, folder };
  }

  /** The project leaves AiHub with everyone's access to it. The folder and any branches stay. */
  remove(projectId: string) {
    const project = this.get(projectId);
    const busy = this.office.store.assignmentsIn(["open", "waiting"]).find((assignment) => assignment.projectWork?.projectId === projectId);
    if (busy) throw new InvalidRequestError(`${busy.ownerName} is working in ${project.name} on "${busy.title}". Wait for that to finish first.`);
    this.office.store.removeProject(projectId);
    this.changed(`The operator removed the project ${project.name}`);
  }

  /** Gives a supervisor access to a project, changes how far it goes, or takes it away. */
  grant(projectId: string, agentId: string, access: ProjectAccess | null, by: string = "The operator") {
    const project = this.get(projectId);
    const agent = this.office.store.getAgent(agentId);
    if (!agent) throw new NotFoundError(`No staff member ${agentId}`);
    if (agent.role !== "supervisor") throw new InvalidRequestError("Only supervisors work in projects. The Chief of Staff hands project work to one of them.");
    this.office.store.setProjectAccess(project.id, agent.id, access);
    this.changed(access ? `${by} let ${agent.name} ${ACCESS_WORDS[access]} in ${project.name}` : `${by} took ${agent.name}'s access to ${project.name} away`, agent.id);
    this.office.notebook.journal(agent.id, access ? `${by} let me ${ACCESS_WORDS[access]} in the project ${project.name}.` : `${by} took my access to the project ${project.name} away.`);
  }

  /** Opens a copy of the project for a task, on a branch of its own, from the project's current commit. */
  async startWork(assignment: Pick<Assignment, "id" | "title" | "ownerId" | "trustedDeveloper">, projectId: string): Promise<ProjectWork> {
    const project = this.get(projectId);
    const access = this.accessFor(assignment, projectId);
    if (!access) throw new Error(`The operator hasn't given access to ${project.name}.`);
    const base = (await this.git(project.path, ["rev-parse", "HEAD"])).trim();
    const branch = `aihub/${slug(assignment.title)}-${assignment.id.slice(0, 4)}`;
    mkdirSync(this.workDir, { recursive: true });
    await this.git(project.path, ["worktree", "add", "-b", branch, this.copyOf(assignment.id), base]);
    return { projectId, projectName: project.name, access, branch, base, state: "working", files: [], problem: null };
  }

  /** Where a task's copy is and how far its owner may go, while the work is under way. */
  workspaceOf(assignment: Assignment): { cwd: string; access: ProjectAccess } | null {
    const work = assignment.projectWork;
    if (!work || work.state !== "working") return null;
    // Access is read now, so a change the operator made since the task began applies to its next run.
    const access = this.accessFor(assignment, work.projectId);
    if (!access) return null;
    return { cwd: this.copyOf(assignment.id), access };
  }

  private accessFor(assignment: Pick<Assignment, "ownerId" | "trustedDeveloper">, projectId: string): ProjectAccess | null {
    if (!assignment.trustedDeveloper) return this.office.store.projectAccessOf(assignment.ownerId, projectId);
    const owner = this.office.store.getAgentRecord(assignment.ownerId);
    if (owner?.status !== "active" || !owner.trustedDeveloper) throw new Error("The operator revoked Trusted developer access for this task.");
    return "run";
  }

  /**
   * The work is in: what changed is saved as one commit on the task's branch for the operator to
   * review, and the copy is removed. With nothing changed, the branch goes too.
   */
  async finishWork(assignment: Assignment): Promise<ProjectWork | null> {
    const work = assignment.projectWork;
    if (!work || work.state !== "working") return work;
    const project = this.office.store.getProject(work.projectId);
    const copy = this.copyOf(assignment.id);
    let finished: ProjectWork;
    try {
      await this.git(copy, ["add", "--all"]);
      const staged = await this.git(copy, ["diff", "--cached", "--name-only"]);
      if (staged.trim()) {
        await this.git(copy, ["-c", "user.name=AiHub", "-c", "user.email=aihub@localhost", "commit", "--no-verify", "--quiet", "-m", `${assignment.title}\n\nBy ${assignment.ownerName} in AiHub.`]);
      }
      const files = parseNumstat(await this.git(copy, ["diff", "--numstat", "-z", work.base, "HEAD"]));
      finished = { ...work, state: files.length ? "review" : "no_changes", files };
    } catch (error) {
      finished = { ...work, state: "failed", problem: `AiHub couldn't save the changes: ${errorText(error)}` };
    }
    if (project) {
      await this.git(project.path, ["worktree", "remove", "--force", copy]).catch(() => rmSync(copy, { recursive: true, force: true }));
      if (finished.state === "no_changes") await this.git(project.path, ["branch", "-D", work.branch]).catch(() => undefined);
    }
    return finished;
  }

  /** The task's changes against where it started, for the card. */
  async diff(assignmentId: string): Promise<ProjectDiffResponse> {
    const { work, project } = this.reviewing(assignmentId);
    const diff = await this.git(project.path, ["diff", "--no-color", "--no-ext-diff", work.base, work.branch]);
    return diff.length > DIFF_LIMIT ? { diff: diff.slice(0, DIFF_LIMIT), truncated: true } : { diff, truncated: false };
  }

  /** Merges the task's branch into the branch the operator's folder is on, if that folder is clean. */
  async merge(assignmentId: string): Promise<ProjectWork> {
    const { assignment, work, project } = this.reviewing(assignmentId);
    const current = (await this.git(project.path, ["symbolic-ref", "--quiet", "--short", "HEAD"]).catch(() => "")).trim();
    if (!current) throw new InvalidRequestError(`${project.name} isn't on a branch right now. Check one out, then merge.`);
    const dirty = (await this.git(project.path, ["status", "--porcelain", "--untracked-files=no"])).trim();
    if (dirty) throw new InvalidRequestError(`${project.name} has changes that aren't committed. Commit or stash them, then merge.`);
    try {
      await this.git(project.path, ["-c", "user.name=AiHub", "-c", "user.email=aihub@localhost", "merge", "--no-ff", "--no-edit", "-m", `Merge "${assignment.title}" from AiHub`, work.branch]);
    } catch (error) {
      await this.git(project.path, ["merge", "--abort"]).catch(() => undefined);
      throw new InvalidRequestError(`The changes don't merge cleanly into ${current}, so nothing changed. The branch ${work.branch} is still there to merge yourself. ${errorText(error)}`);
    }
    await this.git(project.path, ["branch", "-d", work.branch]).catch(() => undefined);
    return this.decided(assignment, { ...work, state: "merged", problem: null }, `The operator merged ${assignment.ownerName}'s changes for "${assignment.title}" into ${project.name} (${current})`);
  }

  /** Throws the task's changes away, branch and all. */
  async discard(assignmentId: string): Promise<ProjectWork> {
    const { assignment, work, project } = this.reviewing(assignmentId);
    await this.git(project.path, ["branch", "-D", work.branch]).catch(() => undefined);
    return this.decided(assignment, { ...work, state: "discarded", problem: null }, `The operator discarded ${assignment.ownerName}'s changes for "${assignment.title}" in ${project.name}`);
  }

  private decided(assignment: Assignment, work: ProjectWork, summary: string): ProjectWork {
    const updated = this.office.store.setProjectWork(assignment.id, work);
    const { responsibilityId: _responsibility, ...published } = updated;
    this.office.bus.publish({ type: "assignment", assignment: published });
    this.office.bus.publish({ type: "activity", entry: this.office.store.addActivity({ agentId: assignment.ownerId, runId: null, kind: "project", summary }) });
    return work;
  }

  private reviewing(assignmentId: string) {
    const assignment = this.office.store.getAssignment(assignmentId);
    if (!assignment?.projectWork) throw new NotFoundError(`No project work on ${assignmentId}`);
    const work = assignment.projectWork;
    if (work.state !== "review") throw new InvalidRequestError("These changes aren't waiting for review.");
    const project = this.office.store.getProject(work.projectId);
    if (!project) throw new InvalidRequestError(`${work.projectName} was removed from AiHub. The branch ${work.branch} is still in its folder.`);
    return { assignment, work, project };
  }

  private get(projectId: string): Project {
    const project = this.office.store.getProject(projectId);
    if (!project) throw new NotFoundError(`No project ${projectId}`);
    return project;
  }

  private copyOf(assignmentId: string): string {
    return join(this.workDir, assignmentId);
  }

  private changed(summary: string, agentId: string | null = null) {
    this.office.bus.publish({ type: "projects", projects: this.list() });
    this.office.bus.publish({ type: "activity", entry: this.office.store.addActivity({ agentId, runId: null, kind: "project", summary }) });
  }

  /** Runs git in a folder, with the project's own hooks turned off. */
  private git(cwd: string, args: string[]): Promise<string> {
    mkdirSync(this.noHooks, { recursive: true });
    return new Promise((done, fail) => {
      execFile(
        "git",
        ["-c", `core.hooksPath=${this.noHooks}`, "-c", "core.quotepath=off", ...args],
        { cwd, encoding: "utf8", timeout: GIT_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
        (error, stdout, stderr) => (error ? fail(new GitError(stderr.trim().split("\n").slice(-2).join(" ") || error.message)) : done(stdout)),
      );
    });
  }
}

/** "Fix the login page!" becomes "fix-the-login-page". */
export function slug(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "task"
  );
}

/** `git diff --numstat -z`: added, removed, and the path of each file; "-" counts for a binary file. */
export function parseNumstat(output: string): ProjectFileChange[] {
  const fields = output.split("\0");
  const files: ProjectFileChange[] = [];
  for (let index = 0; index < fields.length; index++) {
    const line = fields[index]!;
    if (!line) continue;
    const [added, removed, path] = line.split("\t");
    if (added === undefined || removed === undefined || path === undefined) continue;
    // A rename lists an empty path, then the old and the new path.
    const name = path === "" ? `${fields[index + 1]} → ${fields[index + 2]}` : path;
    if (path === "") index += 2;
    files.push({ path: name, added: added === "-" ? null : Number(added), removed: removed === "-" ? null : Number(removed) });
  }
  return files;
}

/** Whether a path is the folder or inside it, comparing as Windows does. */
export function within(path: string, folder: string): boolean {
  const from = relative(resolve(folder), resolve(path));
  return from === "" || (from !== ".." && !from.startsWith(`..${sep}`) && !isAbsolute(from));
}

function samePath(a: string, b: string): boolean {
  const norm = (path: string) => (process.platform === "win32" ? resolve(path).toLowerCase() : resolve(path));
  return norm(a) === norm(b);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
