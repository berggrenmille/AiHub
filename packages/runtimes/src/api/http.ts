// Plain HTTP for the vendors reached without an SDK: a JSON POST that answers with server-sent
// events, and errors sorted into ApiCallError.
import { ApiCallError } from "./types.ts";

/** Joins a base URL and a path without doubling or dropping the slash. */
export function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

/** Sends a request; a refused one becomes an ApiCallError with the vendor's own message. */
export async function send(url: string, init: RequestInit & { signal: AbortSignal }): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (init.signal.aborted) throw init.signal.reason ?? error;
    throw new ApiCallError(`No answer from ${new URL(url).host}: ${causeOf(error)}`, null);
  }
  if (!response.ok) throw await errorFrom(response);
  return response;
}

export async function getJson<T>(url: string, headers: Record<string, string>, signal: AbortSignal): Promise<T> {
  const response = await send(url, { method: "GET", headers, signal });
  return (await response.json()) as T;
}

/** The vendor's error, with its message and code when the body has them. */
export async function errorFrom(response: Response): Promise<ApiCallError> {
  const body = await response.text().catch(() => "");
  let message = body.slice(0, 500);
  let code: string | null = null;
  try {
    const parsed = JSON.parse(body) as unknown;
    // OpenAI and compatible servers: { error: { message, code, type } }. Gemini: { error: { message, status } }.
    // Some send a list of them.
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    const error = (first as { error?: unknown })?.error;
    if (typeof error === "string") message = error;
    else if (error && typeof error === "object") {
      const record = error as Record<string, unknown>;
      if (typeof record.message === "string") message = record.message;
      code = [record.code, record.type, record.status].find((value): value is string => typeof value === "string") ?? null;
    }
  } catch {
    // Not JSON: the text stands.
  }
  return new ApiCallError(`${response.status} ${message || response.statusText}`.trim(), response.status, "http", retryAfter(response.headers), code);
}

/** Retry-After as seconds, from a number or a date. */
export function retryAfter(headers: Headers): number | null {
  const value = headers.get("retry-after");
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, (at - Date.now()) / 1000);
}

/**
 * The `data:` payloads of a server-sent event stream, parsed as JSON, with each event's name. A line
 * that doesn't parse is skipped; "[DONE]" ends the stream, as OpenAI-style servers send it.
 */
export async function* events(response: Response): AsyncGenerator<{ event: string | null; data: unknown }> {
  if (!response.body) return;
  const decoder = new TextDecoder();
  let buffer = "";
  let event: string | null = null;
  let data: string[] = [];
  const flush = function* () {
    if (data.length) {
      const text = data.join("\n");
      if (text.trim() === "[DONE]") return true;
      try {
        yield { event, data: JSON.parse(text) as unknown };
      } catch {
        // A partial or non-JSON event: skipped.
      }
    }
    event = null;
    data = [];
    return false;
  };
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline: number;
    while ((newline = buffer.search(/\r?\n/)) >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(buffer[newline] === "\r" ? newline + 2 : newline + 1);
      if (line === "") {
        if (yield* flush()) return;
      } else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      else if (line.startsWith("event:")) event = line.slice(6).trim();
    }
  }
  buffer += decoder.decode();
  if (buffer.startsWith("data:")) data.push(buffer.slice(5).replace(/^ /, ""));
  yield* flush();
}

export function causeOf(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as { cause?: unknown }).cause;
    return cause instanceof Error ? `${error.message} (${cause.message})` : error.message;
  }
  return String(error);
}

/** Parses tool-call arguments sent as a JSON string; null when they don't parse to an object. */
export function parseArguments(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return {};
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
