import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHIEF_OF_STAFF } from "../staff/chief-of-staff.ts";
import type { ServiceTool } from "../store/store.ts";
import { Store } from "../store/store.ts";
import { adoptLegacy } from "./migrate.ts";

const tool = (name: string, annotations: ServiceTool["annotations"]): ServiceTool => ({ name, title: null, description: "", annotations, inputSchema: {}, outputSchema: null });

/** A 1.0 office: four supervisors with what 1.0 gave them, and the Chief of Staff's briefing at 07:30 every day. */
function legacyOffice() {
  const store = new Store(":memory:");
  store.upsertAgent(CHIEF_OF_STAFF);
  store.createRoutine({ ownerId: CHIEF_OF_STAFF.id, responsibilityId: null, title: "Morning briefing", trigger: { type: "daily", time: "07:30" }, timezone: "Europe/Stockholm", dailyTurnBudget: 6 });
  const hire = (id: string, title: string, scope = "", paused = false) => {
    store.upsertAgent({ id, name: id[0]!.toUpperCase() + id.slice(1), role: "supervisor", managerId: CHIEF_OF_STAFF.id, profile: "data", charter: "" });
    const responsibility = store.createResponsibility({ ownerId: id, title, scope, standingInstructions: "Flag anything over 2 000 kr.", expiresAt: null });
    const routine = store.createRoutine({ ownerId: id, responsibilityId: responsibility.id, title: `${title} for the briefing`, trigger: { type: "briefing" }, timezone: "Europe/Stockholm", dailyTurnBudget: 4, paused });
    return { responsibility, routine };
  };
  const mail = store.createService({
    id: "svc_mail",
    name: "Work mail",
    config: { kind: "remote_mcp", server: "mail", url: "https://mail.example.test/mcp" },
    status: "connected",
    tools: [tool("list_messages", { readOnlyHint: true, openWorldHint: false }), tool("search_web", { readOnlyHint: true }), tool("send_message", { readOnlyHint: false }), tool("mystery", null)],
  });

  // Ada reads a calendar and searches the web from the index: watch.
  const ada = hire("ada", "Work schedule", "Changes and conflicts.");
  const calendar = store.createConnection({ kind: "ics_file", label: "Work calendar", path: "work.ics" });
  store.grant("ada", calendar.id, ["read"]);
  store.setWebGrant("ada", { sites: ["sl.se"], live: false });
  store.grantOperation("ada", mail.id, "list_messages", null);

  // Bo edits a project in a copy: prepare.
  const bo = hire("bo", "App upkeep");
  const app = store.addProject("App", "C:/code/app");
  store.setProjectAccess(app.id, "bo", "edit");

  // Cy sends mail: act. So does Dee's read that may reach others, and Dee is paused.
  const cy = hire("cy", "Inbox");
  store.grantOperation("cy", mail.id, "send_message", "unsafe");
  store.grantOperation("cy", mail.id, "list_messages", null);
  const dee = hire("dee", "Research", "", true);
  store.grantOperation("dee", mail.id, "search_web", "unsafe");

  // An ended responsibility stays in 1.0.
  const old = hire("eve", "Old job");
  store.endResponsibility(old.responsibility.id);
  return { store, ada, bo, cy, dee, calendar, app };
}

describe("Migrating a 1.0 office", () => {
  it("makes one mandate per supervisor, at the level its grants imply", () => {
    const { store, ada, bo, cy, dee, calendar, app } = legacyOffice();
    const mandates = adoptLegacy(store);
    const by = new Map(mandates.map((mandate) => [mandate.holderId, mandate]));
    assert.deepEqual([...by.keys()].sort(), ["ada", "bo", "cy", "dee"]);
    assert.deepEqual(
      [...by.values()].map((mandate) => [mandate.holderId, mandate.level, mandate.status, mandate.createdBy]).sort(),
      [
        ["ada", "watch", "active", "migration"],
        ["bo", "prepare", "active", "migration"],
        ["cy", "act", "active", "migration"],
        ["dee", "act", "paused", "migration"],
      ],
    );

    const adaMandate = by.get("ada")!;
    assert.equal(adaMandate.purpose, "Work schedule");
    assert.equal(adaMandate.instructions, "Changes and conflicts.\n\nFlag anything over 2 000 kr.");
    assert.equal(adaMandate.spaceId, "home");
    assert.deepEqual(adaMandate.legacy, { responsibilityId: ada.responsibility.id, routineId: ada.routine.id });
    assert.deepEqual(adaMandate.triggers, [{ type: "schedule", days: "daily", time: "07:30" }]);
    assert.deepEqual(adaMandate.reach, [
      { kind: "connection", connectionId: calendar.id, label: "Work calendar" },
      { kind: "service", serviceId: "svc_mail", label: "Work mail", operations: ["list_messages"] },
      { kind: "web", label: "Web search", mode: "cached", sites: ["sl.se"] },
      { kind: "notes", label: "Notes" },
    ]);
    assert.deepEqual(by.get("bo")!.reach[0], { kind: "project", projectId: app.id, label: "App", access: "edit" });
    assert.deepEqual(by.get("cy")!.reach[0], { kind: "service", serviceId: "svc_mail", label: "Work mail", operations: ["send_message", "list_messages"] });
    assert.deepEqual([bo.responsibility.id, cy.responsibility.id, dee.responsibility.id].map((id) => store.kontor.mandateForResponsibility(id)?.holderId), ["bo", "cy", "dee"]);

    // The 1.0 records stay, and running it again adopts nothing twice.
    assert.equal(store.listResponsibilities().length, 5);
    assert.equal(store.listRoutines().length, 6);
    assert.deepEqual(adoptLegacy(store), []);
  });
});
