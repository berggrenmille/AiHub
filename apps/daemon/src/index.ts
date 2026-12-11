import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import pkg from "../package.json" with { type: "json" };
import { loadConfig, readPid } from "./config.ts";
import { Office } from "./office.ts";
import { seedDemoOffice, startDemoActivity } from "./demo.ts";
import { askHealth } from "./instance.ts";
import { LogFile, sendOutputTo } from "./log-file.ts";
import { officeStatus } from "./office-status.ts";
import { NO_PLATFORM } from "./platform.ts";
import { CLAUDE, ClaudeRuntime, pinnedClaudeCommand } from "./runtime/claude-runtime.ts";
import { CODEX, CodexRuntime, pinnedCodexCommand } from "./runtime/codex-runtime.ts";
import { MixedRuntime } from "./runtime/mixed-runtime.ts";
import { ApiRuntime } from "./runtime/api/api-runtime.ts";
import { PROVIDERS } from "./runtime/api/providers.ts";
import { VaultProviderSettings } from "./runtime/api/settings.ts";
import { Scheduler } from "./scheduler.ts";
import { demoClaudeRuntime, demoRuntime } from "./runtime/fake-runtime.ts";
import { installToken } from "./security.ts";
import { buildServer, SIGN_IN_CALLBACK } from "./server.ts";
import { OfficeConnectors } from "./services/connectors.ts";
import { CredentialVault, unprotectedKey } from "./services/credentials.ts";
import { platformProtector } from "./platform/key-stores.ts";
import { McpConnectors } from "./services/mcp-connectors.ts";
import { Store } from "./store/store.ts";
import { daemonAction, iconPath, windowsNames } from "./windows/names.ts";
import { Tray } from "./windows/tray.ts";
import { windowsPlatform } from "./windows/windows-platform.ts";

const config = loadConfig();
// Started by Windows or the desktop shell, the daemon has no terminal anyone sees, so everything it says goes to the log.
const log = config.background || config.shell ? new LogFile(config.logFile) : null;
if (log) sendOutputTo(log);

const store = new Store(join(config.dataDir, "aihub.db"));
const token = installToken(store);
// Each staff member runs on the model picked on their profile card: through a provider's API with
// Kontor's own loop, or on Codex or Claude, which also do project work. The API providers come first,
// so one with a key gives the office its default. The fake office has Codex and Claude, as fakes.
const codex = config.fakeRuntime ? null : new CodexRuntime({ command: pinnedCodexCommand(config.root), codexHome: config.codexHome });
// The fake office keeps its vault's key in the clear, so the API key settings can be tried there
// with nothing sealed by the operator's account. Its staff still run on the fakes.
const vault = new CredentialVault(store, codex ? platformProtector() : unprotectedKey());
const apiSettings = new VaultProviderSettings(vault, store);
const apiRuntimes = PROVIDERS.map((info) => new ApiRuntime({ provider: info.id, settings: apiSettings, contextsDir: join(config.dataDir, "api-contexts") }));
const runtime = codex
  ? new MixedRuntime(
      ...apiRuntimes.map((api) => ({ name: api.name, runtime: api, modelPrefix: `${api.info.id}/`, projects: false })),
      { name: CODEX, runtime: codex, home: true },
      { name: CLAUDE, runtime: new ClaudeRuntime({ claudeHome: config.claudeHome, cli: pinnedClaudeCommand(config.root) }), modelPrefix: "claude-" },
    )
  : new MixedRuntime({ name: CODEX, runtime: demoRuntime() }, { name: CLAUDE, runtime: demoClaudeRuntime(), modelPrefix: "claude-" });
// AiHub reaches MCP servers itself, with sign-ins sealed by the system for the operator's account; ChatGPT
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
const platform = config.osIntegration
  ? windowsPlatform({
      names: windowsNames(config.windowsName),
      port: config.port,
      action: daemonAction(config),
      // Under the desktop shell, the shell notifies.
      notifications: config.notifications && !config.shell,
      // Only the installed daemon, which Windows starts in the background, keeps the wake task.
      wake: config.background,
    })
  : NO_PLATFORM;
