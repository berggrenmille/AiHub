import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pkg from "../package.json" with { type: "json" };
import { loadConfig } from "./config.ts";
import { Office } from "@aihub/core/office";
import { sampleReader, samplePrograms, seedDemoOffice, startDemoActivity } from "./demo.ts";
import { askHealth } from "./instance.ts";
import { LogFile, sendOutputTo } from "./log-file.ts";
import { NO_PLATFORM } from "@aihub/core/platform";
import { CLAUDE, ClaudeRuntime, pinnedClaudeCommand } from "@aihub/runtimes/claude-runtime";
import { CODEX, CodexRuntime, pinnedCodexCommand } from "@aihub/runtimes/codex-runtime";
import { MixedRuntime } from "@aihub/runtimes/mixed-runtime";
import { ApiRuntime } from "@aihub/runtimes/api/api-runtime";
import { PROVIDERS } from "@aihub/runtimes/api/providers";
import { VaultProviderSettings } from "@aihub/runtimes/api/settings";
import { Scheduler } from "@aihub/core/scheduler";
import { demoClaudeRuntime, demoRuntime } from "@aihub/runtimes/fake-runtime";
import { installToken } from "@aihub/core/security";
import { buildServer, SIGN_IN_CALLBACK } from "@aihub/server/server";
import { OfficeConnectors } from "@aihub/connections/services/connectors";
import { CredentialVault, unprotectedKey } from "@aihub/connections/services/credentials";
import { chooseProtector, onPath, platformProtector } from "./platform/key-stores.ts";
import { McpConnectors } from "@aihub/connections/services/mcp-connectors";
import { Store } from "@aihub/core/store/store";
import { shellWakeAction, windowsPlatform } from "./platform/windows/windows-platform.ts";

const config = loadConfig();
// Started by the desktop shell, the daemon has no terminal anyone sees, so everything it says goes to the log.
const log = config.shell ? new LogFile(config.logFile) : null;
if (log) sendOutputTo(log);

const localPreview = config.fakeRuntime && process.argv.find(arg => arg.startsWith("--rehearse="))?.split("=")[1];
const replay = config.fakeRuntime && process.argv.find(arg => arg.startsWith("--replay="))?.slice("--replay=".length);
const scenes = replay
  ? (await import("./rehearse.ts")).replayRehearsal(replay)
  : localPreview === "ollama" || localPreview === "lmstudio"
    ? await (await import("./rehearse.ts")).rehearse(localPreview, config.dataDir)
    : samplePrograms;
const store = new Store(join(config.dataDir, "aihub.db"));
const token = installToken(store);
// Each staff member runs on the model picked on their profile card: through a provider's API with
// Kontor's own loop, or on Codex or Claude, which also do project work. The API providers come first,
// so one with a key gives the office its default. The fake office has Codex and Claude, as fakes.
const codex = config.fakeRuntime ? null : new CodexRuntime({ command: pinnedCodexCommand(config.root), codexHome: config.codexHome });
// No provider routes or live connectors are exposed by the sample office.
const vault = new CredentialVault(store, codex ? platformProtector() : unprotectedKey());
const apiSettings = new VaultProviderSettings(vault, store);
const apiRuntimes = PROVIDERS.map((info) => new ApiRuntime({ provider: info.id, settings: apiSettings, contextsDir: join(config.dataDir, "api-contexts") }));
const runtime = codex
  ? new MixedRuntime(
      ...apiRuntimes.map((api) => ({ name: api.name, runtime: api, modelPrefix: `${api.info.id}/`, projects: false })),
      { name: CODEX, runtime: codex, home: true },
      { name: CLAUDE, runtime: new ClaudeRuntime({ claudeHome: config.claudeHome, cli: pinnedClaudeCommand(config.root) }), modelPrefix: "claude-" },
    )
  : new MixedRuntime({ name: CODEX, runtime: demoRuntime(sampleReader(store, scenes)) }, { name: CLAUDE, runtime: demoClaudeRuntime(sampleReader(store, scenes)), modelPrefix: "claude-" });
