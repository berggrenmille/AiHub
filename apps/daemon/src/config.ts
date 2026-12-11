import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface DaemonConfig {
  /** Repository root. */
  root: string;
  /** Local state: the SQLite database and per-run working directories. Ignored by git. */
  dataDir: string;
  /** The staff's notes: a folder of markdown that opens as an Obsidian vault. */
  vaultDir: string;
  /** AiHub's own CODEX_HOME, separate from the operator's personal ~/.codex. */
  codexHome: string;
  /** AiHub's own CLAUDE_CONFIG_DIR, separate from the operator's personal ~/.claude. */
  claudeHome: string;
  host: string;
  port: number;
  /** Extra browser origins allowed to call the API, such as the Vite dev server. */
  devOrigins: string[];
  /** Use the fake runtime instead of Codex, for UI work without a sign-in or usage. */
  fakeRuntime: boolean;
  /** Started by the desktop shell (apps/desktop), which shows the tray and notifications itself. */
  shell: boolean;
  /** Where the daemon writes its log under the desktop shell, which has no terminal anyone sees. */
  logFile: string;
  /**
   * Whether the daemon really keeps the PC awake and wakes it. The fake runtime doesn't, so UI work
   * never moves the wake timer, unless AIHUB_NOTIFICATIONS=on.
   */
  osIntegration: boolean;
}

export const DEFAULT_PORT = 7420;

/** Each setting can come from a `--name=value` flag, which wins, or from its environment variable. */
const SETTINGS = {
  port: "AIHUB_PORT",
  "data-dir": "AIHUB_DATA_DIR",
  "vault-dir": "AIHUB_VAULT_DIR",
  notifications: "AIHUB_NOTIFICATIONS",
} as const;

type Setting = keyof typeof SETTINGS;

function setting(name: Setting, env: NodeJS.ProcessEnv, argv: string[]): string | undefined {
  const prefix = `--${name}=`;
  const flag = argv.findLast((arg) => arg.startsWith(prefix));
  return (flag === undefined ? env[SETTINGS[name]] : flag.slice(prefix.length)) || undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv): DaemonConfig {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const fakeRuntime = argv.includes("--fake-runtime");
  const shell = argv.includes("--shell");
  const given = (name: Setting, normalize = (value: string) => value) => {
    const value = setting(name, env, argv);
    return value === undefined ? undefined : normalize(value);
  };

  // The fake runtime keeps its own state, so trying out the UI never mixes with real records.
  const dataDir = given("data-dir", resolve) ?? join(root, "data", ...(fakeRuntime ? ["fake"] : []));
  // An installed app can't write next to its own files, so the shell names a folder for the sign-ins.
  const homes = env.AIHUB_HOMES_DIR ? resolve(env.AIHUB_HOMES_DIR) : root;
  const codexHome = join(homes, ".codex-home");
  const claudeHome = join(homes, ".claude-home");
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(codexHome, { recursive: true });
  mkdirSync(claudeHome, { recursive: true });

  const rawPort = given("port");
  const port = rawPort === undefined ? DEFAULT_PORT : Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error(`The port must be a number from 1 to 65535, not "${rawPort}".`);
  const webPort = Number(env.AIHUB_WEB_PORT ?? 5173);
  // In the installed app only the built UI talks to the daemon, so no dev server origin is allowed.
  const devOrigins = env.NODE_ENV === "production" ? [] : [`http://127.0.0.1:${webPort}`, `http://localhost:${webPort}`];

  const vaultDir = given("vault-dir", resolve) ?? join(dataDir, "vault");

  const notifySetting = given("notifications", (value) => value.toLowerCase());

  return {
    root,
    dataDir,
    vaultDir,
    codexHome,
    claudeHome,
    host: "127.0.0.1",
    port,
    devOrigins,
    fakeRuntime,
    shell,
    logFile: join(dataDir, "logs", "daemon.log"),
    osIntegration: !fakeRuntime || notifySetting === "on",
  };
}
