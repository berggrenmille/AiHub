import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { EventStream, SseParser, type StreamMessage } from "./event-stream.ts";

describe("Reading the daemon's event stream", () => {
  it("splits messages at blank lines, across chunks and line endings, and skips comments", () => {
    const parser = new SseParser();
    assert.deepEqual(parser.feed(": open\n\nid: a-1\nda"), []);
    assert.deepEqual(parser.feed('ta: {"type":"ask"}\n\nid: a-2\r\ndata: one\r'), [{ id: "a-1", data: '{"type":"ask"}' }]);
    assert.deepEqual(parser.feed("\ndata: two\r\n\r\n"), [{ id: "a-2", data: "one\ntwo" }]);
    assert.deepEqual(parser.feed(": keep-alive\n\n"), []);
  });

  it("sends the token as a cookie, resumes from the last event, and connects again after the daemon restarts", async () => {
    const requests: Array<{ url: string; cookie: string | undefined }> = [];
    let open: ServerResponse | null = null;
    const server = createServer((request, response) => {
      requests.push({ url: request.url!, cookie: request.headers.cookie });
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write(`id: e-${requests.length}\ndata: {"n":${requests.length}}\n\n`);
      open = response;
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;

    const messages: StreamMessage[] = [];
    let last: string | null = "e-0";
    const stream = new EventStream({
      port,
      token: async () => "secret",
      after: () => last,
      onMessage: (message) => {
        messages.push(message);
        last = message.id;
      },
      retryMs: [10],
    });
    try {
      stream.start();
      await until(() => messages.length === 1);
      (open as ServerResponse | null)?.destroy();
      await until(() => messages.length === 2);
      assert.deepEqual(requests, [
        { url: "/api/events?after=e-0", cookie: "aihub_token=secret" },
        { url: "/api/events?after=e-1", cookie: "aihub_token=secret" },
      ]);

      stream.reconnect();
      await until(() => messages.length === 3);
      assert.equal(requests[2]!.url, "/api/events?after=e-2", "as after the computer wakes");
    } finally {
      stream.stop();
      server.closeAllConnections();
      server.close();
    }
  });
});

async function until(condition: () => boolean, ms = 3_000) {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
