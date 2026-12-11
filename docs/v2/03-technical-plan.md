# Technical plan for 2.0

Written 2026-12-07. Product terms (mandate, level, receipt, ledger, space) are defined in [01-vision.md](01-vision.md). Prices used here were read from the vendors' pages that day.

## The decision: rebuild the surface, keep the engine

A full rewrite is on the table, and it would be the wrong call. The parts of 1.0 that are hard and valuable are in the daemon, they are tested (66 test files), and they answer the market's main complaints. The parts that hold the product back are the interface, the packaging, and the dependence on two vendors' sign-ins. So:

| Part of 1.0 | Decision | Why |
| --- | --- | --- |
| Gateway and tools (`apps/daemon/src/gateway/`) | **Keep** | Rules enforced in code are the product. |
| Store and migrations (`store/`) | **Keep, migrate** | New tables for mandates, receipts and budgets; old records map onto them. |
| Runtime interface (`runtime/types.ts`) and the Codex and Claude runtimes | **Keep, add a third** | Add a runtime that calls model APIs directly. It becomes the default. |
| MCP client, sign-in, credential vault (`services/`) | **Keep, port the vault** | The vault is sealed with Windows DPAPI today; move it to the operating system's keychain on each platform. |
| Scheduler, queue, collectors, readers (`scheduler.ts`, `queue.ts`, `sources/`) | **Keep** | Zero-cost checks are the cost story. |
| Delegation, colleagues, workers (`staff/`) | **Keep, rename** | Handoffs between agents. |
| Project tasks in worktrees (`projects/`) | **Keep** | |
| Notes vault (`notes/`) | **Keep** | |
| Views and dashboards (`views/`, `packages/views`) | **Keep, later** | Not needed for the first release; don't delete. |
| Briefing (`briefing/`) | **Rework** | Becomes one kind of mandate; its output feeds Today. |
| Web UI (`apps/web`) | **Rewrite** | New design system, and the 7,268-line `styles.css` goes. The office (`components/office/`) is redrawn and stays the home screen (decided 2026-12-11); the generated looks in `lib/avatar.ts`, the layout in `lib/layout.ts` and the daylight in `lib/daylight.ts` carry over. |
| Windows background service (`apps/daemon/src/windows/`, `npm run windows`) | **Replace** | A desktop shell with an installer and updates. |
| ChatGPT apps as connectors | **Drop** | They tie connections to one vendor. MCP only. |
| Claude sign-in inside the app | **Drop for distribution** | Against Anthropic's terms for third-party apps. |
| Experience, energy, streaks, turn budget | **Drop** | Replaced by money and plan usage. |

Estimated share of the daemon that carries over: about two thirds. The UI carries over as knowledge, not code.

## Architecture

```mermaid
flowchart TB
    subgraph Clients
        D["Desktop window (React)"]
        P["Phone (web app)"]
        L["Second computer"]
    end
    subgraph Host["Host: your computer, or a cloud container"]
        API["Local API and event stream"]
        CORE["Core: mandates, ledger, budgets, scheduler"]
        GW["Gateway: authority checks"]
        RT["Runtime interface"]
        CONN["Connections: MCP client, vault, collectors"]
        DB[("SQLite and notes vault")]
    end
    subgraph Models
        A1["API keys: Anthropic, OpenAI, Google, OpenRouter"]
        A2["Local: Ollama, LM Studio"]
        A3["Codex with ChatGPT sign-in"]
        A4["The user's own Claude Code"]
    end
    RELAY["Relay (cloud, end-to-end encrypted)"]
    D <--> API
    P <--> RELAY
    L <--> RELAY
    RELAY <--> API
    API <--> CORE
    CORE <--> DB
    CORE --> RT
    RT --> A1 & A2 & A3 & A4
    RT --> GW
    GW --> CONN
    GW --> CORE
```

The central idea is **one host, many clients**. Exactly one host runs the agents and holds the data. It is your desktop, your laptop, or a container in the cloud. Every other device is a client that shows the host's state and sends your decisions to it.

