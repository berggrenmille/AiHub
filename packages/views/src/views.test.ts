import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { decisionPlan, parseView, conflict, CONFLICT_EXAMPLE, FOLLOW_UP_EXAMPLE, checkView, DASHBOARD_EXAMPLE, formatTime, REPLY_EXAMPLE, viewGuide, viewLanguage, VIEW_PROGRAM_LIMIT } from "./index.ts";

describe("Checking a view", () => {
  it("validates the proposed times and prevents decisions in read-only dashboards", () => {
    for (const program of [CONFLICT_EXAMPLE, FOLLOW_UP_EXAMPLE]) {
      assert.deepEqual(checkView(program, { fetches: false }).problems, []);
      assert.ok(checkView(program, { fetches: true }).problems.length);
    }
    const plan = decisionPlan(parseView(CONFLICT_EXAMPLE))!;
    assert.match(conflict(plan, "10:30")!, /30 min/);
    assert.equal(conflict(plan, "11:00"), null);
    assert.match(conflict(plan, "11:30")!, /15 min/);
    assert.ok(checkView(CONFLICT_EXAMPLE.replace("11:00\",\"11:30", "10:45\",\"11:30"), { fetches: false }).problems.length);
  });
  it("passes the guide's own examples", () => {
    assert.deepEqual(checkView(REPLY_EXAMPLE, { fetches: false }), { problems: [], notes: [] });
    assert.deepEqual(checkView(DASHBOARD_EXAMPLE, { fetches: true }), { problems: [], notes: [] });
  });

  it("says what to fix: unknown components, missing arguments, and names never defined", () => {
    const { problems } = checkView(`root = Stack([pie, stat, later])\npie = PieChart([1, 2])\nstat = Stat("Open")`, { fetches: false });
    assert.equal(problems.length, 3);
    assert.match(problems[0]!, /later/);
    assert.match(problems.join("\n"), /pie: Unknown component "PieChart"/);
    assert.match(problems.join("\n"), /stat: missing required field "\/value"/);
  });

  it("refuses a program without a root, an empty one, and one that is too long", () => {
    assert.match(checkView(`title = Heading("Hi")`, { fetches: false }).problems.join("\n"), /root/);
    assert.deepEqual(checkView("  ", { fetches: false }).problems, ["The program is empty."]);
    assert.match(checkView(`root = Stack([Text("${"x".repeat(VIEW_PROGRAM_LIMIT)}")])`, { fetches: false }).problems[0]!, /at most/);
  });

  it("notes a part nothing shows, without refusing the view", () => {
    const check = checkView(`root = Stack([a])\na = Text("Shown")\nb = Text("Not shown")`, { fetches: false });
    assert.deepEqual(check.problems, []);
    assert.match(check.notes[0]!, /b/);
  });

  it("lets only a dashboard fetch, and only with AiHub's data tools", () => {
    const fetching = `root = Stack([t])\nitems = Query("office_items", {}, {rows: []})\nt = Text("Items: " + @Count(items.rows))`;
    assert.deepEqual(checkView(fetching, { fetches: true }).problems, []);
    assert.match(checkView(fetching, { fetches: false }).problems[0]!, /can't fetch data/);
    const elsewhere = `root = Stack([t])\nmail = Query("send_email", {}, {})\nt = Text("x")`;
    assert.match(checkView(elsewhere, { fetches: true }).problems[0]!, /no data tool "send_email"/);
  });

  it("checks a query's arguments as far as the program writes them out", () => {
    const query = (tool: string, args: string) => checkView(`root = Stack([t])\nq = Query("${tool}", ${args}, {rows: []})\nt = Text("" + @Count(q.rows))`, { fetches: true }).problems;
    assert.deepEqual(query("office_assignments", `{staff: "Nora", days: 7, limit: 3}`), []);
    assert.deepEqual(query("office_usage", `{days: 7, limit: 3}`), [`q: office_usage takes no argument "limit". It takes days.`]);
    assert.deepEqual(query("office_staff", `{staff: "Nora"}`), [`q: office_staff takes no argument "staff". It takes none.`]);
    assert.match(query("office_items", `{days: 0}`).join("\n"), /^q: office_items "days": /);
    assert.match(query("office_items", `{states: ["closed"]}`).join("\n"), /"states"/);
    assert.match(query("source_records", `{}`).join("\n"), /"source"/);
    // A value the page works out, such as from a filter, is checked when the dashboard opens.
    assert.deepEqual(checkView(`$who = "Nora"\nroot = Stack([f, t])\nf = Select($who, ["Nora", "Vera"], "Who")\nq = Query("office_items", {staff: $who, states: [$who]}, {rows: []})\nt = Text("" + @Count(q.rows))`, { fetches: true }).problems, []);
  });

  it("refuses anything that writes", () => {
    const writing = `root = Stack([b])\nsave = Mutation("office_items", {})\nb = Button("Save", @Run(save))`;
    assert.ok(checkView(writing, { fetches: true }).problems.some((problem) => /Mutation/.test(problem)));
  });
});

describe("Checking a dashboard written with the dashboard library", () => {
  const card = (content: string) => `root = Dashboard([s])\ns = Section("Work", [Row([Card("Runs", [${content}])])])\nruns = Query("office_runs", {}, {rows: []})`;

  it("reads a program by its root: Dashboard for the library, Stack for AiHub's own components", () => {
    assert.equal(viewLanguage(DASHBOARD_EXAMPLE), "dashboard");
    assert.equal(viewLanguage(`$x = 1\nroot = Dashboard([])`), "dashboard");
    assert.equal(viewLanguage(REPLY_EXAMPLE), "view");
  });

  it("checks it against the library's components", () => {
    assert.deepEqual(checkView(card(`Stat(@Count(runs.rows))`), { fetches: true }), { problems: [], notes: [] });
    assert.match(checkView(card(`Button("Refresh")`), { fetches: true }).problems.join("\n"), /Button/);
    // AiHub's own components aren't in it, nor the other way round.
    assert.match(checkView(card(`Text("hi")`), { fetches: true }).problems.join("\n"), /Text/);
    assert.match(checkView(`root = Stack([k])\nk = Kpis([Kpi("Runs", 3)])`, { fetches: true }).problems.join("\n"), /Kpis/);
  });

  it("checks its queries as in any dashboard, and refuses writing", () => {
    const tool = (name: string) => checkView(`root = Dashboard([s])\ns = Section("", [Kpis([Kpi("n", @Count(q.rows))])])\nq = Query("${name}", {}, {rows: []})`, { fetches: true }).problems;
    assert.deepEqual(tool("office_items"), []);
    assert.match(tool("run_sql").join("\n"), /no data tool "run_sql"/);
    const writing = `root = Dashboard([s])\ns = Section("", [Kpis([Kpi("n", 1)])])\nsave = Mutation("office_items", {})`;
    assert.ok(checkView(writing, { fetches: true }).problems.some((problem) => /Mutation/.test(problem)));
  });

  it("keeps it to saved dashboards", () => {
    assert.match(checkView(card(`Stat(3)`).replace(/\nruns = .*/, ""), { fetches: false }).problems[0]!, /for saved dashboards/);
  });

  it("still passes a dashboard written with AiHub's own components, as older ones are", () => {
    const older = `root = Stack([title, table])\ntitle = Heading("Open items", 1)\nitems = Query("office_items", {needsOperator: true}, {rows: []})\ntable = Table([Col("Item", items.rows.title), Col("First seen", @Each(items.rows, "row", @Time(row.firstSeenAt, "ago")))])`;
    assert.deepEqual(checkView(older, { fetches: true }), { problems: [], notes: [] });
  });

  it("checks against the library AiHub installed: dashboard-spec.json is written from it", async () => {
    // Loading the library takes a while: it brings React and its charts.
    const { dashboardSpecText } = await import("../scripts/dashboard-spec.ts");
    const written = readFileSync(new URL("./dashboard-spec.json", import.meta.url), "utf8");
    assert.ok(written === dashboardSpecText(), "dashboard-spec.json is out of date: run npm run dashboard-spec -w @aihub/views");
  });
});

describe("The language guide", () => {
  it("explains views in AiHub's terms, without the parts that don't apply", () => {
    const guide = viewGuide("reply");
    assert.match(guide, /aihub_show_view/);
    assert.match(guide, /root = Stack/);
    assert.doesNotMatch(guide, /ENTIRE response/);
    assert.doesNotMatch(guide, /Hoisting & Streaming/);
    assert.doesNotMatch(guide, /office_items/);
  });

  it("teaches the dashboard library for a dashboard, with the data tools and no writing", () => {
    const guide = viewGuide("dashboard");
    assert.match(guide, /aihub_save_dashboard/);
    assert.match(guide, /root = Dashboard/);
    assert.match(guide, /Kpis\(items: Kpi\[\]\)/);
    assert.match(guide, /@Time\(/);
    assert.match(guide, /office_items\(/);
    assert.match(guide, /source_records\(/);
    assert.doesNotMatch(guide, /## Mutation|Mutation\(\)|## Forms|Select\(|Button\(/);
    // Staff never see what a data tool returns, and a dashboard never makes data up.
    assert.doesNotMatch(guide, /inspect the real data|mock data|run_sql/);
  });
});

describe("@Time", () => {
  it("says how long ago, or formats a date", () => {
    const now = Date.parse("2026-11-09T12:00:00Z");
    assert.equal(formatTime("2026-11-09T09:00:00Z", "ago", now), "3 h ago");
    assert.equal(formatTime("2026-11-09T11:59:40Z", "ago", now), "just now");
    assert.equal(formatTime("2026-11-06T12:00:00Z", "ago", now), "3 d ago");
    assert.equal(formatTime("not a date", "date", now), "not a date");
  });
});
