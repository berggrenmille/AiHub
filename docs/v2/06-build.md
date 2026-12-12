> Historical planning document. For the current local build and remaining checks see [Kontor implementation](08-implementation.md).

# Building 2.0: work streams

Written 2026-12-11. How phases 0 and 1 of [03-technical-plan.md](03-technical-plan.md) are split into work that runs side by side. Everything branches from `v2` and merges back into it.

## What this round covers

Phase 0's code spikes and phase 1, Core 2.0. Not in this round, and why:

| Left out | Why |
| --- | --- |
| Signed installers, notarization | Need the company, the Azure signing identity and the Apple account ([05-prerequisites.md](05-prerequisites.md)). The shell is built so signing is configuration only. |
| Phases 2 to 4: first-run flow, docs site, cloud | Phase 2 starts once you run your own week on Core 2.0. The cloud waits for gate A. |
| Splitting the daemon into packages (`core`, `gateway`, …) | It touches every file every stream touches. It is done once the streams have merged. |
| Model evaluation spike against real providers | Needs API keys and money. The API runtime ships with a script to run it. |

## The contract

[`packages/shared/src/kontor.ts`](../../packages/shared/src/kontor.ts) defines spaces, mandates, the four levels, rules, receipts, asks, prices and spending. [`prices.ts`](../../packages/shared/src/prices.ts) holds the price table. `StateSnapshot` and `DaemonEvent` carry the new records as optional fields, and the runtime interface gained a `usage` event and an abort signal for caps that stop a streaming run.

Streams build against these files and do not change them. A change goes through the tech lead on `v2`.

## Streams

| Stream | Branch | Owns | Delivers |
| --- | --- | --- | --- |
| **A. Mandates and the ledger** | `v2-mandates` | `apps/daemon/src/store/`, `gateway/`, `scheduler.ts`, `office.ts`, `server.ts`, `staff/`, `briefing/`, a new `apps/daemon/src/mandates/` | Tables and migration from 1.0; gateway checks by level and rule; a receipt for every tool call; undo; asks with asking hours; money caps before and during a run; API endpoints and events. Energy, experience, streaks and the turn budget stop being used. |
| **B. API runtime** | `v2-api-runtime` | `apps/daemon/src/runtime/api/` (new), `runtime/mixed-runtime.ts`, `staff/models.ts`, `packages/shared/src/prices.ts` | Kontor's own agent loop on Anthropic, OpenAI, Google and any OpenAI-compatible endpoint (OpenRouter, Ollama, LM Studio). Streaming, tool calls through the gateway, prompt caching, usage events, abort. Keys kept in the vault. Default runtime. |
| **C. Desktop shell** | `v2-desktop` | `apps/desktop/` (new), the vault's key protector in `services/credentials.ts` | Electron window and tray, the daemon as a process that outlives the window, start at sign-in, one instance, auto-update wired, build config for Windows and macOS with signing left as configuration. The vault's key sealed by the OS keychain on each platform. |
| **D1. Design system and the office** | `v2-office` | `apps/web/` | Tokens and about twenty components; the office redrawn from [mock/art.js](mock/art.js), day and night; top bar with money against the cap; game elements gone from the screen. |
| **D2. Today, Person, Mandate, Ledger** | `v2-screens` | `apps/web/` | The four screens from the mocks, on stream A's endpoints. Starts after A and D1 merge. |

Owned files don't overlap, except `apps/daemon/src/index.ts` (wiring), which every stream may touch in a few lines and the tech lead reconciles at merge.

## Rules every stream keeps

- `npm run typecheck` and `npm test` pass on the branch before it is handed back.
- No change to the contract files. Optional fields on 1.0 records stay until the merge removes them.
- The fake runtime keeps working, so the test offices in `.claude/launch.json` still run.
- Interface and copy go through the repo's `deslop` skill before they are called done.
- Commits are small and say why.

## Order of merging

1. A, B and C, in any order. Each is checked on `v2` with the full test suite.
2. D1.
3. D2 starts from `v2` with everything above in it.
4. Then: remove 1.0's game fields from the shared types, retire `apps/daemon/src/windows/`, and split the daemon into packages.

## Progress

| Date | What |
| --- | --- |
| 2026-12-11 | B, A and D1 merged into `v2`. All tests pass on the merge. Fixes at the merge: only API models named with their provider are priced (plan runs on Codex and Claude Code count $0); the turn budget left Settings and the meeting dialog; the provider status type moved into the contract. D2 started. |
| 2026-12-11 | C merged. The vault picks its key store by platform; Electron's install script is allowed in `package.json` so a fresh clone gets the binary. Verified by stream C on Windows: dev shell, hide on close, quit, daemon restart, the packaged app. Not verified: tray clicks and notifications on screen, real sleep and wake, macOS and Linux, updates, signing. |
| 2026-12-11 | D2 merged: Today, the person panel, the mandate page and list, the ledger, API keys in Settings, and a rail of Office, Today, Mandates, Ledger and Settings. The fake office now sets up API providers, so key settings can be tried there; a local server with no model downloaded fails its test. Phase 1's surface is in place on `v2`. Still to do: remove 1.0's game fields from the shared types, retire `apps/daemon/src/windows/`, split the daemon into packages, and the open requests below. |
| 2026-12-11 | 1.0's game fields merged: experience, the turn budget and the streak are gone from the shared types, the store (migration 27) and the UI. |
| 2026-12-11 | 1.0's Windows background service retired and merged: no `npm run windows`, tray, toasts or `--background`. Staying awake and the wake timer live in `apps/daemon/src/platform/windows/`; under the installed app the timer starts `Kontor.exe --hidden`, and the uninstaller removes its task. The operator's PC had 1.0 installed; it was uninstalled with 1.0's own command before the merge, and the office data was backed up and left unmigrated. Not verified: a real wake, the installer script. |
| 2026-12-11 | The daemon is split into workspace packages and merged, with no change in behaviour: the same 485 daemon tests pass, now spread over the packages below, 737 in all. Checked on `v2`: typecheck, the layer check, tests, the web and shell builds, the fake office, and the dev shell starting the daemon from the packages. Not verified: a full installer build. The cleanup round is done; the open requests below remain. |
| 2026-12-11 | Briefing and health notices are back outside the window, now on every platform: the scheduler sends each one as a `notification` event, and the desktop shell shows it beside asks and proposals. Checked in the dev shell: a briefing run on the fake office showed "Your briefing is ready". |

