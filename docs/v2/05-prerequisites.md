# Prerequisites: skills, accounts and decisions before development starts

Written 2026-12-07. Companion to [03-technical-plan.md](03-technical-plan.md).

## Skills

"Have" is my reading of what 1.0 shows; correct it where I'm wrong.

| Skill | Needed for | Status | How to close the gap |
| --- | --- | --- | --- |
| TypeScript, Node, React | Everything | Have | |
| Agent safety design: grants, data boundaries, prompt injection | The gateway | Have; it is 1.0's strongest part | |
| MCP, OAuth with PKCE | Connections | Have | |
| **Interface and design-system craft** | The whole 2.0 surface | **The largest gap.** 1.0's own complaint was "bloated, hard to scan" | Build tokens and twenty components before any screen. Study two calm tools closely (Linear, Things). Test each screen at three widths. |
| **Writing an agent loop on raw model APIs** | The API runtime | New | Tool use, streaming, prompt caching, context limits, retries. Start from the vendors' own guides; cache placement decides the cost. |
| **Desktop packaging** | Installer, updates, signing | New | Electron's builder and updater; Apple notarization; Azure Artifact Signing. Do the phase 0 spike first: this is where calendar time hides. |
| **Evaluating models** | Choosing a default per job; holding releases | Partly (the briefing measurement) | Fixed tasks per starter team, scored and costed on every release. |
| Cloud services at small scale | Relay, backup, cloud host | New or light | Cloudflare Workers and Durable Objects; the Fly Machines API. Managed services only. |
| Applied cryptography | The encrypted relay and backup | New | Use a vetted library (libsodium) and a published pairing pattern. Design nothing yourself. |
| Billing integration | Accounts, plans, webhooks | New | A merchant of record's hosted checkout. A weekend. |
| macOS development | Half the users | Unknown | A Mac to test on; the sandbox and keychain differ from Windows. |
| Running a company in Sweden | Signing, selling, exit | Unknown | An AB, a bank account, an accountant for year-end. |
| Privacy law basics (GDPR) | The cloud | New | In the cloud you process customers' data: a privacy policy, a data processing agreement, a list of sub-processors. End-to-end encryption shrinks the scope. |
| Writing and video for an audience | Getting users | Partly (the demo videos) | A changelog and a short video per release. |

## Accounts and registrations

In the order that calendar time demands.

| Step | Why | Lead time |
| --- | --- | --- |
| 1. Decide the name; check trademark registers and domains | Everything below carries it | Days |
| 2. Register an AB and open a bank account | Windows signing needs an organisation; so does selling | 1–3 weeks |
| 3. Azure subscription and Artifact Signing identity validation | Signed Windows installers | Up to 30 working days |
| 4. Apple Developer Program | Signed and notarized macOS builds | Days |
| 5. Domain, mailbox, GitHub organisation | Home for the project | A day |
| 6. API accounts at Anthropic and OpenAI; OpenRouter; a local model runner | Building and testing the API runtime | A day |
| 7. Cloudflare and Fly.io | Cloud, phase 3 | A day |
| 8. Stripe (Managed Payments) or Paddle | Billing, phase 3 | Days to verify |
| 9. OpenAI's interest form for plan sign-in in paid or hosted apps | Plan sign-in in the cloud host | Unknown |
| 10. Error tracking, status page | Operations | A day |
| 11. Test tenants: a Google Workspace and a Microsoft 365 developer account | Building connectors without touching real mail | A day |
| 12. Trademark application | Protects the name | Months, but file early |

## Equipment

- A Mac for building and testing (a used Mac mini is enough).
- A Windows machine that is not your daily one, or a clean virtual machine, to test first-run and updates.
- An iPhone and an Android phone for the phone client.

## Decisions that are yours

| Decision | My recommendation | What it changes |
| --- | --- | --- |
| Name | Kontor, pending a trademark check | Everything public |
| Rewrite or rebuild | Keep the engine, rebuild the surface | Six months instead of twelve |
| Full-time or part-time | Full-time through phase 2 if you can; the field moves monthly | Calendar time doubles part-time |
| Shell | Electron | One language |
| Licence | Apache-2.0 core, closed cloud | Community and exit |
| First audience for the cloud | One-person businesses | Starter teams, pricing, wording |
| Whether to build the cloud at all | Only after gate A | Three to four months of work |

## Before writing product code

The eight spikes in the technical plan, about two weeks. Each one can change the plan, which is why they come first.

## A first week

1. Decide the name and start the company registration.
2. Electron spike: the 1.0 daemon running behind a window and a tray icon, on Windows.
3. API runtime spike: the briefing fixture on one small Claude model and one local model.
4. Tokens and the first six components, built against the Today screen in the mock.
5. Write the gate A numbers on the wall.
