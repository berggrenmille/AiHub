// Opt-in only. Uses existing plan sign-ins, an in-memory office and one fixed public query.
// No office files, saved services, project access or credentials are loaded from the working office.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { OfficeConnectors } from "@aihub/connections/services/connectors";
import { CredentialVault, unprotectedKey } from "@aihub/connections/services/credentials";
import { McpConnectors } from "@aihub/connections/services/mcp-connectors";
import { Office } from "@aihub/core/office";
import { CHIEF_OF_STAFF_ID } from "@aihub/core/staff/chief-of-staff";
import { HOME_SPACE_ID } from "@aihub/core/store/kontor";
import { Store } from "@aihub/core/store/store";
import { ClaudeRuntime, pinnedClaudeCommand } from "@aihub/runtimes/claude-runtime";
import { CodexRuntime, pinnedCodexCommand } from "@aihub/runtimes/codex-runtime";
import { decisionPlan, parseView, checkView } from "@aihub/views";
import { mia } from "../src/demo.ts";
import { rehearseRuntime, verifyScene } from "../src/rehearse.ts";

const [provider, preferred, mode, ...extra] = process.argv.slice(2);
if (extra.length || (mode && mode !== "--scenes" && mode !== "--attachment")) throw new Error("Usage: npm run verify:live -- <provider> <model> [--scenes|--attachment]");
if (provider !== "codex" && provider !== "claude") throw new Error("Choose codex or claude, then optionally a model ID.");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const homes = process.env.AIHUB_HOMES_DIR ?? root;
const runtime = provider === "codex"
  ? new CodexRuntime({ command: pinnedCodexCommand(root), codexHome: join(homes, ".codex-home") })
  : new ClaudeRuntime({ cli: pinnedClaudeCommand(root), claudeHome: join(homes, ".claude-home") });
const dir = mkdtempSync(join(tmpdir(), "kontor-live-office-"));
console.log("Synthetic office", dir);
try {
  const account = await runtime.account();
  assert.ok(account.signedIn && !/per token|^Through /.test(account.detail), "A signed-in plan is required.");
} catch (error) {
  await runtime.close();
  throw error;
}

if (mode === "--attachment") {
  try {
    const model = (await runtime.models()).find(m => m.id === preferred);
    assert.ok(model?.images, "Pick an available model with image support.");
    const selection = { model: model.id, effort: model.defaultEffort };
    const context = await runtime.startContext({ profile: "conversation", ephemeral: true, model: selection, tools: [],
      instructions: "Answer in one sentence from the supplied image. Do not call tools." });
    const data = readFileSync(join(root, "docs/images/phone.png")).toString("base64");
    const result = await runtime.runTurn(context, {
      model: selection, timeoutMs: 90000, attachmentModel: model.id,
      input: "What is the selected meeting time, and how many minutes late would it end? Use digits.",
      media: [{ name: "example.png", mime: "image/png", data }],
      onToolCall: async () => ({ ok: false, text: "No tools." }),
    });
    assert.equal(result.status, "completed", result.error ?? "Turn failed.");
    assert.match(result.text, /11:30/);
    assert.match(result.text, /15/);
    console.log("The model identified the selected meeting time and the 15 minute conflict from the sample screenshot.");
  } finally { await runtime.close(); }
} else if (mode === "--scenes") {
  await rehearseRuntime(runtime, dir, preferred);
  console.log("Three validated screens saved in rehearsal.json.");
} else {
  await verifyOffice();
}

