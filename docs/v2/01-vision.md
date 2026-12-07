# Vision: Kontor (working title)

Version 2.0 of AiHub. Written 2026-12-07. Read [02-market-and-value.md](02-market-and-value.md) next: it says plainly where this has value and where it doesn't.

## The product in one sentence

An open-source desktop app where a small team of AI agents looks after parts of your work and life, on any model you choose, inside limits you set once, with a receipt for everything they do.

## Who it is for

People who run things alone and want standing help instead of another chat window:

- **A household.** Groceries, the family calendar, renewals, the reading list.
- **A one-person business.** The inbox, invoices and bookkeeping prep, customer questions, research.
- **Someone with side projects.** An engineer and a reviewer working in a repository overnight.

The same app covers all three, kept apart as **spaces** with their own data and limits. Small teams come later, as a shared space.

## What changed in the market, and what that means

When 1.0 was designed, "a chief of staff who runs specialists and briefs you in the morning" was a fresh idea. It no longer is:

- xAI's Grok Bot sells always-on bots with a chief-of-staff bot over specialists, in a $30 plan.
- OpenAI's dots are always-on agents on a cloud computer, in ChatGPT Plus at $20.
- Anthropic's Claude Duet brings morning briefs and approval gates.
- In open source, OpenClaw (396k stars), Hermes Agent (269k) and Paperclip (120k) own "always-on agent" and "agent company", and a dozen desktop apps copy Claude Cowork.

So 2.0 can't win on "agents that work while you're away" or on the office picture. Every one of those products shares three weaknesses, and 1.0's engine happens to answer all three:

| What people complain about | What the others do | What Kontor does |
| --- | --- | --- |
| **Cost you can't predict.** An uncached 15-minute heartbeat was costed at $536 a month; vendors don't publish their allowances. | Meter in credits, or hide the meter. | Every action shows its cost in money. Each mandate has a hard cap. A check that finds nothing new runs as code and costs nothing. |
| **No way to know what an agent may do.** 341 of 2,857 skills on OpenClaw's marketplace were malicious. | Rules in prompts, or allow/ask/block lists in a vendor cloud. | Authority is enforced by the app, not by the agent's instructions. No run combines private data, untrusted content and a way out. |
| **Lock-in.** Anthropic and Google both revoked subscription access to third-party tools during 2026. | One vendor's models in that vendor's cloud. | Any model per agent: Claude, OpenAI, Gemini, open-weight, local. Your data and memory are files on your computer. |

That is the position: **the agent team that is safe to leave running**, for people who are not engineers.

## The five ideas

### 1. Mandates

A mandate is a standing job you hand over. It replaces 1.0's responsibility, routine, grants and turn budget with one thing a person can read on one screen:

- **What it is for.** "Keep the studio inbox answered and filed."
- **Who holds it.** One agent, with a name, a role and a model.
- **How far it may go.** One of four levels, plus rules (below).
- **What it can reach.** Named connections, each with its own scope.
- **When it runs.** Around the clock: on a trigger, at an interval, or on request.
- **When it may ask you.** Your hours. Outside them an ask waits, unless you marked the matter urgent.
- **What it may cost.** A cap per day, in money.

### 2. Four levels of authority

| Level | The agent may | Example |
| --- | --- | --- |
| **Watch** | Read and tell you | "Planning moved to 10:00." |
| **Prepare** | Draft, sort and file. Nothing leaves your accounts. | A reply waiting in drafts. |
| **Act** | Send and change things that reach other people | Replying to an existing customer. |
| **Spend** | Pay, up to a cap | A grocery order under 500 kr. |

Rules widen or narrow a level: "may send replies to existing customers", "never deletes". Inside the mandate the agent acts and leaves a receipt. Outside it, the agent asks. This is the answer to 1.0's main complaint, being blocked by approval cards: approvals stay, but only for what you haven't already allowed.

### 3. A receipt for everything

Every action goes in the **ledger**: who did it, under which mandate, at what level, what it cost, and an undo where one exists. The ledger is the audit trail, the cost report and the memory of what happened. It replaces the activity log, the ticker and the toasts.

### 4. Earned autonomy

The ledger gives each mandate a track record. When you send 38 of an agent's last 40 drafts unchanged, the chief of staff suggests letting the agent send those itself. When you undo things, she suggests narrowing. Trust grows from evidence, one decision at a time, and never without you.

### 5. Any model, on your machine

Each agent runs on the model that fits its job. Output prices today span from $0.50 to $40 per million tokens, an 80-fold spread, so choosing the model per job is the cost control. Sorting mail on a small model costs about half a cent a run; a coding task on a strong one costs about a dollar. The app runs on your computer and keeps its data there. A cloud service is available for what a computer can't do alone (Section "Free and paid").

## What it looks like

The design mock is at https://claude.ai/artifact/HvkQ98mECKGXhDRrrM5JbE (private to you until you share it). Four screens:

- **Today.** Asks, marked in yellow, then the ledger of what was done without you: agent, level, cost, undo.
- **Team.** A table of agents grouped by space: state, mandate, activity over 24 hours, model and cost. Open handoffs below it.
- **A mandate.** Purpose, authority, reach, schedule, budget, instructions and track record on one page.
- **Phone.** The same asks, answerable from anywhere.
- **Talking to an agent.** A panel beside the page you were on. The transcript carries the agent's rule changes, actions and notes as lines you can undo or edit.

