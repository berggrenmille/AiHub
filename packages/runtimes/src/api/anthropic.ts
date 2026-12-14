// The Claude API (Messages), through Anthropic's own SDK: it already comes with the Claude Agent SDK
// the Claude runtime uses, so it adds no package, and its types keep the requests honest. AiHub does
// its own retries, the same for every provider, so the SDK's are off.
//
// Caching: tools render before the system prompt, so one breakpoint on the system block caches the
// stable prefix (tools, instructions); automatic caching moves a second one along the conversation.
// Thinking is left at each model's default (adaptive). Claude's thinking blocks are bound to the
// conversation they were written in, so they are replayed only inside the turn that wrote them; once
// the turn ends the history keeps the text and tool calls (see keepsNativeAcrossTurns).
import Anthropic from "@anthropic-ai/sdk";
import { ApiCallError, type ConversationItem, type Endpoint, type ModelRequest, type ModelResponse, type ProviderAdapter, type StopReason, type StreamSink, type ToolCallItem } from "./types.ts";
import type { TurnUsage } from "../types.ts";

const EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);

export function anthropic(): ProviderAdapter {
  const clients = new Map<string, Anthropic>();
  const clientFor = (endpoint: Endpoint): Anthropic => {
    const key = `${endpoint.baseUrl}\n${endpoint.apiKey ?? ""}`;
    let client = clients.get(key);
    if (!client) {
      client = new Anthropic({ apiKey: endpoint.apiKey, baseURL: endpoint.baseUrl, maxRetries: 0, timeout: 15 * 60_000 });
      clients.clear();
      clients.set(key, client);
    }
    return client;
  };

  return {
    keepsNativeAcrossTurns: false,

    async call(endpoint: Endpoint, request: ModelRequest, sink: StreamSink, signal: AbortSignal): Promise<ModelResponse> {
      const tools: Anthropic.ToolUnion[] = request.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: tool.inputSchema as Anthropic.Tool.InputSchema,
      }));
      if (request.web) tools.push({ type: "web_search_20260318", name: "web_search", ...(request.web.sites.length && { allowed_domains: request.web.sites }) });
      const params: Anthropic.MessageCreateParamsStreaming = {
        model: request.model,
        max_tokens: request.maxOutputTokens,
        stream: true,
        system: [{ type: "text", text: request.instructions, cache_control: { type: "ephemeral" } }],
        ...(tools.length && { tools }),
        messages: messagesOf(request.items),
        cache_control: { type: "ephemeral" },
        ...(request.effort && EFFORTS.has(request.effort) && { output_config: { effort: request.effort as Anthropic.OutputConfig["effort"] } }),
      };

      let message: Anthropic.Message;
      try {
        const stream = clientFor(endpoint).messages.stream(params, { signal });
        let usage: TurnUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
        for await (const event of stream) {
          if (event.type === "message_start") {
            usage = usageOf(event.message.usage);
            sink.usage(usage);
          } else if (event.type === "message_delta") {
            const delta = event.usage;
            usage = {
              inputTokens: delta.input_tokens === null ? usage.inputTokens : usageOf({ ...delta, input_tokens: delta.input_tokens }).inputTokens,
              cachedInputTokens: delta.cache_read_input_tokens ?? usage.cachedInputTokens,
              outputTokens: delta.output_tokens,
            };
            sink.usage(usage);
          } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            sink.text(event.delta.text);
          }
        }
        message = await stream.finalMessage();
      } catch (error) {
        throw callError(error, signal);
      }

      let text = "";
      const toolCalls: ToolCallItem[] = [];
      for (const block of message.content) {
        if (block.type === "text") text += block.text;
        else if (block.type === "tool_use") toolCalls.push({ id: block.id, name: block.name, arguments: block.input });
        else if (block.type === "server_tool_use" && block.name === "web_search") {
          const query = (block.input as { query?: unknown } | null)?.query;
          sink.web(typeof query === "string" ? query : null, null);
        } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
          for (const result of block.content) sink.web(null, result.url);
        }
      }
      const stop = stopOf(message.stop_reason, toolCalls.length > 0);
      return {
        text,
        toolCalls,
        stop,
        refusal: stop === "refusal" ? (message.stop_details?.category ?? message.stop_details?.explanation ?? null) : null,
        usage: usageOf(message.usage),
        native: message.content,
      };
    },

    async check(endpoint: Endpoint, signal: AbortSignal): Promise<string> {
      const models = await this.listModels(endpoint, signal);
      return `It answered with ${models.length} model${models.length === 1 ? "" : "s"}.`;
    },

    async listModels(endpoint: Endpoint, signal: AbortSignal): Promise<string[]> {
      try {
        const page = await clientFor(endpoint).models.list({ limit: 100 }, { signal });
        return page.data.map((model) => model.id);
      } catch (error) {
        throw callError(error, signal);
      }
    },
  };
}

