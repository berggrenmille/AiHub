# Kontor

**An open-source AI office for client work.** Ask “What needs me?” and Kontor builds a screen around the decision in front of you. Compare meeting times, see why a slot won’t work and edit a reply in one place.

Run Kontor on your computer for free with your own model. No Kontor account required.

[Try the demo](#try-it-without-an-account) · [Bring your own model](#run-with-your-model) · [How OpenUI works](#how-openui-works) · [Contribute](CONTRIBUTING.md)

<p>
  <img src="docs/images/office.png" width="75%" alt="Kontor’s sample office with Vera and four supervisors. Elin has flagged a calendar clash." />
  <img src="docs/images/phone.png" width="23%" alt="Today on a phone. An 11:30 review ends 15 minutes after Mia has to leave, so Save draft is disabled." />
</p>

*The same sample office on desktop and phone. The decision uses a [recorded Claude response](apps/daemon/fixtures/2026-12-12/claude-rehearsal.json).*

## Try it without an account

From the repository root, with **Node.js 22.13+** and npm installed, run

```sh
npm ci
npm run demo
```

Open [the sample office](http://127.0.0.1:7421). The default tour uses scripted responses and temporary records. It makes no model calls.

1. **Find the clash.** Click **Review clash** above Elin, or open **Today** on a phone. Planning overlaps a 45-minute client review.
2. **Try 11:30.** Read Mia’s message. She leaves at noon, so the review would run 15 minutes late. Kontor blocks the save.
3. **Choose 11:00.** The timeline and reply update together. Edit the text and **Save draft**. The draft stays in Kontor. No email goes out and the calendar stays unchanged.
4. **Ask Vera “What needs me?”** Erik’s agenda question is next. Save that reply and ask again for a quiet morning brief. Open **Ledger** to undo a save.

Stop with Ctrl+C. Each launch creates a fresh office. The terminal prints its temporary folder, which can remain after exit. If port 7421 is busy, set `KONTOR_DEMO_PORT`.

## Run with your model

For a persistent office, run `npm ci` once if you skipped the demo, then start Kontor from the repository root.

```sh
npm run build
npm run start -w @aihub/daemon
```

Open [Kontor Local](http://127.0.0.1:7420) and choose how to connect.

| You have | Choose |
| --- | --- |
| A tool-capable model loaded in Ollama or LM Studio | **Use local model** and confirm the server address |
| An Anthropic, OpenAI, Google or OpenRouter API key | **Connect provider** and save your key |
| A supported Codex or Claude plan | Sign in with that plan |

Choose a model for Vera before your first message. This sets the default for staff without a model of their own. You can change it later in **Settings → Models**. For a local server or API key, **Test OpenUI** makes a small synthetic model call. Provider fees and plan limits apply.

Try this in chat before connecting any private data.

> Planning runs from 10:00 to 11:00. My 45-minute review with Mia starts at 10:30. She wrote “I have to leave by noon.” Compare 10:30, 11:00 and 11:30 and prepare an editable reply.

For recurring work, tell Vera what to watch. Review the staff and permissions she proposes.

- Import a read-only `.ics` calendar for a morning briefing or connect an MCP service for specific operations.
- Set limits on delegated work in **Mandates**. Review decisions in **Today** and track open threads in **Dashboards**.
- Keep the office running for scheduled work. Clock schedules use Europe/Stockholm time. Run `npm run desktop` for the tray app.

### Connect your tools

Open **Integrations** to add a remote or local MCP server, import an `mcpServers` configuration, connect a ChatGPT app or set up read-only Microsoft and Google accounts. Direct accounts need an OAuth application registration. Choose a supervisor and grant specific operations. Switching the chat model keeps your connections.

[Connection setup, authentication and permissions](docs/integrations.md)

### Attach files and images

Use the paperclip, paste an image or drop files into chat. Kontor shows supported formats for the selected model. UTF-8 text works across live chat models. Image and PDF availability depends on the model and runtime. [Formats, limits and data handling](docs/integrations.md#chat-attachments)

## How OpenUI works

The model chooses the interface from a [guide to available components](packages/views/src/guide.ts). A scheduling clash needs a timeline, a source message and a draft. An agenda question needs only the message and draft. A quiet morning needs no controls.

Here’s the OpenUI program from a [live Codex run](apps/daemon/fixtures/2026-12-12/codex-verification.json).

```text
root = Stack([schedule, mail, reply])
schedule = ScheduleChoice("Q4 planning", "10:00", "11:00", "Client review", 45, ["10:30", "11:00", "11:30"])
mail = SourceMessage("Mia", "I have to leave by noon. Could we finish the review before then?", "12:00")
reply = ReplyDraft("Mia", "Hi Mia, could we start our 45-minute client review at {time}?")
```

Kontor [checks the program](packages/views/src/check.ts) against its [component library](packages/views/src/library.ts). The [editor](apps/web/src/views/Decision.tsx) recalculates the conflict and fills in `{time}` locally as you switch slots. The [daemon](packages/core/src/views/views.ts) checks the selected time and linked item again on save. A receipt lets you undo the save while the records still match.

These checks work from the supplied data. Review quotes and availability against the source before acting.

### Replay recorded screens offline

After installing dependencies, run either recording to try real model output without a live call.

```sh
npm run demo -- --replay=apps/daemon/fixtures/2026-12-12/claude-rehearsal.json
npm run demo -- --replay=apps/daemon/fixtures/2026-12-12/codex-rehearsal.json
```

Each recording contains three responses to “What needs me?” Kontor validates the screens before starting. You can edit, save and undo during playback. The rest of the tour is scripted.

### Rehearse with a local model

With a tool-capable model loaded, run `npm run demo -- --rehearse=ollama` or `npm run demo -- --rehearse=lmstudio`. Kontor generates the three screens from synthetic records, then replays them. The terminal prints the folder containing `rehearsal.json`. Review it before sharing or passing it to `--replay=`.

### Verify a signed-in plan

These optional checks consume plan usage. Pick one command and substitute an available model ID if needed.

```sh
npm run verify:live -- codex gpt-6.2-sol
npm run verify:live -- claude claude-sonnet-5-5
```

Two live chats in an in-memory office test a scheduling decision and a Microsoft Learn search. The verifier checks save and undo, permission enforcement, and whether the card’s title and link match the public search results. The same query runs twice. No existing office records or connected apps are used.

Append `--attachment` to test vision with the synthetic phone screenshot in this repository. Append `--scenes` to generate only the three sample screens without the search. The temporary folder contains `verification.json` or `rehearsal.json`.

## Data and access

- **Storage.** A source checkout keeps records and the vault under `data/` by default. Keep that folder, `.codex-home/` and `.claude-home/` private. The server listens on loopback.
- **Network.** Cloud models receive prompts and selected context. Workspace and Trusted developer tasks may use Codex or Claude even when chat uses a local model. Check [security and data handling](SECURITY.md) before granting access.
- **Costs.** Spending figures estimate priced API calls. Background limits can overshoot and exclude manual chat. Set billing limits with your provider. Payment automation is unsupported.

## Development and license

See the [contributor guide and commands](CONTRIBUTING.md) and [office reference](docs/operations.md). Internal package names and environment variables still use `aihub`.

Kontor Local includes the full local workflow. Managed hosting, off-device scheduling, backup and sync are future options. This repository runs locally.

Original project code is licensed under [Apache-2.0](LICENSE). Dependencies, generated protocol files and vendor tools retain their own licenses. Review their terms before redistributing desktop builds.