The direction is a ledger, because the product is about authority and receipts. Design rules for 2.0:

- **Charcoal on white, one typeface.** Pale yellow means one thing: it needs your decision. It appears on an ask and on the agent asking.
- **Rows and tables where 1.0 had cards and panels.** Figures line up and have totals.
- **Headings are plain names** with a count or a time. No explanatory line under them.
- **Real numbers only.** Money and plan usage replace energy, experience and streaks.
- **Each agent has a figure**: a simple shape with eyes, in its own soft colour. The chief of staff is the one dark figure.
- **Authority is drawn as four squares**, filled up to the level.
- **Nothing moves unless it carries information.**
- **Works at any width**, from a phone to a wide desktop.

### Character and life

The office is gone, and a plain ledger on its own reads as bland. The figures carry the life the office had, and each behaviour is tied to something real:

| Behaviour | In the mock |
| --- | --- |
| A figure's eyes follow its work, close when it rests, and it turns yellow and looks up when it needs you | Yes |
| A "Now" line on Today shows who is working and on what | Yes |
| "What Ines has learned" on a mandate lists the notes an agent keeps about you, in sentences you can edit | Yes |
| Click a figure to talk to that agent in its own manner; the input line speaks to the chief of staff by default | Yes |
| What an agent does while you talk shows in the conversation as ledger lines: a new rule with an undo, a mail sent with its cost, a note it learned | Yes |
| A figure reacts when you answer its ask or widen its mandate | Planned |
| You choose each agent's name, figure, colour and manner | Planned |
| Drop a file or a mail on a figure to hand it over | Planned |

The mock and the deck were revised against the checklist in `.claude/skills/deslop`, which lists what makes an interface or a deck read as machine-made and how to avoid it.

## What happens to the office

The living office is retired as the home screen. Three reasons:

1. The evidence says view-only visualisation is read as a gimmick. One review called a pixel-office tool "motivational theater"; what holds value is the control surface (approve, redirect, budget).
2. Clones are plentiful, so it doesn't set the product apart.
3. It was the source of the layout problems: a floor that has to fit sixteen pods leaves little room for content.

The Team screen keeps what the office was good at, seeing at a glance who is busy and who needs you. The office can return later as an optional view if users ask for it. It is not in the 2.0 scope.

## Kept, changed, dropped

| From 1.0 | In 2.0 |
| --- | --- |
| Chief of staff with the operator's hands | **Kept.** She creates mandates and agents and reassigns work, within what you allow. |
| The gateway: rules in code, grants, the data boundary | **Kept.** It is the product's core asset. |
| Code collects, the model interprets | **Kept**, and now sold as the cost story. |
| Notes vault in markdown | **Kept.** |
| Project tasks in git worktrees | **Kept.** |
| Morning briefing | **Changed.** It becomes the Today screen; a brief is one mandate among others. |
| Responsibility, routine, grant, turn budget | **Changed.** Merged into the mandate. |
| Approval cards for most things | **Changed.** Only outside the mandate. |
| Sign-in to Claude and ChatGPT inside the app | **Changed.** API keys and local models first; subscriptions where the vendor allows it (see the technical plan). |
| 2D office, experience, energy, streaks, meeting room | **Dropped.** |
| Windows only, started from npm | **Dropped.** An installer for Windows and macOS with updates. |

## Free and paid

The desktop app is free and open source with no limits: every feature, any model, your own keys or local models.

The paid cloud covers what one computer can't do alone:

| Plan | What it adds |
| --- | --- |
| **Sync** | Answer from your phone, with notifications. Use a second computer. Encrypted backup. |
| **Always-on** | Your team runs in the cloud when your computer is off. Connectors set up for you. |
| **Business** | Shared spaces for a few people, audit export, more capacity. |

Prices and the full cost model are in [04-business-strategy.md](04-business-strategy.md).

## The name

"AiHub" reads as one more hub. The working title here is **Kontor**: Swedish for office, a nod to where the product started, and the name of the Hanseatic League's trading posts, small outposts that did business on behalf of merchants who were somewhere else.

| Candidate | For | Against |
| --- | --- | --- |
| **Kontor** | Distinctive in English, ties to the origin, short | Plain "office" to Nordic and German speakers |
| **Remit** | Means exactly "what falls within your authority" | British usage; reads as money transfer to some |
| **Nightdesk** | The staff who work overnight | Stresses night over trust |
| **Manyhands** | Friendly, "many hands make light work" | Close to an existing app called ManyAgents |
| ~~Mandate~~ | Fits the concept best | Already used by several agent-authorization products, so it stays as the in-product term only |

A first web search found no agent product called Kontor. That is not a trademark clearance: check the EU and US registers and the domains before committing.

## Not in 2.0

- An open marketplace for skills that run code. It is the largest security failure in this category.
- Driving a browser or a desktop by screenshots as a core feature. Connections go through MCP and APIs first.
- Enterprise features: single sign-on, compliance certifications.
- A cloud agent runtime that competes with the model vendors' own. The cloud host runs the same app you run at home.
- Voice.
