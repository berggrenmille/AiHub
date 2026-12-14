import { CONFLICT_EXAMPLE, FOLLOW_UP_EXAMPLE } from "./decision.ts";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { DASHBOARD_ROOT } from "./dashboard.ts";
import { dashboardSpec } from "./dashboard-spec.ts";
import { dataToolSpecs } from "./data.ts";
import { viewLibrary, VIEW_ROOT } from "./library.ts";

// The language guide a staff member reads before writing a view (DESIGN.md › Views). OpenUI writes
// most of it from the component library: AiHub's own for views under messages, OpenUI's dashboard
// library for dashboards. AiHub adds what a view is for here and its rules. It comes from a tool
// when a staff member needs it, so runs that write no view don't carry it.

export type GuideKind = "reply" | "dashboard";

const REPLY_INTRO = [
  "# Views",
  "A view shows the operator what reads better as interface than as text: a chart, a table, a few key numbers, a list, a timeline, or cards. You write it as a short program in OpenUI Lang, described below, and hand it in with aihub_show_view. AiHub checks it, tells you what to fix if anything is wrong, and draws it with its own components under your reply.",
  'For connection setup, use root = Stack([IntegrationPicker("calendar")]) or choose "mail" or "other". The operator chooses the method and enters all configuration in Integrations.',
  "For a decision, build the working interface first. Keep the fallback sentence in the chat reply, outside the view. Omit commentary about the layout or missing components. Only use evidence and times in the request or sources. Never invent senders, messages, dates or availability. Saving is local only.",
  "Choose the smallest useful screen. For an overlap compare candidate times with the fixed event and include {time} in the editable draft. The first time is the original slot. Keep draft wording true as the operator switches times. Ask about the start and duration without promising that a constraint is met. Use 24-hour clock times. For a reply alone omit the schedule. For a quiet day use Text or Timeline. These examples illustrate structure only:",
  CONFLICT_EXAMPLE, FOLLOW_UP_EXAMPLE,
  "Write the data into the program. A view in a reply or a briefing section can't fetch anything.",
].join("\n\n");

const DASHBOARD_INTRO = [
  "# Dashboards",
  "A dashboard is a saved view the operator opens from the Dashboards tab whenever they like. You write it as a short program in OpenUI Lang, described below, and hand it in with aihub_save_dashboard. AiHub checks it and tells you what to fix if anything is wrong.",
  "A dashboard fetches fresh data from AiHub every time it opens, with Query() and the data tools listed below. They only read. You never see what they return, so write the program from their output schemas, and keep it working when a list is empty.",
  'The Chief of Staff can bind an approved service to a dashboard with the optional source argument of aihub_save_dashboard. Give its service name, read operation, fixed arguments, and mapping. Use Query("dashboard_records", {}, {records: []}) in the program. For Jira assigned to the operator, use assignee = currentUser() across projects and map the issue key and nested status fields to named fields.',
  "It is drawn with a dashboard library: KPI strips, charts over time, rankings, tables and filters, laid out in sections, rows and cards. It only shows data: it has no buttons, text blocks or forms.",
].join("\n\n");

const RULES = [
  "Keep a view small and specific: the numbers, rows, or events that matter, not everything you read.",
  "Images and pages from outside AiHub may show only once the operator clicks them. Never put the operator's data in a web address.",
  "@ToAssistant puts its message in the operator's chat box for them to send. It never sends anything by itself.",
  "@ResolveItem and @DismissItem act on items by id, as the operator would on the item's card. Use only ids from data you were given.",
  "Format dates and times from data with @Time.",
];

