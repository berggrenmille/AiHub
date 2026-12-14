// OpenAI's Chat Completions format, for OpenAI itself and every server that copies it: OpenRouter,
// Ollama, LM Studio. Chat Completions rather than Responses because all four speak it the same way,
// with streamed tool calls and usage, so one adapter covers them; OpenAI's current models take it
// (developers.openai.com lists v1/chat/completions for GPT-6.2 Sol) and report cached input in it.
// Responses would keep OpenAI's reasoning between tool calls, which the briefing spike should weigh.
import { events, getJson, joinUrl, parseArguments, send } from "./http.ts";
import { ApiCallError, type ConversationItem, type Endpoint, type ModelRequest, type ModelResponse, type ProviderAdapter, type StopReason, type StreamSink, type ToolCallItem } from "./types.ts";

export interface ChatCompletionsOptions {
  /** OpenAI calls the output cap max_completion_tokens; the servers that copy it call it max_tokens. */
  maxTokensField: "max_completion_tokens" | "max_tokens";
  /** Sends the reasoning level as reasoning_effort. */
  reasoningEffort: boolean;
  /** The path that proves a key works: OpenRouter lists models without one, so it asks about the key. */
  checkPath: string;
  /** Extra headers, such as OpenRouter's app name. */
  headers?: Record<string, string>;
}

interface Chunk {
  choices?: Array<{
    delta?: {
      content?: string | null;
      tool_calls?: Array<{ index?: number; id?: string; function?: { name?: string; arguments?: string } }>;
    };
    finish_reason?: string | null;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null } | null;
  error?: { message?: string; code?: unknown };
}

export function chatCompletions(options: ChatCompletionsOptions): ProviderAdapter {
  const headersOf = (endpoint: Endpoint): Record<string, string> => ({
    "content-type": "application/json",
    ...(endpoint.apiKey && { authorization: `Bearer ${endpoint.apiKey}` }),
    ...options.headers,
  });

  return {
    keepsNativeAcrossTurns: false,

    async call(endpoint: Endpoint, request: ModelRequest, sink: StreamSink, signal: AbortSignal): Promise<ModelResponse> {
      const body: Record<string, unknown> = {
        model: request.model,
        stream: true,
        stream_options: { include_usage: true },
        messages: messagesOf(request),
        [options.maxTokensField]: request.maxOutputTokens,
        ...(request.tools.length && {
          tools: request.tools.map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: tool.inputSchema } })),
        }),
        ...(options.reasoningEffort && request.effort && { reasoning_effort: request.effort }),
      };
      const response = await send(joinUrl(endpoint.baseUrl, "chat/completions"), { method: "POST", headers: headersOf(endpoint), body: JSON.stringify(body), signal });

      let text = "";
      let finish: string | null = null;
      const calls = new Map<number, { id: string; name: string; raw: string }>();
      let usage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
      for await (const { data } of events(response)) {
        const chunk = data as Chunk;
        // OpenRouter reports a provider failing after the stream started as an error chunk.
        if (chunk.error) throw new ApiCallError(`The answer broke off: ${chunk.error.message ?? "no reason given"}`, typeof chunk.error.code === "number" ? chunk.error.code : 502);
        if (chunk.usage) {
          usage = {
            inputTokens: chunk.usage.prompt_tokens ?? 0,
            cachedInputTokens: chunk.usage.prompt_tokens_details?.cached_tokens ?? 0,
            outputTokens: chunk.usage.completion_tokens ?? 0,
          };
          sink.usage(usage);
        }
        for (const choice of chunk.choices ?? []) {
          const delta = choice.delta;
          if (delta?.content) {
            text += delta.content;
            sink.text(delta.content);
          }
          for (const part of delta?.tool_calls ?? []) {
            const index = part.index ?? calls.size;
            const call = calls.get(index) ?? { id: "", name: "", raw: "" };
            if (part.id) call.id = part.id;
            if (part.function?.name) call.name += part.function.name;
            if (part.function?.arguments) call.raw += part.function.arguments;
            calls.set(index, call);
          }
          if (choice.finish_reason) finish = choice.finish_reason;
        }
      }

      if (finish === null) throw new ApiCallError("The answer stopped partway", null);

      const toolCalls: ToolCallItem[] = [...calls.entries()]
        .sort(([a], [b]) => a - b)
        .map(([index, call]) => {
          const id = call.id || `call_${index}`;
          const args = parseArguments(call.raw);
          return args === null ? { id, name: call.name, arguments: call.raw, malformed: true } : { id, name: call.name, arguments: args };
        });
      const stop: StopReason = finish === "length" ? "max_tokens" : finish === "content_filter" ? "refusal" : toolCalls.length ? "tool_calls" : "end";
      return { text, toolCalls, stop, refusal: stop === "refusal" ? "the provider's content filter" : null, usage };
    },

    async check(endpoint: Endpoint, signal: AbortSignal): Promise<string> {
      const answer = await getJson<{ data?: unknown }>(joinUrl(endpoint.baseUrl, options.checkPath), headersOf(endpoint), signal);
      const count = Array.isArray(answer.data) ? answer.data.length : null;
      return count === null ? "The key works." : `It answered with ${count} model${count === 1 ? "" : "s"}.`;
    },

    async listModels(endpoint: Endpoint, signal: AbortSignal): Promise<string[]> {
      const answer = await getJson<{ data?: Array<{ id?: unknown }> }>(joinUrl(endpoint.baseUrl, "models"), headersOf(endpoint), signal);
      return (answer.data ?? []).map((model) => model.id).filter((id): id is string => typeof id === "string");
    },
  };
}

/** The conversation as Chat Completions messages. A failed tool's result says so in words: the format has no flag for it. */
function messagesOf(request: ModelRequest): unknown[] {
  const messages: unknown[] = [{ role: "system", content: request.instructions }];
  for (const item of request.items) messages.push(...messageOf(item));
  return messages;
}

function messageOf(item: ConversationItem): unknown[] {
  switch (item.role) {
    case "summary":
      return [{ role: "user", content: item.text }];
    case "user":
      return [{ role: "user", content: item.media?.length ? [
        { type: "text", text: item.text },
        ...item.media.map(file => ({ type: "image_url", image_url: { url: `data:${file.mime};base64,${file.data}` } })),
      ] : item.text }];
    case "assistant":
      return [
        {
          role: "assistant",
          content: item.text || null,
          ...(item.toolCalls.length && {
            tool_calls: item.toolCalls.map((call) => ({ id: call.id, type: "function", function: { name: call.name, arguments: typeof call.arguments === "string" ? call.arguments : JSON.stringify(call.arguments ?? {}) } })),
          }),
        },
      ];
    case "tool":
      return item.results.map((result) => ({ role: "tool", tool_call_id: result.id, content: result.ok ? result.text : `Error: ${result.text}` }));
  }
}
