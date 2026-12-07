# Market and value: an honest assessment

Written 2026-12-07 from web research done that day. Figures that are estimates, founder-reported or anecdotal say so where they appear. Star counts are from the GitHub API on that date.

## The verdict first

**As it stands, AiHub 1.0 has no sale value.** It is a strong prototype: about 58,000 lines written in a month, for one user, on Windows, started from npm. Nobody buys that, and the idea it shows (a chief of staff over specialist agents in a visual office) is now sold by companies with hundreds of millions of users.

**A 2.0 can have value, on one narrow condition.** It has to stop competing on what the vendors bundle and compete on what they structurally won't do: run on your machine, on any model, with the cost and the authority of every action visible and enforced. 1.0's engine already does the hard part of that. The picture on top of it has to be rebuilt.

**Expect a modest outcome.** My rough odds, which are judgment and not data:

| Outcome 18 months after a public launch | Odds | What it is worth |
| --- | --- | --- |
| Stays small: under $2,000 a month in revenue | About 65–70% | A tool you use yourself, a portfolio piece, and what you learned. No sale. |
| A working small business: $3,000–30,000 a month | About 20–25% | Sellable for roughly $90,000 to $800,000 at the usual multiple of profit. |
| Breakout: tens of thousands of users, a strategic buyer | 5–10% | Millions, as with Base44. Not something a plan can produce. |

If the only acceptable result is a large exit, don't build this. If a tool you want to exist, a real chance at a small business, and a small chance at more is worth six to eight months of full-time work, build it with the gates in [04-business-strategy.md](04-business-strategy.md) and stop when a gate fails.

## The four products you named

| | Squad 2.0 | The Heroes | Grok Bot | OpenAI dots |
| --- | --- | --- | --- | --- |
| What it is | A team of coding agents that lives in your git repository | Marketing and sales agent teams for small B2B companies | Always-on "AI teammates", including a chief-of-staff bot over specialists | Always-on personal agents, each with a cloud computer |
| Runs | A command-line tool inside seven host coding agents | Hosted (inferred) | xAI's cloud; all your bots share one cloud computer | OpenAI's cloud |
| Scope | Coding only | Marketing and sales only | General work | General work |
| Models | Whatever the host offers | Not disclosed | Hidden router, no picker | OpenAI only |
| Open source | MIT, 3,479 stars, now under `github/squad` | No | No | No |
| Price | Free plus the host's subscription | $79 a month promotional, $158 list | In the $30 plan and up | In Plus at $20 |
| Shows agents as | A local dashboard of who was dispatched | Named characters, calendars, step flows | Chat threads and each bot's screen | An activity view |

What to take from each:

- **Squad** is the only open-source peer and it is coding-only and host-dependent. Worth borrowing: charters, history and decisions kept as files in git, and its rule that an agent can't revise its own rejected work.
- **The Heroes** sells an outcome (booked meetings), not a toolkit, and charges four times what a horizontal tool can. That is the lesson for pricing.
- **Grok Bot** markets exactly 1.0's concept. It has no model choice, no local mode and no published allowance.
- **dots** set the bar for permissions: allow, require approval, or block, with an activity view. A local product has to match that and then exceed it.

## The wider field

### Open-source runtimes and orchestrators

| Product | Stars, licence | Position and money |
| --- | --- | --- |
| OpenClaw | 396k, MIT | The always-on personal agent. Creator hired by OpenAI in February 2026; the project went to a foundation. No company revenue. |
| Hermes Agent | 269k, MIT | Nous Research raised $90M at $1.5B in October 2026. Sells model subscriptions at $20, $100 and $200. |
| Paperclip | 120k, MIT | Org chart, budgets, approvals, audit for "agent companies". Self-host only. Remote-code-execution flaws disclosed in August 2026. Described as needing engineering skill. |
| n8n | 213k, fair-code | Workflow automation with agents. About $100M a year in revenue (estimate). |
| Goose | 57k, Apache-2.0 | Donated by Block to a Linux Foundation body. No monetisation. |
| Cowork-style desktops | Cherry Studio 54k, AionUi 35k, OpenWork 25k, Eigent 16k | Chat plus file agents, any model. Session-based, not standing work. |
| Agent-team desktops | Agent Teams AI, OpenTeams, Kortix, AGNT, Craft Agents, Multica | Small to mid-sized, several launched in 2026. Direct neighbours. |

