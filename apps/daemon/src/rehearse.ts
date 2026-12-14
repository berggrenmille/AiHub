import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AgentRuntime } from "@aihub/runtimes/types";
import { ApiRuntime } from "@aihub/runtimes/api/api-runtime";
import { MemoryProviderSettings } from "@aihub/runtimes/api/settings";
import { checkView, decisionPlan, parseView, viewGuide } from "@aihub/views";
import { erik, mia, samplePrograms } from "./demo.ts";

const cases = [
  `Q4 planning is fixed 10:00–11:00. Client review is 45 minutes. Compare 10:30, 11:00 and 11:30. Mia wrote “${mia}” She leaves at 12:00. Prepare a reply to Mia.`,
  `Only Erik needs an answer. He wrote “${erik}” Draft a reply without a timeline.`,
  "Nothing needs a decision. Q4 planning is at 10:00. Bring notes. Next check at 13:00. Give a brief with no controls.",
];

export function verifyScene(program: string, index: number) {
  const result = checkView(program, { fetches: false });
  if (result.problems.length) return result.problems.join(" ");
  if (/\b(IntegrationPicker|Button|Link|Image|Toggle|Select|Tabs)\s*\(/.test(program)) return "Remove external links and extra controls.";
  const plan = decisionPlan(parseView(program));
  const reference = decisionPlan(parseView(samplePrograms[index]!));
  if (!reference) return !plan && program.includes("13:00") && program.includes("10:00") ? null : "Give only the next appointment and check time.";
  if (!plan || plan.draft.to !== reference.draft.to || plan.message?.excerpt !== reference.message?.excerpt ||
      plan.message?.finishBy !== reference.message?.finishBy || plan.message?.from !== reference.message?.from ||
      JSON.stringify(plan.schedule) !== JSON.stringify(reference.schedule)) {
    return "Copy the exact source names and message. Keep the meeting duration, times and constraint as supplied.";
  }
  return null;
}

/** Accept only recordings of these three synthetic prompts. Recheck even a recorded success. */
export function replayRehearsal(file: string): string[] {
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > 1_000_000) throw new Error("Choose a rehearsal JSON file under 1 MB.");
  const trace: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(trace) || trace.length !== cases.length) throw new Error("Expected three recorded scenes.");
  return trace.map((scene, index) => {
    const attempts = scene?.attempts;
    const final = Array.isArray(attempts) ? attempts.at(-1) : null;
    if (scene?.records !== cases[index] || scene.question !== "What needs me?" || scene.status !== "completed"
        || final?.issue !== null || typeof final.program !== "string") {
      throw new Error(`Scene ${index + 1} is incomplete or from a different rehearsal.`);
    }
    const issue = verifyScene(final.program, index);
    if (issue) throw new Error(`Scene ${index + 1}: ${issue}`);
    return final.program;
  });
}

// An opt-in local rehearsal gets only synthetic inputs and a single non-executing tool.
// Record validated output and errors so the trace distinguishes generation from playback.
export async function rehearse(provider: "ollama" | "lmstudio", dir: string, testEndpoint?: string) {
  const settings = new MemoryProviderSettings();
  settings.setEnabled(provider, true);
  if (testEndpoint) settings.setBaseUrl(provider, testEndpoint);
  const runtime = new ApiRuntime({ provider, settings, contextsDir: dir });
  return rehearseRuntime(runtime, dir);
}

/** Owns a dedicated runtime. Never pass the runtime of an office serving users. */
export async function rehearseRuntime(runtime: AgentRuntime, dir: string, preferred?: string) {
  const trace: unknown[] = [];
  const programs: string[] = [];
  const target = join(dir, "rehearsal.json");
  try {
    const catalog = await runtime.models();
    const chosen = preferred ? catalog.find(item => item.id === preferred) : catalog.find(item => item.isDefault) ?? catalog[0];
    if (!chosen) throw new Error("Load a tool-capable model before rehearsing.");
    const model = chosen.id;
    const selection = { model, effort: chosen.defaultEffort };
    const guide = viewGuide("reply").replace(samplePrograms[0], "").replace(samplePrograms[1], "");
    for (const [index, records] of cases.entries()) {
      const context = await runtime.startContext({
        profile: "conversation", ephemeral: true, model: selection,
        instructions: `Answer using exactly one show_preview call. Use a Stack, with editable decisions directly inside the Stack. Use the records literally.\n${guide}\nRecords for this office: ${records}`,
        tools: [{ name: "show_preview", description: "Propose one OpenUI screen. After success, stop.", inputSchema: {
          type: "object", properties: { program: { type: "string" } }, required: ["program"], additionalProperties: false,
        } }],
      });
      const attempts: Array<{ program: string; issue: string | null }> = [];
      const control = new AbortController();
      let accepted = "";
      const result = await runtime.runTurn(context, {
        input: "What needs me?", model: selection, timeoutMs: 120000, signal: control.signal,
        onToolCall: async call => {
          if (accepted || attempts.length >= 3) {
            control.abort();
            return { ok: false, text: "Preview finished." };
          }
          const value = (call.arguments as { program?: unknown } | null)?.program;
          const program = typeof value === "string" ? value : "";
          const issue = call.name === "show_preview" ? verifyScene(program, index) : "Unknown tool.";
          attempts.push({ program, issue });
          if (!issue) accepted = program;
          return { ok: !issue, text: issue ?? "Preview accepted. Finish." };
        },
      });
      trace.push({ model, actualModel: result.model?.model, records, question: "What needs me?", attempts, status: result.status, usage: result.usage });
      if (result.status !== "completed") throw new Error(`Scene ${index + 1} ${result.status}: ${result.error ?? "incomplete turn"}`);
      if (!accepted) throw new Error(`Scene ${index + 1} failed validation. Inspect ${target}. No scripted response was substituted.`);
      programs.push(accepted);
    }
    return programs;
  } finally {
    writeFileSync(target, JSON.stringify(trace, null, 2));
    await runtime.close();
  }
}
