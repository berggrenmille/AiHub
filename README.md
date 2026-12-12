# Kontor

A local AI office for people who juggle client work. Your staff turn appointments and messages into decisions. Review the evidence, change the answer and keep a receipt of what happened.

## Try it without an account

Use Node.js 22.13 or newer. From the repository root run

```sh
npm ci
npm run demo
```

Open [the sample office](http://127.0.0.1:7421). Every launch makes a separate temporary office. Stop it with Ctrl+C. Set `KONTOR_DEMO_PORT` to choose another port. The terminal prints the temporary folder, which can remain after you exit. Use sample information only.

1. Click **Review clash** above Elin or open **Today**. Try **11:30**, then read Mia’s reply. The meeting would run 15 minutes past her departure.
2. Select **11:00**, edit the reply and **Save draft**. It lives in Kontor. No email leaves the office and the calendar stays unchanged.
3. Ask Vera “What needs me?” before and after each save. The same question produces a scheduling comparison, an agenda reply or a quiet brief. Open the **Ledger** to undo.
4. Open **Dashboards → Open threads** and change the date range. On a phone use **More**.

The tour uses scripted responses and real local records. The same OpenUI parser, renderer, validation, draft storage and undo run in both modes. Model credentials and live model calls are disabled in the tour.

### Rehearse with a local model

With a tool-capable model already loaded, run `npm run demo -- --rehearse=ollama` or `npm run demo -- --rehearse=lmstudio`. The first model on the local server receives three sets of synthetic records and the same question. Kontor validates each generated program before launching the sample. The UI then replays those programs against writable local records. The terminal prints the folder containing `rehearsal.json`. Inspect the trace and the replies before recording. Label replay footage as replay. No production office or API key is used.

### Verify a signed-in plan

These optional checks use your existing Codex or Claude sign-in and consume plan usage. Run one command at a time with a model available on your account.

```sh
npm run verify:live -- codex gpt-6.2-sol
npm run verify:live -- claude claude-sonnet-5-5
```

Each check runs two real chats against synthetic records in an in-memory office. It tests a linked decision, save and undo, then authorizes one public Microsoft Learn search operation. A fixed query runs twice, through a permission check and a model call. Kontor matches the title and link in the resulting card to the returned text. The check uses no existing office data or connected apps. Sign-in, network and service availability can affect the result.

Append `--scenes` to generate just the three sample screens without the Learn integration. The terminal prints the temporary folder with `verification.json` or `rehearsal.json`. Review generated content before sharing it.

### Replay recorded screens offline

Run `npm run demo -- --replay=apps/daemon/fixtures/2026-12-12/claude-rehearsal.json` to replay three recorded Claude screens, or use `codex-rehearsal.json` in the same folder. You can also pass your own reviewed `rehearsal.json`. The sample office checks each program against the synthetic scenario before starting. The decisions and undo work locally. The model turns are recordings, and the rest of the tour uses scripted responses.

## Run with your model

```sh
npm run build
npm run start -w @aihub/daemon
```

Open [Kontor Local](http://127.0.0.1:7420). No Kontor account or subscription is required. Choose **Use local model** for Ollama or LM Studio with a loaded tool-capable model, **Connect provider** for a supported API key, or sign in to a Codex or Claude plan. The first usable provider becomes the default in a new office. Review the default in Settings → Models.

**Test OpenUI** makes a small synthetic model call. Normal provider fees apply. Try “Anna moved planning to 10–11. My 45-minute client review with Mia starts at 10:30. She wrote ‘I have to leave by noon.’ Compare 10:30, 11:00 and 11:30 and prepare an editable reply.” Verify proposed times and quoted text against the source before acting. Model suggestions may be wrong.

- Office data, drafts, schedules and the vault live under `data/` by default. Local execution still sends prompts and selected context to your chosen provider. Workspace and Trusted developer tasks may use Codex or Claude even if normal chat uses a local model. Review access before granting it.
- A schedule needs a running office. Clock schedules use Europe/Stockholm. The desktop shell has additional Windows integration. Run `npm run desktop` to launch it.
- Spending totals estimate priced API usage. Local and plan runs are separate. Background limits act on reported usage and can overshoot. They do not limit manual chat, provider charges or purchases. Payment automation is unsupported.
- The daemon binds to loopback. Keep it private. See [security and data handling](SECURITY.md) before connecting services.

## How OpenUI fits

The model chooses components from the [view library](packages/views/src/library.ts) using the [guide](packages/views/src/guide.ts). A [shared validator](packages/views/src/decision.ts) checks time choices. The [renderer](apps/web/src/views/Decision.tsx) keeps the preview, evidence and editor together. The [daemon](packages/core/src/views/views.ts) checks the selected time and linked inbox item again on save. The operator owns the final action. An imported calendar is read-only.

## Development

See [contributing](CONTRIBUTING.md) and the [office reference](docs/operations.md). Internal packages and environment variables still use `aihub`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the daemon and the UI at http://127.0.0.1:5173. |
| `npm run dev:fake` | Same, with fake Codex and Claude runtimes: made-up sign-ins and usage, and its own state in `data/fake/`. |
| `npm run typecheck` | Typechecks every workspace and the spike. |
| `npm test` | Runs the tests. They use a fake Codex App Server, so they need no sign-in. |
| `npm run build` | Builds the UI. |
| `npm run spike:codex` | Runs the Codex App Server spike. |
| `npm run spike:connectors` | Runs the Milestone 6 connector probe: a made-up mail service over MCP with its own sign-in, and a list of the ChatGPT apps on Kontor's sign-in. It runs no model turn. |
| `npm run measure:briefing` | Runs a simulated four-section briefing against real Codex and reports its turns, tokens, and isolation checks. Uses about 100K input tokens. |
| `npm run codex -- <args>` | Runs the pinned Codex CLI with Kontor's `CODEX_HOME`. |
| `npm run claude -- <args>` | Runs the pinned Claude Code with Kontor's `CLAUDE_CONFIG_DIR`, such as `npm run claude -- auth status`. |
| `npm run codex:protocol` | Regenerates the App Server protocol types after a Codex upgrade. |
| `npm run desktop` | Runs Kontor's desktop shell from the repository: a window on the office, a tray icon, and the daemon, which keeps running when the window closes. `npm run desktop -- --fake-runtime` opens the fake office. |
| `npm run desktop:build` | Builds the installer for this operating system in `apps/desktop/release/`. |
| `npm run probe:failures` | Shows how Kontor reads a signed-out and an offline Codex, and the plan's usage, without touching the real sign-in. Spends no usage. |


## Editions and licensing

Kontor Local includes the complete local decision workflow. Bring your model and pay any provider directly. Managed hosting, off-device scheduling, backup and sync are future options. This repository does not operate a paid service.

Original project code is provided under [Apache-2.0](LICENSE). Dependencies, generated protocol files and vendor tools retain their own licenses. Install dependencies through npm. Review third-party redistribution terms before distributing a packaged desktop build.
