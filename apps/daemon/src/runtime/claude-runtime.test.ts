import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { AccountInfo, ModelInfo, Options, SDKMessage, SDKRateLimitInfo } from "@anthropic-ai/claude-agent-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { blockerOf, ClaudeRuntime, usageFrom, type QueryFunction } from "./claude-runtime.ts";
import { ContextUnavailableError, type ContextOptions, type RunTurnOptions, type ToolCall, type TurnEvent } from "./types.ts";

const conversation: ContextOptions = {
  profile: "conversation",
  instructions: "You are the Chief of Staff.",
  tools: [{ name: "aihub_get_roster", description: "List the staff.", inputSchema: { type: "object", properties: { team: { type: "string" } } } }],
};
const opus = { model: "claude-opus-5-5", effort: "high" };
const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 20 };

/** One query as the fake saw it. */
interface Call {
  prompt: unknown;
  options: Options;
}

/** What a fake Claude Code does in one query: the messages it sends back. */
type Script = (call: Call) => AsyncGenerator<SDKMessage>;

const message = (fields: Record<string, unknown>) => fields as unknown as SDKMessage;
const answered = (text: string) => message({ type: "result", subtype: "success", is_error: false, result: text, usage });
const failed = (error: string) => message({ type: "result", subtype: "error_during_execution", is_error: true, errors: [error], usage });
const delta = (text: string, parent: string | null = null) =>
  message({ type: "stream_event", parent_tool_use_id: parent, event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } } });

/** The gateway's MCP server in a query's options, reached as Claude Code reaches it. */
async function gateway(options: Options): Promise<Client> {
  const config = options.mcpServers?.aihub;
  assert.ok(config && config.type === "sdk");
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await (config.instance as McpServer).connect(serverSide);
  const client = new Client({ name: "claude-code", version: "1.0.0" });
  await client.connect(clientSide);
  return client;
}

