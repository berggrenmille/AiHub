import { request } from "node:http";
import type { Health } from "./supervisor.ts";

// The shell's own calls to the daemon over loopback. The daemon's guards (packages/core/src/security.ts)
// apply to the shell as to any client: the Host is the daemon's, state-changing calls carry its
// Origin, and every API call carries the per-install token in the `aihub_token` cookie.
//
// The shell gets the token the way the operator's browser does when the address is typed in: from
// GET /api/session, marked as a request no other page started. It never goes in a URL, so it shows
// in no log or history; the window receives it as the same HttpOnly cookie the browser gets.

export const TOKEN_COOKIE = "aihub_token";

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

export class DaemonClient {
  private token: string | null = null;

  /**
   * @param officeToken This office's install token, read from its own database, or null before the
   *   daemon has made one. A daemon on the port with another token serves another office.
   */
  constructor(
    readonly port: number,
    private readonly officeToken: () => string | null = () => null,
    private readonly timeoutMs = 5_000,
  ) {}

  get origin(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** The install token, asked for once and again after the daemon turns it down. */
  async session(): Promise<string | null> {
    if (this.token) return this.token;
    const answer = await this.raw("GET", "/api/session", { "sec-fetch-site": "none" });
    if (answer.status !== 200) return null;
    this.token = tokenFrom(answer.headers["set-cookie"]);
    return this.token;
  }

  /** Who answers on the port: this office's daemon, nothing, or something else, another office's daemon included. */
  async health(): Promise<Health> {
    let answer: Answer;
    try {
      const token = await this.session();
      if (!token) return "other";
      if (token !== this.officeToken()) {
        // Another office's daemon, or ours before its database had a token: ask again next time.
        this.token = null;
        return "other";
      }
      answer = await this.raw("GET", "/api/health", { cookie: `${TOKEN_COOKIE}=${token}` });
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "ECONNREFUSED" ? "none" : "other";
    }
    if (answer.status === 401) this.token = null;
    try {
      const json = JSON.parse(answer.body) as { status?: string };
      return answer.status === 200 && json.status === "ok" ? "ours" : "other";
    } catch {
      return "other";
    }
  }

  /** Asks the daemon to stop for good. */
  async quit(): Promise<boolean> {
    try {
      return (await this.call("POST", "/api/quit")).status === 202;
    } catch {
      return false;
    }
  }

  async getJson<T>(path: string): Promise<T> {
    const answer = await this.call("GET", path);
    if (answer.status !== 200) throw new Error(`${path} answered ${answer.status}`);
    return JSON.parse(answer.body) as T;
  }

  async send<T>(method: "PATCH" | "POST", path: string, body: unknown): Promise<T> {
    const answer = await this.call(method, path, body);
    if (answer.status < 200 || answer.status >= 300) throw new Error(`${method} ${path} answered ${answer.status}: ${answer.body.slice(0, 200)}`);
    return (answer.body ? JSON.parse(answer.body) : null) as T;
  }

  /** Forgets the token, as after the daemon was replaced by one with another data folder. */
  forget() {
    this.token = null;
  }

  private async call(method: string, path: string, body?: unknown): Promise<Answer> {
    const token = await this.session();
    if (!token) throw new Error("The daemon gave no token");
    const headers: Record<string, string> = { cookie: `${TOKEN_COOKIE}=${token}` };
    if (method !== "GET") headers.origin = this.origin;
    const answer = await this.raw(method, path, headers, body);
    if (answer.status === 401) this.token = null;
    return answer;
  }

  private raw(method: string, path: string, headers: Record<string, string>, body?: unknown): Promise<Answer> {
    return raw(this.port, method, path, headers, body, this.timeoutMs);
  }
}

/** The token in a Set-Cookie header from /api/session. */
export function tokenFrom(setCookie: string | string[] | undefined): string | null {
  for (const line of [setCookie ?? []].flat()) {
    const [pair] = line.split(";");
    const [name, ...value] = (pair ?? "").trim().split("=");
    if ((name === TOKEN_COOKIE || /^aihub_token_\d+$/.test(name!)) && value.length) return value.join("=") || null;
  }
  return null;
}

function raw(port: number, method: string, path: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = request(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: { ...headers, ...(payload === undefined ? { "content-length": 0 } : { "content-type": "application/json", "content-length": Buffer.byteLength(payload) }) },
        timeout: timeoutMs,
        // A fresh connection each time: a kept-alive one could belong to a daemon that has since stopped.
        agent: false,
      },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (text += chunk));
        response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: text }));
        response.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(Object.assign(new Error("no answer in time"), { code: "ETIMEDOUT" })));
    req.on("error", reject);
    req.end(payload);
  });
}
