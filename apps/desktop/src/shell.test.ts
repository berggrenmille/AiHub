import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import type { Mandate } from "@aihub/shared";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { DaemonClient, tokenFrom } from "./daemon-client.ts";
import { daemonLaunch, type LaunchInput } from "./launch.ts";
import { needsAttention, trayMenu, trayTooltip, type TrayState } from "./menu.ts";
import { pauseAll, resumeAll, type MandateApi } from "./pause.ts";
import { DEFAULT_SETTINGS, parseSettings, SettingsFile } from "./settings.ts";
import { updateFeed } from "./updates.ts";

describe("The shell's settings", () => {
  it("default to opening at sign-in, and keep what is valid from a damaged file", () => {
    assert.deepEqual(parseSettings(null), DEFAULT_SETTINGS);
    assert.deepEqual(parseSettings("{not json"), DEFAULT_SETTINGS);
    assert.deepEqual(parseSettings("[]"), DEFAULT_SETTINGS);
    assert.deepEqual(parseSettings('{"openAtLogin":"yes","pausedMandates":["m1",2]}'), { openAtLogin: true, pausedMandates: ["m1"] });
    assert.deepEqual(parseSettings('{"openAtLogin":false}'), { openAtLogin: false, pausedMandates: [] });
  });

  it("are written whole and read back", () => {
    const dir = mkdtempSync(join(tmpdir(), "kontor-settings-"));
    try {
      const path = join(dir, "nested", "settings.json");
      new SettingsFile(path).update({ openAtLogin: false });
      assert.deepEqual(new SettingsFile(path).current, { openAtLogin: false, pausedMandates: [] });
      writeFileSync(path, "garbage");
      assert.deepEqual(new SettingsFile(path).current, DEFAULT_SETTINGS);
      assert.ok(readFileSync(path, "utf8") === "garbage", "reading never rewrites the file");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Pause all", () => {
  function office(statuses: Record<string, Mandate["status"]>, failing: string[] = []) {
    const mandates = new Map(Object.entries(statuses).map(([id, status]) => [id, { id, status, spaceId: "s", holderId: "h", purpose: "p", instructions: "", level: "act" } as unknown as Mandate]));
    const api: MandateApi = {
      list: async () => [...mandates.values()],
      setStatus: async (mandate, status) => {
        if (failing.includes(mandate.id)) throw new Error("refused");
        mandates.set(mandate.id, { ...mandate, status });
      },
    };
    return { api, status: (id: string) => mandates.get(id)!.status };
  }

  it("pauses every active mandate and resumes only those, leaving one the operator paused alone", async () => {
    const { api, status } = office({ m1: "active", m2: "active", m3: "paused", m4: "ended" });
    const paused = await pauseAll(api, []);
    assert.deepEqual(paused, { paused: ["m1", "m2"], failed: [] });
    assert.deepEqual(["m1", "m2", "m3", "m4"].map(status), ["paused", "paused", "paused", "ended"]);
    const resumed = await resumeAll(api, paused.paused);
    assert.deepEqual(resumed, { paused: [], failed: [] });
    assert.deepEqual(["m1", "m2", "m3", "m4"].map(status), ["active", "active", "paused", "ended"]);
  });

  it("remembers a mandate it couldn't resume, and does nothing for an office without mandates", async () => {
    const { api } = office({ m1: "paused" }, ["m1"]);
    assert.deepEqual(await resumeAll(api, ["m1"]), { paused: ["m1"], failed: ["m1"] });
    assert.deepEqual(await pauseAll({ list: async () => null, setStatus: async () => assert.fail() }, []), { paused: [], failed: [] });
  });
});

describe("Starting the daemon", () => {
  const base: LaunchInput = {
    packaged: false,
    argv: [],
    env: {},
    repoRoot: "/repo",
    resourcesPath: "/app/resources",
    execPath: "/app/Kontor",
    userData: "/home/me/Kontor",
  };

  it("runs it with tsx in development, beside Vite, passing on what was asked", () => {
    const launch = daemonLaunch({ ...base, argv: ["--fake-runtime", "--data-dir=/tmp/office", "--remote-debugging-port=9", "--port=7999"], env: { npm_node_execpath: "/usr/bin/node", AIHUB_WEB_PORT: "5180" } });
    assert.equal(launch.command, "/usr/bin/node");
    assert.deepEqual(launch.args, ["--import", "tsx", "--disable-warning=ExperimentalWarning", "src/index.ts", "--shell", "--port=7999", "--fake-runtime", "--data-dir=/tmp/office"]);
    assert.equal(launch.cwd, join("/repo", "apps", "daemon"));
    assert.equal(launch.windowUrl, "http://127.0.0.1:5180/");
    assert.equal(launch.dataDir, resolve("/tmp/office"));
    assert.equal(daemonLaunch(base).port, 7420);
    assert.equal(daemonLaunch(base).dataDir, join("/repo", "data"), "the folder the daemon picks by itself");
    assert.equal(daemonLaunch({ ...base, argv: ["--fake-runtime"] }).dataDir, join("/repo", "data", "fake"));
    assert.equal(daemonLaunch({ ...base, env: { AIHUB_DATA_DIR: "/srv/office" } }).dataDir, resolve("/srv/office"));
  });

  it("runs the bundle on the app's own binary when installed, with the office in user data", () => {
    const launch = daemonLaunch({ ...base, packaged: true });
    assert.equal(launch.command, "/app/Kontor");
    assert.deepEqual(launch.args, [join("/app/resources", "kontor", "apps", "daemon", "dist", "index.mjs"), "--shell", "--port=7430", `--data-dir=${join("/home/me/Kontor", "office")}`]);
    assert.equal(launch.env.ELECTRON_RUN_AS_NODE, "1");
    assert.equal(launch.env.NODE_ENV, "production");
    assert.equal(launch.env.AIHUB_HOMES_DIR, "/home/me/Kontor");
    assert.equal(launch.windowUrl, "http://127.0.0.1:7430/", "the daemon serves the built office itself");
    assert.equal(launch.dataDir, join("/home/me/Kontor", "office"));
  });

  it("refuses a port that isn't one", () => {
    assert.throws(() => daemonLaunch({ ...base, env: { AIHUB_PORT: "seventy" } }), /port must be a number/);
  });
});

describe("Updates", () => {
  it("stay off in development and without a feed, and follow a feed the build or the operator names", () => {
    assert.equal(updateFeed({ packaged: false, hasUpdateConfig: true, overrideUrl: undefined }).kind, "off");
    assert.equal(updateFeed({ packaged: true, hasUpdateConfig: false, overrideUrl: undefined }).kind, "off");
    assert.deepEqual(updateFeed({ packaged: true, hasUpdateConfig: true, overrideUrl: "" }), { kind: "built-in" });
    assert.deepEqual(updateFeed({ packaged: true, hasUpdateConfig: false, overrideUrl: "https://updates.example/kontor" }), { kind: "generic", url: "https://updates.example/kontor" });
    assert.equal(updateFeed({ packaged: true, hasUpdateConfig: false, overrideUrl: "http://plain.example" }).kind, "off", "only over https");
  });
});

describe("The tray", () => {
  const state = (change: Partial<TrayState> = {}): TrayState => ({
    daemon: { kind: "running", adopted: false },
    waiting: 0,
    pausedByShell: 0,
    hasMandates: true,
    pausing: false,
    openAtLogin: true,
    now: 0,
    ...change,
  });
  const labels = (s: TrayState) => trayMenu(s).map((item) => (item.kind === "separator" ? "-" : item.kind === "status" ? `(${item.label})` : `${item.label}${item.enabled ? "" : " [off]"}${item.checked ? " [x]" : ""}`));

  it("offers Open, Pause all, Open at sign-in and Quit", () => {
    assert.deepEqual(labels(state()), ["(The office is running)", "-", "Open Kontor", "Pause all mandates", "-", "Open at sign-in [x]", "-", "Quit Kontor"]);
    assert.equal(trayTooltip(state()), "Kontor");
  });

  it("says what waits, and offers Resume all after a pause", () => {
    assert.deepEqual(labels(state({ waiting: 2, pausedByShell: 3, openAtLogin: false })).slice(0, 5), ["(The office is running)", "(2 waiting for you)", "-", "Open Kontor", "Resume mandates"]);
    assert.equal(trayTooltip(state({ waiting: 1 })), "Kontor: 1 waiting for you");
    assert.equal(trayTooltip(state({ pausedByShell: 1 })), "Kontor: paused");
    assert.equal(needsAttention(state({ waiting: 1 })), true);
  });

  it("shows a daemon that stopped, and can't pause what isn't running or has no mandates", () => {
    const down = state({ daemon: { kind: "waiting", failures: 3, retryAt: 4_000, reason: "exit 1" } });
    assert.equal(labels(down)[0], "(The office stopped. Starting it again in 4 s (3 tries so far))");
    assert.ok(labels(down).includes("Pause all mandates [off]"));
    assert.ok(labels(state({ hasMandates: false })).includes("Pause all mandates [off]"));
    assert.equal(needsAttention(down), true);
    assert.equal(trayTooltip(down), "Kontor: the office stopped. starting it again in 4 s (3 tries so far)");
  });
});

describe("Telling this office's daemon from another's", () => {
  it("takes only the daemon whose token is the one in this office's database", async () => {
    const server = createServer((request, response) => {
      if (request.url === "/api/session" && request.headers["sec-fetch-site"] === "none") {
        response.writeHead(200, { "set-cookie": "aihub_token=theirs; Path=/api; HttpOnly" }).end("{}");
      } else if (request.url === "/api/health" && request.headers.cookie === "aihub_token=theirs") {
        response.writeHead(200).end('{"status":"ok","version":"0.0.0"}');
      } else response.writeHead(401).end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      assert.equal(await new DaemonClient(port, () => "theirs").health(), "ours");
      assert.equal(await new DaemonClient(port, () => "mine").health(), "other");
      assert.equal(await new DaemonClient(port, () => null).health(), "other", "before this office has a token, no daemon is it");
    } finally {
      server.close();
    }
    assert.equal(await new DaemonClient(port, () => "theirs").health(), "none");
  });
});

describe("The daemon's token", () => {
  it("is read from the cookie /api/session sets", () => {
    assert.equal(tokenFrom("aihub_token=abc=; Path=/api; HttpOnly"), "abc=");
    assert.equal(tokenFrom(["other=1", "aihub_token=xyz; Path=/api"]), "xyz");
    assert.equal(tokenFrom(undefined), null);
    assert.equal(tokenFrom("aihub_token=; Path=/api"), null);
  });
});
