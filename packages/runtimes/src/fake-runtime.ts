import { appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CONFLICT_EXAMPLE, FOLLOW_UP_EXAMPLE, DASHBOARD_EXAMPLE, REPLY_EXAMPLE } from "@aihub/views";
import { FAKE_MAIL_URL, FakeConnectors } from "./fake-connectors.ts";
import {
  ContextUnavailableError,
  type AccountSignIn,
  type AgentRuntime,
  type ContextOptions,
  type ModelOption,
  type RunTurnOptions,
  type RuntimeAccount,
  type TurnResult,
  type UsageLimits,
} from "./types.ts";

type Responder = (input: string, options: RunTurnOptions) => Promise<TurnResult>;

/** Echoes the input back in a few streamed pieces. */
export const echo: Responder = async (input, options) => {
  const text = `Echo: ${input}`;
  for (const piece of text.match(/.{1,8}/gs) ?? []) options.onEvent?.({ type: "delta", text: piece });
  return { status: "completed", text, error: null, usage: { inputTokens: 10, cachedInputTokens: 4, outputTokens: 2 } };
};

/**
 * For working on the UI without Codex (`AIHUB_RUNTIME=fake`): streams slowly enough to watch,
 * and calls the first offered tool when the message asks for it, such as "who is on staff? use a tool".
 */
