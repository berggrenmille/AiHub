import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localDate, addDays } from "@aihub/shared/time";
import { seedSampleStaff, SAMPLE_STAFF } from "@aihub/core/briefing/samples";
import { CONFLICT_EXAMPLE, FOLLOW_UP_EXAMPLE, DASHBOARD_EXAMPLE } from "@aihub/views";
import { verifyConnection } from "@aihub/core/sources/collect";
import type { Office } from "@aihub/core/office";
import { CHIEF_OF_STAFF_ID } from "@aihub/core/staff/chief-of-staff";

// A furnished office for the fake runtime (`npm run dev:fake`), so the UI has staff, notes, items,
// dashboards and draft decisions to show without Codex. Never used with the real runtime.

export const samplePrograms = [
  CONFLICT_EXAMPLE, FOLLOW_UP_EXAMPLE,
  'root = Stack([Heading("Nothing waiting"), Text("10:00 · Q4 planning. Bring your notes. Next check at 13:00.")])',
] as const;

export const mia = "I have to leave by noon. Could we finish the review before then?";
export const erik = "Can we cover the on-call rota in our 1:1 on Friday?";

function sampleSources() {
  const root = mkdtempSync(join(tmpdir(), "kontor-records-"));
  const calendar = join(root, "work.ics");
  const inbox = join(root, "inbox");
  mkdirSync(inbox);
  const today = localDate(new Date());
  const friday = addDays(today, (5 - new Date(today).getUTCDay() + 7) % 7);
  const event = (id: string, title: string, day: string, start: string, end: string) => {
    const date = day.replaceAll("-", "");
    return ["BEGIN:VEVENT", `UID:${id}@sample.example`, `DTSTAMP:${date}T000000Z`,
      `DTSTART;TZID=Europe/Stockholm:${date}T${start}00`, `DTEND;TZID=Europe/Stockholm:${date}T${end}00`,
      `SUMMARY:${title}`, "END:VEVENT"];
  };
  writeFileSync(calendar, [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kontor//Sample//EN",
    ...event("evt-4471", "Q4 planning", today, "1000", "1100"),
    ...event("review", "Client review", today, "1030", "1115"),
    ...event("evt-4519", "1:1 with Erik", friday, "0900", "0930"),
    "END:VCALENDAR", "",
  ].join("\r\n"));
  writeFileSync(join(inbox, "mia.txt"), `From Mia\n${mia}`);
  writeFileSync(join(inbox, "erik.txt"), `From Erik\n${erik}`);
  return { calendar, inbox };
}

const RESPONSIBILITIES: Record<string, { title: string; scope: string }> = {
  "work-schedule": { title: "Work schedule", scope: "Changes, conflicts, and preparation in the work calendar." },
  "work-inbox": { title: "Work inbox", scope: "Decisions and deadlines in the work mailbox." },
  "personal-inbox": { title: "Personal inbox", scope: "Bills, renewals, deliveries, and replies in the personal mailbox." },
  portfolio: { title: "Portfolio", scope: "Holdings and watchlist events against the review rules." },
};

