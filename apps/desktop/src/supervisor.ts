// Keeps the daemon running for as long as the shell runs (docs/v2/03-technical-plan.md › Desktop
// shell). The daemon is its own process: closing the window leaves it working, and only Quit stops
// it. When it stops on its own it is started again after a pause that doubles with each quick
// failure, so a daemon that can't start doesn't spin. One that was already answering on the port,
// left by an earlier shell or started from a terminal, is adopted rather than fought over.
//
// Everything that touches processes, the network or time comes in through `SupervisorDeps`, so the
// logic is tested without starting anything.

export interface DaemonProcess {
  /** Calls each listener once the process has ended. */
  onExit(listener: (code: number | null, signal: string | null) => void): void;
  /** Ends it at once. Used only when asking it to quit got no answer. */
  kill(): void;
  /** The last lines it wrote to stderr, for the log when it fails. */
  stderrTail(): string;
}

export type Health = "ours" | "none" | "other";

export interface SupervisorDeps {
  launch(): DaemonProcess;
  /** Who answers on the daemon's port: an AiHub daemon, nothing, or another program. */
  health(): Promise<Health>;
  /** Asks the daemon to stop for good. True when it agreed. */
  quit(): Promise<boolean>;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  now(): number;
  log(message: string): void;
}

export interface BackoffOptions {
  /** The pause after the first failure. */
  firstMs: number;
  /** The longest pause. */
  maxMs: number;
  /** A daemon that ran this long counts as healthy: the next failure starts from the first pause again. */
  stableMs: number;
}

export const DEFAULT_BACKOFF: BackoffOptions = { firstMs: 1_000, maxMs: 60_000, stableMs: 60_000 };

/** The pause before restart number `failures` (1 for the first failure in a row). */
export function restartDelay(failures: number, options: BackoffOptions = DEFAULT_BACKOFF): number {
  return Math.min(options.maxMs, options.firstMs * 2 ** Math.max(0, failures - 1));
}

export type DaemonState =
  | { kind: "stopped" }
  | { kind: "starting" }
  /** `adopted`: it was already running when the shell started. */
  | { kind: "running"; adopted: boolean }
  /** It stopped on its own and starts again at `retryAt`. */
  | { kind: "waiting"; failures: number; retryAt: number; reason: string }
  /** Another program has the port, so the daemon can't start. Tried again at `retryAt`. */
  | { kind: "blocked"; retryAt: number }
  | { kind: "stopping" };

export interface SupervisorOptions {
  backoff?: BackoffOptions;
  /** How long a starting daemon has to answer on its port. */
  startTimeoutMs?: number;
  /** How often to look for the daemon while starting it, and to check on an adopted one. */
  pollMs?: number;
  /** How long a daemon asked to quit has before it is killed. */
  quitTimeoutMs?: number;
}

export class Supervisor {
  private state: DaemonState = { kind: "stopped" };
  private child: DaemonProcess | null = null;
  private timer: unknown = null;
  private failures = 0;
  private startedAt = 0;
  private readonly listeners = new Set<(state: DaemonState) => void>();
  private readonly backoff: BackoffOptions;
  private readonly startTimeoutMs: number;
  private readonly pollMs: number;
  private readonly quitTimeoutMs: number;

  constructor(
    private readonly deps: SupervisorDeps,
    options: SupervisorOptions = {},
  ) {
    this.backoff = options.backoff ?? DEFAULT_BACKOFF;
    this.startTimeoutMs = options.startTimeoutMs ?? 120_000;
    this.pollMs = options.pollMs ?? 500;
    this.quitTimeoutMs = options.quitTimeoutMs ?? 15_000;
  }

  get current(): DaemonState {
    return this.state;
  }

