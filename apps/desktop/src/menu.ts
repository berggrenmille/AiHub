import { describeState, type DaemonState } from "./supervisor.ts";

// The tray icon's menu and tooltip, from the shell's state. Pure, so it is tested without Electron;
// main.ts turns each item into an Electron menu item.

export type MenuAction = "open" | "pause" | "resume" | "toggle-login" | "quit";

export type MenuItem =
  | { kind: "status"; label: string }
  | { kind: "separator" }
  | { kind: "action"; action: MenuAction; label: string; enabled: boolean; checked?: boolean };

export interface TrayState {
  daemon: DaemonState;
  /** Things that wait for the operator: asks and proposals. */
  waiting: number;
  /** Mandates the shell paused with "Pause all". */
  pausedByShell: number;
  /** Whether the daemon has mandates to pause at all. */
  hasMandates: boolean;
  /** A pause or resume is under way. */
  pausing: boolean;
  openAtLogin: boolean;
  now: number;
}

export function trayMenu(state: TrayState): MenuItem[] {
  const running = state.daemon.kind === "running";
  const items: MenuItem[] = [{ kind: "status", label: describeState(state.daemon, state.now) }];
  if (running && state.waiting > 0) items.push({ kind: "status", label: waitingLine(state.waiting) });
  items.push(
    { kind: "separator" },
    { kind: "action", action: "open", label: "Open Kontor", enabled: true },
    state.pausedByShell > 0
      ? { kind: "action", action: "resume", label: "Resume all", enabled: running && !state.pausing }
      : { kind: "action", action: "pause", label: "Pause all", enabled: running && state.hasMandates && !state.pausing },
    { kind: "separator" },
    { kind: "action", action: "toggle-login", label: "Open at sign-in", enabled: true, checked: state.openAtLogin },
    { kind: "separator" },
    { kind: "action", action: "quit", label: "Quit Kontor", enabled: state.daemon.kind !== "stopping" },
  );
  return items;
}

export function trayTooltip(state: TrayState): string {
  if (state.daemon.kind === "running") {
    if (state.waiting > 0) return `Kontor: ${waitingLine(state.waiting).toLowerCase()}`;
    return state.pausedByShell > 0 ? "Kontor: paused" : "Kontor";
  }
  return `Kontor: ${describeState(state.daemon, state.now).toLowerCase()}`;
}

/** Whether the icon should show that something needs the operator. */
export function needsAttention(state: TrayState): boolean {
  return state.waiting > 0 || state.daemon.kind === "waiting" || state.daemon.kind === "blocked";
}

function waitingLine(count: number): string {
  return count === 1 ? "1 thing waits for you" : `${count} things wait for you`;
}