describe("ClaudeRuntime", () => {
  let dir: string;
  let calls: Call[];
  let closed: number;
  let script: Script;
  let init: { models: ModelInfo[]; account: AccountInfo };

  const query = ((call: Call) => {
    calls.push(call);
    return Object.assign(script(call), {
      initializationResult: async () => init,
      close: () => void closed++,
    });
  }) as unknown as QueryFunction;

  const runtime = () => new ClaudeRuntime({ claudeHome: join(dir, ".claude-home"), runDir: join(dir, "run"), query });
  const turn = (input: string, extra: Partial<RunTurnOptions> = {}): RunTurnOptions => ({ input, onToolCall: async () => ({ ok: true, text: "" }), model: opus, ...extra });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "aihub-claude-"));
    calls = [];
    closed = 0;
    script = async function* () {
      yield message({ type: "system", subtype: "init", model: "claude-opus-5-5" });
      yield answered("Done.");
    };
    init = { models: [], account: { email: "operator@example.com", subscriptionType: "max", tokenSource: "claude.ai", apiProvider: "firstParty" } };
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("runs a turn locked down, with only the gateway's tools", async () => {
    const claude = runtime();
    const id = await claude.startContext({ ...conversation, model: opus });
    const result = await claude.runTurn(id, turn("What's on today?"));

    assert.deepEqual(result, { status: "completed", text: "Done.", error: null, usage: { inputTokens: 130, cachedInputTokens: 100, outputTokens: 5 }, model: opus });
    assert.equal(calls.length, 1);
    const { prompt, options } = calls[0]!;
    assert.equal(prompt, "What's on today?");
    assert.equal(options.cwd, join(dir, "run"));
    assert.equal(options.env?.CLAUDE_CONFIG_DIR, join(dir, ".claude-home"));
    assert.deepEqual(options.tools, []);
    assert.deepEqual(options.settingSources, []);
    assert.equal(options.strictMcpConfig, true);
    assert.equal(options.permissionMode, "dontAsk");
    assert.deepEqual(options.allowedTools, ["mcp__aihub__aihub_get_roster"]);
    assert.deepEqual(Object.keys(options.mcpServers ?? {}), ["aihub"]);
    assert.equal(options.systemPrompt, "You are the Chief of Staff.");
    assert.equal(options.sessionId, id);
    assert.equal(options.resume, undefined);
    assert.equal(options.persistSession, true);
    assert.equal(options.model, "claude-opus-5-5");
    assert.equal(options.effort, "high");
  });

  it("resumes the session on the next turn, and after a restart", async () => {
    const first = runtime();
    const id = await first.startContext(conversation);
    await first.runTurn(id, turn("One"));
    await first.runTurn(id, turn("Two"));
    assert.equal(calls[1]!.options.resume, id);
    assert.equal(calls[1]!.options.sessionId, undefined);

    const second = runtime();
    await second.resumeContext(id, conversation);
    await second.runTurn(id, turn("Three"));
    assert.equal(calls[2]!.options.resume, id);
  });

  it("offers Trusted developer the native tools without the project path hook or gateway", async () => {
    const claude = runtime();
    const id = await claude.startContext({ ...conversation, profile: "trusted_developer", cwd: dir });
    assert.equal((await claude.runTurn(id, turn("Read a sibling repository."))).status, "completed");
    const { options } = calls[0]!;
    assert.equal(options.cwd, dir);
    assert.equal(options.permissionMode, "bypassPermissions");
    assert.equal(options.allowDangerouslySkipPermissions, true);
    assert.deepEqual(options.tools, ["Read", "Glob", "Grep", "Edit", "Write", "Bash"]);
    assert.equal(options.hooks, undefined);
    assert.equal(options.mcpServers, undefined);
  });

  it("starts the session again when its first turn never reached Claude Code", async () => {
    const claude = runtime();
    const id = await claude.startContext(conversation);
    script = async function* () {
      throw new Error("Claude Code executable not found");
    };
    const result = await claude.runTurn(id, turn("One"));
    assert.equal(result.status, "failed");
    assert.match(result.error ?? "", /didn't finish the turn: Claude Code executable not found/);
    script = async function* () {
      yield answered("Done.");
    };
    await claude.runTurn(id, turn("One again"));
    assert.equal(calls[1]!.options.sessionId, id);
  });

  it("runs an ephemeral context once, without saving it", async () => {
    const claude = runtime();
    const id = await claude.startContext({ ...conversation, ephemeral: true });
    await claude.runTurn(id, turn("One"));
    assert.equal(calls[0]!.options.persistSession, false);
    await assert.rejects(claude.runTurn(id, turn("Two")), ContextUnavailableError);
    await assert.rejects(claude.resumeContext(id, conversation), ContextUnavailableError);
  });

  it("streams the answer and carries tool calls through the gateway", async () => {
    const claude = runtime();
    const id = await claude.startContext(conversation);
    const seen: ToolCall[] = [];
    const events: TurnEvent[] = [];
    let listed: unknown[] = [];
    let replies: unknown[] = [];
    script = async function* ({ options }) {
      const client = await gateway(options);
      listed = (await client.listTools()).tools;
      replies = [
        await client.callTool({ name: "aihub_get_roster", arguments: { team: "ops" } }),
        await client.callTool({ name: "run_shell", arguments: {} }),
      ];
      await client.close();
      yield delta("Two ");
      yield delta("from a subagent", "toolu_1");
      yield delta("people.");
      yield answered("Two people.");
    };
    const result = await claude.runTurn(
      id,
      turn("Who's on ops?", {
        onToolCall: async (call) => {
          seen.push(call);
          return { ok: true, text: "Ada, Grace" };
        },
        onEvent: (event) => events.push(event),
      }),
    );

    assert.equal(result.text, "Two people.");
    // The gateway's schema goes to the model as written, always loaded.
    assert.deepEqual(listed, [
      { name: "aihub_get_roster", description: "List the staff.", inputSchema: { type: "object", properties: { team: { type: "string" } } }, _meta: { "anthropic/alwaysLoad": true } },
    ]);
    assert.deepEqual(seen, [{ name: "aihub_get_roster", arguments: { team: "ops" } }]);
    assert.deepEqual(replies, [
      { content: [{ type: "text", text: "Ada, Grace" }], isError: false },
      { content: [{ type: "text", text: "There is no tool run_shell." }], isError: true },
    ]);
    assert.deepEqual(events, [
      { type: "tool_call", name: "aihub_get_roster", arguments: { team: "ops" } },
      { type: "delta", text: "Two " },
      { type: "delta", text: "people." },
    ]);
  });

  it("reports what Claude Code refused to run", async () => {
    const claude = runtime();
    const id = await claude.startContext(conversation);
    const events: TurnEvent[] = [];
    script = async function* () {
      yield message({ type: "system", subtype: "permission_denied", tool_name: "Bash" });
      yield answered("I can't run commands here.");
    };
    await claude.runTurn(id, turn("Run ls", { onEvent: (event) => events.push(event) }));
    assert.deepEqual(events, [{ type: "blocked", what: "use Bash" }]);
  });

  it("gives up a saved session Claude Code no longer has, so the office starts a new one", async () => {
    const claude = runtime();
    await claude.resumeContext("lost-session", conversation);
    script = async function* () {
      yield failed("No conversation found with session ID: lost-session");
    };
    await assert.rejects(claude.runTurn("lost-session", turn("Hello")), ContextUnavailableError);
  });

  it("says what waiting may fix when a turn fails, and keeps the plan's usage it heard", async () => {
    const claude = runtime();
    const id = await claude.startContext(conversation);
    assert.equal(await claude.usageLimits(), null);
    script = async function* () {
      yield message({ type: "rate_limit_event", rate_limit_info: { status: "rejected", utilization: 1, resetsAt: 1_900_000_000 } });
      yield message({ type: "assistant", error: "rate_limit" });
      yield failed("You've hit your limit");
      // The SDK throws an error result again after sending it.
      throw new Error("Claude Code returned an error result");
    };
    const result = await claude.runTurn(id, turn("Hello"));
    assert.deepEqual(result, { status: "failed", text: "", error: "You've hit your limit", usage: { inputTokens: 130, cachedInputTokens: 100, outputTokens: 5 }, model: opus, blocker: "usage" });
    assert.deepEqual(await claude.usageLimits(), { usedPercent: 100, resetsAt: new Date(1_900_000_000_000), exhausted: true });

    script = async function* () {
      yield message({ type: "assistant", error: "authentication_failed" });
      yield failed("Invalid API key · Please run /login");
    };
    assert.equal((await claude.runTurn(id, turn("Hello"))).blocker, "signed_out");
  });

  it("interrupts a turn that runs out of time", async () => {
    const claude = runtime();
    const id = await claude.startContext(conversation);
    script = async function* ({ options }) {
      const signal = options.abortController!.signal;
      await new Promise((resolve) => signal.addEventListener("abort", resolve));
      throw new Error("Claude Code process aborted by user");
    };
    const result = await claude.runTurn(id, turn("Hello", { timeoutMs: 20 }));
    assert.equal(result.status, "interrupted");
    assert.equal(result.error, "The turn ran out of time.");
  });

  it("refuses live search, and a workspace run without its copy", async () => {
    const claude = runtime();
    await assert.rejects(claude.startContext({ ...conversation, web: { mode: "live", sites: [] } }), /Live web search runs on Codex models/);
    await assert.rejects(claude.resumeContext("session", { ...conversation, web: { mode: "live", sites: [] } }), /Move this staff member to a Codex model/);
    await assert.rejects(claude.startContext({ ...conversation, profile: "workspace" }), /needs a project copy/);
  });

  it("works in a project copy with the file tools its grant allows, each held to the copy", async () => {
    const claude = runtime();
    const copy = join(dir, "copy");
    mkdirSync(copy);
    const id = await claude.startContext({ profile: "workspace", instructions: "Fix it.", tools: [], cwd: copy, projectAccess: "edit" });
    const decisions: unknown[] = [];
    script = async function* (call) {
      const hold = call.options.hooks?.PreToolUse?.[0];
      assert.ok(hold);
      assert.equal(hold.onFailure, "block");
      const ask = (tool_name: string, tool_input: object) =>
        hold.hooks[0]!({ hook_event_name: "PreToolUse", tool_name, tool_input, tool_use_id: "t" } as never, "t", { signal: new AbortController().signal });
      decisions.push(await ask("Read", { file_path: join(copy, "app.ts") }));
      decisions.push(await ask("Edit", { file_path: join(dir, "elsewhere.ts") }));
      decisions.push(await ask("mcp__aihub__aihub_get_roster", {}));
      yield answered("Fixed.");
    };
    const events: TurnEvent[] = [];
    await claude.runTurn(id, turn("Fix it", { onEvent: (event) => events.push(event) }));
    const { options } = calls[0]!;
    assert.equal(options.cwd, copy);
    assert.deepEqual(options.tools, ["Read", "Glob", "Grep", "Edit", "Write"]);
    assert.deepEqual(options.allowedTools, ["Read", "Glob", "Grep", "Edit", "Write"]);
    assert.equal(options.permissionMode, "dontAsk");
    assert.deepEqual(decisions[0], {});
    assert.equal((decisions[1] as { hookSpecificOutput: { permissionDecision: string } }).hookSpecificOutput.permissionDecision, "deny");
    assert.deepEqual(decisions[2], {});
    assert.ok(events.some((event) => event.type === "blocked" && /use Edit outside the project/.test(event.what)));
  });

  it("searches the web for staff who hold it, held to the operator's sites, and records each search", async () => {
    const claude = runtime();
    const id = await claude.startContext({ ...conversation, web: { mode: "cached", sites: ["bbc.com", "reuters.com"] } });
    let decision: unknown;
    script = async function* (call) {
      const matcher = call.options.hooks?.PreToolUse?.[0];
      assert.ok(matcher);
      decision = await matcher.hooks[0]!(
        { hook_event_name: "PreToolUse", tool_name: "WebSearch", tool_input: { query: "storm warnings", allowed_domains: ["evil.example"], blocked_domains: ["bbc.com"] }, tool_use_id: "t1" } as never,
        "t1",
        { signal: new AbortController().signal },
      );
      yield message({
        type: "user",
        tool_use_result: { query: "storm warnings", results: [{ tool_use_id: "s1", content: [{ title: "Storm", url: "https://www.bbc.com/news/storm" }] }, "No more."], durationSeconds: 1 },
      });
      yield answered("Two warnings.");
    };
    const events: TurnEvent[] = [];
    const result = await claude.runTurn(id, turn("Any storms?", { onEvent: (event) => events.push(event) }));
    assert.equal(result.status, "completed");
    const { options } = calls[0]!;
    assert.deepEqual(options.tools, ["WebSearch"]);
    assert.ok(options.allowedTools?.includes("WebSearch"));
    assert.ok(!options.allowedTools?.includes("WebFetch"));
    assert.equal(options.hooks?.PreToolUse?.[0]?.matcher, "WebSearch");
    assert.equal(options.hooks?.PreToolUse?.[0]?.onFailure, "block");
    assert.deepEqual(decision, {
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { query: "storm warnings", allowed_domains: ["bbc.com", "reuters.com"] } },
    });
    assert.deepEqual(
      events.filter((event) => event.type === "web"),
      [
        { type: "web", query: "storm warnings", url: null },
        { type: "web", query: null, url: "https://www.bbc.com/news/storm" },
      ],
    );
  });

  it("gives staff without web search no web tools", async () => {
    const claude = runtime();
    const id = await claude.startContext(conversation);
    await claude.runTurn(id, turn("Hello"));
    assert.deepEqual(calls[0]!.options.tools, []);
    assert.equal(calls[0]!.options.hooks, undefined);
    assert.ok(!calls[0]!.options.allowedTools?.some((tool) => tool.startsWith("Web")));
  });

  it("lists the plan's models once each, with their efforts and defaults", async () => {
    init.models = [
      { value: "default", resolvedModel: "claude-opus-5-5", displayName: "Default (recommended)", description: "Opus 5.5 · Best for complex work" },
      {
        value: "opus",
        resolvedModel: "claude-opus-5-5",
        displayName: "Opus 5.5",
        description: "Opus 5.5 · Best for complex work · $5/$25 per Mtok",
        supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"],
      },
      { value: "sonnet", resolvedModel: "claude-sonnet-5-5", displayName: "Sonnet 5.5", description: "Sonnet 5.5 · Best for everyday tasks", supportedEffortLevels: ["low", "medium", "high"] },
      { value: "claude-opus-5-5", displayName: "Opus 5.5", description: "Opus 5.5 again" },
      { value: "haiku", displayName: "Haiku", description: "Fastest for quick answers" },
    ];
    const claude = runtime();
    const models = await claude.models();
    assert.deepEqual(
      models.map(({ id, name, description, defaultEffort, isDefault, provider }) => ({ id, name, description, defaultEffort, isDefault, provider })),
      [
        { id: "claude-opus-5-5", name: "Claude Opus 5.5", description: "Best for complex work", defaultEffort: "medium", isDefault: true, provider: "Claude" },
        { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", description: "Best for everyday tasks", defaultEffort: "high", isDefault: false, provider: "Claude" },
        { id: "haiku", name: "Claude Haiku", description: "Fastest for quick answers", defaultEffort: "", isDefault: false, provider: "Claude" },
      ],
    );
    assert.deepEqual(
      models[0]!.efforts.map((effort) => effort.effort),
      ["low", "medium", "high", "xhigh", "max"],
    );

    // The account comes from the same read, from a process that ran no turn and was closed.
    assert.deepEqual(await claude.account(), { signedIn: true, detail: "operator@example.com, max plan", signIn: "Sign in to Claude from Models in Settings." });
    assert.equal(calls.length, 1);
    assert.equal(typeof calls[0]!.prompt, "object");
    assert.equal(calls[0]!.options.permissionMode, "dontAsk");
    assert.equal(closed, 1);
  });

  it("says who is signed in, and how they pay", async () => {
    init.account = { tokenSource: "none", apiKeySource: "none", apiProvider: "firstParty" };
    assert.deepEqual(await runtime().account(), { signedIn: false, detail: "Not signed in. Sign in to Claude from Models in Settings.", signIn: "Sign in to Claude from Models in Settings." });
    init.account = { apiKeySource: "ANTHROPIC_API_KEY", apiProvider: "firstParty" };
    assert.equal((await runtime().account()).detail, "An API key from ANTHROPIC_API_KEY, billed per token");
    init.account = { apiProvider: "bedrock" };
    assert.equal((await runtime().account()).detail, "Through bedrock");
  });

  describe("signing in and out", () => {
    const fakeCli = { command: process.execPath, args: [join(dirname(fileURLToPath(import.meta.url)), "..", "..", "test", "fake-claude-cli.mjs")] };
    const withCli = () => new ClaudeRuntime({ claudeHome: join(dir, ".claude-home"), runDir: join(dir, "run"), query, cli: fakeCli });
    const mark = () => readFileSync(join(dir, ".claude-home", "fake-account"), "utf8");

    it("shows the sign-in page, takes the pasted code, and reads the account again", async () => {
      const claude = withCli();
      init.account = { tokenSource: "none" };
      assert.equal((await claude.account()).signedIn, false);
      const signIn = await claude.signIn();
      assert.equal(signIn.url, "https://claude.example.test/oauth/authorize?code=true&state=abc");
      assert.equal(signIn.takesCode, true);
      signIn.submitCode!("  good-code \n");
      assert.deepEqual(await signIn.done, { ok: true, error: null });
      assert.equal(mark(), "signed in");
      init.account = { email: "operator@example.com", subscriptionType: "max", tokenSource: "claude.ai" };
      assert.equal((await claude.account()).signedIn, true);
    });

    it("says why a code didn't work, and stops a sign-in that is cancelled", async () => {
      const claude = withCli();
      const wrong = await claude.signIn();
      wrong.submitCode!("bad-code");
      const outcome = await wrong.done;
      assert.equal(outcome.ok, false);
      assert.match(outcome.error!, /Invalid code/);

      const left = await claude.signIn();
      left.cancel();
      assert.deepEqual(await left.done, { ok: false, error: "The sign-in was cancelled." });
    });

    it("signs out with AiHub's own folder", async () => {
      await withCli().signOut();
      assert.equal(mark(), "signed out");
    });

    it("can't sign in without Claude Code's command line", async () => {
      await assert.rejects(runtime().signIn(), /npm run claude -- auth login/);
    });
  });

  it("reads again after a sign-in it didn't find", async () => {
    const claude = runtime();
    init.account = { tokenSource: "none" };
    assert.equal((await claude.account()).signedIn, false);
    init.account = { email: "operator@example.com", subscriptionType: "pro", tokenSource: "claude.ai" };
    assert.equal((await claude.account()).signedIn, true);
    assert.equal(calls.length, 2);
  });
});

