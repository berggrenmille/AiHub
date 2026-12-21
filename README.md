<h1 align="center">
  <img src="docs/images/kontor.svg" width="38" alt="" align="top">
  Kontor
</h1>

<p align="center">
  <strong>An open-source AI office for client work.</strong><br>
  Run a team of agents locally with your own model. No Kontor account required.
</p>

<p align="center">
  <a href="#try-it-without-an-account"><strong>Try the demo</strong></a> ·
  <a href="#how-openui-works">OpenUI</a> ·
  <a href="#run-with-your-model">Model setup</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <img src="docs/images/office.png" width="75%" alt="Kontor’s sample office. Elin has flagged a calendar clash at her desk.">
  <img src="docs/images/phone.png" width="23%" alt="Today in the phone layout. The 11:30 review ends 15 minutes after Mia has to leave, so Save draft is disabled.">
</p>

<p align="center"><sub>Elin flags a clash in the sample office. The phone layout shows a <a href="apps/daemon/fixtures/2026-12-12/claude-rehearsal.json">recorded Claude response</a> rendered with <a href="https://github.com/thesysdev/openui">OpenUI</a>.</sub></p>

**Vera** is your AI chief of staff. Ask her to watch your inbox and calendar or track a project. She proposes a team of agents, and you decide what each can access.

Ask **“What needs me?”** and Vera shows you what needs a decision. If two meetings overlap, you can compare times, read the client’s message and edit a reply on one screen. Pick a different time and the draft updates with it.

## Try it without an account