const office = new Office({ store, runtime, vaultDir: config.vaultDir, platform, connectors, workDir: join(config.dataDir, "worktrees") });

// The daemon only listens on loopback (DESIGN.md › Architecture).
const webRoot = join(config.root, "apps", "web", "dist");
const app = await buildServer({
  office,
  version: pkg.version,
  token,
  devOrigins: config.devOrigins,
  port: config.port,
  webRoot,
  logger: log ? { level: "info", stream: log } : true,
  onQuit: config.background || config.shell ? () => void quit() : undefined,
  apiProviders: { runtimes: apiRuntimes, settings: apiSettings, onChange: () => void office.refreshRuntimeStatus().catch(() => {}) },
});

// Claim the port before the office starts, since starting closes out runs a daemon left unfinished:
// a second copy must leave the running daemon's work alone.
try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  await app.close();
  await connectors?.close();
  await runtime.close();
  store.close();
  if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
  const answer = await askHealth(config.port, token);
  if (answer.kind === "aihub") {
    console.info(`AiHub is already running at http://127.0.0.1:${config.port}/`);
    process.exit(0);
  }
  console.error(
    answer.kind === "other-aihub"
      ? `Another AiHub, with a different data folder, is using port ${config.port}. Stop it, or give this one another port with AIHUB_PORT.`
      : `Port ${config.port} is in use by another program, so AiHub can't start. Give AiHub another port with AIHUB_PORT.`,
  );
  process.exit(1);
}

office.start();
// AIHUB_DEMO=off leaves the fake office empty, as a new operator finds it: Vera alone.
if (config.fakeRuntime && process.env.AIHUB_DEMO !== "off") {
  seedDemoOffice(office);
  startDemoActivity(office);
}
office.notebook.watch();
office.scheduler = new Scheduler(office);
void office.refreshRuntimeStatus();
office.scheduler.start();

// The pid tells `npm run windows -- uninstall` which process to stop.
const { pidFile } = config;
if (config.background) {
  writeFileSync(pidFile, String(process.pid));
  if (!existsSync(webRoot)) console.warn("The office isn't built, so the browser gets nothing. Run `npm run windows -- install` to build it.");
}

// The background daemon shows an icon in the notification area: it opens the office, says what the
// briefing does next and what needs the operator, and quits AiHub.
const tray =
  config.background && config.osIntegration && process.platform === "win32"
    ? new Tray({
        name: windowsNames(config.windowsName).displayName,
        url: `http://127.0.0.1:${config.port}/`,
        icon: iconPath(config.root, "ico"),
        notesDir: config.vaultDir,
        onQuit: () => void quit(),
      })
    : null;
if (tray) {
  tray.start();
  let pending: NodeJS.Timeout | null = null;
  const refresh = () => {
    pending = null;
    tray.show(officeStatus(office));
  };
  refresh();
  // Streamed reply text changes nothing the icon shows.
  office.bus.subscribe(({ event }) => {
    if (event.type !== "delta") pending ??= setTimeout(refresh, 500);
  });
  let minutes = 0;
  setInterval(() => {
    // "Tomorrow" becomes "today", and a sign-in made in a terminal shows within a few minutes.
    if (++minutes % 5 === 0 && office.runtimeStatus?.signedIn === false) void office.refreshRuntimeStatus();
    refresh();
  }, 60_000).unref();
}

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  tray?.close();
  office.scheduler?.stop();
  await app.close();
  office.notebook.close();
  await connectors?.close();
  await runtime.close();
  await platform.close();
  store.close();
  if (config.background && readPid(pidFile) === process.pid) rmSync(pidFile, { force: true });
}

/** Stops the daemon for good: from the tray icon, when `npm run windows` asks, or when the desktop shell quits. */
async function quit() {
  console.info("Quitting, as asked");
  await stop();
  process.exit(0);
}

process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
// Windows signals sign-out and shutdown to a console program as SIGHUP.
process.on("SIGHUP", () => void stop());
