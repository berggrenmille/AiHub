// A program on this PC that speaks MCP over stdio, for tests of AiHub's own MCP client. It notes each
// start in the file named by its first argument, so a test can tell when AiHub started it again.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const marker = process.argv[2];
if (marker) appendFileSync(marker, `started ${process.pid}\n`);
if (process.argv[3] === "--fail-to-start") {
  process.stderr.write("Error: no API key given. Set NOTES_API_KEY.\n");
  process.exit(1);
}

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
const text = (value) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }] });

const TOOLS = [
  { name: "count_notes", description: "Counts notes.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "where_am_i", description: "Where the program runs, and what it can see.", inputSchema: { type: "object", properties: {} } },
  { name: "fail", description: "Always fails.", inputSchema: { type: "object", properties: {} } },
  { name: "stop", description: "Stops the program.", inputSchema: { type: "object", properties: {} } },
];

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.id === undefined) return;
  switch (message.method) {
    case "initialize":
      return send({ id: message.id, result: { protocolVersion: message.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "local-notes", version: "1.0.0" } } });
    case "tools/list":
      return send({ id: message.id, result: { tools: TOOLS } });
    case "tools/call": {
      const name = message.params?.name;
      if (name === "count_notes") return send({ id: message.id, result: text("3 notes") });
      if (name === "where_am_i") return send({ id: message.id, result: text({ cwd: process.cwd(), secret: process.env.AIHUB_TEST_SECRET ?? null, pid: process.pid }) });
      if (name === "fail") return send({ id: message.id, result: { ...text("The notes folder is locked."), isError: true } });
      if (name === "stop") process.exit(0);
      return send({ id: message.id, error: { code: -32602, message: `Unknown tool: ${name}` } });
    }
    case "ping":
      return send({ id: message.id, result: {} });
    default:
      return send({ id: message.id, error: { code: -32601, message: `No method ${message.method}` } });
  }
});
