# Contributing to Kontor

Start with Node 22.13+ and `npm ci`. Use `npm run demo` for a fresh office or `npm run dev:fake` for persistent local development. Use only invented data in tests, screenshots and issues.

Keep view definitions and validation in `packages/views`, execution and access checks in `packages/core`, HTTP handling in `packages/server` and UI in `apps/web`. Add a regression test that fails before the fix. For new actions cover stale records, repeated clicks, missing permissions and recovery.

Before opening a pull request run

```sh
npm run typecheck
npm test
npm run build
npm run build:main -w @aihub/desktop
npx playwright install chromium
npm run test:browser
npm run test:integrations
```

Include the reproduction, expected outcome and checks you ran. For UI work include laptop and phone screenshots. Keep credentials, live service data, logs and local databases out of the change. Submit security findings privately as described in [SECURITY.md](SECURITY.md).

## Command reference

Run commands from the repository root. Package names and environment variables still use `aihub`.

### Develop and package

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the regular daemon and the [development UI](http://127.0.0.1:5173). Uses your existing office. |
| `npm run dev:fake` | Starts the same UI with simulated accounts, usage and providers. The office persists in `data/fake/` by default. |
| `npm run demo` | Builds the web UI and starts a fresh, temporary [sample office](http://127.0.0.1:7421). |
| `npm run build` | Builds the web UI for the daemon. |
| `npm run start -w @aihub/daemon` | Serves the built UI and the persistent office at [port 7420](http://127.0.0.1:7420). |
| `npm run desktop` | Starts the desktop shell and daemon. Closing the window leaves the office running in the tray. |
| `npm run desktop -- --fake-runtime` | Opens the desktop shell with simulated providers. |
| `npm run desktop:build` | Builds an installer for the current OS under `apps/desktop/release/`. Check redistribution terms before sharing it. |

### Check changes

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks each workspace and both integration prototypes. |
| `npm test` | Checks package boundaries and runs the workspace tests without model sign-in. |
| `npm run build:main -w @aihub/desktop` | Builds the desktop main process. |
| `npm run test:integrations` | Tests onboarding, sending files, an OpenUI picker and integration setup with simulated accounts and synthetic data. |
| `npm run test:browser` | Runs Chromium against built assets and a disposable office on port 17582. |
| `npm run test:browser -- --replay=apps/daemon/fixtures/2026-12-12/claude-rehearsal.json` | Runs the same desktop and phone checks against a recorded model response. Substitute `codex-rehearsal.json` for Codex. |

### Work with providers

Use synthetic data. Live checks can consume provider usage. Keep sign-in details, traces and command output private until reviewed.

| Command | What it does |
| --- | --- |
| `npm run codex -- <args>` | Runs the pinned Codex CLI with Kontor’s `CODEX_HOME`. |
| `npm run claude -- <args>` | Runs the pinned Claude Code CLI with Kontor’s `CLAUDE_CONFIG_DIR`. |
| `npm run codex:protocol` | Regenerates the App Server protocol types after a Codex upgrade. |
| `npm run verify:live -- <provider> <model>` | Tests a [signed-in plan](README.md#verify-a-signed-in-plan) in a temporary office. |
| `npm run spike:codex` | Runs the Codex App Server prototype. |
| `npm run spike:connectors` | Exercises a simulated MCP mail service and lists ChatGPT apps on Kontor’s sign-in without a model turn. |
| `npm run measure:briefing` | Runs a simulated four-section briefing against real Codex. Reports turns, tokens and isolation checks. Budget around 100,000 input tokens. |
| `npm run probe:failures` | Checks signed-out and offline Codex behavior and reports plan usage without running a model turn. |
