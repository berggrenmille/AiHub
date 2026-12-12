// CI smoke test against built assets and a disposable office. Never use an existing listener.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright";

const port = "17582";
const replay = process.argv.slice(2);
if (replay.length && (replay.length !== 1 || !replay[0].startsWith("--replay="))) throw new Error("Expected --replay=path/to/rehearsal.json");
const daemon = spawn(process.execPath, ["--import", "tsx", "scripts/demo.mjs", ...replay], {
  env: { ...process.env, KONTOR_DEMO_PORT: port }, stdio: ["ignore", "pipe", "inherit"],
});
const exited = once(daemon, "exit");
let browser;
try {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Sample startup timed out")), 30000);
    daemon.stdout.on("data", data => {
      if (String(data).includes("Sample data in")) {
        clearTimeout(timeout);
        resolve();
      }
    });
    daemon.once("exit", () => { clearTimeout(timeout); reject(new Error("Sample stopped")); });
  });
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const button = name => page.getByRole("button", { name, exact: typeof name === "string" });
  await page.goto(`http://127.0.0.1:${port}`);
  await button(/Elin: Planning overlaps/).click();
  await button("11:30").click();
  await button(/Read reply from Mia/).click();
  await page.getByText(/Ends 15 min after/).waitFor();
  assert.ok(await button("Save draft").isDisabled());
  await button("11:00").click();
  const reply = page.getByRole("textbox", { name: "Reply to Mia" });
  assert.match(await reply.inputValue(), /11:00/);
  await reply.fill("Mia, could we do 11:00?");
  await button("Ledger").click();
  await button(/^Today/).click();
  assert.equal(await reply.inputValue(), "Mia, could we do 11:00?");
  await button("Save draft").click();
  await page.getByText("Mia, could we do 11:00?", { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await button("Undo").click();
  await page.getByRole("heading", { name: "Planning overlaps your client review" }).waitFor();
  await button("Office").click();
  await button("Review clash").waitFor();
  assert.ok(await page.getByRole("region", { name: "Office floor" }).evaluate(el => el.scrollWidth <= el.clientWidth));
  await button("More").click();
  await button("Dashboards").click();
  await page.getByRole("heading", { name: "Open threads" }).waitFor();
  assert.deepEqual(errors, []);
  console.log("Kontor desktop and phone smoke checks passed.");
} finally {
  await browser?.close();
  daemon.kill();
  await exited;
}
