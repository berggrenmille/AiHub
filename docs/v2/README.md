# AiHub 2.0: plan and vision

Written 2026-12-07. The working title for 2.0 is **Kontor**.

## The short version

- **Is there value?** Not in 1.0 as it stands, and not in the idea of a chief of staff over agents in an office: OpenAI, xAI and Anthropic now bundle that into $20–30 plans, and open source has three projects with over 100,000 stars each. There is value in a narrow position those products leave open: an agent team on your own machine, on any model, where the cost and the authority of every action are visible and enforced. 1.0's engine already does the hard part of that.
- **What to build.** Keep the engine, rebuild the surface. Mandates with four levels of authority instead of approval cards; a ledger with a receipt and an undo for every action; money budgets instead of energy; a calm interface instead of the office; an installer for Windows and macOS; any model through API keys or local models.
- **How it earns.** The desktop app is free and open source (Apache-2.0). A paid cloud adds the phone, a second computer, and running while your computer is off: $8, $24 and $59 a month.
- **What to expect.** Six to eight months of full-time work to a paid cloud. The likeliest outcome is a small project; a working small business worth roughly $90,000–800,000 is perhaps a one-in-four chance; a large exit is unlikely and can't be planned. Three gates say when to stop.

## Documents

| | Read it for |
| --- | --- |
| [01-vision.md](01-vision.md) | What the product is, who it is for, what changes from 1.0, the name |
| [02-market-and-value.md](02-market-and-value.md) | The competitors, where the gap is, and the honest assessment of value |
| [03-technical-plan.md](03-technical-plan.md) | What to keep and rebuild, the architecture, the build sequence, the risks |
| [04-business-strategy.md](04-business-strategy.md) | Open source and the paid cloud, the cost model, running it alone, gates, exit |
| [05-prerequisites.md](05-prerequisites.md) | Skills, accounts and decisions needed before development starts |
| [kontor-pitch.pptx](kontor-pitch.pptx) | A 12-slide sales pitch with speaker notes |

## Design mock

Live canvas (private to its owner until shared): https://claude.ai/artifact/HvkQ98mECKGXhDRrrM5JbE

| Today | A mandate |
| --- | --- |
| ![Today](mock/today.png) | ![A mandate](mock/mandate.png) |

| Team | Phone |
| --- | --- |
| ![Team](mock/team.png) | ![Phone](mock/phone.png) |

| Talking to an agent |
| --- |
| ![Talking to an agent](mock/talk.png) |

All data in the mock is made up. The mock and the deck are on their second pass: the first read as generic, and both were redone against `.claude/skills/deslop`, a checklist of what makes an interface or a deck read as machine-made. Its worked example lists every change.

## What is and isn't verified

- Competitor facts, prices and vendor rules were read from the web on 2026-12-07; each document lists its sources. Figures that are estimates, founder-reported or anecdotal say so where they appear.
- Unit costs and scenarios are estimates built from published prices. The odds in the value assessment are judgment.
- "Kontor" passed a first web search only. No trademark or domain check has been done.
- Nothing in the technical plan has been built or spiked yet.
