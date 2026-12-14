// A local HTTP server that answers like each provider's API, streaming in its own format, for tests
// with no network. Each model call takes the next scripted reply; every request is recorded.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type FakeFormat = "anthropic" | "openai" | "google";

export interface ScriptedReply {
  /** Streamed in a few pieces. */
  text?: string;
  toolCalls?: Array<{ id: string; name: string; arguments: unknown }>;
  /** Input includes cached, as AiHub counts it. */
  usage?: { input: number; cached?: number; output: number };
  /** Answers with this status and an error body instead. */
  status?: number;
  retryAfter?: string;
  /** Sends the first piece, then waits until the client hangs up. */
  hang?: boolean;
  /** Stops with this reason in place of the natural one: "max_tokens" or "refusal". */
  stop?: "max_tokens" | "refusal";
}

export interface RecordedRequest {
  method: string;
  path: string;
  headers: IncomingMessage["headers"];
  body: any;
}

export class FakeProvider {
  vision = new Set<string>();
  readonly requests: RecordedRequest[] = [];
  readonly replies: ScriptedReply[] = [];
  /** What GET /models lists. */
  models = ["fake-model-a", "fake-model-b"];
  private server: Server | null = null;
  private readonly open = new Set<ServerResponse>();

  constructor(readonly format: FakeFormat) {}

  /** The base URL each provider is configured with. */
  async start(): Promise<string> {
    this.server = createServer((request, response) => void this.handle(request, response));
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));
    const port = (this.server.address() as AddressInfo).port;
    const root = `http://127.0.0.1:${port}`;
    return this.format === "anthropic" ? root : this.format === "google" ? `${root}/v1beta` : `${root}/v1`;
  }

  reply(...replies: ScriptedReply[]): this {
    this.replies.push(...replies);
    return this;
  }

  /** The model calls made, without the model listings. */
  get calls(): RecordedRequest[] {
    return this.requests.filter((request) => request.method === "POST");
  }

  async stop(): Promise<void> {
    for (const response of this.open) response.destroy();
    this.server?.closeAllConnections();
    await new Promise<void>((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const path = request.url ?? "";
    if (path === "/api/show") return json(response, 200, { capabilities: this.vision.has(JSON.parse(raw).model) ? ["vision"] : [] });
    if (path === "/api/v1/models") return json(response, 200, { models: this.models.map(key => ({ key, capabilities: { vision: this.vision.has(key) } })) });
    this.requests.push({ method: request.method ?? "", path, headers: request.headers, body: raw ? JSON.parse(raw) : null });

    if (request.method === "GET") {
      if (/\/key$/.test(path)) return json(response, 200, { data: { label: "test" } });
      const body = this.format === "google" ? { models: this.models.map((name) => ({ name: `models/${name}` })) } : { data: this.models.map((id) => ({ id })) };
      return json(response, 200, body);
    }

    const reply = this.replies.shift();
    if (!reply) return json(response, 500, { error: { message: "No reply scripted" } });
    if (reply.status) {
      if (reply.retryAfter !== undefined) response.setHeader("retry-after", reply.retryAfter);
      return json(response, reply.status, this.format === "anthropic" ? { type: "error", error: { type: "rate_limit_error", message: `Status ${reply.status}` } } : { error: { message: `Status ${reply.status}`, code: reply.status } });
    }
    response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    this.open.add(response);
    response.on("close", () => this.open.delete(response));
    const events = this.format === "anthropic" ? anthropicEvents(reply) : this.format === "google" ? googleEvents(reply) : openaiEvents(reply);
    for (const [index, event] of events.entries()) {
      response.write(event);
      if (reply.hang && index >= (this.format === "anthropic" ? 2 : 0)) return; // Left open: the client gives up.
      await new Promise((resolve) => setImmediate(resolve));
    }
    response.end();
  }
}

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

function pieces(text: string): string[] {
  return text.match(/.{1,5}/gs) ?? [];
}

function sse(data: unknown, event?: string): string {
  return `${event ? `event: ${event}\n` : ""}data: ${JSON.stringify(data)}\n\n`;
}

function anthropicEvents(reply: ScriptedReply): string[] {
  const usage = reply.usage ?? { input: 10, output: 5 };
  const cached = usage.cached ?? 0;
  const out: string[] = [];
  const send = (data: { type: string }) => out.push(sse(data, data.type));
  send({
    type: "message_start",
    message: {
      id: "msg_fake",
      type: "message",
      role: "assistant",
      model: "fake",
      content: [],
      stop_reason: null,
      stop_sequence: null,
      stop_details: null,
      usage: { input_tokens: usage.input - cached, cache_read_input_tokens: cached, cache_creation_input_tokens: 0, output_tokens: 1 },
    },
  } as never);
  let index = 0;
  if (reply.text !== undefined) {
    send({ type: "content_block_start", index, content_block: { type: "text", text: "" } } as never);
    for (const piece of pieces(reply.text)) send({ type: "content_block_delta", index, delta: { type: "text_delta", text: piece } } as never);
    send({ type: "content_block_stop", index } as never);
    index++;
  }
  for (const call of reply.toolCalls ?? []) {
    send({ type: "content_block_start", index, content_block: { type: "tool_use", id: call.id, name: call.name, input: {} } } as never);
    send({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(call.arguments) } } as never);
    send({ type: "content_block_stop", index } as never);
    index++;
  }
  const stop = reply.stop ?? (reply.toolCalls?.length ? "tool_use" : "end_turn");
  send({
    type: "message_delta",
    delta: { stop_reason: stop, stop_sequence: null, stop_details: stop === "refusal" ? { type: "refusal", category: "cyber", explanation: null } : null },
    usage: { input_tokens: usage.input - cached, cache_read_input_tokens: cached, cache_creation_input_tokens: 0, output_tokens: usage.output },
  } as never);
  send({ type: "message_stop" });
  return out;
}