This avoids the hardest problem in the request, two computers that both run the same team. With two writers, which one runs the 07:00 job? With one host, the question doesn't arise. Moving the host from one machine to another is an encrypted export and import.

## Components

### Desktop shell

**Electron**, with the daemon as a background process that outlives the window.

- The daemon, the Claude Agent SDK, Codex and the MCP SDK are all Node. Electron ships Node, so everything stays in TypeScript and nothing has to be repackaged.
- Tray icon, start at sign-in, notifications, auto-update and code signing are mature.
- The cost is size, about 100 MB, and memory.

Tauri would be smaller, but it needs the Node daemon bundled as a separate program plus Rust for the shell. That is a second toolchain for one person, for no user-visible gain at this stage. Revisit after launch if size becomes a complaint.

The phone client is a web app installed to the home screen, with web push for notifications. A native app comes only if the web app proves too limited.

### Core

The daemon as it is, reorganised into packages so the cloud host can run it without the desktop shell:

| Package | Holds |
| --- | --- |
| `core` | Store, event log, mandates, ledger, budgets, scheduler, queue |
| `gateway` | Authority checks, tool definitions. Built inside `core`, since the two call each other: see [06-build.md](06-build.md) › Packages |
| `runtimes` | The runtime interface and its implementations |
| `connections` | MCP client, vault, collectors, readers |
| `server` | Local HTTP API and event stream |
| `desktop` | Electron shell |
| `ui` | React app and design system |
| `shared` | Types |

### Data model

| Record | Replaces in 1.0 | Purpose |
| --- | --- | --- |
| Space | (new) | A boundary for data and limits: Home, a business, projects. |
| Agent | Agent | Name, role, model, manager, notes folder. |
| Mandate | Responsibility, routine, grants, turn budget | Purpose, holder, level, rules, reach, triggers, cost cap. |
| Rule | Parts of grants and policies | "May …" or "Never …" on a mandate, checked by the gateway. |
| Run | Run | One execution, with model, tokens and cost. |
| Receipt | Activity entries, receipts | One action: who, mandate, level, cost, result, undo handle. |
| Ask | Proposals, items that need the operator | Something outside a mandate, waiting for a decision. |
| Handoff | Assignment, question | Work or a question passed between agents. |
| Connection | Connection, service | A signed-in account or a local resource. |
| Note | Note | Markdown in the vault. |
| Event | Events | Append-only log of every change. The ledger, the event stream and device sync all read it. |

Migration from 1.0: each supervisor's responsibility, routine and grants become one mandate at the level its grants imply. Nothing is lost, and 1.0 data is not required to carry over for a public release, since only one office exists.

### Authority and undo

Every operation the gateway offers declares two things: the lowest level that may run it, and how it can be reversed.

| Reversal | Meaning | Examples |
| --- | --- | --- |
| None needed | Reads | List mail, read a file |
| Undo | An exact inverse exists | Archive and unarchive, add to a list and remove, create a draft and delete it, commit on a branch and discard |
| Compensate | A follow-up can soften it | Decline a meeting you accepted |
| Final | Nothing brings it back | Send mail, pay |

Levels map onto this: Watch is reads; Prepare is operations with an undo that stay inside your accounts; Act is anything that reaches other people; Spend is money. A rule can lift one operation above the mandate's level ("may send replies to existing customers") or forbid it at any level ("never deletes").

MCP servers label their tools as read-only or destructive; 1.0 already reads those labels to group unsafe grants. An operation with no label counts as Final at the Act level.

The data-boundary rule from 1.0 stays as it is: no run combines personal data, untrusted content, and a way to send data to a party that content could control.

### Budgets and cost

Each run records tokens by kind (input, cached input, output) and the model. A price table turns them into money. For a model reached through a subscription, the run shows the share of the plan's allowance it used instead.

Caps are checked before a run starts and while it streams. At the cap, the run stops and an Ask is raised.

What mandates cost at today's API prices (per million tokens: Haiku 5.5 $0.10 in and $0.50 out; Sonnet 5.5 $2 and $10; Opus 5.5 $4 and $20; cached input at 5–10% of input):

