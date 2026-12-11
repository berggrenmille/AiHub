# Vision: Kontor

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

Every action goes in the **ledger**: who did it, under which mandate, at what level, what it cost, and an undo where one exists. The ledger is the audit trail, the cost report and the memory of what happened. It replaces the activity log and the toasts, and its latest lines run along the bottom of the office.

### 4. Earned autonomy

The ledger gives each mandate a track record. When you send 38 of an agent's last 40 drafts unchanged, the chief of staff suggests letting the agent send those itself. When you undo things, she suggests narrowing. Trust grows from evidence, one decision at a time, and never without you.

### 5. Any model, on your machine

Each agent runs on the model that fits its job. Output prices today span from $0.50 to $40 per million tokens, an 80-fold spread, so choosing the model per job is the cost control. Sorting mail on a small model costs about half a cent a run; a coding task on a strong one costs about a dollar. The app runs on your computer and keeps its data there. A cloud service is available for what a computer can't do alone (Section "Free and paid").

## What it looks like

Decided on 2026-12-11: the home screen is the living office from 1.0, redrawn. A ledger-style interface with abstract agent figures was mocked first and scrapped. It was calm, and it had lost what made the product its own.

| Day | Night |
| --- | --- |
| ![The office by day](mock/office-day.png) | ![The office by night](mock/office-night.png) |

`mock/kontor-office.html` is the mock itself. Open it in a browser, and add `?t=night` to the address for the night version. All data in it is made up.

What carries over from the 1.0 office, because it is what gave it its soul:

| | In 1.0 and in the redraw |
| --- | --- |
| The people | Every agent is a person with a generated look: skin, hair, clothes, glasses or a beanie. They type, read, hold up a clipboard and raise a hand. Temporary help wears a lanyard. |
| The place | The chief of staff's glass office, a pod for each supervisor in that person's colour, the lounge by the entrance, the meeting room with its long table. |
| The light | The windows show the sky at the hour it is. By night the lamps come on and the screens glow. |
| The work, shown on the floor | A screen shows what its owner is doing. A lock, a magnifier, a thought bubble, a tick or a raised hand says where they stand, and a bubble over a desk says what they need from you. |

What is new in the drawing:

- People are larger, and their faces read from across the room.
- Desks, chairs, screens and name plates are rounder and cleaner. A name plate carries the person's name and, under it, what they are doing now.
- Day is a look of its own, light and warm. 1.0 was mostly seen dark.
- The top bar shows money spent today against the cap. Energy and the briefing streak are gone.
- One orange means "this waits for you": the bubble over a desk, the lock, the count in the top bar.

The other screens are drawn in the same style:

| Screen | Mock | What it shows |
| --- | --- | --- |
| Today | `mock/kontor-today.html` | The two people who wait for you stand at the top, each with a question and the buttons that answer it. Below is what was done since 18:00 yesterday, with its cost and an undo where one exists. |
| A person | `mock/kontor-person.html` | Click someone on the floor and a panel opens beside the office, with tabs for the conversation, the mandate and the ledger. What they do while you talk is written into the conversation. |
| A mandate | `mock/kontor-mandate.html` | The job, the four levels, the caps, the May and Never rules, when it runs, when its holder may ask you, what they have learned, the last eight orders, and Vera's suggestion to raise a cap. |
| Phone | `mock/kontor-phone.html` | The same office in one column. Whoever needs you comes first. |

![Today](mock/today.png)

![A person, opened from the floor](mock/person.png)

![A mandate](mock/mandate.png)

All the mocks are stills. Walking, typing, blinking and every click are not in them.

### Three ideas that were not chosen

Three ideas that change the office itself were mocked on 2026-12-11 and put beside the floor plan. The floor plan was chosen the same day, so the office stays as drawn above. The three are kept in `mock/concepts/` for reference.

| Idea | What changes | For | Against |
| --- | --- | --- | --- |
| The house, `house.html` | Three gabled houses on a quay, cut open. Each house is a space, each room a mandate, and Vera sits in the reception. | It fits the name: a Hanseatic kontor was a merchants' trading house, like the gabled ones on the quay in Bergen. Spaces become something you can see. Growth has somewhere to go: a free room, a new floor, a new house. | A room is smaller than a pod in the same window. A fourth space needs a longer quay and scrolling. |
| Your desk, `desk.html` | You sit at your own desk. Vera and whoever needs you walk up to it, and their questions lie on the desk as papers with buttons. | The most personal of the three. What waits for you is nearest. | People at the back are small, so it says less about who is doing what. A dozen agents fill the room. |
| The model, `iso.html` | The same floor as an isometric model. | Depth, and room for furniture and for people walking. | The smallest faces of the three, labels that cover desks, and a look many games already have. |

![The house](mock/concepts/house.png)

![Your desk](mock/concepts/desk.png)

![The model](mock/concepts/iso.png)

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
| The 2D office: people, pods, lounge, meeting room, daylight | **Kept and redrawn.** It is the home screen. |
| Experience, energy, streaks | **Dropped.** |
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

"AiHub" reads as one more hub. The name is **Kontor**, chosen on 2026-12-11: Swedish for office, a nod to where the product started, and the name of the Hanseatic League's trading posts, small outposts that did business on behalf of merchants who were somewhere else.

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