// The dashboard library's own rules, rewritten for AiHub: its data comes only from AiHub's data
// tools, which take a number of days rather than a date range, and a dashboard never makes data up.
const DASHBOARD_RULES = [
  "Dashboard holds an optional FilterBar first, then Sections. A Section holds Kpis strips and Rows. A Row holds Cards. Every chart, Table, Stat, Goal and KeyValues goes inside a Card's content, never straight into a Row or a Section.",
  "Use only the components listed under Component Signatures. There is no Button, Select, Text, Heading, Stack or Tabs here. A choice the operator makes is a filter. Words that explain a number go in a Card's subtitle or a Section's description.",
  "A dashboard only shows data: there are no Mutation tools, forms or refresh buttons. It fetches again each time it opens.",
  "Load every number with Query from the data tools below, and never write numbers into the program. Give each Query a default with the same shape as its result and no made-up values, such as {rows: []}, so the dashboard draws before its data arrives and when a list is empty. Read a column with a pluck, items.rows.title, and count or sum rows with the built-in functions: @Count(items.rows), @Sum(usage.rows.outputTokens).",
  "A pluck on a list of rows gives one value per row. To read one row, take it first, then its fields: today = @Last(usage.rows), then today.runs.",
  "Arrays that go together have the same length and order: labels with values, a Series' values with its previous, every Column of one Table. Pluck them from the same rows.",
  'The data tools take a number of days, not a date range. For a period filter, use PeriodPicker with values you map to days, and pass the days to each Query it should change: $period = "7d", days = {"7d": 7, "30d": 30}, then Query("office_runs", {days: days[$period]}, {rows: []}). Never use DateRangeFilter: no data tool can follow a custom range.',
  'A filter is connected only through its first argument, which takes a $variable. Put its starting value in the declaration: $period = "30d". Add a filter only when a Query or a value reads its $variable, put every dashboard-wide filter in the one FilterBar, and with no filters leave the FilterBar out. When a filter sets the period, never write a period such as "Last 30 days" in a title.',
  "Give previous values only when a Query loads them. Never repeat the current values or invent a change, and add a CompareToggle only when something has previous values.",
  'A Goal needs a target above 0. For a limit of zero, such as failed runs, show the count as a Kpi with goodWhen "down".',
  'Format dates and times from data with @Time, such as @Each(items.rows, "row", @Time(row.firstSeenAt, "ago")). A Column of kind "date" takes days such as office_usage\'s day.',
  "Never put the operator's data in a web address.",
  "Write the statements in this order: root, $variables, the values filters map to, Queries, then the FilterBar and Sections.",
];

export const REPLY_EXAMPLE = `root = Stack([title, chart, note])
title = Heading("Electricity today, SE3", 2)
chart = BarChart(["00", "01", "02", "03"], [Series("Spot price", [41.2, 38.0, 12.5, 14.1])], "Price per hour", "öre/kWh", ["02", "03"])
note = Callout("Run the dishwasher between 02:00 and 04:00: it's the cheapest stretch today.", "good")`;

export const DASHBOARD_EXAMPLE = `root = Dashboard([filters, lead, work, inbox])
$period = "7d"
days = {"7d": 7, "30d": 30, "90d": 90}
usage = Query("office_usage", {days: days[$period]}, {rows: []})
runs = Query("office_runs", {days: days[$period], limit: 1000}, {rows: []})
waiting = Query("office_items", {needsOperator: true}, {rows: []})
filters = FilterBar([PeriodPicker($period, [{value: "7d", label: "7D"}, {value: "30d", label: "30D"}, {value: "90d", label: "90D"}])])
lead = Section("", [Kpis([Kpi("Runs", @Sum(usage.rows.runs), "number"), Kpi("Failed runs", @Count(@Filter(runs.rows, "state", "==", "failed")), "number", null, "down"), Kpi("Open inbox items", @Count(waiting.rows), "number", null, "down")])])
work = Section("Work", [Row([Card("Runs per day", [TimeSeries(usage.rows.day, [Series("Runs", usage.rows.runs)], "bar", "number")], "full")])])
inbox = Section("Inbox", [Row([Card("Open inbox items", [Table([Column("Item", waiting.rows.title, "primary"), Column("Staff", waiting.rows.staff, "person"), Column("Urgency", waiting.rows.urgency, "badge", null, {urgent: "bad", today: "warning"}), Column("First seen", @Each(waiting.rows, "row", @Time(row.firstSeenAt, "ago")))])], "full")])])`;