| Run | Tokens | Model | Cost |
| --- | --- | --- | --- |
| A check that finds nothing new | None | None | $0 |
| Sort 20 new mails | 30k in, 3k out | Haiku 5.5 | $0.005 |
| Draft four replies | 20k in, 2k out | Sonnet 5.5 | $0.06 |
| Morning brief from five sources | 60k in, 4k out | Haiku 5.5 | $0.008 |
| A coding task, mostly cached context | 100k fresh in, 700k cached, 40k out | Sonnet 5.5 | $0.67 |
| The same on a stronger model | Same | Opus 5.5 | $1.34 |

So a household team costs a few dollars a month on small models, and nothing on a local one. The comparison to make in public: an agent that wakes a model every 15 minutes whether or not anything changed makes 2,880 calls a month; at 20k uncached input tokens each on Sonnet 5.5 that is about $115 before it has done any work.

Prompt caching matters more than model choice for long runs. The API runtime must keep the stable part of each context (identity, mandate, notes index) at the front so it caches.

### Runtimes

One interface, four implementations:

| Runtime | Models | Use | Notes |
| --- | --- | --- | --- |
| **API** (new, default) | Anthropic, OpenAI, Google, OpenRouter, any OpenAI-compatible endpoint, Ollama and LM Studio | Everything except heavy coding | Kontor's own loop: assemble context, call the model with gateway tools, run tool calls, stream. The only runtime in the cloud host. |
| **Codex** (kept) | OpenAI through "Sign in with ChatGPT" or a key | Coding tasks, and everything else for users who pay OpenAI by plan | OpenAI supports plan sign-in for open-source local apps since September 2026. |
| **Claude Code** (kept, optional) | Claude through the user's own installed and signed-in Claude Code | Coding tasks | Kontor finds an existing install. It shows no sign-in and handles no token. Marked as subject to Anthropic's terms. |
| **Fake** (kept) | None | Tests and demos | |

The API runtime is the largest new piece of engineering. For data and conversation runs it is modest work, because those runs already get only the gateway's tools. Coding runs need file and shell tools inside a sandbox, which is why they stay on Codex and Claude Code at first: both bring their own.

### Connections

- **MCP only.** Kontor's own client reaches every service, on every runtime, as in 1.0.
- **A curated list** of known servers with what each asks for. No open marketplace.
- **Keys and sign-ins in the keychain** of each operating system.
- **Collectors** fetch changes on a schedule with no model.
- **Triggers** from outside (a webhook, incoming mail) need a public address, so they belong to the cloud host.
- **Skills** are instructions only, shown in full before approval. A skill's scripts run only inside a sandboxed coding run.

### Sandboxing project work

| Platform | Mechanism |
| --- | --- |
| Windows | Codex's MXC sandbox, as verified in 1.0 |
| macOS | Seatbelt, through Codex and Claude Code |
| Linux and the cloud host | The container is the boundary |

Each task still works in a git worktree on its own branch, and the diff is reviewed on a card.

### Interface

- React and Vite stay.
- A design system comes first: colour, type and spacing tokens, then about twenty components (button, card, row, chip, dialog, field). Accessible primitives from a headless library; styling in CSS modules or Tailwind over the tokens. No single global stylesheet.
- Five places: Today, Team, Mandates, Ledger, Connections. Settings is a page, not a rail of panels.
- The chief of staff's chat is reachable from every page and by keyboard.
- State comes from the event stream, as now.

### Cloud

Three services, all closed-source and small:

| Service | Does | Built on | Cost per user a month |
| --- | --- | --- | --- |
| **Relay** | Passes encrypted messages between a host and its clients; delivers push notifications | Cloudflare Durable Objects with hibernating WebSockets | About $0.20 |
| **Backup** | Stores encrypted snapshots of the host's data | Cloudflare R2 ($0.015 per GB, no egress fee) | About $0.10 |
| **Cloud host** | Runs a user's host in a container, suspended when idle and woken for its next job | Fly Machines ($1.20 mostly idle, $4.40 always on at 512 MB), or Cloudflare Containers ($0.40 idle, with state kept in object storage) | $1.20–4.40 |