  onChange(listener: (state: DaemonState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Starts the daemon, or adopts one that already answers. */
  start(): Promise<void> {
    if (this.state.kind !== "stopped" && this.state.kind !== "waiting" && this.state.kind !== "blocked") return Promise.resolve();
    return this.begin();
  }

  /**
   * Looks again now, as after the computer wakes: a daemon waiting to restart starts at once, and
   * one the shell adopted is checked.
   */
  async check(): Promise<void> {
    if (this.state.kind === "waiting" || this.state.kind === "blocked") {
      this.clearTimer();
      await this.begin();
    } else if (this.state.kind === "running" && this.state.adopted) {
      this.clearTimer();
      await this.watchAdopted();
    }
  }

  /** Stops the daemon for good: asks it to quit, and kills it if it doesn't. */
  async stop(): Promise<void> {
    if (this.state.kind === "stopped" || this.state.kind === "stopping") return;
    const wasRunning = this.state.kind === "running" || this.state.kind === "starting";
    this.clearTimer();
    this.set({ kind: "stopping" });
    const child = this.child;
    if (wasRunning) {
      const exited = child ? new Promise<void>((resolve) => child.onExit(() => resolve())) : null;
      const agreed = await this.deps.quit().catch(() => false);
      if (child && exited) {
        if (!agreed || !(await this.within(exited, this.quitTimeoutMs))) {
          this.deps.log("The daemon didn't stop when asked, so it was ended");
          child.kill();
          await this.within(exited, 5_000);
        }
      } else if (agreed) {
        await this.untilGone(this.quitTimeoutMs);
      }
    } else {
      child?.kill();
    }
    this.child = null;
    this.set({ kind: "stopped" });
  }

  private async begin(): Promise<void> {
    this.set({ kind: "starting" });
    const health = await this.deps.health().catch((): Health => "none");
    if (this.state.kind !== "starting") return;
    if (health === "ours") return this.adopt();
    if (health === "other") return this.block();

    let child: DaemonProcess;
    try {
      child = this.deps.launch();
    } catch (error) {
      return this.failed(`it couldn't be started: ${(error as Error).message}`);
    }
    this.child = child;
    this.startedAt = this.deps.now();
    let exited: { code: number | null; signal: string | null } | null = null;
    child.onExit((code, signal) => {
      exited = { code, signal };
      if (this.child === child) void this.exited(child, code, signal);
    });

    // Wait until it answers on its port, or ends.
    const deadline = this.deps.now() + this.startTimeoutMs;
    while (this.state.kind === "starting" && this.child === child && !exited) {
      if ((await this.deps.health().catch((): Health => "none")) === "ours") {
        if (this.state.kind === "starting" && this.child === child && !exited) this.set({ kind: "running", adopted: false });
        return;
      }
      if (this.deps.now() >= deadline) {
        this.deps.log(`The daemon didn't answer within ${Math.round(this.startTimeoutMs / 1000)} s, so it was ended`);
        child.kill();
        return;
      }
      await this.sleep(this.pollMs);
    }
  }

  private async exited(child: DaemonProcess, code: number | null, signal: string | null) {
    this.child = null;
    if (this.state.kind === "stopping" || this.state.kind === "stopped") return;
    // A daemon that found its office already served by another copy says so and leaves with 0.
    if (code === 0) {
      const health = await this.deps.health().catch((): Health => "none");
      if (health === "ours") return this.adopt();
    }
    const tail = child.stderrTail().trim();
    const reason = signal ? `it was ended (${signal})` : `it stopped with exit code ${code}`;
    this.deps.log(`The daemon stopped: ${reason}${tail ? `\n${tail}` : ""}`);
    // One that ran long enough was healthy; this failure starts the count again.
    if (this.deps.now() - this.startedAt >= this.backoff.stableMs) this.failures = 0;
    this.failed(reason);
  }

  private failed(reason: string) {
    this.failures++;
    const delay = restartDelay(this.failures, this.backoff);
    this.set({ kind: "waiting", failures: this.failures, retryAt: this.deps.now() + delay, reason });
    this.timer = this.deps.setTimeout(() => {
      this.timer = null;
      void this.begin();
    }, delay);
  }

  private block() {
    const delay = this.backoff.maxMs;
    this.deps.log("Another program, or another office's daemon, has the port, so this office's daemon can't start");
    this.set({ kind: "blocked", retryAt: this.deps.now() + delay });
    this.timer = this.deps.setTimeout(() => {
      this.timer = null;
      void this.begin();
    }, delay);
  }

  private adopt() {
    this.failures = 0;
    if (this.state.kind !== "running") {
      this.deps.log("A daemon already answers on the port, so the shell uses it");
      this.set({ kind: "running", adopted: true });
    }
    this.timer = this.deps.setTimeout(() => {
      this.timer = null;
      void this.watchAdopted();
    }, this.backoff.firstMs * 5);
  }

  /** A daemon the shell didn't start can't be waited on, so it is looked for now and then. */
  private async watchAdopted() {
    if (this.state.kind !== "running" || !this.state.adopted) return;
    const health = await this.deps.health().catch((): Health => "none");
    if (this.state.kind !== "running" || !this.state.adopted) return;
    if (health === "ours") return this.adopt();
    this.deps.log("The daemon the shell found running has gone, so the shell starts its own");
    await this.begin();
  }

  private async untilGone(timeoutMs: number) {
    const deadline = this.deps.now() + timeoutMs;
    while (this.deps.now() < deadline) {
      if ((await this.deps.health().catch((): Health => "none")) !== "ours") return;
      await this.sleep(this.pollMs);
    }
  }

  private within(promise: Promise<void>, ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const handle = this.deps.setTimeout(() => resolve(false), ms);
      void promise.then(() => {
        this.deps.clearTimeout(handle);
        resolve(true);
      });
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => this.deps.setTimeout(resolve, ms));
  }

  private clearTimer() {
    if (this.timer !== null) this.deps.clearTimeout(this.timer);
    this.timer = null;
  }

  private set(state: DaemonState) {
    this.state = state;
    for (const listener of this.listeners) listener(state);
  }
}

/** The state in one short line, for the tray's tooltip and menu. */
export function describeState(state: DaemonState, now: number): string {
  switch (state.kind) {
    case "stopped":
      return "The office is stopped";
    case "starting":
      return "Starting the office…";
    case "running":
      return "The office is running";
    case "waiting": {
      const seconds = Math.max(1, Math.ceil((state.retryAt - now) / 1000));
      const again = state.failures > 1 ? ` (${state.failures} tries so far)` : "";
      return `The office stopped. Starting it again in ${seconds} s${again}`;
    }
    case "blocked":
      return "Another program has the office's port";
    case "stopping":
      return "Stopping the office…";
  }
}