### Packages

The daemon is five packages and the app that wires them. Each package imports only from those to its left, lists only those in its `package.json`, and `npm test` starts with `scripts/check-packages.mjs`, which fails when one doesn't.

```
shared → runtimes → connections → core → server → apps/daemon
```

| Package | Holds |
| --- | --- |
| `@aihub/shared` | The contract the web app also imports, plus `time.ts` and `errors.ts` (as `@aihub/shared/time` and `@aihub/shared/errors`), which every layer uses. Browser-safe. `@aihub/views` and `@aihub/codex-protocol` sit beside it. |
| `@aihub/runtimes` | `runtime/`: Codex, Claude, the API runtime and its providers, the mixed and fake runtimes, and the `AgentRuntime` contract. |
| `@aihub/connections` | `sources/` (calendar, folder, service sources, readers, the QuickJS sandbox), the MCP clients, the credential vault, and the Windows `exec` and PowerShell helpers the vault needs. |
| `@aihub/core` | The office: store, mandates, staff, briefing, the gateway, queue, scheduler, events, limits, security, notes, projects, views, `Services` and the service catalogue, `sources/collect.ts`, and the `Platform` interface. |
| `@aihub/server` | `server.ts`: the HTTP API and event stream. |
| `apps/daemon` | `index.ts` (wiring), config, single instance, demo office, log file, and the platform glue (key stores, the Windows platform). |

Packages export their files by path, without a build: `@aihub/core/office` is `packages/core/src/office.ts`, and tests are not exported. A test lives with its code, or in the first package that can reach everything it uses: the vault's and the folder source's tests are in core because they open a Store; the API-key routes' and the MCP clients' tests are in server because they start it.

The plan's separate `gateway` package ([03-technical-plan.md](03-technical-plan.md) › Core) would need a redesign, so the gateway stays inside core. The cycles, and how each was broken:

| Cycle | What ties it | Resolution |
| --- | --- | --- |
| core ↔ gateway | The office builds the `Gateway` and the briefing uses its tools; the tools call staff, projects, mandates, limits and the store at run time, and `gateway.ts` takes the office's store, notebook and mandates. | The gateway stays in core. |
| core ↔ connections | The office builds `Services`, which takes the whole `Office` and the Chief of Staff's ids; `sources/collect.ts` and the vault took the `Store`. | `services.ts`, `catalog.ts` and `collect.ts` work on the office and its store, so they live in core. The vault declares the six store methods it uses (`CredentialStore`). |
| gateway ↔ connections | The gateway's tools call `sources/collect`, `folder` and `readers`; `services.ts` takes a gateway `Caller`, and the gateway holds `Services`. | With `services.ts` and `collect.ts` in core, connections no longer reach back. |
| every layer → `errors.ts`, `time.ts` | Imported by runtimes, connections, core and the app. | Moved into `@aihub/shared`: both are pure and browser-safe. |
| runtimes → connections | Provider settings typed the vault as `CredentialVault`. | They declare the three vault methods they use (`SecretVault`). |
| connections → app | The vault's DPAPI key protector runs PowerShell through the Windows platform's helpers. | `exec.ts` and `powershell.ts` moved down into connections. |
| core → app | The office and scheduler take a `Platform`. | `platform.ts` (the interface, `NO_PLATFORM`, `RecordingPlatform`) moved into core; the Windows platform stays in the app. |

`services/` importing the Chief of Staff from `staff/` was to be replaced by injection. Instead `services.ts` moved into core: it also takes the whole `Office` (its store, notebook, event bus, chats and Vera's permissions) and the gateway's `Caller`, so injecting the ids alone would not have freed it, and an interface for the rest would be most of the office.

### Open requests from the streams

| From | Request | Decision |
| --- | --- | --- |
| B | `cacheWritePerMTok` and price tiers on `ModelPrice` | Later. Cache writes count as fresh input until then, which undercounts Anthropic slightly. |
| B | `office.ts` drops the model catalogue when a key changes | Do with D2's key settings. |
| A | A `mandate` run kind; `spaceId` on Receipt and Ask; a note-removed event; a Vera permission for mandates apart from `manageStaff` | After D2, with the removal of 1.0's game fields. |
| A | 1.0 approval cards mapped to asks; later grant changes updating a mandate's reach | Phase 1 follow-up. |
| D2 | The floor restacks its pods on a phone, as phone.png draws it; today it scrolls | Phase 1 follow-up. |
