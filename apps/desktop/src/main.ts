import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { app, BrowserWindow, Menu, nativeImage, Notification, powerMonitor, session, shell, Tray, type MenuItemConstructorOptions } from "electron";
import { autoUpdater } from "electron-updater";
import type { DaemonEvent, StateSnapshot } from "@aihub/shared";
import { DaemonClient, TOKEN_COOKIE } from "./daemon-client.ts";
import { EventStream } from "./event-stream.ts";
import { daemonLaunch } from "./launch.ts";
import { needsAttention, trayMenu, trayTooltip, type MenuAction } from "./menu.ts";
import { pauseAll, resumeAll, statusChange, type MandateApi } from "./pause.ts";
import { SettingsFile } from "./settings.ts";
import { Supervisor, type DaemonProcess } from "./supervisor.ts";
import { updateFeed } from "./updates.ts";
import { officeNotification, WaitingList, type ShellNotification } from "./waiting.ts";

// Kontor's desktop shell (docs/v2/03-technical-plan.md › Desktop shell): one window on the office the
// daemon serves, a tray icon, notifications for what waits for the operator, and the daemon kept
// running as its own process. Closing the window hides it; Quit in the tray stops the daemon too.

/** Placeholder until the company exists (docs/v2/05-prerequisites.md); matches electron-builder.config.cjs. */
const APP_ID = "app.kontor.desktop";

// Development keeps its own settings and instance lock, so it runs beside an installed Kontor.
if (!app.isPackaged) app.setPath("userData", join(app.getPath("appData"), "Kontor Dev"));

const logDir = join(app.getPath("userData"), "logs");
mkdirSync(logDir, { recursive: true });
function log(message: string) {
  const line = `${new Date().toISOString()} ${message}\n`;
  process.stdout.write(`[shell] ${line}`);
  try {
    appendFileSync(join(logDir, "shell.log"), line);
  } catch {
    // Logging never takes the shell down.
  }
}

// For checks of the development shell from outside: KONTOR_DEBUG_PORT opens Chromium's DevTools port.
if (!app.isPackaged && process.env.KONTOR_DEBUG_PORT) app.commandLine.appendSwitch("remote-debugging-port", process.env.KONTOR_DEBUG_PORT);

if (!app.requestSingleInstanceLock()) {
  // Kontor already runs: it shows its window, or quits for `--quit` (below, "second-instance"), and this copy leaves.
  app.exit(0);
} else if (process.argv.includes("--quit")) {
  // Nothing runs to quit.
  app.exit(0);
} else {
  main();
}

