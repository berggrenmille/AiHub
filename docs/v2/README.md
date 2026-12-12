# Kontor v2

**Current status, 12 December 2026** · [Implementation and rehearsal](08-implementation.md) covers the working local build. The plans below predate the product review. This release offers Watch, Prepare and Act. Payment automation is disabled. Hosted execution remains a proposal.

## Original proposal

- **Is there value?** Not in 1.0 as it stands, and not in the idea of a chief of staff over agents in an office: OpenAI, xAI and Anthropic now bundle that into $20–30 plans, and open source has three projects with over 100,000 stars each. There is value in a narrow position those products leave open: an agent team on your own machine, on any model, where the cost and the authority of every action are visible and enforced. 1.0's engine already does the hard part of that.
- **What to build.** Keep the engine, rebuild the surface. Mandates with four levels of authority instead of approval cards; a ledger with a receipt and an undo for every action; money budgets instead of energy; the living office kept as the home screen and redrawn; an installer for Windows and macOS; any model through API keys or local models.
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
| [06-build.md](06-build.md) | How phases 0 and 1 are split into parallel work streams, and the shared contract |
| [07-product-review.md](07-product-review.md) | Baseline findings and the competition story |
| [08-implementation.md](08-implementation.md) | Current behavior, rehearsal, pilot and release checks |
| [kontor-pitch.pptx](kontor-pitch.pptx) | A 14-slide sales pitch with speaker notes, using the screens below |

## Design mock

The home screen is the living office from 1.0, redrawn with new graphics. An earlier ledger-style mock was scrapped on 2026-12-11.

| Day | Night |
| --- | --- |
| ![The office by day](mock/office-day.png) | ![The office by night](mock/office-night.png) |

| Screen | Picture | Mock |
| --- | --- | --- |
| The office | [day](mock/office-day.png), [night](mock/office-night.png) | [kontor-office.html](mock/kontor-office.html), with `?t=night` on the address for night |
| Today | [today.png](mock/today.png) | [kontor-today.html](mock/kontor-today.html) |
| A person, opened from the floor | [person.png](mock/person.png) | [kontor-person.html](mock/kontor-person.html) |
| A mandate | [mandate.png](mock/mandate.png) | [kontor-mandate.html](mock/kontor-mandate.html) |
| Phone | [phone.png](mock/phone.png) | [kontor-phone.html](mock/kontor-phone.html) |

The mocks open in a browser and share their drawing code in [mock/art.js](mock/art.js). All data in them is made up, and nothing in them moves or answers a click.

Three other ideas for the office itself were mocked and not chosen: on 2026-12-11 the floor plan was kept. They stay in [mock/concepts/](mock/concepts/) for reference: houses cut open on a quay ([picture](mock/concepts/house.png)), the view from your own desk ([picture](mock/concepts/desk.png)) and an isometric model ([picture](mock/concepts/iso.png)). [01-vision.md](01-vision.md) lists what spoke for and against each.

## What is and isn't verified

- Competitor facts, prices and vendor rules were read from the web on 2026-12-07; each document lists its sources. Figures that are estimates, founder-reported or anecdotal say so where they appear.
- Unit costs and scenarios are estimates built from published prices. The odds in the value assessment are judgment.
- "Kontor" passed a first web search only. No trademark or domain check has been done.
- Nothing in the technical plan has been built or spiked yet.