/** Seeds the sample office once, into an empty fake-runtime database. */
export function seedDemoOffice(office: Office, programs: readonly string[] = samplePrograms) {
  const { store, notebook } = office;
  if (store.countActive("supervisor") > 0) return;
  seedSampleStaff(store);
  const chief = store.getAgentRecord(CHIEF_OF_STAFF_ID)!;
  const responsibilities = new Map<string, string>();
  for (const agent of SAMPLE_STAFF) {
    const responsibility = store.createResponsibility({ ownerId: agent.id, ...RESPONSIBILITIES[agent.id]!, standingInstructions: "", expiresAt: null });
    responsibilities.set(agent.id, responsibility.id);
    store.createRoutine({
      ownerId: agent.id,
      responsibilityId: responsibility.id,
      title: `${responsibility.title} for the briefing`,
      trigger: { type: "briefing" },
      timezone: "Europe/Stockholm",
    });
  }

  const files = sampleSources();
  const calendar = store.createConnection({ kind: "ics_file", label: "Work calendar", path: files.calendar });
  store.grant("work-schedule", calendar.id, ["read"]);
  void verifyConnection(store, calendar.id, office.sourceContext());
  const inbox = store.createConnection({ kind: "folder", label: "Client replies", path: files.inbox, reader: "text" });
  store.grant("work-inbox", inbox.id, ["read"]);
  void verifyConnection(store, inbox.id, office.sourceContext());
  const schedule = responsibilities.get("work-schedule")!;
  const item = (key: string, title: string, detail: string, urgency: "urgent" | "today" | "this_week" | "fyi", needsOperator = true) =>
    store.upsertItem({ responsibilityId: schedule, sourceKey: key, sourceVersion: "v1", title, detail, urgency, needsOperator, expiresAt: null }).item;
  const reported = [
    item("evt-4471", "Planning overlaps your client review", "Anna moved Q4 planning to 10:00. Choose another time for Mia’s review.", "urgent"),
    item("evt-4519", "1:1 with Erik on Friday", "Erik wants to discuss the on-call rota.", "this_week"),
  ];
  for (const [index, program] of programs.slice(0, 2).entries()) {
    const source = reported[index]!;
    store.addView({ kind: "reply", title: source.title, program, decisionItemId: source.id, agentId: "work-schedule", runId: null, outside: "ask" });
  }
  store.addView({ kind: "dashboard", agentId: "work-inbox", runId: null, outside: "ask", title: "Open threads", program: DASHBOARD_EXAMPLE });
  store.markReported(reported.map((reportedItem) => reportedItem.id));
  item("evt-4390", "Vendor demo cancelled", "Tuesday 13:00 is free again.", "fyi", false);
  const runId = null;
  notebook.writeFor(chief, "demo", "conversation", {
    title: "Operator preferences",
    body: "- Briefing at 07:00 on weekdays, short.\n- Flag anything about money the same day.\n- Prefers meetings before lunch.",
    mode: "replace",
    folder: "office",
  });
  notebook.writeFor(store.getAgentRecord("work-schedule")!, "demo", "data", {
    title: "Anna Lindqvist",
    body: "Runs Q4 planning. Moves meetings at short notice; check her invites first. See [[Q4 planning]].",
    mode: "replace",
    folder: "own",
  });
  notebook.writeFor(store.getAgentRecord("work-schedule")!, "demo", "conversation", {
    title: "Q4 planning",
    body: "Recurring Monday meeting with [[Anna Lindqvist]]. The operator wants prep notes the Friday before.",
    mode: "replace",
    folder: "own",
  });
  notebook.writeFor(store.getAgentRecord("portfolio")!, "demo", "conversation", {
    title: "Review rules",
    body: "- A holding down 7% or more in a day.\n- Earnings within two days.\nSet by the operator; see [[Operator preferences]].",
    mode: "replace",
    folder: "own",
  });

  office.syncProfiles();
  seedMandates(office);
}

/**
 * Kontor: each sample supervisor's responsibility becomes a mandate, as on a real 1.0 office, and the
 * ledger and the dashboards show the same work. Receipts here have no undo: there is nothing to restore.
 */
function seedMandates(office: Office) {
  const { store, bus } = office;
  const { kontor } = store;
  const mandates = new Map(office.mandates.adoptLegacy("migration").map((mandate) => [mandate.holderId, mandate]));
  for (const mandate of mandates.values()) bus.publish({ type: "mandate", mandate });
  const schedule = mandates.get("work-schedule");
  const inbox = mandates.get("work-inbox");

  if (inbox) kontor.updateMandate(inbox.id, { level: "prepare", dailyCapUsd: 1.5 });
  kontor.updateSpace("home", { dailyCapUsd: 5 });

  const receipt = (agentId: string, mandateId: string | undefined, operation: string, level: "watch", summary: string, outcome: "done" | "asked" = "done") =>
    bus.publish({
      type: "receipt",
      receipt: kontor.addReceipt({ agentId, mandateId: mandateId ?? null, runId: null, operation, level, reversal: "none", summary, outcome }),
    });
  receipt("work-schedule", schedule?.id, "aihub:aihub_write_note", "watch", 'Wrote the note "Anna Lindqvist"');
  receipt("work-schedule", schedule?.id, "aihub:aihub_write_note", "watch", 'Wrote the note "Q4 planning"');
  receipt("work-inbox", inbox?.id, "aihub:aihub_save_dashboard", "watch", 'Saved the dashboard "Open threads"');

}

/** Starts a fake run for a random supervisor now and then, so the office has motion. */
export function startDemoActivity(office: Office, everyMs = 20_000): () => void {
  const chores = ["Checking for changes", "Reading new records", "Tidying notes", "Preparing the briefing section"];
  const timer = setInterval(() => {
    const staff = office.store.listAgents().filter((agent) => agent.role !== "chief_of_staff" && agent.state === "idle");
    const agent = staff[Math.floor(Math.random() * staff.length)];
    if (!agent) return;
    void office
      .runTask({
        agentId: agent.id,
        kind: "report",
        title: chores[Math.floor(Math.random() * chores.length)]!,
        instructions: "Demo run.",
        input: "Nothing new.",
      })
      .catch(() => {});
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}

/** The sample responder uses only the known fixture records, in order of urgency. */
export function sampleReader(store: Office["store"], programs: readonly string[] = samplePrograms) {
  return () => {
    const open = store.listItems().filter(item => item.needsOperator && (item.state === "open" || item.state === "new"));
    for (const [sourceKey, program] of [["evt-4471", programs[0]!], ["evt-4519", programs[1]!]] as const) {
      const item = open.find(item => item.sourceKey === sourceKey);
      if (item) return { title: item.title, decisionItemId: item.id, program };
    }
    return { title: "Quiet morning", program: programs[2]! };
  };
}