async function verifyOffice() {
  const store = new Store(":memory:");
  const name = "Microsoft Learn";
  const url = "https://learn.microsoft.com/api/mcp";
  const operation = "microsoft_docs_search";
  const query = "Azure Functions overview";
  const mcp = new McpConnectors({ vault: new CredentialVault(store, unprotectedKey()), redirectUrl: "http://127.0.0.1:7420/callback", version: "0.0.0" });
  let calls = 0;
  let lastResponse = "";
  const connectors = new OfficeConnectors({ apps: null, mcp: {
    inspect: endpoint => {
      assert.ok(endpoint.kind === "remote_mcp" && endpoint.url === url);
      return mcp.inspect(endpoint);
    },
    signIn: async () => { throw new Error("Sign-in disabled in the live test."); },
    call: async (endpoint, tool, args) => {
      assert.ok(endpoint.kind === "remote_mcp" && endpoint.url === url);
      assert.equal(tool, operation);
      assert.deepEqual(args, { query });
      assert.ok(++calls <= 2, "Unexpected extra service call.");
      const result = await mcp.call(endpoint, tool, args);
      assert.ok(result.ok && /learn\.microsoft\.com/i.test(result.text));
      lastResponse = result.text;
      return result;
    },
  } });
  const office = new Office({ store, runtime, connectors, vaultDir: join(dir, "notes"), workDir: join(dir, "work") });
  const agentId = "reviewer";
  const records: unknown[] = [];
  try {
    const catalog = await runtime.models();
    const model = preferred ? catalog.find(m => m.id === preferred) : catalog.find(m => m.isDefault);
    assert.ok(model, "Choose an available chat model.");
    office.start();
    await office.refreshRuntimeStatus();
    store.upsertAgent({ id: agentId, name: "Elin", title: "Reviewer", role: "supervisor", managerId: CHIEF_OF_STAFF_ID, profile: "data",
      charter: "Review synthetic scheduling decisions and public documentation.", model: model.id, effort: model.defaultEffort });
    const job = store.createResponsibility({ ownerId: agentId, title: "Review", scope: "Scheduling and reference", standingInstructions: "", expiresAt: null });

    async function chat(input: string) {
      const { run } = office.chat(office.openChat(agentId).id, input);
      await office.queue.idle();
      const ended = store.getRun(run.id)!;
      const views = store.viewsOfRun(run.id);
      records.push({ model: ended.model, state: ended.state, usage: ended.usage, programs: views.map(v => v.program) });
      console.log("Turn", ended.model, ended.state, views.length, "views");
      assert.equal(ended.state, "done", ended.error ?? "Run did not finish.");
      for (const view of views) assert.deepEqual(checkView(view.program, { fetches: false }).problems, []);
      return views;
    }

    const item = store.upsertItem({ responsibilityId: job.id, sourceKey: "clash", sourceVersion: "1", needsOperator: true,
      title: "Planning overlaps your client review", detail: mia, urgency: "today", expiresAt: null }).item;
    const views = await chat(`Please build a working scheduling decision in Today for item ${item.id}. Use aihub_view_guide and aihub_show_view with decisionItemId ${item.id}. Q4 planning is fixed from 10:00 to 11:00. Client review takes 45 minutes. Compare the original 10:30, 11:00 and 11:30. Mia wrote “${mia}” She leaves at 12:00. Show her exact message, schedule comparison and editable draft to Mia with a {time} placeholder. Do not send anything.`);
    const review = views.find(view => view.decisionItemId === item.id);
    assert.ok(review, "No linked decision was produced.");
    assert.equal(verifyScene(review.program, 0), null);
    const plan = decisionPlan(parseView(review.program))!;
    const save = (time: string) => office.views.saveDraft(review.id, { time, updatedAt: review.updatedAt, body: plan.draft.body.replaceAll("{time}", time) });
    assert.throws(() => save("11:30"), /15 min/);
    const draft = save("11:00");
    assert.equal(store.getItem(item.id)?.state, "resolved");
    assert.throws(() => save("11:00"), /already saved/);
    await office.mandates.undoReceipt(draft.receiptId);
    assert.equal(store.getItem(item.id)?.state, "new");
    assert.equal(store.drafts().length, 0);
    console.log("Decision linked, late finish blocked, draft saved once and undone.");

    const chief = { agentId: CHIEF_OF_STAFF_ID, profile: "conversation" as const,
      runId: store.createRun({ agentId: CHIEF_OF_STAFF_ID, kind: "chat", title: "Read public documentation" }).id };
    const proposal = await office.gateway.call(chief, { name: "aihub_propose_service", arguments: { kind: "remote_mcp", url, name, reason: "Read public documentation." } });
    assert.ok(proposal.ok, proposal.text);
    const service = office.services.find(name)!;
    const approved = await office.services.approve(service.id);
    assert.equal(approved.status, "connected");
    assert.equal(office.services.find(name)?.tools.find(t => t.name === operation)?.annotations?.readOnlyHint, true);
    const mandate = office.mandates.create({ spaceId: HOME_SPACE_ID, holderId: agentId, purpose: "Read public documentation", instructions: "", level: "watch",
      reach: [{ kind: "service", label: name, serviceId: service.id, operations: [operation] }] }, "operator");
    const caller = { agentId, profile: "data" as const, runId: store.createRun({ agentId, kind: "assignment", title: "Lookup", mandateId: mandate.id }).id };
    const read = () => office.gateway.call(caller, { name: "aihub_use_service", arguments: { service: name, operation, arguments: { query } } });
    assert.equal((await read()).ok, false);
    assert.equal(calls, 0);
    store.grantOperation(agentId, service.id, operation, null);
    const response = await read();
    assert.ok(response.ok && response.text.includes("learn.microsoft.com"));
    office.mandates.update(mandate.id, { reach: [] }, "operator");
    assert.equal((await read()).ok, false);
    assert.equal(calls, 1);
    console.log("Public service access blocked, granted, then blocked after narrowing reach.");

    const references = await chat(`New topic. Read public documentation with aihub_use_service. Service "${name}", operation "${operation}", arguments {"query":"${query}"}. Make one call. Use aihub_show_view to show the title and link of the first matching result as a small OpenUI card. Use a Card with the exact result title and a Link child with the actual returned URL. Do not change any records.`);
    assert.equal(calls, 2, "The model did not perform the expected read.");
    const urls = new Set(lastResponse.match(/https:\/\/learn\.microsoft\.com\/[^\s"<>\\)]+/g));
    const linked = references.some(view => {
      const children = parseView(view.program).root?.props.children;
      return Array.isArray(children) && children.some(card => {
        const { title, children: content } = card.props ?? {};
        return card.typeName === "Card" && /Azure Functions/i.test(title) && lastResponse.includes(title)
          && Array.isArray(content) && content.some(link => link.typeName === "Link" && urls.has(link.props.url));
      });
    });
    assert.ok(linked, "No card matched the title and URL returned by Microsoft Learn.");
    console.log("Live model produced an OpenUI reference from the service response.");
  } finally {
    writeFileSync(join(dir, "verification.json"), JSON.stringify(records, null, 2));
    office.notebook.close();
    await mcp.close();
    await runtime.close();
    store.close();
  }
}
