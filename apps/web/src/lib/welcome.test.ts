import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AccountStatus, Agent, ChatMessage, Conversation } from "@aihub/shared";
import { officeIsNew, signInNeeded, WELCOME_EXAMPLES } from "./welcome.ts";

const agent = (id: string, role: Agent["role"]) => ({ id, role, name: id }) as Agent;
const chat = (id: string, agentId: string, kind: Conversation["kind"] = "general"): Conversation => ({ id, agentId, title: id, kind, createdAt: "2026-11-15T08:00:00.000Z" });
const said = (conversationId: string, author: ChatMessage["author"]): ChatMessage => ({ id: 1, conversationId, author, agentId: null, kind: "chat", body: "Hello", runId: null, refId: null, createdAt: "2026-11-15T08:00:00.000Z" });
const account = (provider: string, signedIn: boolean): AccountStatus => ({ provider, signedIn, unavailable: false, detail: "", signIn: null, inUse: true, manageable: true, signingIn: null });

describe("The first encounter", () => {
  const vera = agent("vera", "chief_of_staff");

  it("shows for an office with the Chief of Staff alone and nothing said to her", () => {
    assert.equal(officeIsNew({ agents: [vera], conversations: [chat("chief", "vera")], messages: {} }), true);
    assert.equal(officeIsNew({ agents: [vera], conversations: [chat("chief", "vera")], messages: { chief: [said("chief", "agent")] } }), true, "her own greeting doesn't count");
    assert.equal(officeIsNew({ agents: [vera], conversations: [], messages: {} }), true, "before her chat exists");
  });

  it("is over once the operator has written to her or someone is hired", () => {
    assert.equal(officeIsNew({ agents: [vera], conversations: [chat("chief", "vera")], messages: { chief: [said("chief", "operator")] } }), false);
    assert.equal(officeIsNew({ agents: [vera], conversations: [chat("chief", "vera"), chat("topic-1", "vera", "topic")], messages: { "topic-1": [said("topic-1", "operator")] } }), false, "a topic counts");
    assert.equal(officeIsNew({ agents: [vera, agent("elin", "supervisor")], conversations: [], messages: {} }), false);
    assert.equal(officeIsNew({ agents: [], conversations: [], messages: {} }), false, "nobody to meet");
  });

  it("asks for a sign-in only when no provider is signed in", () => {
    assert.deepEqual(signInNeeded([]), []);
    assert.deepEqual(signInNeeded([account("Codex", false), account("Claude", true)]), []);
    assert.deepEqual(
      signInNeeded([account("Codex", false), account("Claude", false)]).map((entry) => entry.provider),
      ["Codex", "Claude"],
    );
  });

  it("offers a few requests to start from", () => {
    assert.ok(WELCOME_EXAMPLES.length >= 3 && WELCOME_EXAMPLES.length <= 4);
    for (const example of WELCOME_EXAMPLES) assert.ok(example.label && example.text.length > example.label.length);
  });
});
