import { spawn as nodeSpawn, type ChildProcess } from "node:child_process";
import { dirname } from "node:path";
import { NO_PLATFORM, type Platform } from "@aihub/core/platform";
import { AWAKE_SCRIPT } from "./awake.ts";
import { exec as nodeExec, failure, type Exec } from "@aihub/connections/windows/exec";
import { wakeTimers } from "./power.ts";
import { powershellArgs, powershellPath } from "@aihub/connections/windows/powershell";
import { currentUserSid, deleteTask, registerTask } from "./tasks.ts";
import { wakeTaskXml, type TaskAction } from "./task-xml.ts";

// The platform on Windows (DESIGN.md › Windows lifecycle): a helper process that keeps the PC awake
// while work is due, and one Task Scheduler task that wakes it for the next scheduled run. The
// desktop shell shows the notifications, so the daemon shows none. Everything here runs Windows' own
// tools and logs what goes wrong; nothing throws into the scheduler.

/** The one task that wakes the PC, in a Task Scheduler folder of Kontor's own. */
export const WAKE_TASK = "\\Kontor\\Wake for scheduled work";

/**
 * What the wake task runs under the installed desktop shell: Kontor itself, hidden. The shell runs
 * the daemon on Kontor.exe in Node mode, so the daemon's own executable is the app. A Kontor that
 * already runs keeps its single-instance lock, and the copy the task starts leaves at once. In
 * development the daemon runs on plain Node, with nothing installed to start, so it keeps no wake task.
 */
export function shellWakeAction(versions: NodeJS.ProcessVersions = process.versions, execPath = process.execPath): TaskAction | null {
  if (!versions.electron) return null;
  return { command: execPath, args: ["--hidden"], workingDirectory: dirname(execPath) };
}

export interface WindowsPlatformOptions {
  /**
   * What the wake task runs, which starts the office if it isn't running; null keeps no wake task,
   * so a daemon run from a terminal never leaves one behind.
   */
  wake: TaskAction | null;
  log?: (message: string) => void;
  /** The operator's SID, which the wake task runs as. Looked up when left out. */
  userId?: string;
  now?: () => Date;
  /** Tests replace how tools run, and the platform's OS. */
  exec?: Exec;
  spawn?: typeof nodeSpawn;
  os?: NodeJS.Platform;
}

export function windowsPlatform(options: WindowsPlatformOptions): Platform {
  if ((options.os ?? process.platform) !== "win32") return NO_PLATFORM;
  return new WindowsPlatform(options);
}

class WindowsPlatform implements Platform {
  private readonly exec: Exec;
  private readonly spawn: typeof nodeSpawn;
  private readonly log: (message: string) => void;
  private readonly now: () => Date;
  private closed = false;
  private helper: ChildProcess | null = null;
  /** The wake time asked for last, and the one the task has: undefined until known. */
  private wantedWake: number | null = null;
  private appliedWake: number | null | undefined = undefined;
  private waking: Promise<void> = Promise.resolve();
  private userId: string | undefined;
  private timersChecked = false;

  constructor(private readonly options: WindowsPlatformOptions) {
    this.exec = options.exec ?? nodeExec;
    this.spawn = options.spawn ?? nodeSpawn;
    this.log = options.log ?? ((message) => console.warn(`[windows] ${message}`));
    this.now = options.now ?? (() => new Date());
    this.userId = options.userId;
  }

  /** The desktop shell notifies from the office's events, so the daemon shows nothing itself. */
  async notify() {}

  stayAwake(awake: boolean) {
    if (!awake) return this.release();
    if (this.closed || this.helper) return;
    let helper: ChildProcess;
    try {
      helper = this.spawn(powershellPath(), powershellArgs(AWAKE_SCRIPT), { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    } catch (error) {
      this.log(`Couldn't ask Windows to stay awake: ${String(error)}`);
      return;
    }
    this.helper = helper;
    let said = "";
    helper.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
      if (!said && chunk.startsWith("awake") && this.helper === helper) this.log("Keeping the PC awake until the scheduled work is done");
      said += chunk;
    });
    helper.stderr?.setEncoding("utf8").on("data", (chunk: string) => (said += chunk));
    // A helper that already exited can't take its stdin; that shows in its exit instead.
    helper.stdin?.on("error", () => {});
    helper.on("error", (error) => {
      if (this.helper === helper) this.helper = null;
      this.log(`Couldn't ask Windows to stay awake: ${error.message}`);
    });
    helper.on("exit", (code) => {
      if (this.helper !== helper) return;
      // Still wanted: the next stayAwake(true) starts a new one.
      this.helper = null;
      this.log(`The helper keeping the PC awake stopped (exit code ${code}): ${said.replace(/^awake\s*/, "").trim() || "no reason given"}`);
    });
    // The daemon may exit without releasing; its end closes the helper's stdin anyway.
    helper.unref();
    for (const stream of [helper.stdin, helper.stdout, helper.stderr]) (stream as { unref?: () => void } | null)?.unref?.();
  }

  private release() {
    const helper = this.helper;
    if (!helper) return;
    this.helper = null;
    helper.stdin?.end();
    this.log("The PC can sleep again");
    // Closing stdin ends the helper at once; this is for one that hangs.
    setTimeout(() => {
      if (helper.exitCode === null) helper.kill();
    }, 5_000).unref();
  }

  wakeAt(at: Date | null): Promise<void> {
    if (this.closed || !this.options.wake) return Promise.resolve();
    // A time that has passed would never fire, so it clears the task instead.
    this.wantedWake = at && at.getTime() > this.now().getTime() ? Math.floor(at.getTime() / 1000) * 1000 : null;
    // Calls queue up, and each applies the latest wish, so a burst of calls registers once.
    this.waking = this.waking.then(() => this.applyWake());
    return this.waking;
  }

  private async applyWake() {
    const wanted = this.wantedWake;
    const action = this.options.wake;
    if (wanted === this.appliedWake || !action) return;
    const task = WAKE_TASK;
    try {
      if (wanted === null) {
        const result = await deleteTask(this.exec, task);
        if (result.code !== 0) throw new Error(failure(result));
      } else {
        const userId = await this.operator();
        const xml = wakeTaskXml(
          {
            userId,
            description: "Wakes this PC shortly before Kontor's scheduled work and starts Kontor if it isn't running. Kontor keeps this task up to date.",
            action,
          },
          new Date(wanted),
        );
        const result = await registerTask(this.exec, task, xml);
        if (result.code !== 0) throw new Error(failure(result));
        await this.checkWakeTimers();
      }
      this.appliedWake = wanted;
    } catch (error) {
      // Unknown now: the next call tries again.
      this.appliedWake = undefined;
      const what = wanted === null ? "remove the wake-up task" : `set the PC to wake at ${new Date(wanted).toLocaleString()}`;
      this.log(`Couldn't ${what}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Windows ignores the task's "wake the computer" unless the power plan allows wake timers. Said once. */
  private async checkWakeTimers() {
    if (this.timersChecked) return;
    this.timersChecked = true;
    const timers = await wakeTimers(this.exec);
    if (timers && timers.ac !== "allowed") {
      this.log(`Windows won't wake the PC for scheduled work: "Allow wake timers" in the power plan's sleep settings is ${timers.ac} on AC power`);
    }
  }

  private async operator(): Promise<string> {
    this.userId ??= await currentUserSid(this.exec);
    return this.userId;
  }

  async close() {
    this.release();
    this.closed = true;
    await this.waking;
  }
}
