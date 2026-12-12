import assert from "node:assert/strict";
import { it } from "node:test";
import { Office } from "@aihub/core/office";
import { Store } from "@aihub/core/store/store";
import { CHIEF_OF_STAFF_CONVERSATION_ID } from "@aihub/core/staff/chief-of-staff";
import { demoRuntime } from "@aihub/runtimes/fake-runtime";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeProvider } from "@aihub/runtimes/api/fake-provider";
import { rehearse, verifyScene } from "./rehearse.ts";
import { samplePrograms, sampleReader, seedDemoOffice } from "./demo.ts";

it("answers the same question with a clash, a follow-up and a quiet brief as work is resolved", async () => {
  const store = new Store(":memory:");
  const runtime = demoRuntime(sampleReader(store));
  const office = new Office({ store, runtime });
  office.start();
  try {
    seedDemoOffice(office);
    await office.refreshRuntimeStatus();
    assert.equal(store.dashboards()[0]?.title, "Open threads");
    const ask = async () => {
      const { run } = office.chat(CHIEF_OF_STAFF_CONVERSATION_ID, "What needs me?");
      await office.queue.idle();
      const [view] = store.viewsOfRun(run.id);
      assert.ok(view, JSON.stringify(store.getRun(run.id)));
      return view;
    };
    const clash = await ask();
    assert.match(clash.program, /ScheduleChoice/);
    const saved = office.views.saveDraft(clash.id, { time: "11:00", body: "How is 11:00?", updatedAt: clash.updatedAt });
    const follow = await ask();
    assert.match(follow.program, /ReplyDraft/);
    assert.doesNotMatch(follow.program, /ScheduleChoice/);
    office.views.saveDraft(follow.id, { time: "", body: "See you Friday", updatedAt: follow.updatedAt });
    assert.match((await ask()).program, /Nothing waiting/);
    await office.mandates.undoReceipt(saved.receiptId);
    assert.match((await ask()).program, /ScheduleChoice/);
  } finally {
    office.notebook.close();
    await runtime.close();
    store.close();
  }
});

it("rehearses through the local provider protocol and keeps rejected attempts in the trace", async () => {
  const dir = mkdtempSync(join(tmpdir(), "kontor-preview-"));
  const server = new FakeProvider("openai");
  const tool = (program: string) => ({ toolCalls: [{ id: "p", name: "show_preview", arguments: { program } }] });
  try {
    assert.ok(verifyScene(samplePrograms[0].replace("10:30", "10:31"), 0));
    server.reply(tool("broken"), ...samplePrograms.flatMap(program => [tool(program), { text: "Ready." }]));
    const programs = await rehearse("ollama", dir, await server.start());
    assert.deepEqual(programs, samplePrograms);
    const trace = JSON.parse(readFileSync(join(dir, "rehearsal.json"), "utf8"));
    assert.equal(trace.length, 3);
    assert.ok(trace[0].attempts[0].issue);
    assert.equal(trace[0].attempts[1].issue, null);
  } finally {
    await server.stop();
  }
});
