import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { Office } from "../office.ts";
import { FakeRuntime } from "@aihub/runtimes/fake-runtime";
import { CHIEF_OF_STAFF_ID } from "../staff/chief-of-staff.ts";
import { Store } from "../store/store.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setUp() {
  const dir = mkdtempSync(join(tmpdir(), "aihub-mandate-tools-"));
  dirs.push(dir);
  const store = new Store(":memory:");
  const office = new Office({ store, runtime: new FakeRuntime(), vaultDir: dir });
  office.start();
  const run = store.createRun({ agentId: CHIEF_OF_STAFF_ID, kind: "chat", title: "Reply in chat" });
  const chief = { agentId: CHIEF_OF_STAFF_ID, runId: run.id, profile: "conversation" as const };
  return { store, office, chief, kontor: store.kontor };
}

describe("Vera and mandates", () => {
  it("does what the operator can: creates, changes, pauses and resumes a mandate, with receipts the operator can undo", async () => {
    const context = setUp();
    const { office, kontor, chief, store } = context;
    store.upsertAgent({ id: "ines", name: "Ines", role: "supervisor", managerId: CHIEF_OF_STAFF_ID, profile: "data", charter: "" });
    const tool = (name: string, args: object) => office.gateway.call(chief, { name, arguments: args });

    const created = await tool("aihub_create_mandate", { holder: "Ines", purpose: "Keep the inbox filed.", level: "prepare", dailyCapUsd: 1, reason: "You asked." });
    assert.equal(created.ok, true, created.text);
    assert.match(created.text, /^Done: give Ines a mandate at prepare: Keep the inbox filed\./);
    const mandate = kontor.listMandates().find((candidate) => candidate.purpose === "Keep the inbox filed.")!;
    assert.equal(mandate.createdBy, "chief_of_staff");
    const receipt = kontor.listReceipts()[0]!;
    assert.deepEqual([receipt.agentId, receipt.level, receipt.undo?.label], [CHIEF_OF_STAFF_ID, "prepare", "End the mandate"]);

    assert.equal((await tool("aihub_pause_mandate", { mandateId: mandate.id, reason: "Holiday." })).ok, true);
    assert.equal(kontor.getMandate(mandate.id)!.status, "paused");
    assert.equal((await tool("aihub_resume_mandate", { mandateId: mandate.id, reason: "Back." })).ok, true);
    assert.equal((await tool("aihub_change_mandate", { mandateId: mandate.id, level: "watch", dailyCapUsd: 0.5, reason: "Narrower." })).ok, true);
    assert.deepEqual([kontor.getMandate(mandate.id)!.level, kontor.getMandate(mandate.id)!.dailyCapUsd], ["watch", 0.5]);

    // The operator undoes her last change: the mandate is back as it was.
    await office.mandates.undoReceipt(kontor.listReceipts()[0]!.id);
    assert.deepEqual([kontor.getMandate(mandate.id)!.level, kontor.getMandate(mandate.id)!.dailyCapUsd], ["prepare", 1]);
    await office.mandates.undoReceipt(receipt.id);
    assert.equal(kontor.getMandate(mandate.id)!.status, "ended");
  });

  it("asks the operator before widening what is allowed", async () => {
    const context = setUp();
    const { office, kontor, chief, store } = context;
    store.upsertAgent({ id: "ines", name: "Ines", role: "supervisor", managerId: CHIEF_OF_STAFF_ID, profile: "data", charter: "" });
    const tool = (name: string, args: object) => office.gateway.call(chief, { name, arguments: args });

    const wide = await tool("aihub_create_mandate", { holder: "Ines", purpose: "Answer customers.", level: "act", reason: "You want replies sent." });
    assert.match(wide.text, /waits for the operator, because it goes up to act/);
    assert.equal(kontor.listMandates().length, 0);
    const [ask] = kontor.openAsks();
    assert.equal(ask?.kind, "widen");
    await office.mandates.answer(ask!.id, { optionId: "apply" });
    const mandate = kontor.listMandates()[0]!;
    assert.deepEqual([mandate.level, mandate.createdBy], ["act", "chief_of_staff"]);

    const raise = await tool("aihub_set_space", { name: "Home", dailyCapUsd: 5, reason: "Set a cap." });
    assert.match(raise.text, /^Done/, "a first cap narrows");
    assert.match((await tool("aihub_set_space", { name: "Home", dailyCapUsd: 9, reason: "More." })).text, /raises the space's daily cap/);

    office.setChiefPermissions({ lookIntoAccounts: false, setUpTeams: false, unsafeGrants: false, manageStaff: false });
    assert.match((await tool("aihub_pause_mandate", { mandateId: mandate.id, reason: "Quiet week." })).text, /the operator decides changes to staff themselves/);
    assert.equal(kontor.getMandate(mandate.id)!.status, "active");
  });
});