function main() {
  const repoRoot = resolve(app.getAppPath(), "..", "..");
  const launch = daemonLaunch({
    packaged: app.isPackaged,
    argv: process.argv.slice(app.isPackaged ? 1 : 2),
    env: process.env,
    repoRoot,
    resourcesPath: process.resourcesPath,
    execPath: process.execPath,
    userData: app.getPath("userData"),
  });
  // Only this office's daemon is adopted: one serving another office on the same port is left alone.
  const client = new DaemonClient(launch.port, () => installToken(join(launch.dataDir, "aihub.db")));
  const settings = new SettingsFile(join(app.getPath("userData"), "settings.json"));
  const waiting = new WaitingList();
  const startHidden = process.argv.includes("--hidden") || (process.platform === "darwin" && app.getLoginItemSettings().wasOpenedAtLogin);

  let window: BrowserWindow | null = null;
  let tray: Tray | null = null;
  let quitting = false;
  let stopped = false;
  let pausing = false;
  let hasMandates = false;
  let lastEventId: string | null = null;
  let stateLoaded = false;
  let officeLoaded = false;
  const shown = new Set<Notification>();

  const supervisor = new Supervisor({
    launch: launchDaemon,
    health: () => client.health(),
    quit: () => client.quit(),
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
    now: () => Date.now(),
    log,
  });

  const stream = new EventStream({
    port: launch.port,
    token: () => client.session(),
    after: () => lastEventId,
    onMessage: (message) => {
      if (message.id) lastEventId = message.id;
      let event: DaemonEvent;
      try {
        event = JSON.parse(message.data) as DaemonEvent;
      } catch {
        return;
      }
      if (event.type === "resync") {
        // The daemon no longer has the events since the last one seen: start again from its state.
        lastEventId = null;
        void loadState(false);
        return;
      }
      if (event.type === "mandate") hasMandates = true;
      const notification = waiting.apply(event) ?? officeNotification(event);
      if (notification) notify(notification);
      refreshTray();
    },
    log,
  });

  function launchDaemon(): DaemonProcess {
    log(`Starting the daemon: ${launch.command} ${launch.args.join(" ")}`);
    const child = spawn(launch.command, launch.args, {
      cwd: launch.cwd,
      env: launch.env,
      // The daemon logs to its own file under --shell; stderr is kept for what it says before that, or as it fails.
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
      // Not tied to the shell: on Windows a child that isn't detached sits in a job that ends it with
      // the shell, and elsewhere Ctrl+C in a terminal would reach it. If the shell crashes, the office
      // keeps working, and the next shell finds it on its port.
      detached: true,
    });
    let tail = "";
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      tail = (tail + chunk).slice(-4_000);
      if (!app.isPackaged) process.stderr.write(chunk);
    });
    // Ignore a stderr that breaks: the daemon goes on, and its exit is what counts.
    child.stderr.on("error", () => {});
    const listeners: Array<(code: number | null, signal: string | null) => void> = [];
    let ended: [number | null, string | null] | null = null;
    const end = (code: number | null, signal: string | null) => {
      if (ended) return;
      ended = [code, signal];
      for (const listener of listeners) listener(code, signal);
    };
    child.on("exit", end);
    child.on("error", (error) => {
      tail += `\n${error.message}`;
      end(null, "spawn-failed");
    });
    return {
      onExit: (listener) => (ended ? listener(...ended) : listeners.push(listener)),
      kill: () => child.kill(),
      stderrTail: () => tail,
    };
  }

  // The office -------------------------------------------------------------------------------

  async function loadState(announce: boolean) {
    try {
      const snapshot = await client.getJson<StateSnapshot>("/api/state");
      lastEventId = snapshot.lastEventId;
      hasMandates = Array.isArray(snapshot.mandates);
      const summary = waiting.load(snapshot, announce);
      if (summary) notify(summary);
      stateLoaded = true;
      stream.start();
      refreshTray();
    } catch (error) {
      log(`Couldn't read the office's state: ${(error as Error).message}`);
    }
  }

  async function giveWindowTheToken() {
    const token = await client.session();
    if (!token) return;
    // The same cookie the daemon gives a browser (packages/core/src/security.ts), set before the page
    // loads so its first API call already carries it. Cookies ignore the port, so one covers both the
    // daemon and Vite's dev server.
    await session.defaultSession.cookies.set({
      url: "http://127.0.0.1/api",
      name: TOKEN_COOKIE,
      value: token,
      path: "/api",
      httpOnly: true,
      sameSite: "strict",
      expirationDate: Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600,
    });
  }

  async function officeRunning() {
    try {
      await giveWindowTheToken();
    } catch (error) {
      log(`Couldn't hand the window its token: ${(error as Error).message}`);
    }
    if (!officeLoaded && window && !window.isDestroyed()) {
      officeLoaded = true;
      void window.loadURL(launch.windowUrl);
    }
    if (!stateLoaded) await loadState(true);
    else stream.reconnect();
  }

  supervisor.onChange((state) => {
    refreshTray();
    if (state.kind === "running") void officeRunning();
  });

  // The window -------------------------------------------------------------------------------

  const officeOrigins = new Set([new URL(launch.windowUrl).origin, client.origin]);

  function createWindow() {
    window = new BrowserWindow({
      width: 1360,
      height: 880,
      minWidth: 960,
      minHeight: 600,
      show: false,
      title: "Kontor",
      autoHideMenuBar: true,
      icon: assetPath("icon.png"),
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
    });
    window.on("close", (event) => {
      if (quitting) return;
      // Closing hides the window; the office keeps working, and the tray brings it back.
      event.preventDefault();
      window?.hide();
    });
    window.once("ready-to-show", () => {
      if (!startHidden) window?.show();
    });
    const { webContents } = window;
    webContents.setWindowOpenHandler(({ url }) => {
      // Sign-ins open a blank tab while the click still counts, then send it to the service's page.
      // That page belongs in the operator's own browser, where their accounts are signed in.
      if (url === "about:blank" || url === "") return { action: "allow", overrideBrowserWindowOptions: { show: false } };
      openOutside(url);
      return { action: "deny" };
    });
    webContents.on("did-create-window", (child) => {
      const close = setTimeout(() => child.destroy(), 120_000);
      child.webContents.on("did-start-navigation", (details) => {
        if (!details.isMainFrame || details.url === "about:blank") return;
        openOutside(details.url);
        clearTimeout(close);
        setImmediate(() => child.destroy());
      });
    });
    webContents.on("will-navigate", (event, url) => {
      if (officeOrigins.has(new URL(url).origin)) return;
      event.preventDefault();
      openOutside(url);
    });
    webContents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
      // -3 is a load the page itself replaced. Anything else: the office isn't answering yet (Vite
      // still starting, or the daemon restarting), so try again shortly.
      if (!isMainFrame || code === -3 || quitting) return;
      log(`The window couldn't load ${url} (${description}); trying again`);
      setTimeout(() => window?.loadURL(launch.windowUrl), 1_000);
    });
    // A window made again after the office is up goes straight to it.
    officeLoaded = supervisor.current.kind === "running";
    void window.loadURL(officeLoaded ? launch.windowUrl : startingPage());
  }

  function showWindow() {
    if (!window || window.isDestroyed()) createWindow();
    if (window!.isMinimized()) window!.restore();
    window!.show();
    window!.focus();
  }

  function openOutside(url: string) {
    try {
      const { protocol } = new URL(url);
      if (protocol === "https:" || protocol === "http:" || protocol === "mailto:") void shell.openExternal(url);
    } catch {
      // Not an address: nothing to open.
    }
  }

  // Notifications ----------------------------------------------------------------------------

  function notify(notification: ShellNotification) {
    if (!Notification.isSupported()) return log(`Notifications aren't supported here: ${notification.title}`);
    log(`Notifying: ${notification.title}`);
    const note = new Notification({ title: notification.title, body: notification.body, icon: assetPath("icon.png") });
    // Held until it closes, so its click still reaches the shell on Windows.
    shown.add(note);
    note.on("click", () => {
      shown.delete(note);
      showWindow();
    });
    note.on("close", () => shown.delete(note));
    note.show();
  }

  // The tray ---------------------------------------------------------------------------------

  function trayState() {
    return {
      daemon: supervisor.current,
      waiting: waiting.count,
      pausedByShell: settings.current.pausedMandates.length,
      hasMandates,
      pausing,
      openAtLogin: settings.current.openAtLogin,
      now: Date.now(),
    };
  }

  function refreshTray() {
    if (!tray) return;
    const state = trayState();
    tray.setToolTip(trayTooltip(state));
    tray.setImage(trayIcon(needsAttention(state)));
    const template: MenuItemConstructorOptions[] = trayMenu(state).map((item) => {
      if (item.kind === "separator") return { type: "separator" };
      if (item.kind === "status") return { label: item.label, enabled: false };
      return {
        label: item.label,
        enabled: item.enabled,
        ...(item.checked === undefined ? {} : { type: "checkbox" as const, checked: item.checked }),
        click: () => void act(item.action),
      };
    });
    tray.setContextMenu(Menu.buildFromTemplate(template));
  }

  // The countdown in "Starting it again in 8 s" stays current while the menu can be opened.
  setInterval(() => {
    if (supervisor.current.kind === "waiting") refreshTray();
  }, 1_000).unref();

  const mandates: MandateApi = {
    list: async () => (await client.getJson<StateSnapshot>("/api/state")).mandates ?? null,
    setStatus: async (mandate, status) => {
      await client.send("PATCH", `/api/mandates/${encodeURIComponent(mandate.id)}`, statusChange(mandate, status));
    },
  };

  async function act(action: MenuAction) {
    switch (action) {
      case "open":
        return showWindow();
      case "pause":
      case "resume": {
        pausing = true;
        refreshTray();
        try {
          const result = action === "pause" ? await pauseAll(mandates, settings.current.pausedMandates) : await resumeAll(mandates, settings.current.pausedMandates);
          settings.update({ pausedMandates: result.paused });
          if (result.failed.length) log(`${result.failed.length} mandates couldn't be changed: ${result.failed.join(", ")}`);
        } catch (error) {
          log(`Couldn't ${action} the mandates: ${(error as Error).message}`);
        } finally {
          pausing = false;
          refreshTray();
        }
        return;
      }
      case "toggle-login":
        settings.update({ openAtLogin: !settings.current.openAtLogin });
        applyLoginItem();
        return refreshTray();
      case "quit":
        return app.quit();
    }
  }

  function applyLoginItem() {
    const openAtLogin = settings.current.openAtLogin;
    // In development the login item would start a bare Electron, so the setting is only kept.
    if (!app.isPackaged) return log(`Open at sign-in is ${openAtLogin ? "on" : "off"} (applied only in the installed app)`);
    app.setLoginItemSettings({ openAtLogin, args: ["--hidden"] });
  }

  // Updates ----------------------------------------------------------------------------------

  function startUpdates() {
    const feed = updateFeed({
      packaged: app.isPackaged,
      hasUpdateConfig: existsSync(join(process.resourcesPath, "app-update.yml")),
      overrideUrl: process.env.KONTOR_UPDATE_URL,
    });
    if (feed.kind === "off") return log(`Updates are off: ${feed.why}`);
    autoUpdater.logger = { info: (message?: unknown) => log(`[update] ${String(message)}`), warn: (message?: unknown) => log(`[update] ${String(message)}`), error: (message?: unknown) => log(`[update] ${String(message)}`), debug: () => {} };
    if (feed.kind === "generic") autoUpdater.setFeedURL({ provider: "generic", url: feed.url });
    // Installed when the operator quits, after the daemon has stopped, so no file is in use.
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on("update-downloaded", (info) =>
      notify({ title: "An update is ready", body: `Kontor ${info.version} installs the next time you quit.`, tag: "update", path: "/" }),
    );
    const check = () => void autoUpdater.checkForUpdates().catch((error: Error) => log(`[update] ${error.message}`));
    check();
    setInterval(check, 6 * 3600_000).unref();
  }

  // The app ----------------------------------------------------------------------------------

  // `Kontor --quit` quits a running Kontor as its tray does, for an uninstaller or a script. `Kontor
  // --hidden`, which the daemon's wake task runs before scheduled work, finds Kontor running and
  // leaves the window as it is.
  app.on("second-instance", (_event, argv) => {
    if (argv.includes("--quit")) app.quit();
    else if (!argv.includes("--hidden")) showWindow();
  });
  app.on("activate", () => showWindow());
  // The window only hides, but if it is ever closed for real, Kontor stays in the tray.
  app.on("window-all-closed", () => {});

  app.on("before-quit", (event) => {
    if (stopped) return;
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    log("Quitting: stopping the daemon");
    stream.stop();
    refreshTray();
    void supervisor.stop().finally(() => {
      stopped = true;
      log("The daemon has stopped");
      app.quit();
    });
  });
  // Ctrl+C in the terminal running `npm run desktop` quits as the tray does.
  process.on("SIGINT", () => app.quit());
  process.on("SIGTERM", () => app.quit());

  void app.whenReady().then(() => {
    if (process.platform === "win32") app.setAppUserModelId(app.isPackaged ? APP_ID : process.execPath);
    if (process.platform === "darwin" && startHidden) app.dock?.hide();
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
      callback(permission === "clipboard-sanitized-write" || permission === "fullscreen");
    });

    tray = new Tray(trayIcon(false));
    tray.on("click", () => showWindow());
    refreshTray();
    createWindow();
    applyLoginItem();

    powerMonitor.on("resume", () => {
      log("The computer woke up: checking the daemon and the event stream");
      void supervisor.check();
      stream.reconnect();
    });
    powerMonitor.on("unlock-screen", () => stream.reconnect());

    log(`Kontor ${app.getVersion()} starting; the office is at ${client.origin}`);
    void supervisor.start();
    startUpdates();
  });
}

/** The office's install token, as the daemon keeps it (packages/core/src/security.ts), or null before there is one. */
function installToken(dbPath: string): string | null {
  if (!existsSync(dbPath)) return null;
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const row = db.prepare("SELECT value FROM settings WHERE key = 'install_token'").get() as { value: string } | undefined;
      return row?.value ?? null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

function assetPath(file: string): string {
  return join(app.getAppPath(), "assets", file);
}

function trayIcon(attention: boolean) {
  // macOS draws a template image in the menu bar's own colour.
  if (process.platform === "darwin") {
    const image = nativeImage.createFromPath(assetPath(attention ? "trayAttentionTemplate.png" : "trayTemplate.png"));
    image.setTemplateImage(true);
    return image;
  }
  return nativeImage.createFromPath(assetPath(attention ? "tray-attention.png" : "tray.png"));
}

function startingPage(): string {
  const html = `<!doctype html><meta charset="utf-8"><title>Kontor</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;font:15px system-ui,sans-serif;color:#57534e;background:#f5f2ec">
<p>Starting the office…</p></body>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
