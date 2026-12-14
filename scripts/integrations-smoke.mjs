// Real HTTP, event stream, OpenUI renderer and built web UI. No external accounts or user data.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { Office } from "@aihub/core/office";
import { installToken } from "@aihub/core/security";
import { Store } from "@aihub/core/store/store";
import { demo, FakeRuntime } from "@aihub/runtimes/fake-runtime";
import { FAKE_MAIL_URL } from "@aihub/runtimes/fake-connectors";
import { MixedRuntime } from "@aihub/runtimes/mixed-runtime";
import { buildServer } from "@aihub/server/server";

const dir = mkdtempSync(join(tmpdir(), "kontor-setup-"));
const store = new Store(":memory:");
const fake = new FakeRuntime();
fake.catalog = fake.catalog.map(m => ({ ...m, images: true }));
const runtime = new MixedRuntime({ name: "Codex", runtime: fake, home: true });
const office = new Office({ store, runtime, connectors: fake.connectors, vaultDir: join(dir, "notes"), workDir: join(dir, "work") });
const app = await buildServer({ office, version: "0.0.0", token: installToken(store), webRoot: join(process.cwd(), "apps/web/dist"), logger: false });
let browser;
let received;
fake.respond = async (input, options) => {
  received = { input, media: options.media };
  const result = await options.onToolCall({ name: "aihub_show_view", arguments: { title: "Connect calendar", program: 'root = Stack([IntegrationPicker("calendar")])' } });
  return { status: "completed", text: result.ok ? "Choose a connection." : result.text, usage: null };
};
try {
  office.start();
  await office.refreshRuntimeStatus();
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const click = name => page.getByRole("button", { name, exact: true }).first().click();
  await page.goto(url);
  const chooser = page.getByRole("combobox", { name: "Which model should Vera use?" });
  await chooser.waitFor();
  assert.equal(await chooser.inputValue(), "");
  await page.locator("#welcome-input").fill("Wait for my choice");
  assert.ok(await page.getByRole("button", { name: "Send to Vera" }).isDisabled());
  await chooser.selectOption("fake-light");
  await page.getByRole("button", { name: "Attach files" }).waitFor();
  assert.equal(office.officeDefault().model, "fake-light");
  await page.reload();
  await page.getByRole("button", { name: "Attach files" }).waitFor();
  assert.equal(await chooser.inputValue(), "fake-light");
  const [picker] = await Promise.all([page.waitForEvent("filechooser"), click("Attach files")]);
  await picker.setFiles([
    { name: "sample.txt", mimeType: "text/plain", buffer: Buffer.from("synthetic event") },
    { name: "sample.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvX6gAAAABJRU5ErkJggg==", "base64") },
  ]);
  await page.getByRole("button", { name: "Remove sample.png" }).waitFor();
  await page.locator("#welcome-input").fill("Help me with calendar setup.");
  await click("Send to Vera");
  await page.getByText("Choose a connection", { exact: true }).first().waitFor();
  assert.match(received.input, /synthetic event/);
  assert.equal(received.media[0].mime, "image/png");
  assert.doesNotMatch(JSON.stringify(office.snapshot().messages), /synthetic event|iVBOR/);

  const composer = page.locator(".composer .message-box").first();
  const draft = composer.locator("textarea");
  const height = () => composer.evaluate(el => el.offsetHeight);
  const empty = await height();
  assert.ok(empty <= 60, "Idle composer should fit on one row");
  await draft.fill("First line");
  await draft.press("Shift+Enter");
  await draft.pressSequentially("Second line");
  assert.equal(await draft.inputValue(), "First line\nSecond line");
  assert.ok(await height() > empty);
  await draft.fill("");
  assert.equal(await height(), empty);

  await page.setViewportSize({ width: 390, height: 844 });
  const name = "quarterly-report-".repeat(6) + "notes.txt";
  await composer.locator('input[type="file"]').setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from("notes") });
  const remove = composer.getByRole("button", { name: `Remove ${name}` });
  await remove.waitFor();
  assert.ok(await composer.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
  await remove.click();
  assert.equal(await composer.locator(".attachment-chip").count(), 0);
  assert.ok(await draft.evaluate(el => el === document.activeElement));
  await page.setViewportSize({ width: 1280, height: 800 });

  await click("Remote MCP");
  await page.getByLabel("Connection name").fill("Example mail");
  await page.getByLabel("Server URL").fill(FAKE_MAIL_URL);
  await click("Review connection");
  assert.equal(store.listServices().length, 0);
  await click("Add connection");
  await page.getByText("Example mail", { exact: true }).first().waitFor();
  assert.equal(store.listServices().length, 1);
  assert.equal(store.listServiceGrants().length, 0);
  await click("Add integration");
  await page.getByText("Import JSON", { exact: true }).click();
  await page.getByLabel("Server configuration").fill(JSON.stringify({ mcpServers: { local: { command: "node", args: ["example.js"] } } }));
  await click("Review connection");
  assert.ok(await page.getByRole("button", { name: "Run and connect" }).isDisabled());
  await click("Cancel");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("Outlook Calendar", { exact: true }).click();
  await page.getByText("Application client ID").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.equal(store.listServices().length, 1);

  fake.respond = demo;
  await page.reload();
  await click("Office");
  const count = office.snapshot().conversations.length;
  await click("Plan a hire");
  const hire = page.getByRole("dialog", { name: "Plan a hire" });
  assert.ok(await hire.getByRole("button", { name: "Ask Vera for a proposal" }).isDisabled());
  await hire.getByRole("button", { name: "Calendar" }).click();
  assert.match(await hire.getByLabel("What should they handle?").inputValue(), /calendar/);
  await page.keyboard.press("Escape");
  await hire.waitFor({ state: "hidden" });
  assert.equal(office.snapshot().conversations.length, count);

  await page.setViewportSize({ width: 1280, height: 800 });
  await click("Plan a hire");
  await hire.getByLabel("What should they handle?").fill("Watch my reading list folder.");
  await hire.getByLabel(/When should they check in/).fill("Weekdays at 10");
  await click("Ask Vera for a proposal");
  await page.locator("li.message-agent").filter({ hasText: /I've proposed .* to watch Reading list/ }).waitFor();
  const topic = office.snapshot().conversations.find(c => c.title.startsWith("Hire · "));
  assert.ok(topic && topic.kind === "topic");
  assert.match(await page.locator(".message-operator").last().innerText(), /Weekdays at 10/);
  assert.equal(office.snapshot().agents.length, 1);

  const ledger = page.locator(".message-activity details").filter({ hasText: "Proposed hiring" });
  assert.equal(await ledger.evaluate(el => el.open), false);
  await ledger.locator("summary").click();
  await ledger.getByText("Access · Prepare").waitFor();
  office.postMessage(topic.id, topic.agentId, "Microsoft 365 Calendar is approved. The server does not support dynamic client registration.", null, "notice");
  const notice = page.locator(".message-notice").last();
  await notice.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const row of [ledger, notice]) {
    assert.ok(await row.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
  }
  assert.ok(await notice.locator("time").evaluate(el => el.offsetHeight < 2 * parseFloat(getComputedStyle(el).lineHeight)));
  await ledger.locator("summary").click();
  assert.equal(await ledger.evaluate(el => el.open), false);
  assert.deepEqual(errors, []);
  console.log("Welcome, attachments, OpenUI, MCP review, mobile setup, hiring and chat activity passed.");
} finally {
  await browser?.close();
  await app.close();
  office.notebook.close();
  await runtime.close();
  store.close();
}