type SampleDecision = { title: string; program: string; decisionItemId?: number };
type ReadSample = () => SampleDecision | null;
export const demo: Responder = (input, options) => sampleTurn(input, options);
async function sampleTurn(input: string, options: RunTurnOptions, read?: ReadSample): Promise<TurnResult> {
  if (/^Today is \S+\. The numbers cover the \d+ days/.test(input)) return review(input, options);
  // Staff notes come first in the input, so the meeting setting is found on its own line.
  if (/^A meeting .* called: /m.test(input)) return meetingTurn(input, options);
  // A briefing section: file a plain report from the collected records, so the office gets items.
  // A chat can quote source data too, such as a preview, so only a JSON block counts.
  const records = parseRecords(/BEGIN SOURCE DATA\n([\s\S]*?)\nEND SOURCE DATA/.exec(input)?.[1]);
  if (records) {
    // A calendar's overlaps, or for a folder the first few records that are new or changed.
    const overlaps = records
      .filter((record) => record.overlapsWith?.length)
      .map((record) => ({
        title: `${record.title} overlaps ${record.overlapsWith![0]!.split(",")[0]}`,
        detail: `${record.when ?? ""}. The fake runtime flags every overlap.`,
        urgency: "this_week",
        needsOperator: true,
        sourceRef: record.id,
      }));
    const changed = records
      .filter((record) => record.change === "new" || record.change === "changed")
      .slice(0, 3)
      .map((record) => ({ title: `${record.change === "new" ? "New" : "Changed"}: ${record.title}`, detail: "The fake runtime flags the first few new or changed records.", urgency: "fyi", needsOperator: false, sourceRef: record.id }));
    const items = [...overlaps, ...changed];
    if (items.length > 0) {
      // A view on the section, so the briefing shows one without Codex.
      const entries = items.map((item) => `ListItem(${JSON.stringify(item.title)}, ${JSON.stringify(item.detail)}, null, "warn")`);
      const program = `root = Stack([Heading("Worth a look", 2), List([${entries.join(", ")}])])`;
      await options.onToolCall({ name: "aihub_show_view", arguments: { title: "Worth a look", program } });
    }
    const outcome = await options.onToolCall({ name: "aihub_submit_report", arguments: { summary: `${records.length} records, ${items.length} worth a look.`, items } });
    return { status: "completed", text: outcome.text, error: null, usage: { inputTokens: 900, cachedInputTokens: 0, outputTokens: 30 } };
  }
  // The Chief of Staff's overview of the briefing: the sections themselves show on the Today page.
  if (/^Section 1: /m.test(input)) return { status: "completed", text: overview(input), error: null, usage: { inputTokens: 1500, cachedInputTokens: 0, outputTokens: 40 } };
  const delegated = await delegate(input, options);
  let text = delegated ?? `This is the fake runtime, so nobody is thinking. You said: “${input}”`;
  const lastLine = input.trim().split("\n").at(-1) ?? "";
  // "Call a meeting about …": the Chief of Staff calls one with every supervisor. Nobody else can.
  const called =
    delegated === null && /\bmeeting\b/i.test(lastLine)
      ? await options.onToolCall({ name: "aihub_call_meeting", arguments: { agenda: lastLine.replace(/^.*?\bmeeting\b\s*(about|on)?\s*/i, "") || lastLine } })
      : null;
  if (called?.ok) {
    text = "I've called a meeting with everyone. Its conclusion comes to you as a card.";
  } else if (delegated === null && /\b(clash|conflict|follow.up|quiet morning|what needs me)\b/i.test(lastLine)) {
    const requested = /what needs me/i.test(lastLine) && read ? read() : undefined;
    const quiet = requested === null || /quiet morning/i.test(lastLine);
    const follow = /follow.up/i.test(lastLine);
    const title = quiet ? "Quiet morning" : follow ? "Friday’s agenda" : "Client review";
    const program = quiet ? 'root = Stack([Heading("Nothing waiting"), Text("10:00 · Q4 planning. Bring your notes. Next check at 13:00.")])'
      : follow ? FOLLOW_UP_EXAMPLE : CONFLICT_EXAMPLE;
    const result = await options.onToolCall({ name: "aihub_show_view", arguments: requested ?? { title, program } });
    text = result.ok ? `Sample · ${requested?.title ?? title}` : "I couldn’t prepare that preview.";
  } else if (delegated === null && /\bdashboard\b/i.test(lastLine)) {
    // Views, without Codex: "make me a dashboard", or "show me a chart".
    const outcome = await options.onToolCall({ name: "aihub_save_dashboard", arguments: { title: "The office at a glance", program: DASHBOARD_EXAMPLE } });
    text = outcome.ok ? "The office at a glance shows runs and open inbox items." : "I couldn’t save the dashboard.";
  } else if (delegated === null && /\b(chart|view)\b/i.test(lastLine)) {
    const outcome = await options.onToolCall({ name: "aihub_show_view", arguments: { title: "Electricity today", program: REPLY_EXAMPLE } });
    text = outcome.ok ? "Electricity is cheapest early in the morning." : "I couldn’t draw the chart.";
  } else if (delegated === null && /\bweb search\b/i.test(lastLine)) {
    // "Give Elin and Nils web search": an office change, made at once or left on a card for the operator.
    const roster = await options.onToolCall({ name: "aihub_get_roster", arguments: {} });
    const staff = roster.ok ? (JSON.parse(roster.text) as Array<{ name: string; role: string }>).filter((one) => one.role === "supervisor") : [];
    const named = staff.filter((one) => new RegExp(`\\b${one.name}\\b`, "i").test(lastLine));
    const outcome = !staff.length ? { ok: false, text } : await options.onToolCall({
      name: "aihub_change_staff",
      arguments: {
        staff: (named.length ? named : staff).map((one) => one.name),
        change: "web_search",
        webSearch: { allow: !/\b(take|remove|revoke)\b/i.test(lastLine), live: /\blive\b/i.test(lastLine) },
        reason: "You asked for it.",
      },
    });
    text = !outcome.ok ? outcome.text : outcome.text.startsWith("Done") ? "Done. It holds from their next run, and you can undo it on the receipt." : "That one waits for you on the card.";
  } else if (delegated === null && /tool/i.test(input)) {
    const outcome = await options.onToolCall({ name: "aihub_get_roster", arguments: {} });
    text += `

The roster tool returned: ${outcome.text}`;
  }
  for (const piece of text.match(/.{1,6}/gs) ?? []) {
    options.onEvent?.({ type: "delta", text: piece });
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  return { status: "completed", text, error: null, usage: { inputTokens: 1200, cachedInputTokens: 800, outputTokens: 40 } };
};

/** A short overview from the sections' new items: how many need the operator, and the first of them. */
function overview(input: string): string {
  const sections = input.match(/^Section \d+: /gm)?.length ?? 0;
  const needs = [...input.matchAll(/"title": "([^"]+)",[^}]*?"needsOperator": true/g)].map((match) => match[1]!);
  const from = `The fake runtime wrote this from ${sections} section${sections === 1 ? "" : "s"}.`;
  if (!needs.length) return `Nothing new needs you this morning. ${from}`;
  return `${needs.length} new item${needs.length === 1 ? " needs" : "s need"} you; start with ${needs[0]}. ${from}`;
}

/**
 * A staff review: proposes narrower standing instructions for the first supervisor a sign names, or
 * for the first supervisor when the operator asked, so the fake office shows a card.
 */
async function review(input: string, options: RunTurnOptions): Promise<TurnResult> {
  const usage = { inputTokens: 1500, cachedInputTokens: 0, outputTokens: 60 };
  const names = [...input.matchAll(/^## ([^,\n]+),/gm)].map((match) => match[1]!);
  const signs = input.split("\nSupervisors:")[0] ?? "";
  const name = names.find((candidate) => signs.includes(candidate)) ?? (signs.includes("asked for this review") ? names[0] : undefined);
  if (!name) return { status: "completed", text: "NOTHING TO SUGGEST", error: null, usage };
  const outcome = await options.onToolCall({
    name: "aihub_propose_staff_change",
    arguments: {
      supervisor: name,
      change: "instructions",
      standingInstructions: "Report only what needs the operator this week. Leave routine changes out.",
      reason: `The fake runtime suggests narrowing what ${name} reports.`,
    },
  });
  const text = outcome.ok ? `I suggest narrowing what ${name} reports, so fewer findings need dismissing.` : "NOTHING TO SUGGEST";
  return { status: "completed", text, error: null, usage };
}

/**
 * A meeting turn. A supervisor with open items speaks about the first one and passes otherwise. The
 * chair gives the first person in the room another round, then concludes with a task for them.
 */
async function meetingTurn(input: string, options: RunTurnOptions): Promise<TurnResult> {
  const usage = { inputTokens: 1100, cachedInputTokens: 600, outputTokens: 40 };
  const reply = async (text: string): Promise<TurnResult> => {
    // Each turn takes a moment, so the office has time to show everyone at the meeting table.
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    for (const piece of text.match(/.{1,6}/gs) ?? []) {
      options.onEvent?.({ type: "delta", text: piece });
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    return { status: "completed", text, error: null, usage };
  };
  // What was said earlier can quote either line, so the last one decides whose turn this is.
  const turnAt = input.lastIndexOf("It's your turn, ");
  const chairAt = Math.max(input.lastIndexOf(" just ended."), input.lastIndexOf("so it is set aside"));
  const speaker = turnAt > chairAt ? /It's your turn, ([^.]+)\./.exec(input.slice(turnAt))?.[1] : undefined;
  if (speaker) {
    const items = /BEGIN OPEN ITEMS DATA\n([\s\S]*?)\nEND OPEN ITEMS DATA/.exec(input)?.[1];
    const first = items ? (JSON.parse(items) as Array<{ title: string }>)[0] : undefined;
    if (!first) {
      await options.onToolCall({ name: "aihub_pass", arguments: {} });
      return { status: "completed", text: "", error: null, usage };
    }
    return reply(`From my desk: “${first.title}” is the one to settle first. The fake runtime has no opinion beyond that.`);
  }
  const room = (/In the room: the operator, [^,]+, (.+)\.\n/.exec(input)?.[1] ?? "").split(", ").map((entry) => entry.replace(/ \(.*\)$/, ""));
  const first = room[0];
  if (first && /Round 1 of at most \d+ just ended/.test(input)) {
    const asked = await options.onToolCall({ name: "aihub_next_round", arguments: { speakers: [first] } });
    if (asked.ok) return reply(`${first}, what would you do about it?`);
  }
  const concluded = await options.onToolCall({
    name: "aihub_conclude_meeting",
    arguments: {
      summary: "The fake runtime heard the room and sums it up in a line.",
      decisions: ["Keep the week as planned, and look again on Friday."],
      tasks: first ? [{ to: first, title: "Check what was raised", deliverable: "Go through what came up in the meeting and report back what needs the operator." }] : [],
    },
  });
  return reply(concluded.ok ? "Thanks, everyone. The conclusion goes to the operator." : "Thanks, everyone.");
}

const HELPER_NAMES = ["Pip", "Juno", "Otto", "Wren"];
const TOOLSMITH_NAMES = ["Ada", "Linus", "Grace", "Alan"];
const SUPERVISOR_NAMES = ["Ines", "Hugo", "Maja", "Sixten"];

/** The fake toolsmith's reader: one record per line, split on tabs, semicolons, or runs of spaces. */
const LINE_READER = String.raw`function read(file) {
  return file.text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const parts = line.split(/\t|;|\s{2,}/).map((part) => part.trim()).filter(Boolean);
      const fields = {};
      parts.forEach((part, index) => { fields["column " + (index + 1)] = part; });
      return { key: line, title: parts.slice(0, 3).join(" · "), fields };
    });
}`;

const SAMPLE_EXPORT = "# Exported 2026-11-07\n2026-11-02  ICA Maxi  -412,50\n2026-11-03  Salary  25 000,00\n2026-11-04  Vattenfall  -1 180,00\n";

type SourceRecord = { id: string; title: string; change?: string; when?: string; overlapsWith?: string[] };

function parseRecords(data: string | undefined): SourceRecord[] | null {
  if (!data) return null;
  try {
    const parsed: unknown = JSON.parse(data);
    return Array.isArray(parsed) ? (parsed as SourceRecord[]) : null;
  } catch {
    return null;
  }
}

/**
 * Delegation for the fake office, so the UI shows it without Codex. In chat, "ask Elin when …" asks
 * a colleague and "give Elin a task: …" assigns one; mention a helper and the supervisor recruits a
 * worker, and accepts its work in the follow-up. Returns null when the input calls for none of it.
 */
async function delegate(input: string, options: RunTurnOptions): Promise<string | null> {
  const call = (name: string, args: object) => options.onToolCall({ name, arguments: args });
  const between = (marker: string) => new RegExp(`BEGIN ${marker} DATA\\n([\\s\\S]*?)\\nEND ${marker} DATA`).exec(input)?.[1] ?? "";

  // A toolsmith's reader came back: propose the supervisor who will use it.
  const reader = /delivered "Reader: ([^"]+)"/.exec(input)?.[1];
  if (reader && between("DELIVERABLE")) {
    for (const name of SUPERVISOR_NAMES) {
      const proposed = await call("aihub_propose_supervisor", {
        profile: { name, title: `${reader} Supervisor`, description: `Watches the ${reader} folder and reports what stands out.`, workingStyle: "Brief." },
        responsibility: { title: reader, scope: `Files in the ${reader} folder.` },
        source: { kind: "folder", label: reader, reader },
        model: { id: "fake-light", effort: "medium", why: "Reading one folder is light work." },
        reason: "The reader is ready, so someone can watch the folder.",
      });
      if (proposed.ok) return `The ${reader} reader is ready. I've proposed ${name} to watch the folder: pick it on the card, preview what the reader finds, and approve.`;
    }
  }
  // A chat follow-up: pass on what came back.
  const back = between("ANSWER") || between("DELIVERABLE");
  if (back) return `Here's what came back: ${back.split("\n")[0]}`;
  // Answering a colleague.
  // Answers and work take a few seconds, so the office has time to show the visit or the worker.
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  if (input.includes("asks you a question")) {
    await pause(4_000);
    return `Nothing in my records stands in the way of that. (A fake answer to “${between("QUESTION").slice(0, 80)}”.)`;
  }
  // A toolsmith writes its reader: test it on the samples, then hand it in.
  if (/hands you a task: Reader: /.test(input)) {
    await pause(3_000);
    const tested = await call("aihub_test_reader", { code: LINE_READER });
    if (!tested.ok) return tested.text;
    await pause(3_000);
    const submitted = await call("aihub_submit_reader", { code: LINE_READER, notes: "One record per line, split on tabs, semicolons, or wide spaces. Lines starting with # are skipped." });
    return submitted.ok ? "Each line becomes a record, with its columns as fields. It can't tell a header row from data. (A fake reader.)" : submitted.text;
  }
  // A task: a supervisor asked for a helper recruits one; anyone else, workers included, does the work.
  if (input.includes("hands you a task")) {
    const task = between("TASK");
    const fromChief = input.includes("(Chief of Staff) hands you a task");
    if (fromChief && /helper|worker/i.test(task)) {
      for (const name of HELPER_NAMES) {
        const recruit = { name, title: "Helper", description: "Goes through the records for one task.", taskTitle: "Go through the records", task };
        // Share the work calendar when the supervisor has it; recruit without a source otherwise.
        const hired = (await call("aihub_recruit_worker", { ...recruit, sources: ["Work calendar"] })).ok || (await call("aihub_recruit_worker", recruit)).ok;
        if (hired) return `${name} is on it.`;
      }
    }
    await pause(fromChief ? 2_000 : 8_000);
    return `Done: ${task.split("\n")[0]?.slice(0, 120)} (A fake deliverable.)`;
  }
  // Following up a task: accept every worker's work, then deliver.
  if (input.includes("BEGIN RESULT DATA")) {
    for (const [, worker] of input.matchAll(/^(\w+)'s work on "/gm)) await call("aihub_review_work", { worker, verdict: "accept" });
    return "Checked the team's work. (A fake deliverable.)";
  }
  // The operator's request in chat.
  const message = input.includes("The operator's new message:\n") ? input.split("The operator's new message:\n").at(-1)! : input.slice(input.lastIndexOf("\n\n") + 1).trim();
  // The Chief of Staff composing a briefing, whose sections name their sources, such as "Inbox".
  const composing = /^Section \d+: /m.test(input);
  // "Let Ines send replies": more operations for a supervisor, the sending an unsafe grant.
  const letSend = composing ? null : /\blet (\w+) (?:also )?send\b/i.exec(message);
  if (letSend) {
    const proposed = await call("aihub_propose_staff_change", {
      supervisor: letSend[1],
      change: "operations",
      operations: [{ service: "Fake mail", operation: "send_message", why: "To send replies you ask for." }],
      reason: "You asked for it.",
    });
    return proposed.ok ? `I've proposed letting ${letSend[1]} send mail. It's unsafe, so it needs your tick on the card.` : proposed.text;
  }
  const ask = /\bask (\w+)\b/i.exec(message);
  if (ask) {
    const outcome = await call("aihub_ask_colleague", { colleague: ask[1], question: message });
    return outcome.ok ? `I've asked ${ask[1]}.` : outcome.text;
  }
  const commission = /\b(?:write|commission) a reader for (?:my |the )?([\w ]+?)(?:[.:,?!]|$)/i.exec(message);
  if (commission) {
    const name = commission[1]!.trim().replace(/^\w/, (first) => first.toUpperCase());
    for (const toolsmith of TOOLSMITH_NAMES) {
      const outcome = await call("aihub_commission_reader", {
        name,
        format: `${message}\nOne transaction per line: date, text, and amount, separated by two or more spaces. Lines starting with # are comments.`,
        pattern: "*.txt",
        samples: [{ name: "sample.txt", text: SAMPLE_EXPORT }],
        toolsmith,
      });
      if (outcome.ok) return `${toolsmith} is writing a reader for ${name}.`;
      if (!/already called/.test(outcome.text)) return outcome.text;
    }
  }
  // "Look into my mail": the Chief of Staff reads the account to set staff up, after asking once.
  if (!composing && /\blook into (?:my )?mail\b/i.test(message)) {
    const looked = await call("aihub_look_into_service", { service: "Fake mail", operation: "list_messages", arguments: { limit: 5 } });
    return looked.ok ? `I had a look: ${looked.text.split("\n")[0]}` : looked.text;
  }
  // "Set up a team for my app at C:\code\app": an engineer and a reviewer, the project by its path, on one card.
  const team = composing ? null : /\bset (?:me )?up a team\b(?:.*?\bat ([^\s,]+))?/i.exec(message);
  if (team) {
    const member = (name: string, title: string, description: string) => ({
      profile: { name, title, description, workingStyle: "Brief." },
      responsibility: { title, scope: description },
      model: { id: "fake-standard", effort: "high", why: "Planning changes takes judgment." },
      reason: "You asked for it.",
    });
    // The fake can't see the roster, so it tries pairs of names until one is free.
    for (let at = 0; at + 1 < SUPERVISOR_NAMES.length; at += 2) {
      const [engineer, reviewer] = [SUPERVISOR_NAMES[at]!, SUPERVISOR_NAMES[at + 1]!];
      const proposed = await call("aihub_propose_team", {
        members: [member(engineer, "Engineer", "Plans and carries out changes in your app."), member(reviewer, "Reviewer", "Reviews the changes before you see them.")],
        projects: [{ name: "My app", ...(team[1] && { path: team[1] }), access: [{ member: engineer, access: "run" }, { member: reviewer, access: "read" }] }],
        workerModel: { id: "fake-light", effort: "medium", why: "Helpers do bounded pieces." },
        reason: "An engineer to do the work and a reviewer to check it.",
      });
      if (proposed.ok) return /so it.s done/.test(proposed.text) ? "Done: the team is set up, as the card shows." : "Here's the team I'd set up. Approve it on the card.";
      if (!/already called/i.test(proposed.text)) return proposed.text;
    }
    return "Everyone I'd propose is already on staff.";
  }
  // Mail: connect the fake mail service, then a supervisor that watches the inbox.
  if (!composing && /\b(inbox|e-?mail|mail)\b/i.test(message)) return mail(message, call);
  // "Watch my reading list": a supervisor for a folder, on the built-in reader its words suggest.
  const watch = /\bwatch (?:my |the )?([\w ]+?)(?: folder)?(?:[.:,?!]|$)/i.exec(message);
  if (watch) {
    const label = watch[1]!.trim().replace(/^\w/, (first) => first.toUpperCase());
    const reader = /\bcsv\b/i.test(message) ? "csv" : /\bjson\b/i.test(message) ? "json" : /\btext\b/i.test(message) ? "text" : "markdown";
    for (const name of SUPERVISOR_NAMES) {
      const proposed = await call("aihub_propose_supervisor", {
        profile: { name, title: "Watcher", description: `Watches the ${label} folder and reports what's new.`, workingStyle: "Brief." },
        responsibility: { title: label, scope: `Files in the ${label} folder.` },
        source: { kind: "folder", label, reader },
        model: { id: "fake-light", effort: "medium", why: "Watching a folder is light work." },
        reason: `You asked for someone to watch ${label}.`,
      });
      if (proposed.ok) return `I've proposed ${name} to watch ${label}, reading the files as ${reader}. Pick the folder on the card and approve.`;
      if (!/already/i.test(proposed.text)) return proposed.text;
    }
  }
  const assign = /\b(?:give|assign) (\w+) a task\b(?: in ([\w.-]+))?/i.exec(message);
  if (assign) {
    const outcome = await call("aihub_assign_task", {
      colleague: assign[1],
      title: assign[2] ? `Notes for ${assign[2]}` : "A task from the operator",
      deliverable: message,
      ...(assign[2] && { project: assign[2] }),
    });
    return outcome.ok ? `${assign[1]} is on it.` : outcome.text;
  }
  return null;
}

/**
 * Mail in the fake office. For the Chief of Staff: propose the fake mail service, then once it is
 * signed in, a supervisor that reads the inbox and may search it and send replies, the sending an
 * unsafe grant. For a supervisor with the grants: search the mail, or send a reply.
 */
async function mail(message: string, call: (name: string, args: object) => Promise<{ ok: boolean; text: string }>): Promise<string> {
  const send = /\b(?:send|reply|write)\b.*?\b(?:to\s+)?([\w.+-]+@[\w.-]+)/i.exec(message);
  if (send) {
    const sent = await call("aihub_use_service", {
      service: "Fake mail",
      operation: "send_message",
      arguments: { to: send[1], subject: "A reply from your office", body: "This is the fake runtime, replying for the operator." },
    });
    return sent.ok && !sent.text.includes("answered with an error") ? `Sent a reply to ${send[1]}.` : `I couldn't send that: ${sent.text.split("\n")[0]}`;
  }
  const search = /\bsearch (?:my |the )?(?:inbox|e-?mail|mail) for (.+?)[.?!]?$/i.exec(message);
  if (search) {
    const found = await call("aihub_use_service", { service: "Fake mail", operation: "search_messages", arguments: { query: search[1] } });
    return found.ok ? `Here's what I found: ${(found.text.split("BEGIN SOURCE DATA\n")[1] ?? "").slice(0, 300)}` : `I can't search the mail: ${found.text}`;
  }
  const listed = await call("aihub_list_services", {});
  if (!listed.ok) return listed.text;
  const line = listed.text.split("\n").find((candidate) => candidate.startsWith("- Fake mail:"));
  if (!line) {
    const proposed = await call("aihub_propose_service", { kind: "remote_mcp", name: "Fake mail", url: FAKE_MAIL_URL, reason: "You asked for help with your mail." });
    return proposed.ok ? "I've proposed connecting your mail. Approve it on the card and sign in, then ask me again." : proposed.text;
  }
  if (!line.includes("Connected.")) return "Your mail isn't signed in yet. Sign in from its card, then ask me again.";
  for (const name of SUPERVISOR_NAMES) {
    const proposed = await call("aihub_propose_supervisor", {
      profile: { name, title: "Mail Supervisor", description: "Watches the inbox and reports what needs you.", workingStyle: "Brief." },
      responsibility: { title: "Inbox", scope: "New mail in the inbox. Newsletters and receipts only when they need you." },
      source: {
        kind: "service",
        label: "Inbox",
        service: "Fake mail",
        operation: "list_messages",
        arguments: { limit: 20 },
        mapping: { list: "messages", key: "id", title: "subject", time: "received_at", link: "url" },
      },
      operations: [
        { service: "Fake mail", operation: "search_messages", why: "To look up earlier mail when you ask about it." },
        { service: "Fake mail", operation: "send_message", why: "To send replies you ask for." },
      ],
      model: { id: "fake-light", effort: "medium", why: "Reading mail is light work." },
      reason: "You asked for someone to watch your inbox.",
    });
    if (proposed.ok) return `I've proposed ${name} to watch your inbox. Sending replies is an unsafe grant, so it needs your tick on the card.`;
    if (!/already/i.test(proposed.text)) return proposed.text;
  }
  return "Everyone I'd propose is already on staff.";
}

/** The models a fake office offers: a default and a lighter one. */
export const FAKE_MODELS: ModelOption[] = [
  {
    id: "fake-standard",
    name: "Fake Standard",
    description: "The everyday model.",
    efforts: [
      { effort: "low", description: "Fast responses with lighter reasoning" },
      { effort: "medium", description: "Balances speed and reasoning depth" },
      { effort: "high", description: "Greater reasoning depth for complex problems" },
    ],
    defaultEffort: "low",
    isDefault: true,
  },
  {
    id: "fake-light",
    name: "Fake Light",
    description: "Fast and affordable, for easier tasks.",
    efforts: [
      { effort: "low", description: "Fast responses with lighter reasoning" },
      { effort: "medium", description: "Balances speed and reasoning depth" },
    ],
    defaultEffort: "medium",
    isDefault: false,
  },
];

/** Claude's models in the fake office, beside Codex's. */
export const FAKE_CLAUDE_MODELS: ModelOption[] = [
  {
    id: "claude-fake-opus",
    name: "Claude Fake Opus",
    description: "The most capable, for complex work.",
    efforts: [
      { effort: "low", description: "Fastest, with the least thinking" },
      { effort: "medium", description: "Balances speed and thinking" },
      { effort: "high", description: "Thinks more, for complex work" },
    ],
    defaultEffort: "medium",
    isDefault: false,
  },
  {
    id: "claude-fake-haiku",
    name: "Claude Fake Haiku",
    description: "The fastest, for quick answers.",
    efforts: [{ effort: "low", description: "Fastest, with the least thinking" }],
    defaultEffort: "low",
    isDefault: false,
  },
];

/** An in-process AgentRuntime for tests and UI work. Records every call it receives. */
export class FakeRuntime implements AgentRuntime {
  readonly contexts = new Map<string, { options: ContextOptions & { ephemeral?: boolean }; inputs: string[] }>();
  readonly calls: string[] = [];
  /** A made-up mail service and app list, so services work without Codex. */
  readonly connectors = new FakeConnectors();
  respond: Responder = echo;
  /** What account() and usageLimits() report; tests change them. */
  signedIn = true;
  usage: UsageLimits | null = { usedPercent: 10, resetsAt: null };
  /** What models() reports; tests change it. */
  catalog: ModelOption[] = FAKE_MODELS;
  /** How account() says to sign in. */
  signInHint = "Sign in to Codex from Models in Settings.";
  /** Whether a sign-in waits for a pasted code, as Claude's does. Otherwise it finishes after signInDelayMs, as in a browser. */
  signInTakesCode = false;
  signInDelayMs = 0;
  private nextContext = 1;

  constructor(private readonly prefix = "ctx") {}

  async startContext(options: ContextOptions & { ephemeral?: boolean }): Promise<string> {
    const id = `${this.prefix}-${this.nextContext++}`;
    this.contexts.set(id, { options, inputs: [] });
    this.calls.push(`start ${id}`);
    return id;
  }

  /** Resumes contexts this runtime knows, as Codex resumes threads saved in CODEX_HOME. */
  async resumeContext(contextId: string, options: ContextOptions): Promise<void> {
    this.calls.push(`resume ${contextId}`);
    const context = this.contexts.get(contextId);
    if (!context) throw new ContextUnavailableError(contextId, "no saved thread");
    context.options = options;
  }

  async runTurn(contextId: string, options: RunTurnOptions): Promise<TurnResult> {
    this.calls.push(`turn ${contextId}`);
    const context = this.contexts.get(contextId);
    if (!context) throw new ContextUnavailableError(contextId, "not loaded");
    context.inputs.push(options.input);
    this.turnContext = context.options;
    const result = await this.respond(options.input, options);
    // Like Codex, a turn reports the model it ran on.
    return { ...result, model: result.model ?? options.model ?? { model: "fake-standard", effort: null } };
  }

  async models(): Promise<ModelOption[]> {
    return this.catalog;
  }

  /** The context of the turn running now, for replies that depend on it, such as work in a project. */
  turnContext: ContextOptions | null = null;

  async account(): Promise<RuntimeAccount> {
    const signIn = this.signInHint;
    return this.signedIn ? { signedIn: true, detail: "operator@example.com, plan plus", signIn } : { signedIn: false, detail: `Not signed in. ${signIn}`, signIn };
  }

  async usageLimits(): Promise<UsageLimits | null> {
    return this.usage;
  }

  async signIn(): Promise<AccountSignIn> {
    this.calls.push("sign in");
    let finish!: (outcome: { ok: boolean; error: string | null }) => void;
    const done = new Promise<{ ok: boolean; error: string | null }>((resolve) => (finish = resolve));
    const settle = (outcome: { ok: boolean; error: string | null }) => {
      clearTimeout(timer);
      if (outcome.ok) this.signedIn = true;
      finish(outcome);
    };
    const timer = this.signInTakesCode ? undefined : setTimeout(() => settle({ ok: true, error: null }), this.signInDelayMs);
    return {
      url: "https://sign-in.example.test/fake",
      takesCode: this.signInTakesCode,
      done,
      submitCode: (code) => settle(code.trim() ? { ok: true, error: null } : { ok: false, error: "That code didn't work." }),
      cancel: () => settle({ ok: false, error: "The sign-in was cancelled." }),
    };
  }

  async signOut(): Promise<void> {
    this.calls.push("sign out");
    this.signedIn = false;
  }

  async close(): Promise<void> {}
}

/**
 * A project task in the fake office: with edit access, the staff member adds a line to NOTES.md in
 * its copy, so the operator has a change to review; with read access, it lists the files.
 */
function projectDemo(context: ContextOptions): TurnResult {
  const cwd = context.cwd!;
  let text: string;
  if (context.projectAccess === "read") {
    text = `I looked through the project: ${readdirSync(cwd).filter((name) => name !== ".git").join(", ") || "it's empty"}.`;
  } else {
    appendFileSync(join(cwd, "NOTES.md"), `- A note from AiHub's fake office, ${new Date().toISOString()}.\n`);
    text = "I added a line to NOTES.md with a short note on the project.";
  }
  return { status: "completed", text, error: null, usage: { inputTokens: 40, cachedInputTokens: 0, outputTokens: 12 } };
}

/** Demo replies, or project work for a turn in a project copy. */
function demoIn(runtime: FakeRuntime, read?: ReadSample): FakeRuntime["respond"] {
  return (input, options) => (runtime.turnContext?.profile === "workspace" ? Promise.resolve(projectDemo(runtime.turnContext)) : sampleTurn(input, options, read));
}

/** The fake office for working on the UI: demo replies, and a sign-in that takes a moment, as in a browser. */
export function demoRuntime(read?: ReadSample): FakeRuntime {
  const runtime = new FakeRuntime();
  runtime.respond = demoIn(runtime, read);
  runtime.connectors.signInDelayMs = 3_000;
  runtime.signInDelayMs = 3_000;
  return runtime;
}

/** Claude in the fake office: its own models and sign-in, and the same demo replies. */
export function demoClaudeRuntime(read?: ReadSample): FakeRuntime {
  const runtime = Object.assign(new FakeRuntime("session"), { catalog: FAKE_CLAUDE_MODELS, signInHint: "Sign in to Claude from Models in Settings.", signInTakesCode: true });
  runtime.respond = demoIn(runtime, read);
  return runtime;
}
