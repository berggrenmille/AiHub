import { AUTHORITY_LEVELS, type AuthorityLevel, type Mandate, type MandateReach, type MandateTrigger } from "@aihub/shared";
import { labelOf, opensWorld } from "../services/catalog.ts";
import { CHIEF_OF_STAFF_ID } from "../staff/chief-of-staff.ts";
import { HOME_SPACE_ID } from "../store/kontor.ts";
import type { Store } from "../store/store.ts";

// From 1.0 to Kontor (docs/v2/03-technical-plan.md › Data model): each supervisor's responsibility,
// its routine and its grants become one mandate, at the level the grants imply. The 1.0 records stay,
// and the morning briefing keeps running the section a migrated mandate came from.
//
// The level: reading sources, cached web search and project files is watch; editing a project in a
// copy, inside the operator's own files, is prepare; a service operation that changes things, has no
// label, or may reach other parties, live web search, and running commands in a project are act.

function highest(levels: AuthorityLevel[]): AuthorityLevel {
  return levels.reduce<AuthorityLevel>((top, level) => (AUTHORITY_LEVELS.indexOf(level) > AUTHORITY_LEVELS.indexOf(top) ? level : top), "watch");
}

/** The mandates made from 1.0 records not adopted yet. Safe to run at every start. */
export function adoptLegacy(store: Store, createdBy: Mandate["createdBy"] = "migration"): Mandate[] {
  const routines = store.listRoutines();
  const briefing = routines.find((routine) => routine.ownerId === CHIEF_OF_STAFF_ID && routine.kind === "briefing");
  return store.transaction(() =>
    store.listResponsibilities().flatMap((responsibility) => {
      if (!store.isResponsibilityActive(responsibility.id) || store.kontor.mandateForResponsibility(responsibility.id)) return [];
      const holder = store.getAgentRecord(responsibility.ownerId);
      if (!holder || holder.status !== "active" || holder.role !== "supervisor") return [];
      const routine = routines.find((candidate) => candidate.responsibilityId === responsibility.id) ?? null;
      const levels: AuthorityLevel[] = ["watch"];
      const reach: MandateReach[] = [];

      for (const connection of store.connectionsOf(holder.id)) reach.push({ kind: "connection", connectionId: connection.id, label: connection.label });
      const byService = new Map<string, string[]>();
      for (const grant of store.listServiceGrants(holder.id)) {
        const service = store.getService(grant.serviceId);
        const tool = service?.tools.find((candidate) => candidate.name === grant.operation);
        const reads = tool && labelOf(tool) === "reads" && !opensWorld(tool) && service?.kind !== "local_mcp";
        levels.push(reads ? "watch" : "act");
        byService.set(grant.serviceId, [...(byService.get(grant.serviceId) ?? []), grant.operation]);
      }
      for (const [serviceId, operations] of byService) {
        reach.push({ kind: "service", serviceId, label: store.getService(serviceId)?.name ?? serviceId, operations });
      }
      for (const { project, access } of store.projectsOf(holder.id)) {
        levels.push(access === "read" ? "watch" : access === "edit" ? "prepare" : "act");
        reach.push({ kind: "project", projectId: project.id, label: project.name, access });
      }
      const web = store.webGrantOf(holder.id);
      if (web) {
        levels.push(web.live ? "act" : "watch");
        reach.push({ kind: "web", label: web.live ? "Live web search" : "Web search", mode: web.live ? "live" : "cached", sites: web.sites });
      }
      reach.push({ kind: "notes", label: "Notes" });

      // A briefing section runs when the briefing does; anything else waits to be asked.
      const triggers: MandateTrigger[] =
        routine?.trigger.type === "briefing" && briefing && briefing.trigger.type !== "briefing"
          ? [{ type: "schedule", days: briefing.trigger.type === "daily" ? "daily" : "weekdays", time: briefing.trigger.time }]
          : routine && routine.trigger.type !== "briefing"
            ? [{ type: "schedule", days: routine.trigger.type === "daily" ? "daily" : "weekdays", time: routine.trigger.time }]
            : [{ type: "on_request" }];

      const instructions = [responsibility.scope, responsibility.standingInstructions].map((text) => text.trim()).filter(Boolean).join("\n\n");
      return [
        store.kontor.createMandate({
          spaceId: HOME_SPACE_ID,
          holderId: holder.id,
          purpose: responsibility.title,
          instructions,
          level: highest(levels),
          rules: [],
          reach,
          triggers,
          hours: null,
          dailyCapUsd: null,
          spendCap: null,
          status: routine?.paused ? "paused" : "active",
          createdBy,
          legacy: { responsibilityId: responsibility.id, routineId: routine?.id ?? null },
        }),
      ];
    }),
  );
}