### Vendor clients

| Vendor | State in late 2026 |
| --- | --- |
| Anthropic | Cowork merged into chat and runs in the cloud. Scheduled tasks on all paid plans. Claude Duet, an always-on agent with morning briefs and approval gates, in US preview since October. |
| OpenAI | One desktop app for Chat, Work and Codex. Scheduled tasks with triggers. dots on Plus since 2 December. |
| Google | Antigravity 2.0 with an agent manager. |
| Microsoft | Copilot Cowork, billed by usage. |
| xAI | Grok Bot, above. |

### "AI employee" services for small business

| Product | Price a month | Notes |
| --- | --- | --- |
| Sintra | $52–97 | Twelve cartoon helpers. 40,000 paying customers and $12M a year (founder-reported, 2025). Complaints about credit caps and shallow execution. |
| Marblism | $24–44 | Six or seven named employees, capped hours. |
| Lindy | About $30–50 | Credit-metered. |
| Zapier Agents | Free to $50 | Metered by activity. |

### Visual metaphors

| Product | What happened |
| --- | --- |
| Pixel Agents (pixel office) | 10.6k stars. Praised for showing which agent needs you; one review called it "motivational theater" because it only shows. |
| Star Office and other clones | Many, several abandoned. |
| Vibe Kanban | 29k stars, and the company behind it shut down in April 2026. |
| Paperclip (org chart) | The largest of this group. Its product is governance, not the chart. |
| The vendors | Plain lists and activity views. No characters. |

The pattern: a metaphor wins attention and makes onboarding easier. A view that only shows gets called a gimmick. What holds value is control: approve, redirect, cap the budget.

## What the vendors will take, and what they won't

**Already absorbed into the $20–30 plans:** scheduling and triggers, plugin catalogues, connectors, parallel sub-agents, always-on cloud agents, approval gates, payments, messaging channels. Named persistent roles and team views are the obvious next step.

**Crowded in open source:** always-on personal agents, agent-company orchestration, Cowork-style desktops, agent-team desktops.

**What is left is narrow:**

1. **An operator experience for non-engineers on local, cross-vendor agents.** Paperclip is not point-and-click; OpenClaw updates break schedules often enough that users trade workarounds.
2. **Predictable cost.** Idle heartbeats are the top open-source complaint; hidden allowances are the top complaint about vendors.
3. **Safe defaults.** No open marketplace for code, sandboxing, an audit trail.
4. **Neutrality.** A vendor will not ship a client that runs its competitor's models on your machine with your data out of its cloud.

Kontor is items 1 to 4 together. No single one of them is a moat. Together, executed well, they are a real niche.

## What users complain about, with the evidence

- **Cost.** One calculation puts an uncached 15-minute heartbeat at $536 a month. One installation burned 143 million tokens in two days. A proposed class action over Claude Max limits was filed in June 2026.
- **Security.** 341 of 2,857 skills on OpenClaw's marketplace were malicious (Koi Security). One CVE allowed one-click remote code execution in OpenClaw. An incident with OpenAI's agents posted 53 users' images online (The Next Web).
- **Reliability and setup.** Users report updates breaking scheduled delivery (anecdotal).
- **Lock-in.** Anthropic and Google both cut subscription access for third-party tools during 2026.
- **Visibility.** This is the demand behind the office tools. I found no survey data on it.

## Why the 1.0 engine matters here

These parts of the current code are ahead of most of the field and line up with the complaints:

| Complaint | What 1.0 already has |
| --- | --- |
| Cost | Collectors that fetch and compare in code, so a check with nothing new uses no model turn (`apps/daemon/src/scheduler.ts`, `briefing/`). |
| Security | A gateway that checks role, grant and arguments before every call (`gateway/gateway.ts`, `gateway/tools.ts`). The rule that no run combines personal data, untrusted content and a way out. Staff-written readers in a WebAssembly sandbox. |
| Lock-in | One runtime interface with Codex and Claude behind it (`runtime/types.ts`), and its own MCP client with sign-in and a sealed credential vault (`services/mcp-connectors.ts`). |
| Visibility | Every action recorded with who did it; receipts with undo for staff changes. |

This is the reason not to start from zero. See [03-technical-plan.md](03-technical-plan.md).

