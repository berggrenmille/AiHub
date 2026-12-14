# Connecting your office

In the live office, open **Integrations** in the sidebar or **Settings → Integrations**. On a phone, start with **More**. You can also choose **Look around first** on the welcome screen to set up a service before choosing a model.

An office connection belongs to Kontor. Changing a model keeps the same connection and staff grants. Each model needs tool calling to use it. Choosing a cloud model can send tool results to that provider.

| Method | What you need | Access |
| --- | --- | --- |
| Direct account | Microsoft or Google desktop app registration | Read primary calendar events or inbox headers |
| Remote MCP | A trusted Streamable HTTP endpoint | Server tools you allow |
| Local MCP | An installed program or package runner | Program runs with your computer account’s permissions |
| ChatGPT app | Codex sign-in and a linked app | Access depends on the ChatGPT account, even when another model handles chat |
| Calendar file | An exported `.ics` file | Ask Vera to set up a calendar reader. Changes require an updated file |

## Start with a public read

Choose **Add integration → Microsoft Learn**, review the URL, then add the connection. Expand the operation list. No employee grant is created by this step. If your office allows Vera to inspect accounts automatically, that policy still applies.

In **My connections**, expand **Staff grants**. Select a data supervisor and one operation. Read the description and any risk notice before granting. Try asking the supervisor to search Microsoft Learn for Azure Functions. Revoke the grant to block subsequent calls. **Access** also lists existing sources and permissions. If you have no supervisors, ask Vera to propose one.

A grant covers any valid arguments for that operation. Mandates can narrow availability during an assignment. A server’s labels describe its claims. Only connect services you trust. When a refresh finds a removed tool or a change to an existing MCP tool’s description, input schema or risk labels, Kontor suspends the connection for review and revokes operation and source grants. New tools receive no automatic staff grants.

## Remote and local MCP

Remote connections use HTTPS, or HTTP on loopback. Use a URL without a query string, fragment or credentials. Select automatic OAuth for compatible servers, no authentication for public servers, a bearer token, an API key header or custom headers. A template supplies a starting address. Your provider may require separate client registration, admin approval or particular account permissions.

- [Microsoft Learn](https://learn.microsoft.com/training/support/mcp) offers public documentation tools.
- [GitHub](https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/customize-copilot/extend-copilot-with-tools-and-context/set-up-the-github-mcp-server), [Linear](https://linear.app/docs/mcp), [Notion](https://www.notion.com/help/set-up-enterprise-managed-connections-for-notion-mcp) and [Atlassian](https://support.atlassian.com/rovo/kb/troubleshooting-invalid-token-or-invalid-context-errors-when-connecting-to-the-atlassian-remote-mcp-server/) have provider-specific setup requirements.
- [Slack’s MCP server](https://docs.slack.dev/ai/slack-mcp-server) requires a registered client. For a linked Slack app, try **ChatGPT apps → Load apps** and search for Slack.

Local MCP uses stdio. Specify the executable separately and enter one argument per line. Use absolute paths because servers start in an empty directory. Review every argument before running. A package runner can download and execute third-party code. Remove the connection to stop Kontor’s client and revoke access.

### Import JSON

Choose **Import JSON** and paste an `mcpServers` object. Kontor presents one connection at a time for review. Skip an entry or cancel to discard the remaining entries. Earlier approved connections remain.

```json
{
  "mcpServers": {
    "Public docs": {
      "url": "https://learn.microsoft.com/api/mcp"
    },
    "Local notes": {
      "command": "node",
      "args": ["C:/Tools/my-notes-server.mjs"]
    }
  }
}
```

The local path is illustrative. String maps in `headers` or `env` go into the credential vault. Variable references stay literal. Never put secrets in names, URLs or command arguments. These fields are visible in the office and can reach a model. Review the [vault limitations](../SECURITY.md) before entering credentials. Disconnect and add the connection again to replace static credentials.

## Direct Microsoft and Google accounts

These adapters are read-only. Each connection requests a single resource permission. They support standard browser authorization with PKCE and token refresh. Use a test account first. Real provider consent depends on your application registration, account and organization policy.

1. Choose a direct account in **Add integration**. Use the exact callback shown for your daemon, normally `http://127.0.0.1:7420/oauth/callback`.
2. For Microsoft, register a public desktop client in Microsoft Entra with [authorization code and PKCE](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow). Configure the loopback redirect and the delegated permission below. Choose supported account types compatible with the common endpoint.
3. For Google, enable the relevant API, configure consent, add test users when required and create a [desktop OAuth client](https://developers.google.com/identity/protocols/oauth2/native-app). Enter its client ID and desktop client secret.
4. Review the connection, add it and choose **Sign in**. Check the account and permissions on the provider’s consent screen. Complete sign-in before assigning operations.

| Connection | Permission | Result per call |
| --- | --- | --- |
| [Outlook Calendar](https://learn.microsoft.com/en-us/graph/api/calendar-list-calendarview?view=graph-rest-1.0) | `Calendars.ReadBasic` | Up to 100 events over at most 31 days |
| [Outlook Mail](https://learn.microsoft.com/en-us/graph/api/user-list-messages?view=graph-rest-1.0) | `Mail.ReadBasic` | Up to 10 recent inbox headers |
| [Google Calendar](https://developers.google.com/workspace/calendar/api/v3/reference/events/list) | `calendar.events.readonly` | Up to 100 primary calendar events over at most 31 days |
| [Gmail](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list) | `gmail.metadata` | Up to 10 inbox messages with From, Subject and Date headers |

Calendar calls use `list_events` with `start` and `end` timestamps including a timezone. Mail calls use `list_messages` with no arguments. A result with `more: true` is incomplete. Narrow the date range before drawing conclusions about availability.

For repeated setups you can supply `KONTOR_MICROSOFT_CLIENT_ID` or both `KONTOR_GOOGLE_CLIENT_ID` and `KONTOR_GOOGLE_CLIENT_SECRET` to the daemon process before launch. The setup page then skips manual registration entry. Keep these values outside the repository. Disconnecting removes local credentials. You can also withdraw application consent at the provider.

## Chat attachments

Use the paperclip, paste a screenshot, or drop files into the message composer. Add a request and review the destination model before sending. Each message accepts up to four files totaling 4 MiB. UTF-8 documents share a 64 KiB limit.

- All live chat models can receive text, Markdown, CSV, JSON, calendar exports and common source files.
- PNG, JPEG and WebP appear for image-capable Codex models, Claude, the bundled cloud API model catalog, and local models that advertise vision through [Ollama](https://github.com/ollama/ollama/blob/main/docs/api.md?plain=1) or [LM Studio](https://lmstudio.ai/docs/developer/rest/list).
- Native PDF input is enabled for Claude plan, Anthropic API and Google API models. Provider limits may still apply.

The office chat record keeps the filename and your request. The runtime receives the file contents. Text, extracted details and responses may remain in provider sessions and context files. The API runtime drops raw media blocks after the turn. Reattach files when switching models. Use only material you are willing to share with the selected provider.
