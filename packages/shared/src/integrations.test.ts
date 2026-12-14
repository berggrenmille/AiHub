import assert from "node:assert/strict";
import { it } from "node:test";
import { importServers } from "./integrations.ts";

it("parses MCP imports without executing, expanding or dropping credentials", () => {
  const local = { command: "node", args: ["file.js"], env: { KEY: "${SECRET}" } };
  const remote = { url: "https://example.test/mcp", headers: { "X-Key": "example" } };
  assert.deepEqual(importServers(JSON.stringify({ mcpServers: { local, remote } })), [
    { ...local, name: "local", kind: "local_mcp" },
    { ...remote, name: "remote", kind: "remote_mcp", auth: "headers" },
  ]);
  assert.throws(() => importServers(JSON.stringify({ mcpServers: { bad: { ...local, ...remote } } })));
  assert.throws(() => importServers(JSON.stringify({ mcpServers: { bad: { ...remote, disabled: true } } })));
});