// Kontor reaches MCP servers itself, with sign-ins sealed by the system for the operator's account; ChatGPT
// apps stay with Codex. The fake office keeps its fake services.
const connectors = codex
  ? new OfficeConnectors({
      apps: codex.connectors,
      mcp: new McpConnectors({
        vault,
        redirectUrl: `http://127.0.0.1:${config.port}${SIGN_IN_CALLBACK}`,
        version: pkg.version,
      }),
    })
  : undefined;
// The platform keeps the PC awake while work is due and, in the installed app, wakes it for the next
// scheduled run by starting Kontor hidden. The desktop shell notifies, so the daemon doesn't.
const platform = config.osIntegration ? windowsPlatform({ wake: config.shell ? shellWakeAction() : null }) : NO_PLATFORM;
const office = new Office({ store, runtime, vaultDir: config.vaultDir, platform, connectors, workDir: join(config.dataDir, "worktrees") });

// The daemon only listens on loopback (DESIGN.md › Architecture).
const webRoot = join(config.root, "apps", "web", "dist");
let sample: ReturnType<typeof startSample> | undefined;
const app = await buildServer({
  office,
  version: pkg.version,
  token,
  devOrigins: config.devOrigins,
  port: config.port,
  webRoot,
  logger: log ? { level: "info", stream: log } : true,
  onQuit: config.shell ? () => void quit() : undefined,
  sampleOffice: config.fakeRuntime,
  openSample: config.fakeRuntime ? undefined : async () => {
    sample ??= startSample().catch(error => { sample = undefined; throw error; });
    return (await sample).url;
  },
  apiProviders: config.fakeRuntime ? undefined : {
    runtimes: apiRuntimes, settings: apiSettings,
    storage: chooseProtector({ platform: process.platform, hasSecretTool: () => onPath("secret-tool") }),
    onChange: () => void office.providersChanged().catch(() => {}),
  },
});

// Claim the port before the office starts, since starting closes out runs a daemon left unfinished:
// a second copy must leave the running daemon's work alone.
try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  await app.close();
  if (sample) await (await sample).close();
  await connectors?.close();
  await runtime.close();
  store.close();
  if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
  const answer = await askHealth(config.port, token);
  if (answer.kind === "aihub") {
    console.info(`Kontor is already running at http://127.0.0.1:${config.port}/`);
    process.exit(0);
  }
  console.error(
    answer.kind === "other-aihub"
      ? `Another Kontor, with a different data folder, is using port ${config.port}. Stop it, or give this one another port with AIHUB_PORT.`
      : `Port ${config.port} is in use by another program, so Kontor can't start. Give Kontor another port with AIHUB_PORT.`,
  );
  process.exit(1);
}

office.start();
// AIHUB_DEMO=off leaves the fake office empty, as a new operator finds it: Vera alone.
if (config.fakeRuntime && process.env.AIHUB_DEMO !== "off") {
  seedDemoOffice(office, scenes);
  startDemoActivity(office);
}
office.notebook.watch();
office.scheduler = new Scheduler(office);
void office.refreshRuntimeStatus();
office.scheduler.start();

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  office.scheduler?.stop();
  await app.close();
  if (sample) await (await sample).close();
  office.notebook.close();
  await connectors?.close();
  await runtime.close();
  await platform.close();
  store.close();
}

/** Stops the daemon for good, when the desktop shell quits. */
async function quit() {
  console.info("Quitting, as asked");
  await stop();
  process.exit(0);
}

process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
// Windows signals sign-out and shutdown to a console program as SIGHUP.
process.on("SIGHUP", () => void stop());

// The tour runs on its own loopback listener with a separate store and no live providers.
async function startSample() {
  const root = mkdtempSync(join(tmpdir(), "kontor-tour-"));
  const store = new Store(join(root, "sample.db"));
  const runtime = demoRuntime(sampleReader(store));
  const office = new Office({ store, runtime, vaultDir: join(root, "notes"), platform: NO_PLATFORM, workDir: join(root, "work") });
  const app = await buildServer({ office, version: pkg.version, token: installToken(store), webRoot, sampleOffice: true, logger: false });
  const close = async () => {
    await app.close();
    office.notebook.close();
    await runtime.close();
    store.close();
  };
  try {
    office.start();
    seedDemoOffice(office);
    await office.refreshRuntimeStatus();
    const url = await app.listen({ host: "127.0.0.1", port: 0 });
    return { url, close };
  } catch (error) {
    await close();
    throw error;
  }
}