/** Claude counts cached input apart from the rest; AiHub's input count includes it, as Codex's does. */
function usageOf(usage: { input_tokens: number; cache_read_input_tokens: number | null; cache_creation_input_tokens: number | null; output_tokens: number }): TurnUsage {
  const cached = usage.cache_read_input_tokens ?? 0;
  return { inputTokens: usage.input_tokens + cached + (usage.cache_creation_input_tokens ?? 0), cachedInputTokens: cached, outputTokens: usage.output_tokens };
}

function stopOf(reason: Anthropic.StopReason | null, calls: boolean): StopReason {
  switch (reason) {
    case "tool_use":
      return "tool_calls";
    case "max_tokens":
    case "model_context_window_exceeded":
      return "max_tokens";
    case "pause_turn":
      return "pause";
    case "refusal":
      return "refusal";
    default:
      return calls ? "tool_calls" : "end";
  }
}

/** The SDK's errors as AiHub's: a stop asked for stays a stop. */
function callError(error: unknown, signal: AbortSignal): unknown {
  if (signal.aborted) return signal.reason ?? error;
  if (error instanceof Anthropic.APIConnectionError) return new ApiCallError(`No answer from Anthropic: ${error.message}`, null);
  if (error instanceof Anthropic.APIError) {
    const type = error.type ?? null;
    // An error sent inside the stream has no status; overloaded and server errors are worth retrying.
    const status = error.status ?? (type === "rate_limit_error" ? 429 : type === "overloaded_error" ? 529 : type === "invalid_request_error" ? 400 : 500);
    const after = error.headers?.get("retry-after");
    return new ApiCallError(`${status} ${error.apiMessage ?? error.message}`, status, "http", after && Number.isFinite(Number(after)) ? Number(after) : null, type);
  }
  return error;
}

/** The conversation as Messages API turns, consecutive turns of one role joined. Empty text is left out: the API refuses it. */
function messagesOf(items: ConversationItem[]): Anthropic.MessageParam[] {
  const messages: Anthropic.MessageParam[] = [];
  const add = (role: "user" | "assistant", blocks: Anthropic.ContentBlockParam[]) => {
    if (!blocks.length) return;
    const last = messages.at(-1);
    if (last?.role === role) (last.content as Anthropic.ContentBlockParam[]).push(...blocks);
    else messages.push({ role, content: [...blocks] });
  };
  for (const item of items) {
    switch (item.role) {
      case "summary":
      case "user":
        add("user", [
          ...(item.text ? [{ type: "text" as const, text: item.text }] : []),
          ...(item.role === "user" ? item.media ?? [] : []).map(file => file.mime === "application/pdf"
            ? { type: "document" as const, source: { type: "base64" as const, media_type: file.mime, data: file.data } }
            : { type: "image" as const, source: { type: "base64" as const, media_type: file.mime, data: file.data } }),
        ]);
        break;
      case "assistant":
        add(
          "assistant",
          Array.isArray(item.native)
            ? (item.native as Anthropic.ContentBlockParam[])
            : [
                ...(item.text ? [{ type: "text" as const, text: item.text }] : []),
                ...item.toolCalls.map((call) => ({ type: "tool_use" as const, id: call.id, name: call.name, input: call.arguments ?? {} })),
              ],
        );
        break;
      case "tool":
        add(
          "user",
          item.results.map((result) => ({ type: "tool_result" as const, tool_use_id: result.id, content: result.text || "(no output)", is_error: !result.ok })),
        );
        break;
    }
  }
  return messages;
}