function openaiEvents(reply: ScriptedReply): string[] {
  const usage = reply.usage ?? { input: 10, output: 5 };
  const out: string[] = [];
  for (const piece of pieces(reply.text ?? "")) out.push(sse({ choices: [{ index: 0, delta: { content: piece }, finish_reason: null }] }));
  (reply.toolCalls ?? []).forEach((call, index) => {
    const args = typeof call.arguments === "string" ? call.arguments : JSON.stringify(call.arguments);
    out.push(sse({ choices: [{ index: 0, delta: { tool_calls: [{ index, id: call.id, type: "function", function: { name: call.name, arguments: "" } }] }, finish_reason: null }] }));
    out.push(sse({ choices: [{ index: 0, delta: { tool_calls: [{ index, function: { arguments: args } }] }, finish_reason: null }] }));
  });
  const finish = reply.stop === "max_tokens" ? "length" : reply.stop === "refusal" ? "content_filter" : reply.toolCalls?.length ? "tool_calls" : "stop";
  out.push(sse({ choices: [{ index: 0, delta: {}, finish_reason: finish }] }));
  out.push(sse({ choices: [], usage: { prompt_tokens: usage.input, completion_tokens: usage.output, prompt_tokens_details: { cached_tokens: usage.cached ?? 0 } } }));
  out.push("data: [DONE]\n\n");
  return out;
}

function googleEvents(reply: ScriptedReply): string[] {
  const usage = reply.usage ?? { input: 10, output: 5 };
  const meta = { promptTokenCount: usage.input, cachedContentTokenCount: usage.cached ?? 0, candidatesTokenCount: usage.output, thoughtsTokenCount: 0 };
  const out: string[] = [];
  for (const piece of pieces(reply.text ?? "")) out.push(sse({ candidates: [{ content: { role: "model", parts: [{ text: piece }] } }], usageMetadata: { promptTokenCount: usage.input } }));
  const calls = (reply.toolCalls ?? []).map((call) => ({ functionCall: { id: call.id, name: call.name, args: call.arguments }, thoughtSignature: `sig-${call.id}` }));
  const finish = reply.stop === "max_tokens" ? "MAX_TOKENS" : reply.stop === "refusal" ? "SAFETY" : "STOP";
  out.push(sse({ candidates: [{ content: { role: "model", parts: calls }, finishReason: finish }], usageMetadata: meta }));
  return out;
}
