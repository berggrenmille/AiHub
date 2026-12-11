import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// The shell's own settings, in a small JSON file in the app's user data folder. The office's
// settings stay in the daemon's database; these are only about the app on this computer.

export interface ShellSettings {
  /** Start Kontor, hidden in the tray, when the operator signs in to the computer. */
  openAtLogin: boolean;
  /** The mandates "Pause all" paused, so "Resume all" resumes only those. Empty when nothing is paused. */
  pausedMandates: string[];
}

export const DEFAULT_SETTINGS: ShellSettings = { openAtLogin: true, pausedMandates: [] };

/** Reads settings from what the file holds, keeping each one that is valid and defaulting the rest. */
export function parseSettings(text: string | null): ShellSettings {
  let json: Record<string, unknown> = {};
  try {
    const parsed: unknown = text === null ? {} : JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) json = parsed as Record<string, unknown>;
  } catch {
    // A damaged file starts over from the defaults.
  }
  return {
    openAtLogin: typeof json.openAtLogin === "boolean" ? json.openAtLogin : DEFAULT_SETTINGS.openAtLogin,
    pausedMandates: Array.isArray(json.pausedMandates) ? json.pausedMandates.filter((id): id is string => typeof id === "string") : [],
  };
}

export class SettingsFile {
  private value: ShellSettings;

  constructor(private readonly path: string) {
    let text: string | null = null;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      // No file yet: the defaults.
    }
    this.value = parseSettings(text);
  }

  get current(): ShellSettings {
    return this.value;
  }

  update(change: Partial<ShellSettings>): ShellSettings {
    this.value = { ...this.value, ...change };
    mkdirSync(dirname(this.path), { recursive: true });
    // Written beside it and moved into place, so a crash mid-write never leaves half a file.
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(this.value, null, 2)}\n`);
    renameSync(temporary, this.path);
    return this.value;
  }
}
