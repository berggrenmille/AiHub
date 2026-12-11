import { escapeXml } from "./xml.ts";

// The Task Scheduler definition of the wake task (DESIGN.md › Windows lifecycle), which wakes the PC
// shortly before scheduled work. It runs as the operator, only while signed in, without elevation,
// which is what lets a normal user register it.

export interface TaskAction {
  command: string;
  args: string[];
  workingDirectory: string;
}

export interface TaskDefinition {
  /** The operator's SID: the task runs as them, and only while they're signed in. */
  userId: string;
  description: string;
  action: TaskAction;
}

/** Quotes arguments the way Windows programs split them (CommandLineToArgvW and the C runtime). */
export function commandLine(args: string[]): string {
  return args.map(quoteArgument).join(" ");
}

function quoteArgument(arg: string): string {
  if (arg && !/[\s"]/.test(arg)) return arg;
  let quoted = '"';
  let backslashes = 0;
  for (const char of arg) {
    if (char === "\\") {
      backslashes++;
      continue;
    }
    // Backslashes count only before a quote: double them there, and escape the quote itself.
    quoted += char === '"' ? "\\".repeat(backslashes * 2 + 1) + char : "\\".repeat(backslashes) + char;
    backslashes = 0;
  }
  return quoted + "\\".repeat(backslashes * 2) + '"';
}

/**
 * The instant as Task Scheduler's StartBoundary, in local time with its UTC offset, such as
 * "2026-11-09T05:55:00+01:00". With an offset the trigger is a fixed instant: a time zone or DST
 * change before it fires doesn't move it. Seconds are the finest Task Scheduler keeps.
 */
export function startBoundary(at: Date, offsetMinutes = -at.getTimezoneOffset()): string {
  const local = new Date(Math.floor(at.getTime() / 1000) * 1000 + offsetMinutes * 60_000);
  const sign = offsetMinutes < 0 ? "-" : "+";
  const offset = Math.abs(offsetMinutes);
  return `${local.toISOString().slice(0, 19)}${sign}${pad(Math.floor(offset / 60))}:${pad(offset % 60)}`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Wakes the PC at one instant and runs the action, which makes sure the office is running. */
export function wakeTaskXml(task: TaskDefinition, at: Date): string {
  const { action } = task;
  // What the task starts may be what runs the office, so it must never time out, stop on battery, or
  // stop when the PC stops being idle. A missed time trigger is not run late: by then the office has
  // started at sign-in, or the PC was off and the work catches up when it's back.
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Author>Kontor</Author>
    <Description>${escapeXml(task.description)}</Description>
  </RegistrationInfo>
  <Triggers>
    <TimeTrigger><Enabled>true</Enabled><StartBoundary>${startBoundary(at)}</StartBoundary></TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>${escapeXml(task.userId)}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>false</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>true</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>${escapeXml(action.command)}</Command>
      <Arguments>${escapeXml(commandLine(action.args))}</Arguments>
      <WorkingDirectory>${escapeXml(action.workingDirectory)}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
`;
}
