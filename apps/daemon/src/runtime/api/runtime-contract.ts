// The contract every runtime keeps (docs/v2/03-technical-plan.md › Testing): the same tests, run
// against each runtime through a harness that scripts what its model says. It lives with the API
// runtime for now; runtime-contract.test.ts runs the fake runtime and the API runtime through it.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { ContextUnavailableError, type AgentRuntime, type ContextOptions, type ModelSetting, type ToolCall, type TurnEvent } from "../types.ts";

export interface ContractHarness {
  runtime: AgentRuntime;
  /** A model this runtime runs, or null for its default. */
  model: ModelSetting | null;
  /** The next turn's model answers with this text. */
  replyWith(text: string): void;
  /** The next turn's model calls this tool, then answers "Tool said: <the tool's text>". */
  callToolThenReply(name: string, args: Record<string, unknown>, expectedToolText: string): void;
  /** A new runtime over the same saved state, as after a daemon restart. Null when the runtime can't. */
  restart(): Promise<AgentRuntime | null>;
  close(): Promise<void>;
}

const tools = [{ name: "aihub_get_roster", description: "Lists the staff.", inputSchema: { type: "object", properties: { team: { type: "string" } } } }];

export function runtimeContract(name: string, make: () => Promise<ContractHarness>) {
  describe(`${name} keeps the runtime contract`, () => {
    let harness: ContractHarness;
    const options = (): ContextOptions => ({ profile: "conversation", instructions: "You are on the office staff.", tools, model: harness.model });

    before(async () => {
      harness = await make();
    });
    after(async () => {
      await harness.close();
    });

    it("streams a reply whose pieces make up the final text, with usage and the model", async () => {
      const id = await harness.runtime.startContext(options());
      harness.replyWith("Good morning, the inbox is quiet.");
      const events: TurnEvent[] = [];
      const result = await harness.runtime.runTurn(id, { input: "How is the inbox?", model: harness.model, onToolCall: async () => ({ ok: true, text: "" }), onEvent: (event) => events.push(event) });
      assert.equal(result.status, "completed");
      assert.equal(result.text, "Good morning, the inbox is quiet.");
      const streamed = events.flatMap((event) => (event.type === "delta" ? [event.text] : [])).join("");
      assert.equal(streamed, result.text);
      assert.ok(result.usage && result.usage.inputTokens >= result.usage.cachedInputTokens);
      assert.ok(result.model?.model);
    });

    it("runs the model's tool call through onToolCall and goes on with its result", async () => {
      const id = await harness.runtime.startContext(options());
      harness.callToolThenReply("aihub_get_roster", { team: "home" }, "Elin and Nils");
      const calls: ToolCall[] = [];
      const events: TurnEvent[] = [];
      const result = await harness.runtime.runTurn(id, {
        input: "Who is on staff? Use a tool.",
        model: harness.model,
        onToolCall: async (call) => {
          calls.push(call);
          return { ok: true, text: "Elin and Nils" };
        },
        onEvent: (event) => events.push(event),
      });
      assert.equal(result.status, "completed");
      assert.deepEqual(calls, [{ name: "aihub_get_roster", arguments: { team: "home" } }]);
      assert.ok(events.some((event) => event.type === "tool_call" && event.name === "aihub_get_roster"));
      assert.equal(result.text, "Tool said: Elin and Nils");
    });

    it("refuses a turn on a context it never started", async () => {
      await assert.rejects(harness.runtime.runTurn("no-such-context", { input: "Hello", onToolCall: async () => ({ ok: true, text: "" }) }), ContextUnavailableError);
    });

    it("resumes a saved context, after a restart when it can, and refuses one it doesn't have", async () => {
      const id = await harness.runtime.startContext(options());
      harness.replyWith("Noted.");
      assert.equal((await harness.runtime.runTurn(id, { input: "Remember the plants.", model: harness.model, onToolCall: async () => ({ ok: true, text: "" }) })).status, "completed");
      const runtime = (await harness.restart()) ?? harness.runtime;
      await runtime.resumeContext(id, options());
      harness.replyWith("The plants, yes.");
      const result = await runtime.runTurn(id, { input: "What did I ask?", model: harness.model, onToolCall: async () => ({ ok: true, text: "" }) });
      assert.equal(result.status, "completed");
      assert.equal(result.text, "The plants, yes.");
      await assert.rejects(runtime.resumeContext("00000000-0000-4000-8000-000000000000", options()), ContextUnavailableError);
    });
  });
}