/** Assumes the Jira mapping exposes issueKey, status, and category from each issue. */
export const KANBAN_EXAMPLE = `root = Dashboard([board])
issues = Query("dashboard_records", {}, {records: []})
tickets = @Each(issues.records, "issue", {key: issue.fields.issueKey, title: issue.title, status: issue.fields.status, category: issue.fields.category})
todo = @Filter(tickets, "category", "==", "new")
doing = @Filter(tickets, "category", "==", "indeterminate")
done = @Filter(tickets, "category", "==", "done")
board = Section("", [Row([todoCard, doingCard, doneCard])])
todoCard = Card("To do", [Table([Column("Issue", todo.key, "primary"), Column("Summary", todo.title), Column("Status", todo.status, "badge")])], "third")
doingCard = Card("In progress", [Table([Column("Issue", doing.key, "primary"), Column("Summary", doing.title), Column("Status", doing.status, "badge")])], "third")
doneCard = Card("Done", [Table([Column("Issue", done.key, "primary"), Column("Summary", done.title), Column("Status", done.status, "badge")])], "third")`;

const OPENING = /^You are an AI assistant[^\n]*\n+/;
// Parts that never apply here: streaming, and Mutation, since nothing in a view writes.
const STREAMING_SECTION = /## Hoisting & Streaming \(CRITICAL\)[\s\S]*?(?=\n## )/;
const MUTATION_SECTION = /## Mutation — Write Operations[\s\S]*?(?=\n## )/;
const MUTATION_EXAMPLE = /Example — mutation \+ refresh \+ reset[^\n]*\n```\n[\s\S]*?```\n+/;
// Parts that don't apply to the dashboard library, which has no Select, Button or forms, or to
// AiHub, where the staff member never calls the data tools and sees no results.
const DASHBOARD_REWRITES: Array<[RegExp, string]> = [
  [/## Interactive Filters[\s\S]*?(?=\n## )/, ""],
  [/## Forms[\s\S]*?(?=\n## )/, ""],
  [/## Data Workflow[\s\S]*?(?=\n## )/, ""],
  [/^- Manual refresh:[^\n]*\n(- Refresh all queries:[^\n]*\n)?/m, ""],
  [/ or Mutation\(\) for write operations\. The LLM decides which is appropriate based on the tool's purpose\./, "."],
  [/ in Query\(\) and Mutation\(\) calls\./, " in Query() calls."],
  // A dashboard never makes data up.
  [/ If the user asks for functionality that doesn't match any available tool, use realistic mock data instead of fabricating a tool call\./, " If the operator asks for something no tool returns, say so instead of making data up."],
];

/** The guide for writing a view in a reply or briefing section, or a dashboard. */
export function viewGuide(kind: GuideKind): string {
  const dashboard = kind === "dashboard";
  let language = (
    dashboard
      ? generateSystemPrompt({
          library: dashboardSpec,
          promptOptions: { bindings: true, toolCalls: true, tools: dataToolSpecs(), toolExamples: [DASHBOARD_EXAMPLE, KANBAN_EXAMPLE], additionalRules: DASHBOARD_RULES },
        })
      : viewLibrary.prompt({ bindings: true, toolCalls: false, examples: [REPLY_EXAMPLE], additionalRules: RULES })
  )
    // The language's own opening says the whole response is a program; here the program goes into a tool call.
    .replace(OPENING, "")
    .replace(STREAMING_SECTION, "")
    .replace(MUTATION_SECTION, "")
    .replace(MUTATION_EXAMPLE, "");
  if (dashboard) for (const [part, instead] of DASHBOARD_REWRITES) language = language.replace(part, instead);
  const root = dashboard ? DASHBOARD_ROOT : VIEW_ROOT;
  return `${dashboard ? DASHBOARD_INTRO : REPLY_INTRO}\n\n# OpenUI Lang\n\nEvery program starts with \`root = ${root}([...])\`.\n\n${language.replace(/\n{3,}/g, "\n\n").trim()}\n`;
}
