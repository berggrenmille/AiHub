import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A new, isolated office on every launch. Never reuse or erase an existing office.
const sample = mkdtempSync(join(tmpdir(), "kontor-demo-"));
Object.assign(process.env, {
  AIHUB_PORT: process.env.KONTOR_DEMO_PORT ?? "7421",
  AIHUB_HOMES_DIR: sample, AIHUB_DATA_DIR: sample, AIHUB_VAULT_DIR: join(sample, "notes"),
  AIHUB_DEMO: "on", AIHUB_NOTIFICATIONS: "off",
});
const options = process.argv.slice(2);
if (options.length > 1) throw new Error("Choose one rehearsal or replay.");
const [option] = options;
if (option?.startsWith("--replay=") && option.length > "--replay=".length) {
  console.info("Replaying recorded OpenUI screens against sample data. No live model calls.");
} else {
  if (option && !["--rehearse=ollama", "--rehearse=lmstudio"].includes(option)) throw new Error("Choose --rehearse=ollama, --rehearse=lmstudio or --replay=path/to/rehearsal.json.");
  if (option) console.info(`Generating three screens locally. Trace folder: ${sample}`);
}
process.argv.push("--fake-runtime");
await import("../apps/daemon/src/index.ts");
console.info(`Open http://127.0.0.1:${process.env.AIHUB_PORT} · Sample data in ${sample}`);
