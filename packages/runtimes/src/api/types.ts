// The API runtime's own records: a conversation in a form no vendor owns, and the small interface each
// vendor's wire format sits behind. Contexts are kept in this form, so they can be trimmed and saved
// the same way whichever provider runs them.
import type { ToolSpec, TurnUsage, WebAccess } from "../types.ts";

/** The providers the API runtime reaches. */
export type ApiProviderId = "anthropic" | "openai" | "google" | "openrouter" | "ollama" | "lmstudio";

export interface ToolCallItem {
  /** The vendor's ID for the call, which its result must name. */
  id: string;
  name: string;
  /** Parsed arguments, or for a call whose arguments didn't parse, the text as the model wrote it. */
  arguments: unknown;
  /** The arguments didn't parse: the call is answered with an error and never run. */
  malformed?: boolean;
}

export interface ToolResultItem {
  id: string;
  name: string;
  ok: boolean;
  text: string;
}

export type ConversationItem =
  | { role: "user"; text: string; media?: import("@aihub/shared").MediaFile[] }
  | {
      role: "assistant";
      text: string;
      toolCalls: ToolCallItem[];
      /**
       * The vendor's own record of the message, replayed as it came back, such as Claude's thinking
       * blocks or Gemini's thought signatures. Dropped when the provider asks for it (see
       * ProviderAdapter.keepsNativeAcrossTurns).
       */
      native?: unknown;
    }
  | { role: "tool"; results: ToolResultItem[] }
  /** What earlier turns said, in place of the turns themselves, once the context grew too long. */
  | { role: "summary"; text: string };

/** One call to the model. */
export interface ModelRequest {
  /** The vendor's own model ID, such as "claude-sonnet-5-5". */
  model: string;
  /** A reasoning level the model offers, or null for its default. */
  effort: string | null;
  instructions: string;
  tools: ToolSpec[];
  web: WebAccess | null;
  items: ConversationItem[];
  maxOutputTokens: number;
}

/** What the adapter reports while a call streams. */
export interface StreamSink {
  text(delta: string): void;
  /** The call's usage so far, as the vendor reported it. Replaces what it reported before. */
  usage(usage: TurnUsage): void;
  /** The model searched the web on the vendor's side. */
  web(query: string | null, url: string | null): void;
}

export type StopReason =
  /** Finished its answer. */
  | "end"
  /** Wants the tool calls run. */
  | "tool_calls"
  /** Ran out of output tokens. */
  | "max_tokens"
  /** A vendor-side tool paused the turn; send the message back to go on. */
  | "pause"
  /** Declined, for safety. */
  | "refusal";

export interface ModelResponse {
  text: string;
  /** In the order the model made them, malformed ones included. */
  toolCalls: ToolCallItem[];
  stop: StopReason;
  /** Why it declined, for a refusal. */
  refusal?: string | null;
  usage: TurnUsage;
  native?: unknown;
}

/** How to reach a provider: its address and key, as the operator set them. */
export interface Endpoint {
  baseUrl: string;
  apiKey: string | null;
}

export interface ProviderAdapter {
  /** Streams one call. Throws ApiCallError for anything the vendor or the network refused. */
  call(endpoint: Endpoint, request: ModelRequest, sink: StreamSink, signal: AbortSignal): Promise<ModelResponse>;
  /**
   * Whether an assistant message's native record is replayed in later turns. Claude's thinking is
   * bound to the conversation it was written in, so it is dropped once a turn ends and later turns
   * send the plain text and tool calls; Gemini's thought signatures are kept.
   */
  keepsNativeAcrossTurns: boolean;
  /** One free call that proves the address and key work, such as listing models. Says what it found. */
  check(endpoint: Endpoint, signal: AbortSignal): Promise<string>;
  /** The models the endpoint serves, for a local server whose models are whatever the operator loaded. */
  listModels(endpoint: Endpoint, signal: AbortSignal): Promise<string[]>;
}

/** Why a call failed, sorted so the loop knows whether trying again may help. */
export class ApiCallError extends Error {
  constructor(
    message: string,
    /** The HTTP status, or null when no answer came back. */
    readonly status: number | null,
    /** network: no answer, or the connection broke. */
    readonly kind: "http" | "network" | "idle" = status === null ? "network" : "http",
    /** Seconds the vendor asked to wait, from Retry-After. */
    readonly retryAfterSeconds: number | null = null,
    /** The vendor's own error code, such as "insufficient_quota". */
    readonly code: string | null = null,
  ) {
    super(message);
  }

  get retryable(): boolean {
    if (this.kind !== "http") return true;
    if (this.code === "insufficient_quota") return false;
    return this.status === 408 || this.status === 409 || this.status === 429 || (this.status !== null && this.status >= 500);
  }
}
