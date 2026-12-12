import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import type { MandateTrigger } from "@aihub/shared";
import { Office } from "../office.ts";
import { FakeRuntime } from "@aihub/runtimes/fake-runtime";
import { CHIEF_OF_STAFF_ID } from "../staff/chief-of-staff.ts";
import { HOME_SPACE_ID } from "../store/kontor.ts";
import { Store } from "../store/store.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setUp(start: string) {
  const clock = { now: new Date(start) };
  const now = () => clock.now;
  const dir = mkdtempSync(join(tmpdir(), "aihub-triggers-"));
  dirs.push(dir);
  const store = new Store(":memory:", now);
  const runtime = new FakeRuntime();
  const office = new Office({ store, runtime, vaultDir: join(dir, "vault"), now });
  office.start();
  store.upsertAgent({ id: "ines", name: "Ines", role: "supervisor", managerId: CHIEF_OF_STAFF_ID, profile: "data", charter: "" });
  const inputs: string[] = [];
  runtime.respond = async (input) => {
    inputs.push(input);
    return { status: "completed", text: "Done.", error: null, usage: null };
  };
  const mandate = (triggers: MandateTrigger[]) =>
    office.mandates.create({ spaceId: HOME_SPACE_ID, holderId: "ines", purpose: "Sort the inbox folder", instructions: "", level: "prepare", triggers }, "operator");
  const tick = async (iso: string) => {
    clock.now = new Date(iso);
    await office.mandates.triggers.check();
    await office.mandates.triggers.idle();
  };
  return { office, store, dir, inputs, mandate, tick, runsOf: (id: string) => store.recentRuns(100).filter((run) => run.mandateId === id) };
}

describe("Mandate triggers", () => {
  it("runs a schedule once a day at its time, from the day after it was made if its time had passed", async () => {
    const { mandate, tick, runsOf } = setUp("2026-12-10T08:00:00.000Z"); // Thursday 09:00 in Stockholm.
    const daily = mandate([{ type: "schedule", days: "weekdays", time: "08:30" }]);
    await tick("2026-12-10T09:00:00.000Z");
    assert.equal(runsOf(daily.id).length, 0, "made after today's time");
    await tick("2026-12-11T07:29:00.000Z");
    assert.equal(runsOf(daily.id).length, 0);
    await tick("2026-12-11T07:30:00.000Z");
    await tick("2026-12-11T07:45:00.000Z");
    assert.equal(runsOf(daily.id).length, 1, "Friday at 08:30, once");
    await tick("2026-12-12T07:30:00.000Z");
    assert.equal(runsOf(daily.id).length, 1, "not on Saturday");
  });

  it("runs an interval once a slot", async () => {
    const { mandate, tick, runsOf } = setUp("2026-12-11T09:01:00.000Z");
    const every = mandate([{ type: "interval", minutes: 30 }]);
    await tick("2026-12-11T09:10:00.000Z");
    assert.equal(runsOf(every.id).length, 0, "the slot it was made in has passed its start");
    await tick("2026-12-11T09:30:00.000Z");
    await tick("2026-12-11T09:40:00.000Z");
    await tick("2026-12-11T10:00:00.000Z");
    assert.equal(runsOf(every.id).length, 2);
  });

  it("starts no model run when its source has nothing new, and hands over only what is new", async () => {
    const { store, dir, mandate, tick, runsOf, inputs } = setUp("2026-12-11T09:00:00.000Z");
    const folder = join(dir, "inbox");
    mkdirSync(folder);
    writeFileSync(join(folder, "old.txt"), "Already here.");
    const connection = store.createConnection({ kind: "folder", label: "Inbox folder", path: folder, pattern: "*.txt", reader: "text" });
    store.grant("ines", connection.id, ["read"]);
    const watching = mandate([{ type: "source", connectionId: connection.id }]);

    store.kontor.updateMandate(watching.id, { reach: [{ kind: "connection", connectionId: connection.id, label: connection.label }] });
    await tick("2026-12-11T09:00:00.000Z");
    assert.equal(runsOf(watching.id).length, 0, "the first look marks where the folder stands");
    await tick("2026-12-11T09:05:00.000Z");
    assert.equal(runsOf(watching.id).length, 0, "nothing new, no run");

    writeFileSync(join(folder, "new.txt"), "Invoice from Fabrik AB.");
    await tick("2026-12-11T09:06:00.000Z");
    assert.equal(runsOf(watching.id).length, 0, "one look per five minutes");
    await tick("2026-12-11T09:10:00.000Z");
    assert.equal(runsOf(watching.id).length, 1);
    const input = inputs.at(-1)!;
    assert.match(input, /Something new arrived on Inbox folder\./);
    assert.match(input, /BEGIN SOURCE DATA[\s\S]*Invoice from Fabrik AB[\s\S]*END SOURCE DATA/);
    assert.doesNotMatch(input, /Already here/);

    await tick("2026-12-11T09:15:00.000Z");
    assert.equal(runsOf(watching.id).length, 1, "the cursor moved once the run was done");
  });

  it("leaves paused and on-request mandates alone until someone asks", async () => {
    const { office, mandate, tick, runsOf } = setUp("2026-12-11T06:00:00.000Z");
    const paused = mandate([{ type: "interval", minutes: 15 }]);
    office.mandates.setStatus(paused.id, "paused", "operator");
    const asked = mandate([{ type: "on_request" }]);
    await tick("2026-12-11T09:00:00.000Z");
    assert.equal(runsOf(paused.id).length + runsOf(asked.id).length, 0);
    office.mandates.runNow(asked.id, "The operator");
    await office.queue.idle();
    assert.equal(runsOf(asked.id).length, 1);
  });
});