You’ll need Git, [Node.js](https://nodejs.org/) **22.13 or later** and npm. The demo uses sample data and scripted responses. It makes no model calls.

```sh
git clone https://github.com/berggrenmille/AiHub.git
cd AiHub
npm ci
npm run demo
```

Open [the sample office](http://127.0.0.1:7421) and select **Review clash** above Elin. In a narrow window, start in **Today**.

1. Select **11:30**, then **Read reply from Mia**. The slot looks free, but Mia leaves at noon. The 45-minute review would end at 12:15, so Kontor blocks the save.
2. Select **11:00**. The review now ends at 11:45. Edit the reply and select **Save draft**. Kontor saves it locally without sending email or moving the meeting.
3. In **Today**, select **What needs me?** and send the question to Vera. Save the draft for Erik and ask again.
4. Open **Ledger** and select **Undo** on Mia’s draft. The clash returns to **Today**.

Press Ctrl+C to stop. Each launch uses a fresh temporary folder that may remain after exit. The terminal prints its path. Set `KONTOR_DEMO_PORT` if port 7421 is busy.

## How OpenUI works

[OpenUI](https://github.com/thesysdev/openui) lets the model assemble an interactive reply from [Kontor’s components](packages/views/src/library.ts). Mia’s meeting needs a time picker. Erik’s agenda question needs only a reply editor. Once you’ve saved both drafts, Vera shows the next appointment and check-in.

<p align="center">
  <img src="docs/images/openui-reply.png" width="365" align="middle" alt="Erik asks about Friday’s agenda. An editable reply and Save draft button appear below his message.">
  <img src="docs/images/openui-brief.png" width="365" align="middle" alt="With both drafts saved, Vera shows a timeline with planning at 10:00 and the next check at 13:00.">
</p>

<p align="center"><sub>Two answers to “What needs me?” from the <a href="apps/daemon/fixtures/2026-12-12/claude-rehearsal.json">Claude recording</a>. The draft for Erik was edited in Kontor.</sub></p>

Kontor [validates the model’s OpenUI Lang program](packages/views/src/check.ts) before rendering the screen. The [editor](apps/web/src/views/Decision.tsx) recalculates conflicts locally without another model call. On save, the [daemon](packages/core/src/views/views.ts) rechecks the time and linked item. These checks use the details supplied by the model, so verify quotes and availability against the source.

<details>
<summary>See the OpenUI program for Mia’s review</summary>

This [recorded Codex response](apps/daemon/fixtures/2026-12-12/codex-verification.json) uses three components from the [guide the model receives](packages/views/src/guide.ts). The selected time fills the `{time}` placeholder in the draft.

```text
root = Stack([schedule, mail, reply])
schedule = ScheduleChoice("Q4 planning", "10:00", "11:00", "Client review", 45, ["10:30", "11:00", "11:30"])
mail = SourceMessage("Mia", "I have to leave by noon. Could we finish the review before then?", "12:00")
reply = ReplyDraft("Mia", "Hi Mia, could we start our 45-minute client review at {time}?")
```

</details>

<details>
<summary>Replay Claude or Codex responses, or test a live model</summary>

### Replay recorded screens offline

After installing dependencies, stop any running demo and choose one recording. Kontor validates the three screens at startup. Open [the sample office](http://127.0.0.1:7421) to edit, save and undo offline. The rest of the demo stays scripted.

```sh
npm run demo -- --replay=apps/daemon/fixtures/2026-12-12/claude-rehearsal.json
npm run demo -- --replay=apps/daemon/fixtures/2026-12-12/codex-rehearsal.json
```

### Rehearse with a local model

Load a model that supports tool calling, then run `npm run demo -- --rehearse=ollama` or `npm run demo -- --rehearse=lmstudio`. Kontor generates the three screens from sample records and replays them. The terminal prints the folder containing `rehearsal.json`. Review the file before sharing it or using it with `--replay=`.

### Verify a signed-in plan

These checks consume plan usage. Choose one command and substitute an available model ID if needed.

```sh
npm run verify:live -- codex gpt-6.2-sol
npm run verify:live -- claude claude-sonnet-5-5
```

Two chats in an in-memory office test scheduling and a public Microsoft Learn search. The verifier checks save and undo, permissions and whether the result card matches the search results. It runs the same query twice and uses no existing office records or connected apps.

Append `--attachment` to test vision with the sample phone screenshot, or `--scenes` to generate the three sample screens without the search. The standard check writes `verification.json` and the three-screen check writes `rehearsal.json` in a temporary folder.

</details>

## Run with your model

This office keeps your records between sessions. If you skipped the demo, [clone the repository and run `npm ci`](#try-it-without-an-account) first. Start Kontor from the repository root.

```sh
npm run build
npm run start -w @aihub/daemon
```

Open [Kontor Local](http://127.0.0.1:7420) and choose a connection.

| What you have | On the welcome screen |
| --- | --- |
| Ollama or LM Studio with a model that supports tool calling | **Use local model** → confirm the server address → **Turn on** |
| Anthropic, OpenAI, Google or OpenRouter API key | **Connect provider** → enter the key → **Save key** |
| Supported Codex or Claude plan | **Sign in to Codex** or **Sign in to Claude** |

Choose Vera’s model before your first message. It’s the default for staff without their own model. Change it in **Settings → Models**. For local servers and API keys, **Test OpenUI** makes one call with sample text. Provider fees and plan limits apply.

Try this before connecting any private data.

> Planning runs from 10:00 to 11:00. My 45-minute review with Mia starts at 10:30. She wrote “I have to leave by noon.” Compare 10:30, 11:00 and 11:30 and prepare an editable reply.

### Give your team recurring work

For a weekday briefing, choose **Office → Plan a hire**. Describe what to watch and when to check in. Review the role, routine and permissions Vera proposes.

- Ask Vera to read a calendar export (`.ics`) or [connect a service](docs/integrations.md) in **Integrations**. Kontor supports local and remote MCP servers, ChatGPT apps and read-only Microsoft and Google accounts. Direct accounts need an OAuth registration.
- In **Mandates**, choose **Watch** for reports, **Prepare** for drafts or **Act** for changes that affect others. Grant only the operations the agent needs. Changing models preserves those permissions.
- Review decisions in **Today** and track open threads in **Dashboards**.

Keep Kontor running for scheduled work. Schedules use `Europe/Stockholm`. For the system tray app, stop the daemon and run `npm run desktop`.

## Data and access

- Kontor listens on `127.0.0.1` and stores records and notes under `data/` by default. Keep the server, `data/`, `.codex-home/` and `.claude-home/` private.
- Cloud providers receive prompts, attachments and selected context. Workspace and Trusted developer tasks may use Codex or Claude even when chat uses a local model. Review [security and data handling](SECURITY.md) before granting access.
- Spending estimates cover priced API calls. Background work can exceed its limit, and manual chats fall outside it. Set billing limits with your provider. Payment automation is unsupported.

## Documentation and support

- [Import an `mcpServers` configuration](docs/integrations.md#import-json) or [try a public Microsoft Learn search](docs/integrations.md#start-with-a-public-read).
- [Attach files and images](docs/integrations.md#chat-attachments) with the paperclip, drop files into chat or paste a screenshot. Image and PDF support depends on the model and runtime.
- [Explore office workflows](docs/operations.md) or [set up development and run the tests](CONTRIBUTING.md). Packages and environment variables still use `aihub`.

[Open an issue](https://github.com/berggrenmille/AiHub/issues) for bugs and feature requests. Use sample data and [report security issues privately](SECURITY.md).

## License

Kontor’s original code is licensed under [Apache-2.0](LICENSE). Dependencies, generated protocol files and vendor tools retain their own licenses. Review their terms before redistributing desktop builds.
