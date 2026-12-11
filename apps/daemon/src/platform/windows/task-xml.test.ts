import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { commandLine, startBoundary, wakeTaskXml, type TaskAction } from "./task-xml.ts";

const SID = "S-1-5-21-1-2-3-1001";
const action: TaskAction = {
  command: "C:\\Users\\Op & Co\\AppData\\Local\\Programs\\Kontor\\Kontor.exe",
  args: ["--hidden", "--data-dir=C:\\Data & Co\\office"],
  workingDirectory: "C:\\Users\\Op & Co\\AppData\\Local\\Programs\\Kontor",
};

describe("Windows command lines", () => {
  it("quotes only what needs it, the way Windows programs split arguments", () => {
    assert.equal(commandLine(["--headless", "C:\\Program Files\\nodejs\\node.exe", "src/index.ts"]), '--headless "C:\\Program Files\\nodejs\\node.exe" src/index.ts');
    assert.equal(commandLine(["", "a\"b", "C:\\dir with space\\"]), '"" "a\\"b" "C:\\dir with space\\\\"');
    // Backslashes before a quote are doubled; elsewhere they stay as they are.
    assert.equal(commandLine(['say \\"hi\\"']), '"say \\\\\\"hi\\\\\\""');
    assert.equal(commandLine(["C:\\plain\\path"]), "C:\\plain\\path");
  });
});

describe("StartBoundary", () => {
  const at = new Date("2026-11-09T04:55:30.750Z");

  it("writes local time with its UTC offset, to the second", () => {
    assert.equal(startBoundary(at, 60), "2026-11-09T05:55:30+01:00");
    assert.equal(startBoundary(at, 0), "2026-11-09T04:55:30+00:00");
    assert.equal(startBoundary(at, -300), "2026-11-08T23:55:30-05:00");
    assert.equal(startBoundary(at, 330), "2026-11-09T10:25:30+05:30");
  });

  it("keeps the instant across a DST change", () => {
    // Stockholm leaves summer time on 25 October 2026 at 03:00 local time.
    assert.equal(startBoundary(new Date("2026-10-25T00:30:00Z"), 120), "2026-10-25T02:30:00+02:00");
    assert.equal(startBoundary(new Date("2026-10-25T01:30:00Z"), 60), "2026-10-25T02:30:00+01:00");
    for (const offset of [120, 60, -240, 0]) {
      assert.equal(new Date(startBoundary(at, offset)).getTime(), Date.parse("2026-11-09T04:55:30Z"));
    }
  });

  it("uses this computer's offset at that instant by default", () => {
    assert.equal(new Date(startBoundary(at)).getTime(), Date.parse("2026-11-09T04:55:30Z"));
  });
});

describe("the wake task", () => {
  const at = new Date("2026-11-09T04:55:00Z");

  it("wakes the PC once, at a fixed instant, as the operator, without elevation or a time limit", () => {
    const xml = wakeTaskXml({ userId: SID, description: "Wakes <now> & later", action }, at);
    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-16"\?>/);
    assert.ok(xml.includes(`<TimeTrigger><Enabled>true</Enabled><StartBoundary>${startBoundary(at)}</StartBoundary></TimeTrigger>`));
    assert.match(xml, /<WakeToRun>true<\/WakeToRun>/);
    assert.match(xml, /<StartWhenAvailable>false<\/StartWhenAvailable>/);
    assert.match(xml, new RegExp(`<UserId>${SID}</UserId>`));
    assert.match(xml, /<LogonType>InteractiveToken<\/LogonType>/);
    assert.match(xml, /<RunLevel>LeastPrivilege<\/RunLevel>/);
    assert.match(xml, /<ExecutionTimeLimit>PT0S<\/ExecutionTimeLimit>/);
    assert.match(xml, /<DisallowStartIfOnBatteries>false<\/DisallowStartIfOnBatteries>/);
    assert.match(xml, /<StopIfGoingOnBatteries>false<\/StopIfGoingOnBatteries>/);
    assert.match(xml, /<MultipleInstancesPolicy>IgnoreNew<\/MultipleInstancesPolicy>/);
    assert.doesNotMatch(xml, /RestartOnFailure|LogonTrigger|Repetition/);
    assert.match(xml, /<Description>Wakes &lt;now&gt; &amp; later<\/Description>/);
  });

  it("escapes the command line into the XML", () => {
    const xml = wakeTaskXml({ userId: SID, description: "", action }, at);
    assert.ok(xml.includes("<Command>C:\\Users\\Op &amp; Co\\AppData\\Local\\Programs\\Kontor\\Kontor.exe</Command>"));
    assert.ok(xml.includes("<Arguments>--hidden &quot;--data-dir=C:\\Data &amp; Co\\office&quot;</Arguments>"));
    assert.ok(xml.includes("<WorkingDirectory>C:\\Users\\Op &amp; Co\\AppData\\Local\\Programs\\Kontor</WorkingDirectory>"));
  });
});
