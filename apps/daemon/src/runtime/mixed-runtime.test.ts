import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FakeRuntime } from "./fake-runtime.ts";
import { MixedRuntime } from "./mixed-runtime.ts";
import { ContextUnavailableError, type ContextOptions, type ModelOption, type RunTurnOptions } from "./types.ts";

const conversation: ContextOptions = { profile: "conversation", instructions: "You are the Chief of Staff.", tools: [] };
const gpt = { model: "gpt-fake", effort: "medium" };
const opus = { model: "claude-opus-5-5", effort: "medium" };

function option(id: string, isDefault = false): ModelOption {
  return { id, name: id, description: "", efforts: [], defaultEffort: "", isDefault };
}

function turn(model: RunTurnOptions["model"]): RunTurnOptions {
  return { input: "Hello", onToolCall: async () => ({ ok: true, text: "" }), model };
}

/** Codex and Claude as fakes: Codex threads are thread-N, Claude sessions session-N. */
function office() {
  const codex = new FakeRuntime("thread");
  codex.catalog = [option("gpt-fake", true)];
  const claude = new FakeRuntime("session");
  claude.catalog = [option("claude-opus-5-5", true), option("opus-legacy")];
  const runtime = new MixedRuntime({ name: "Codex", runtime: codex }, { name: "Claude", runtime: claude, modelPrefix: "claude-" });
  return { codex, claude, runtime };
}