Plus an account and billing service on one small Postgres.

The relay is end-to-end encrypted: the host and each client share a key the cloud never sees. Pairing a phone is scanning a code on the desktop. This keeps mail and files out of the service's reach, which lowers both the legal exposure and the damage a breach could do.

In the cloud host, models are reached with the user's API key or with prepaid credits. Plan sign-ins don't work there under any vendor's current terms, except OpenAI's by application.

**Managed connectors** mean Kontor's own registered apps at Google and Microsoft, so a user signs in without creating a developer project. Google requires a security assessment for apps that read Gmail. Its cost and duration need checking before this is promised.

### Security

- Carry over: the data-boundary rule, gateway checks before every call, the WebAssembly sandbox for staff-written readers, loopback hardening, the sealed vault.
- New: signed and notarized installers, signed updates, a published threat model, a security contact, dependencies pinned with a lockfile audit in CI.
- Prompt-injection tests become a standing suite: a fixture service that returns hostile content, and assertions that no data leaves.
- The cloud host is one container per user with no shared file system.

## Build sequence

Durations assume full-time work by one person with AI coding tools. Part-time, roughly double them.

| Phase | Weeks | Delivers | Done when |
| --- | --- | --- | --- |
| **0. Spikes and decisions** | 2 | Electron shell that runs the daemon, updates itself and is signed. API runtime calling three providers and a local model through the existing interface. ChatGPT sign-in from the shell. Design tokens. | Each spike works on Windows and macOS, or the plan changes. |
| **1. Core 2.0** | 6–8 | Mandates, levels, rules, receipts with undo, money budgets. API runtime in daily use. The office redrawn as the home screen, with new Today, Mandate and Ledger screens. Game elements (energy, experience, streaks) removed. | You run your own week on it without opening 1.0. |
| **2. Desktop release** | 4–6 | Installers and updates for Windows and macOS. First-run flow that reaches a working mandate in five minutes. Three starter teams. Docs site. Opt-in usage statistics and crash reports. Public repository. | A stranger installs it and sets up a mandate without help. |
| **3. Cloud: Sync** | 6–8 | Accounts and billing. Relay, phone app with notifications, second computer, encrypted backup. | A decision made on the phone is carried out at home within seconds. |
| **4. Cloud: Always-on** | 6–8 | Cloud host per user, wake on schedule and on triggers, prepaid credits, managed connectors for Google and Microsoft. | A team runs for a week with the home computer off. |
| **5. After** | Open | Shared spaces, Linux, a template gallery, views and dashboards brought back. | |

That is six to eight months to a paid cloud. Phases 3 and 4 start only if the gate after phase 2 passes ([04-business-strategy.md](04-business-strategy.md)).

## Risks and the spikes that settle them

| Risk | Spike | Time |
| --- | --- | --- |
| The API runtime's quality across providers is uneven with the gateway's tools | Run the 1.0 briefing fixture on Haiku 5.5, a small OpenAI model and a local model; compare results and tool-call errors | 2 days |
| Small and local models can't drive tool calls reliably | Same fixture; decide the smallest model the app recommends | 1 day |
| Electron with a long-lived daemon misbehaves across sleep, update and crash | Sleep, wake, kill, update on both platforms | 2 days |
| Windows signing needs a registered company in the EU and takes up to 30 working days to validate | Start the company and the validation in phase 0 | Calendar time |
| Suspended cloud hosts wake too slowly or lose state | Suspend and wake a Fly Machine with the daemon and a SQLite volume 100 times | 1 day |
| Undo is impossible for many MCP operations | Survey ten common servers; count operations with an inverse | 1 day |
| Web push on phones is unreliable | Installed web app on iOS and Android, 50 notifications over two days | 1 day |
| Google's assessment for Gmail access is too costly | Read the current requirements and get a quote | 1 day |

## Testing

- The fake runtime and the contract tests stay; every runtime must pass the same contract.
- A set of fixed tasks per starter team, run against real models before each release, with cost recorded. A release that makes a task fail or cost 20% more is held.
- End-to-end tests in a browser against the fake office, as today.
- The prompt-injection suite above.
