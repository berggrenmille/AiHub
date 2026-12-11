import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeState, restartDelay, Supervisor, type DaemonProcess, type DaemonState, type Health } from "./supervisor.ts";

/** Time that moves only when the test says so. */
class Clock {
  time = 0;
  private timers: Array<{ at: number; id: number; run: () => void }> = [];
  private next = 1;

  setTimeout = (run: () => void, ms: number) => {
    const id = this.next++;
    this.timers.push({ at: this.time + ms, id, run });
    return id;
  };

  clearTimeout = (id: unknown) => {
    this.timers = this.timers.filter((timer) => timer.id !== id);
  };

  now = () => this.time;

  /** Moves time forward, running each timer that comes due and letting the promises it starts settle. */
  async advance(ms: number) {
    const until = this.time + ms;
    for (;;) {
      await settle();
      const due = this.timers.filter((timer) => timer.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((timer) => timer !== due);
      this.time = Math.max(this.time, due.at);
      due.run();
    }
    this.time = until;
    await settle();
  }
}

async function settle() {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
}

class FakeDaemon implements DaemonProcess {
  private listeners: Array<(code: number | null, signal: string | null) => void> = [];
  ended = false;
  killed = false;

  onExit(listener: (code: number | null, signal: string | null) => void) {
    this.listeners.push(listener);
  }

  kill() {
    this.killed = true;
    this.exit(null, "SIGTERM");
  }

  exit(code: number | null, signal: string | null = null) {
    if (this.ended) return;
    this.ended = true;
    for (const listener of this.listeners) listener(code, signal);
  }

  stderrTail() {
    return "Error: something broke";
  }
}

/** A port, a daemon to launch, and the clock, all fake. */
function harness(options: { health?: Health; answersAfterMs?: number; agreesToQuit?: boolean } = {}) {
  const clock = new Clock();
  const launched: FakeDaemon[] = [];
  const logs: string[] = [];
  const states: DaemonState[] = [];
  let outside: Health = options.health ?? "none";
  let answersAt = Infinity;
  const live = () => launched.at(-1) && !launched.at(-1)!.ended;
  const supervisor = new Supervisor(
    {
      launch: () => {
        const daemon = new FakeDaemon();
        launched.push(daemon);
        answersAt = clock.time + (options.answersAfterMs ?? 1_000);
        return daemon;
      },
      health: async () => (live() && clock.time >= answersAt ? "ours" : outside),
      quit: async () => {
        if (options.agreesToQuit === false) return false;
        if (live()) clock.setTimeout(() => launched.at(-1)!.exit(0), 200);
        else outside = "none";
        return true;
      },
      setTimeout: clock.setTimeout,
      clearTimeout: clock.clearTimeout,
      now: clock.now,
      log: (message) => logs.push(message),
    },
    { pollMs: 250, startTimeoutMs: 10_000, quitTimeoutMs: 2_000 },
  );
  supervisor.onChange((state) => states.push(state));
  return { clock, launched, logs, states, supervisor, setOutside: (health: Health) => (outside = health) };
}

describe("Restarting a daemon that stopped", () => {
  it("waits twice as long after each failure in a row, up to a minute", () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((failures) => restartDelay(failures)), [1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000]);
  });

  it("starts the daemon and calls it running once it answers on its port", async () => {
    const { clock, launched, supervisor } = harness();
    const started = supervisor.start();
    await clock.advance(1_500);
    await started;
    assert.equal(launched.length, 1);
    assert.deepEqual(supervisor.current, { kind: "running", adopted: false });
  });

  it("starts it again after a crash, waiting longer each time, and says so", async () => {
    const { clock, launched, logs, supervisor } = harness();
    void supervisor.start();
    await clock.advance(1_500);

    launched[0]!.exit(1);
    await settle();
    assert.equal(supervisor.current.kind, "waiting");
    assert.equal(describeState(supervisor.current, clock.time), "The office stopped. Starting it again in 1 s");
    assert.match(logs.at(-1)!, /exit code 1\nError: something broke/);
    await clock.advance(1_000);
    assert.equal(launched.length, 2);

    launched[1]!.exit(1);
    await settle();
    assert.equal(describeState(supervisor.current, clock.time), "The office stopped. Starting it again in 2 s (2 tries so far)");
    await clock.advance(1_999);
    assert.equal(launched.length, 2, "not before the pause is over");
    await clock.advance(1);
    assert.equal(launched.length, 3);
  });

