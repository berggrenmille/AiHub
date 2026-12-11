// Saved contexts: one JSON file per context in the data folder (data/api-contexts/<id>.json), written
// after every turn, so a conversation resumes after the daemon restarts. Ephemeral contexts stay in
// memory. The files hold what the conversation said, like the database's own messages do.
import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { RunProfile, ToolSpec, WebAccess } from "../types.ts";
import type { ApiProviderId, ConversationItem } from "./types.ts";

export interface SavedContext {
  version: 1;
  id: string;
  provider: ApiProviderId;
  /** The vendor's model ID the context last ran on, or null for the provider's default. */
  model: string | null;
  profile: RunProfile;
  instructions: string;
  tools: ToolSpec[];
  web: WebAccess | null;
  items: ConversationItem[];
  /** Input tokens the last call reported, and how many items it sent: a measure for trimming. */
  measured: { inputTokens: number; items: number } | null;
  createdAt: string;
  updatedAt: string;
}

/** Context files untouched this long are removed: the office rebuilds an old chat from its records. */
const KEEP_MS = 60 * 24 * 3600_000;
const ID = /^[0-9a-f-]{36}$/;

export class ContextFiles {
  constructor(private readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  async load(id: string): Promise<SavedContext | null> {
    if (!ID.test(id)) return null;
    try {
      const saved = JSON.parse(await readFile(this.path(id), "utf8")) as SavedContext;
      return saved.version === 1 && saved.id === id && Array.isArray(saved.items) ? saved : null;
    } catch {
      return null;
    }
  }

  /** Writes the whole context, replacing the file in one step so a crash leaves the old one. */
  async save(context: SavedContext): Promise<void> {
    const path = this.path(context.id);
    const temporary = `${path}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(context), "utf8");
    await rename(temporary, path);
  }

  /** Removes contexts no one has used for two months. */
  prune(now = Date.now()): void {
    try {
      for (const name of readdirSync(this.dir)) {
        const path = join(this.dir, name);
        if (now - statSync(path).mtimeMs > KEEP_MS) unlinkSync(path);
      }
    } catch {
      // Pruning is housekeeping: a file in use stays until next time.
    }
  }

  private path(id: string): string {
    return join(this.dir, `${id}.json`);
  }
}
