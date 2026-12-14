/** Public setup metadata. Secret values only travel from the operator form to the vault. */
export const nativeServices = {
  outlook: { name: "Outlook Calendar", url: "https://graph.microsoft.com/v1.0/me/calendarView", scope: "Calendars.ReadBasic" },
  microsoftMail: { name: "Outlook Mail", url: "https://graph.microsoft.com/v1.0/me/messages", scope: "Mail.ReadBasic" },
  googleCalendar: { name: "Google Calendar", url: "https://www.googleapis.com/calendar/v3/calendars/primary/events", scope: "https://www.googleapis.com/auth/calendar.events.readonly" },
  gmail: { name: "Gmail", url: "https://gmail.googleapis.com/gmail/v1/users/me/messages", scope: "https://www.googleapis.com/auth/gmail.metadata" },
} as const;
export type NativeId = keyof typeof nativeServices;
export type ConnectionSecrets = {
  headers?: Record<string, string>;
  env?: Record<string, string>;
  clientId?: string;
  clientSecret?: string;
};
export type IntegrationInput = { name: string } & (
  | { kind: "remote_mcp"; url: string; auth: "auto" | "none" | "headers"; headers?: Record<string, string> }
  | { kind: "local_mcp"; command: string; args: string[]; env?: Record<string, string> }
  | { kind: "native"; native: NativeId; clientId?: string; clientSecret?: string }
);

export function importServers(json: string): IntegrationInput[] {
  const valid = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
  let input: unknown;
  try { input = JSON.parse(json); } catch { throw new Error("Paste valid JSON with an mcpServers object."); }
  if (!valid(input) || !valid(input.mcpServers)) throw new Error("Expected an mcpServers object.");
  const entries = Object.entries(input.mcpServers);
  if (!entries.length || entries.length > 50) throw new Error("Import 1 to 50 servers at a time.");
  function fields(value: unknown): Record<string, string> | undefined {
    if (value === undefined) return;
    if (!valid(value) || Object.values(value).some(v => typeof v !== "string")) throw new Error("Use string values for headers and environment variables.");
    return value as Record<string, string>;
  }
  return entries.map(([name, s]) => {
    if (valid(s) && s.disabled !== true) {
      if (typeof s.url === "string" && !s.command && (!s.type || ["http", "streamable-http"].includes(String(s.type)))) {
        const headers = fields(s.headers);
        return { name, kind: "remote_mcp", url: s.url, headers, auth: headers && Object.keys(headers).length ? "headers" : "auto" };
      }
      if (!s.url && typeof s.command === "string" && (!s.type || s.type === "stdio") &&
          (s.args === undefined || (Array.isArray(s.args) && s.args.every(a => typeof a === "string")))) {
        return { name, kind: "local_mcp", command: s.command, args: s.args ?? [], env: fields(s.env) };
      }
    }
    throw new Error("Expected enabled Streamable HTTP or stdio servers. Check the URL, command and arguments.");
  });
}