  it("starts counting again after the daemon ran for a while", async () => {
    const { clock, launched, supervisor } = harness();
    void supervisor.start();
    await clock.advance(1_500);
    launched[0]!.exit(1);
    await clock.advance(1_000);
    launched[1]!.exit(1);
    await clock.advance(2_000);
    await clock.advance(120_000);
    launched[2]!.exit(1);
    await settle();
    assert.deepEqual(supervisor.current.kind === "waiting" && supervisor.current.failures, 1);
  });

  it("ends a daemon that never answers, and tries again", async () => {
    const { clock, launched, logs, supervisor } = harness({ answersAfterMs: Infinity });
    void supervisor.start();
    await clock.advance(10_500);
    assert.equal(launched[0]!.killed, true);
    assert.match(logs[0]!, /didn't answer within 10 s/);
    assert.equal(supervisor.current.kind, "waiting");
  });

  it("starts at once when the computer wakes during a pause", async () => {
    const { clock, launched, supervisor } = harness();
    void supervisor.start();
    await clock.advance(1_500);
    launched[0]!.exit(1);
    await settle();
    void supervisor.check();
    await settle();
    assert.equal(launched.length, 2);
  });
});

describe("A daemon that already runs", () => {
  it("is adopted instead of started a second time, and watched", async () => {
    const { clock, launched, logs, supervisor, setOutside } = harness({ health: "ours" });
    await supervisor.start();
    assert.deepEqual(supervisor.current, { kind: "running", adopted: true });
    assert.equal(launched.length, 0);

    setOutside("none");
    await clock.advance(5_000);
    assert.match(logs.at(-1)!, /has gone/);
    assert.equal(launched.length, 1, "once it has gone, the shell starts its own");
  });

  it("is adopted when the one the shell started leaves because another copy took the port", async () => {
    const { clock, launched, supervisor, setOutside } = harness({ answersAfterMs: Infinity });
    void supervisor.start();
    await clock.advance(300);
    setOutside("ours");
    launched[0]!.exit(0);
    await clock.advance(300);
    assert.deepEqual(supervisor.current, { kind: "running", adopted: true });
  });

  it("isn't fought over when another program has the port", async () => {
    const { launched, supervisor } = harness({ health: "other" });
    await supervisor.start();
    assert.equal(supervisor.current.kind, "blocked");
    assert.equal(launched.length, 0);
  });
});

describe("Quitting", () => {
  it("asks the daemon to stop, and waits for it", async () => {
    const { clock, launched, supervisor } = harness();
    void supervisor.start();
    await clock.advance(1_500);
    const stopped = supervisor.stop();
    await clock.advance(500);
    await stopped;
    assert.equal(launched[0]!.ended, true);
    assert.equal(launched[0]!.killed, false);
    assert.equal(supervisor.current.kind, "stopped");
    await clock.advance(120_000);
    assert.equal(launched.length, 1, "and doesn't start it again");
  });

  it("ends a daemon that doesn't agree to stop", async () => {
    const { clock, launched, logs, supervisor } = harness({ agreesToQuit: false });
    void supervisor.start();
    await clock.advance(1_500);
    await supervisor.stop();
    assert.equal(launched[0]!.killed, true);
    assert.match(logs.at(-1)!, /didn't stop when asked/);
  });

  it("stops an adopted daemon through its API", async () => {
    const { clock, supervisor } = harness({ health: "ours" });
    await supervisor.start();
    const stopped = supervisor.stop();
    await clock.advance(1_000);
    await stopped;
    assert.equal(supervisor.current.kind, "stopped");
  });

  it("cancels a restart that was waiting", async () => {
    const { clock, launched, supervisor } = harness();
    void supervisor.start();
    await clock.advance(1_500);
    launched[0]!.exit(1);
    await settle();
    await supervisor.stop();
    await clock.advance(60_000);
    assert.equal(launched.length, 1);
    assert.equal(supervisor.current.kind, "stopped");
  });
});
