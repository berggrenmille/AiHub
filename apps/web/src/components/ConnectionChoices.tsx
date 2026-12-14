import { createContext, useContext } from "react";
import type { NativeId } from "@aihub/shared";

export type SetupRoute = "remote" | "local" | "import" | "apps" | "discover" | NativeId;
export const IntegrationSetup = createContext<((route: SetupRoute) => void) | null>(null);

/** Generated views can open a trusted setup screen. They never supply executable configuration. */
export function ConnectionChoices({ capability }: { capability: string }) {
  const open = useContext(IntegrationSetup);
  if (!open) return null;
  const calendar = /calendar|schedule/i.test(capability);
  const mail = /mail|inbox/i.test(capability);
  return <section className="connection-choices">
    <strong>Choose a connection</strong>
    <p className="muted small">Direct accounts and MCP work across models. ChatGPT apps require a Codex connection.</p>
    <div className="button-row">
      {calendar && <><button type="button" className="button small" onClick={() => open("outlook")}>Outlook Calendar</button>
        <button type="button" className="button small" onClick={() => open("googleCalendar")}>Google Calendar</button></>}
      {mail && <><button type="button" className="button small" onClick={() => open("microsoftMail")}>Outlook Mail</button>
        <button type="button" className="button small" onClick={() => open("gmail")}>Gmail</button></>}
      <button type="button" className="button small" onClick={() => open("remote")}>Remote MCP</button>
      <button type="button" className="button small" onClick={() => open("local")}>Local MCP</button>
      <button type="button" className="button small" onClick={() => open("discover")}>All integrations</button>
    </div>
  </section>;
}
