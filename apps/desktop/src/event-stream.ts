import { request, type ClientRequest } from "node:http";

// Follows the daemon's /api/events stream from the shell's main process, as the web page's
// EventSource does: it resumes from the last event id it saw, and connects again after the stream
// breaks, whether the daemon restarted or the computer slept.

export interface StreamMessage {
  id: string | null;
  data: string;
}

/** Splits a server-sent event stream into messages. Feed it chunks as they arrive. */
export class SseParser {
  private buffer = "";
  private data: string[] = [];
  private id: string | null = null;

  feed(chunk: string): StreamMessage[] {
    this.buffer += chunk;
    const messages: StreamMessage[] = [];
    let newline: number;
    while ((newline = this.buffer.search(/\r\n|\r|\n/)) !== -1) {
      const line = this.buffer.slice(0, newline);
      const width = this.buffer.startsWith("\r\n", newline) ? 2 : 1;
      // A lone \r at the end of a chunk may be the first half of \r\n.
      if (width === 1 && this.buffer[newline] === "\r" && newline === this.buffer.length - 1) break;
      this.buffer = this.buffer.slice(newline + width);
      if (line === "") {
        if (this.data.length) messages.push({ id: this.id, data: this.data.join("\n") });
        this.data = [];
        this.id = null;
        continue;
      }
      if (line.startsWith(":")) continue;
      const colon = line.indexOf(":");
      const field = colon === -1 ? line : line.slice(0, colon);
      const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
      if (field === "data") this.data.push(value);
      else if (field === "id") this.id = value;
    }
    return messages;
  }
}

export interface EventStreamOptions {
  port: number;
  /** The AiHub token, sent as the cookie the daemon expects. Asked for again before each connection. */
  token: () => Promise<string | null>;
  /** Where to resume from; null follows from now. */
  after: () => string | null;
  onMessage(message: StreamMessage): void;
  /** The stream opened (true) or broke (false). */
  onStatus?(open: boolean): void;
  /** Pauses between attempts after the stream breaks. */
  retryMs?: number[];
  /** A stream that says nothing this long is taken to be dead; the daemon sends a comment every 15 s. */
  silenceMs?: number;
  log?(message: string): void;
}

const RETRY_MS = [500, 1_000, 2_000, 5_000, 10_000];

export class EventStream {
  private req: ClientRequest | null = null;
  private retry: NodeJS.Timeout | null = null;
  private silence: NodeJS.Timeout | null = null;
  private failures = 0;
  private running = false;

  constructor(private readonly options: EventStreamOptions) {}

  start() {
    if (this.running) return;
    this.running = true;
    void this.connect();
  }

  stop() {
    this.running = false;
    this.clear();
    this.req?.destroy();
    this.req = null;
  }

  /** Drops the connection and opens a new one at once, as after the computer wakes. */
  reconnect() {
    if (!this.running) return;
    this.clear();
    this.failures = 0;
    const old = this.req;
    this.req = null;
    old?.destroy();
    void this.connect();
  }

  private async connect() {
    if (!this.running || this.req) return;
    const token = await this.options.token().catch(() => null);
    if (!this.running || this.req) return;
    if (!token) return this.broken("no token yet");
    const after = this.options.after();
    const req = request({
      host: "127.0.0.1",
      port: this.options.port,
      path: `/api/events${after ? `?after=${encodeURIComponent(after)}` : ""}`,
      headers: { cookie: `aihub_token=${token}`, accept: "text/event-stream" },
      agent: false,
    });
    this.req = req;
    req.on("response", (response) => {
      if (response.statusCode !== 200) {
        response.resume();
        return this.drop(req, `the daemon answered ${response.statusCode}`);
      }
      this.failures = 0;
      this.options.onStatus?.(true);
      this.heard(req);
      const parser = new SseParser();
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => {
        this.heard(req);
        for (const message of parser.feed(chunk)) {
          if (this.req === req) this.options.onMessage(message);
        }
      });
      response.on("end", () => this.drop(req, "the stream ended"));
      response.on("error", () => this.drop(req, "the stream broke"));
    });
    req.on("error", (error) => this.drop(req, error.message));
    req.end();
  }

  /** Resets the silence timer: a stream that stays quiet past it is dropped and opened again. */
  private heard(req: ClientRequest) {
    if (this.silence) clearTimeout(this.silence);
    this.silence = setTimeout(() => this.drop(req, "the stream went quiet"), this.options.silenceMs ?? 45_000);
  }

  private drop(req: ClientRequest, why: string) {
    if (this.req !== req) return;
    this.req = null;
    req.destroy();
    this.options.onStatus?.(false);
    this.broken(why);
  }

  private broken(why: string) {
    if (!this.running) return;
    this.clear();
    const steps = this.options.retryMs ?? RETRY_MS;
    const delay = steps[Math.min(this.failures, steps.length - 1)]!;
    this.failures++;
    if (this.failures === 1) this.options.log?.(`The event stream broke (${why}); connecting again`);
    this.retry = setTimeout(() => {
      this.retry = null;
      void this.connect();
    }, delay);
  }

  private clear() {
    if (this.retry) clearTimeout(this.retry);
    if (this.silence) clearTimeout(this.silence);
    this.retry = null;
    this.silence = null;
  }
}