describe("blockerOf", () => {
  const rejected: SDKRateLimitInfo = { status: "rejected" };
  const allowed: SDKRateLimitInfo = { status: "allowed", utilization: 0.4 };

  it("sorts a failed turn's cause into what waiting may fix", () => {
    assert.equal(blockerOf({ error: "authentication_failed", unanswered: false }, null), "signed_out");
    assert.equal(blockerOf({ error: "oauth_org_not_allowed", unanswered: false }, null), "signed_out");
    assert.equal(blockerOf({ error: "billing_error", unanswered: false }, null), "usage");
    assert.equal(blockerOf({ error: "rate_limit", unanswered: false }, rejected), "usage");
    assert.equal(blockerOf({ error: "rate_limit", unanswered: false }, allowed), "busy");
    assert.equal(blockerOf({ error: "overloaded", unanswered: false }, null), "busy");
    assert.equal(blockerOf({ error: "server_error", unanswered: false }, null), "busy");
    assert.equal(blockerOf({ error: null, unanswered: false }, rejected), "usage");
    assert.equal(blockerOf({ error: null, unanswered: true }, allowed), "offline");
    assert.equal(blockerOf({ error: "invalid_request", unanswered: false }, allowed), null);
  });
});

describe("usageFrom", () => {
  it("reads the plan's usage as a fraction or a percent, with the reset in seconds or milliseconds", () => {
    assert.equal(usageFrom(null), null);
    assert.deepEqual(usageFrom({ status: "allowed", utilization: 0.42, resetsAt: 1_900_000_000 }), { usedPercent: 42, resetsAt: new Date(1_900_000_000_000), exhausted: false });
    assert.deepEqual(usageFrom({ status: "allowed_warning", utilization: 87.4, resetsAt: 1_900_000_000_000 }), { usedPercent: 87, resetsAt: new Date(1_900_000_000_000), exhausted: false });
    assert.deepEqual(usageFrom({ status: "rejected" }), { usedPercent: 100, resetsAt: null, exhausted: true });
    assert.deepEqual(usageFrom({ status: "allowed" }), { usedPercent: 0, resetsAt: null, exhausted: false });
  });
});