## A risk that shapes the design: subscription sign-in

1.0 runs on the user's Claude and ChatGPT plans. For a product you distribute, the rules differ by vendor:

| Vendor | Rule in December 2026 | What Kontor does |
| --- | --- | --- |
| Anthropic | Third parties may not offer Claude sign-in in their own apps or route requests through plan credentials. A user signing in to the unmodified Claude Code with their own plan is allowed. Enforcement can come without notice, and the policy changed four times in 2026. Max, Ultra and Team plans now include monthly API credits usable with a key. | API key by default. Optionally drive the user's own installed Claude Code, clearly marked as depending on Anthropic's terms. Never show a Claude sign-in or touch a token. |
| OpenAI | "Sign in with ChatGPT" for open-source and locally hosted apps launched 29 September 2026. Paid or hosted apps must apply. | Supported in the desktop app. API key in the cloud until a partner application is approved. |
| Google | Prohibited; accounts were banned in February 2026. | API key only. |

1.0's Claude sign-in inside the app, which runs Claude Code's own login and shows its page, is the part closest to what Anthropic prohibits. It is fine for your own PC and should not ship to others.

## What a buyer would pay for

From the acquisitions of the last two years:

- **Strategic buyers paid for growth, developer distribution and the team**, often with little revenue: LibreChat and Langfuse to ClickHouse, Continue to Cursor, Kilo Code to Anaconda, Bun to Anthropic. Every one with a known licence was MIT or Apache. All prices undisclosed.
- **Base44** is the solo-founder outlier: about $80M from Wix at six months old, with about 250,000 users.
- **In OpenClaw's case the value went to the person**, not a company: the creator was hired and the code went to a foundation.
- **Marketplace buyers** (Acquire.com and similar) pay a median of 3.9 times annual profit, and discount anything that depends on the founder.

So value comes from, in order: an active community, revenue that renews, clean ownership of the code, and a business that runs without you. Section "Exit" in the business strategy says how to build each from the first day.

## What would change this assessment

- **For the better:** a vendor cuts third-party access again (pushes users toward neutral tools); a serious agent security incident at a vendor; open-weight models good enough to run a household team locally for free.
- **For the worse:** a vendor ships a local, multi-model client (unlikely); OpenClaw or Paperclip ships a polished desktop with budgets and an audit trail (likely within a year, so speed matters); Anthropic or OpenAI ban third-party use of API keys in consumer apps (very unlikely).

## Sources

- Squad: https://www.bradygaster.com/writing/squad-2-0/ · https://github.com/github/squad
- The Heroes: https://theheroes.ai/ · https://theheroes.ai/pricing
- Grok Bot: https://grok.com/news/introducing-grok-bot · https://docs.grok.com/grok-bot/faq
- OpenAI dots: https://openai.com/index/introducing-dots/ · https://techcrunch.com/2026/12/02/openai-rolls-out-dots-agent-to-chatgpt-plus/
- Anthropic's rules: https://code.claude.com/docs/en/legal-and-compliance · https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan
- OpenAI's rules: https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites · https://developers.openai.com/siwc/token-sharing-open-source
- OpenClaw security: https://unit42.paloaltonetworks.com/openclaw-ai-supply-chain-risk/
- Paperclip flaws: https://thehackernews.com/2026/08/paperclip-ai-flaws-let-attackers-run.html
- Pixel Agents: https://www.inc.com/fast-company-2/this-pixel-art-game-solves-1-of-ai-codings-most-annoying-problems/91311290 · https://ucstrategies.com/news/this-viral-ai-tool-does-nothing-but-developers-cant-stop-watching-it/
- Vibe Kanban shutdown: https://www.vibekanban.com/blog/shutdown
- Base44: https://techcrunch.com/2025/06/18/6-month-old-solo-owned-vibe-coder-base44-sells-to-wix-for-80m-cash
- OpenClaw and OpenAI: https://www.theregister.com/2026/02/16/open_ai_grabs_openclaw
- Langfuse: https://clickhouse.com/blog/clickhouse-acquires-langfuse-open-source-llm-observability
- Retention benchmarks: https://chartmogul.com/reports/saas-retention-the-ai-churn-wave
- Name collision: https://www.producthunt.com/products/mandate-md/makers
