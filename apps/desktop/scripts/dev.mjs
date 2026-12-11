// `npm run desktop`: Vite's dev server for the office, and the shell, which starts the daemon itself.
// Arguments go to the shell, which passes --fake-runtime, --data-dir= and the like on to the daemon:
//   npm run desktop -- --fake-runtime
// When the shell quits (Quit in the tray), Vite stops too. The daemon is the shell's to stop.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const root = fileURLToPath(new URL("../../..", import.meta.url));
const electron = createRequire(import.meta.url)("electron");

execFileSync(process.execPath, ["scripts/build-main.mjs"], { cwd: desktop, stdio: "inherit" });

const web = spawn("npm run dev -w @aihub/web", { cwd: root, stdio: "inherit", shell: true });
const shell = spawn(electron, [desktop, ...process.argv.slice(2)], { cwd: desktop, stdio: "inherit" });

function stopWeb() {
  if (web.exitCode !== null || !web.pid) return;
  // npm starts Vite through a shell, so the whole tree goes; the daemon isn't in it.
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(web.pid), "/T", "/F"], { stdio: "ignore" });
  else web.kill("SIGTERM");
}

shell.on("exit", (code) => {
  stopWeb();
  process.exit(code ?? 0);
});
web.on("exit", (code) => {
  if (code) console.error(`Vite stopped (exit code ${code}); the window shows the office again once it runs.`);
});
