import type { Mandate, MandateInput } from "@aihub/shared";

// "Pause all" in the tray: every active mandate is paused through the daemon's API, and the shell
// remembers which, so "Resume all" brings back only those and leaves alone any the operator paused
// on purpose. Before the daemon has mandates (1.0 offices), there is nothing to pause.

export interface MandateApi {
  /** The mandates in the office, or null when the daemon has none (it predates mandates). */
  list(): Promise<Mandate[] | null>;
  setStatus(mandate: Mandate, status: NonNullable<MandateInput["status"]>): Promise<void>;
}

/** `PATCH /api/mandates/:id` takes the mandate's required fields with the change. */
export function statusChange(mandate: Mandate, status: NonNullable<MandateInput["status"]>): MandateInput {
  const { spaceId, holderId, purpose, instructions, level } = mandate;
  return { spaceId, holderId, purpose, instructions, level, status };
}

export interface PauseResult {
  /** The mandates now paused by the shell. */
  paused: string[];
  /** Those that couldn't be changed. */
  failed: string[];
}

export async function pauseAll(api: MandateApi, alreadyPaused: string[]): Promise<PauseResult> {
  const mandates = (await api.list()) ?? [];
  const paused = new Set(alreadyPaused);
  const failed: string[] = [];
  for (const mandate of mandates) {
    if (mandate.status !== "active") continue;
    try {
      await api.setStatus(mandate, "paused");
      paused.add(mandate.id);
    } catch {
      failed.push(mandate.id);
    }
  }
  return { paused: [...paused], failed };
}

/** Resumes what pauseAll paused. Mandates since ended or resumed by hand are left as they are. */
export async function resumeAll(api: MandateApi, pausedByShell: string[]): Promise<PauseResult> {
  const mandates = new Map(((await api.list()) ?? []).map((mandate) => [mandate.id, mandate]));
  const failed: string[] = [];
  for (const id of pausedByShell) {
    const mandate = mandates.get(id);
    if (mandate?.status !== "paused") continue;
    try {
      await api.setStatus(mandate, "active");
    } catch {
      failed.push(id);
    }
  }
  return { paused: failed, failed };
}