describe("MixedRuntime", () => {
  it("starts a context with the provider that runs its model, and marks every provider's but the first", async () => {
    const { codex, claude, runtime } = office();
    assert.equal(await runtime.startContext(conversation), "thread-1");
    assert.equal(await runtime.startContext({ ...conversation, model: gpt }), "thread-2");
    assert.equal(await runtime.startContext({ ...conversation, model: opus }), "claude:session-1");
    assert.deepEqual(codex.calls, ["start thread-1", "start thread-2"]);
    assert.deepEqual(claude.calls, ["start session-1"]);

    const onClaude = await runtime.runTurn("claude:session-1", turn(opus));
    assert.equal(onClaude.status, "completed");
    assert.equal(onClaude.provider, "Claude");
    assert.deepEqual(onClaude.model, opus);
    const onCodex = await runtime.runTurn("thread-1", turn(null));
    assert.equal(onCodex.provider, "Codex");
    assert.deepEqual(claude.calls, ["start session-1", "turn session-1"]);
    assert.deepEqual(codex.calls, ["start thread-1", "start thread-2", "turn thread-1"]);
  });

  it("resumes a context with its own provider, and keeps a thread saved before Claude on Codex", async () => {
    const { codex, claude, runtime } = office();
    const thread = await codex.startContext(conversation);
    const session = `claude:${await claude.startContext(conversation)}`;
    await runtime.resumeContext(thread, { ...conversation, model: gpt });
    await runtime.resumeContext(session, { ...conversation, model: opus });
    // A turn that names no model stays where its context is.
    assert.equal((await runtime.runTurn(session, turn(null))).provider, "Claude");
    assert.deepEqual(codex.calls, ["start thread-1", "resume thread-1"]);
    assert.deepEqual(claude.calls, ["start session-1", "resume session-1", "turn session-1"]);
  });

  it("won't move a context to the other provider, so the office starts a new one", async () => {
    const { codex, claude, runtime } = office();
    const thread = await runtime.startContext({ ...conversation, model: gpt });
    const session = await runtime.startContext({ ...conversation, model: opus });
    await assert.rejects(runtime.runTurn(thread, turn(opus)), (error: Error) => error instanceof ContextUnavailableError && /runs on Codex, and this turn runs on Claude/.test(error.message));
    await assert.rejects(runtime.resumeContext(session, { ...conversation, model: gpt }), ContextUnavailableError);
    assert.deepEqual(codex.calls, ["start thread-1"]);
    assert.deepEqual(claude.calls, ["start session-1"]);
  });

  it("places a model by its provider's catalog once read, and by its prefix before", async () => {
    const { runtime } = office();
    assert.equal(await runtime.startContext({ ...conversation, model: { model: "claude-sonnet-5-5", effort: "high" } }), "claude:session-1");
    assert.equal(await runtime.startContext({ ...conversation, model: { model: "opus-legacy", effort: "high" } }), "thread-1");
    await runtime.models();
    assert.equal(await runtime.startContext({ ...conversation, model: { model: "opus-legacy", effort: "high" } }), "claude:session-2");
  });

  it("lists every catalog with its provider, each provider's own default kept", async () => {
    const { runtime } = office();
    const models = await runtime.models();
    assert.deepEqual(
      models.map(({ id, provider, isDefault }) => ({ id, provider, isDefault })),
      [
        { id: "gpt-fake", provider: "Codex", isDefault: true },
        { id: "claude-opus-5-5", provider: "Claude", isDefault: true },
        { id: "opus-legacy", provider: "Claude", isDefault: false },
      ],
    );
  });

  it("keeps a provider's last list when its read fails, and fails only when none answers", async () => {
    const { codex, claude, runtime } = office();
    await runtime.models();
    claude.models = async () => {
      throw new Error("Claude Code isn't installed");
    };
    assert.deepEqual(
      (await runtime.models()).map((model) => model.id),
      ["gpt-fake", "claude-opus-5-5", "opus-legacy"],
    );
    codex.models = async () => {
      throw new Error("Codex is unavailable");
    };
    assert.deepEqual(
      (await runtime.models()).map((model) => model.id),
      ["gpt-fake", "claude-opus-5-5", "opus-legacy"],
    );
  });

  it("runs on Claude alone when Codex has never answered", async () => {
    const { codex, runtime } = office();
    codex.models = async () => {
      throw new Error("Codex is unavailable");
    };
    assert.deepEqual(
      (await runtime.models()).map(({ id, provider }) => `${provider}:${id}`),
      ["Claude:claude-opus-5-5", "Claude:opus-legacy"],
    );
    const fresh = office();
    fresh.codex.models = codex.models;
    fresh.claude.models = codex.models;
    await assert.rejects(fresh.runtime.models(), /Codex is unavailable/);
  });

  it("signs in to and out of the provider named", async () => {
    const { codex, claude, runtime } = office();
    claude.signedIn = false;
    claude.signInTakesCode = true;
    const signIn = await runtime.signIn("Claude");
    assert.equal(signIn.takesCode, true);
    signIn.submitCode?.("code-123");
    assert.deepEqual(await signIn.done, { ok: true, error: null });
    assert.equal(claude.signedIn, true);
    await runtime.signOut("Codex");
    assert.equal(codex.signedIn, false);
    assert.equal(claude.signedIn, true);
  });

  it("answers for the provider named, or the first, and closes them all", async () => {
    const { codex, claude, runtime } = office();
    claude.signedIn = false;
    claude.usage = { usedPercent: 80, resetsAt: null };
    assert.deepEqual(runtime.providers, ["Codex", "Claude"]);
    assert.equal((await runtime.account()).signedIn, true);
    assert.equal((await runtime.account("Codex")).signedIn, true);
    assert.equal((await runtime.account("Claude")).signedIn, false);
    assert.equal((await runtime.usageLimits())?.usedPercent, 10);
    assert.equal((await runtime.usageLimits("Claude"))?.usedPercent, 80);
    // ChatGPT apps are reached through Codex.
    assert.equal(runtime.connectors, codex.connectors);

    const closed: string[] = [];
    codex.close = async () => void closed.push("Codex");
    claude.close = async () => {
      closed.push("Claude");
      throw new Error("already gone");
    };
    await runtime.close();
    assert.deepEqual(closed.sort(), ["Claude", "Codex"]);
  });
});
