import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { loadConfig } from "./config.ts";

const dataDir = mkdtempSync(join(tmpdir(), "aihub-config-"));
after(() => rmSync(dataDir, { recursive: true, force: true }));
const argv = (...flags: string[]) => ["node", "index.ts", ...flags];

describe("daemon settings", () => {
  it("reads the port and folders, and logs to the data folder", () => {
    const config = loadConfig({ AIHUB_PORT: "7421" }, argv(`--data-dir=${dataDir}`));
    assert.equal(config.port, 7421);
    assert.equal(config.dataDir, dataDir);
    assert.equal(config.vaultDir, join(dataDir, "vault"));
    assert.equal(config.logFile, join(dataDir, "logs", "daemon.log"));
  });

  it("lets a flag win over the environment", () => {
    assert.equal(loadConfig({ AIHUB_PORT: "7421", AIHUB_DATA_DIR: dataDir }, argv("--port=7422")).port, 7422);
    assert.equal(loadConfig({ AIHUB_DATA_DIR: dataDir }, argv()).port, 7420);
  });

  it("knows when the desktop shell started it", () => {
    assert.equal(loadConfig({ AIHUB_DATA_DIR: dataDir }, argv("--shell")).shell, true);
    assert.equal(loadConfig({ AIHUB_DATA_DIR: dataDir }, argv()).shell, false);
  });

  it("serves only the built UI in the installed app", () => {
    assert.deepEqual(loadConfig({ AIHUB_DATA_DIR: dataDir, NODE_ENV: "production" }, argv("--shell")).devOrigins, []);
    assert.equal(loadConfig({ AIHUB_DATA_DIR: dataDir }, argv()).devOrigins.length, 2);
  });

  it("keeps the fake runtime away from the real platform unless notifications are on", () => {
    const env = { AIHUB_DATA_DIR: dataDir };
    assert.equal(loadConfig(env, argv()).osIntegration, true);
    assert.equal(loadConfig(env, argv("--fake-runtime")).osIntegration, false);
    assert.equal(loadConfig({ ...env, AIHUB_NOTIFICATIONS: "on" }, argv("--fake-runtime")).osIntegration, true);
  });

  it("refuses a port that can't work", () => {
    assert.throws(() => loadConfig({ AIHUB_DATA_DIR: dataDir, AIHUB_PORT: "seventy" }, argv()), /port must be a number/);
  });
});
