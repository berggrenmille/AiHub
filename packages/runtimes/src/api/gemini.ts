// Google's Gemini API (generateContent, streamed as server-sent events). The model's parts are kept
// as they came back and replayed, because a function call carries a thought signature Gemini checks
// when the call's result is sent back.
import { events, getJson, joinUrl, send } from "./http.ts";
import { ApiCallError, type ConversationItem, type Endpoint, type ModelRequest, type ModelResponse, type ProviderAdapter, type StopReason, type StreamSink, type ToolCallItem } from "./types.ts";

interface Part {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
  functionResponse?: unknown;
}

interface Chunk {
  candidates?: Array<{ content?: { parts?: Part[] }; finishReason?: string; finishMessage?: string }>;
  usageMetadata?: { promptTokenCount?: number; cachedContentTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; code?: number };
}

/** IDs AiHub made up for calls Gemini sent without one; they are never sent back. */
const MADE_UP = "aihub-call-";

const REFUSED = new Set(["SAFETY", "RECITATION", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "IMAGE_SAFETY"]);

export function gemini(): ProviderAdapter {
  const headersOf = (endpoint: Endpoint): Record<string, string> => ({
    "content-type": "application/json",
    ...(endpoint.apiKey && { "x-goog-api-key": endpoint.apiKey }),
  });

  return {
    keepsNativeAcrossTurns: true,

    async call(endpoint: Endpoint, request: ModelRequest, sink: StreamSink, signal: AbortSignal): Promise<ModelResponse> {
      const body = {
        systemInstruction: { parts: [{ text: request.instructions }] },
        contents: contentsOf(request.items),
        ...(request.tools.length && {
          tools: [{ functionDeclarations: request.tools.map((tool) => ({ name: tool.name, description: tool.description, parametersJsonSchema: tool.inputSchema })) }],
        }),
        generationConfig: {
          maxOutputTokens: request.maxOutputTokens,
          ...(request.effort && { thinkingConfig: { thinkingLevel: request.effort.toUpperCase() } }),
        },
      };
      const url = `${joinUrl(endpoint.baseUrl, `models/${encodeURIComponent(request.model)}:streamGenerateContent`)}?alt=sse`;
      const response = await send(url, { method: "POST", headers: headersOf(endpoint), body: JSON.stringify(body), signal });

      const parts: Part[] = [];
      let text = "";
      let finish: string | null = null;
      let finishMessage: string | null = null;
      let usage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
      for await (const { data } of events(response)) {
        const chunk = data as Chunk;
        if (chunk.error) throw new ApiCallError(`The answer broke off: ${chunk.error.message ?? "no reason given"}`, chunk.error.code ?? 502);
        if (chunk.promptFeedback?.blockReason) {
          finish = "SAFETY";
          finishMessage = `the prompt was blocked (${chunk.promptFeedback.blockReason})`;
        }
        const meta = chunk.usageMetadata;
        if (meta) {
          usage = {
            inputTokens: meta.promptTokenCount ?? 0,
            cachedInputTokens: meta.cachedContentTokenCount ?? 0,
            outputTokens: (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0),
          };
          sink.usage(usage);
        }
        const candidate = chunk.candidates?.[0];
        for (const part of candidate?.content?.parts ?? []) {
          // Streamed text comes in many small parts; plain ones are joined so the replay stays short.
          const last = parts.at(-1);
          if (isPlainText(part) && last && isPlainText(last)) last.text += part.text!;
          else parts.push({ ...part });
          if (part.text && !part.thought) {
            text += part.text;
            sink.text(part.text);
          }
        }
        if (candidate?.finishReason) {
          finish = candidate.finishReason;
          finishMessage = candidate.finishMessage ?? null;
        }
      }
      if (finish === null) throw new ApiCallError("The answer stopped partway", null);
      // Retried: the same request usually gets a well-formed call the next time.
      if (finish === "MALFORMED_FUNCTION_CALL") throw new ApiCallError(`Gemini wrote a malformed function call${finishMessage ? `: ${finishMessage}` : ""}`, 502, "http", null, "malformed_function_call");

      const toolCalls: ToolCallItem[] = [];
      parts.forEach((part, index) => {
        if (!part.functionCall?.name) return;
        const id = part.functionCall.id || `${MADE_UP}${index}`;
        toolCalls.push({ id, name: part.functionCall.name, arguments: part.functionCall.args ?? {} });
      });
      const stop: StopReason = REFUSED.has(finish) ? "refusal" : finish === "MAX_TOKENS" ? "max_tokens" : toolCalls.length ? "tool_calls" : "end";
      return { text, toolCalls, stop, refusal: stop === "refusal" ? (finishMessage ?? finish.toLowerCase()) : null, usage, native: parts };
    },

    async check(endpoint: Endpoint, signal: AbortSignal): Promise<string> {
      const models = await this.listModels(endpoint, signal);
      return `It answered with ${models.length} model${models.length === 1 ? "" : "s"}.`;
    },

    async listModels(endpoint: Endpoint, signal: AbortSignal): Promise<string[]> {
      const answer = await getJson<{ models?: Array<{ name?: unknown }> }>(joinUrl(endpoint.baseUrl, "models"), headersOf(endpoint), signal);
      return (answer.models ?? []).map((model) => model.name).filter((name): name is string => typeof name === "string").map((name) => name.replace(/^models\//, ""));
    },
  };
}

/** The conversation as Gemini contents, consecutive turns of one role joined, as Gemini wants them. */
function contentsOf(items: ConversationItem[]): Array<{ role: "user" | "model"; parts: unknown[] }> {
  const contents: Array<{ role: "user" | "model"; parts: unknown[] }> = [];
  const add = (role: "user" | "model", parts: unknown[]) => {
    const last = contents.at(-1);
    if (last?.role === role) last.parts.push(...parts);
    else contents.push({ role, parts });
  };
  for (const item of items) {
    switch (item.role) {
      case "summary":
      case "user":
        add("user", [{ text: item.text }, ...(item.role === "user" ? item.media ?? [] : []).map(file =>
          ({ inlineData: { mimeType: file.mime, data: file.data } }))]);
        break;
      case "assistant":
        add(
          "model",
          Array.isArray(item.native)
            ? (item.native as unknown[])
            : [
                ...(item.text ? [{ text: item.text }] : []),
                ...item.toolCalls.map((call) => ({ functionCall: { ...idOf(call.id), name: call.name, args: call.arguments ?? {} } })),
              ],
        );
        break;
      case "tool":
        add(
          "user",
          item.results.map((result) => ({
            functionResponse: { ...idOf(result.id), name: result.name, response: result.ok ? { result: result.text } : { error: result.text } },
          })),
        );
        break;
    }
  }
  return contents;
}

function isPlainText(part: Part): boolean {
  return typeof part.text === "string" && !part.thought && !part.thoughtSignature && Object.keys(part).length === 1;
}

function idOf(id: string): { id?: string } {
  return id.startsWith(MADE_UP) ? {} : { id };
}
