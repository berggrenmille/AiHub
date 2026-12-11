import { join, resolve } from "node:path";

// How the shell starts the daemon, and on which port. Pure, so it is tested without Electron.
//
// The daemon runs as a child process with plain Node semantics, not in an Electron utilityProcess:
// - In development it runs exactly as `npm run dev:daemon` does, on the system's Node with tsx, so
//   what works in a terminal works under the shell.
// - Installed, it runs on the app's own binary in Node mode (ELECTRON_RUN_AS_NODE), from a bundle
//   built at packaging time, so nothing else needs installing.
// - A detached child process outlives the shell's main process: if the shell crashes, the office
//   keeps its schedule, and the next shell adopts it through its port. A utilityProcess dies with
//   the shell.
// - The daemon stops through POST /api/quit, which closes its runs and database properly; killing a
//   process on Windows gives it no chance to.

/** 1.0 and development use 7420; the installed app has its own port, so it never adopts a 1.0 daemon serving another office. */
export const DEV_PORT = 7420;
export const INSTALLED_PORT = 7430;
export const DEV_WEB_PORT = 5173;

export interface LaunchInput {
  /** Whether this is the installed app (Electron's app.isPackaged). */
  packaged: boolean;
  /** The shell's own command line, after Electron's arguments. */
  argv: string[];
  env: NodeJS.ProcessEnv;
  /** The repository root, in development. */
  repoRoot: string;
  /** Electron's resources folder, installed. */
  resourcesPath: string;
  /** Electron's own binary, which runs the daemon in Node mode when installed. */
  execPath: string;
  /** The app's user data folder, where the installed app keeps the office. */
  userData: string;
}

export interface Launch {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  port: number;
  /** The office's data folder, where its database holds the install token that tells this office's daemon from another's. */
  dataDir: string;
  /** What the window loads: the daemon itself, or Vite's dev server in development. */
  windowUrl: string;
}

/** Settings the shell passes on to the daemon as given: `--fake-runtime` and the folders. */
const PASSED_ON = ["--fake-runtime", "--data-dir=", "--vault-dir=", "--notifications="];

function flag(argv: string[], name: string): string | undefined {
  return argv.findLast((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
}

export function daemonLaunch(input: LaunchInput): Launch {
  const { argv, env } = input;
  const rawPort = flag(argv, "port") ?? env.AIHUB_PORT;
  const port = rawPort ? Number(rawPort) : input.packaged ? INSTALLED_PORT : DEV_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error(`The port must be a number from 1 to 65535, not "${rawPort}".`);
  const passOn = argv.filter((arg) => PASSED_ON.some((name) => arg === name || (name.endsWith("=") && arg.startsWith(name))));
  const daemonArgs = ["--shell", `--port=${port}`, ...passOn];
  const givenDataDir = flag(argv, "data-dir") ?? env.AIHUB_DATA_DIR;

  if (!input.packaged) {
    const webPort = Number(env.AIHUB_WEB_PORT ?? DEV_WEB_PORT);
    return {
      // npm says which Node runs the scripts; the shell uses the same one.
      command: env.npm_node_execpath || "node",
      args: ["--import", "tsx", "--disable-warning=ExperimentalWarning", "src/index.ts", ...daemonArgs],
      cwd: join(input.repoRoot, "apps", "daemon"),
      env: { ...env, AIHUB_WEB_PORT: String(webPort) },
      port,
      // As apps/daemon/src/config.ts picks it: the fake office keeps its own folder.
      dataDir: givenDataDir ? resolve(givenDataDir) : join(input.repoRoot, "data", ...(argv.includes("--fake-runtime") ? ["fake"] : [])),
      windowUrl: `http://127.0.0.1:${webPort}/`,
    };
  }

  const root = join(input.resourcesPath, "kontor");
  const dataDir = givenDataDir ? resolve(givenDataDir) : join(input.userData, "office");
  return {
    command: input.execPath,
    args: [join(root, "apps", "daemon", "dist", "index.mjs"), ...daemonArgs.filter((arg) => !arg.startsWith("--data-dir=")), `--data-dir=${dataDir}`],
    cwd: root,
    env: { ...env, ELECTRON_RUN_AS_NODE: "1", NODE_ENV: "production", AIHUB_HOMES_DIR: input.userData },
    port,
    dataDir,
    windowUrl: `http://127.0.0.1:${port}/`,
  };
}
