# Worked example: the Kontor mock and pitch deck

On 2026-12-07 the first design mock and deck for Kontor were judged "generic and sloppy". This is what was wrong and what replaced it. Screens are in `docs/v2/mock/`; the deck is `docs/v2/kontor-pitch.pptx`.

## The direction

**Ledger.** Kontor's subject is authority and receipts, so the interface borrows from a ledger sheet: rows and rules, tabular figures, totals. One typeface, Familjen Grotesk, a Swedish grotesk for a product with a Swedish name. Charcoal (#23262B) on white, with a light grey rail. One pale yellow marker (#FFF1A8), and its job is to mark what needs the user's decision; nothing else on a page is coloured.

The second pass used pure black, pure white and a saturated yellow block. The operator found it "old and harsh on the eyes" and chose the softer version from three rendered options. See "Mistakes made on the way".

## Mock: what changed

| First version | Why it read as default | Second version |
| --- | --- | --- |
| Inter with Space Grotesk headings and JetBrains Mono figures | The first-order default plus the two most common replacements | Familjen Grotesk only, with tabular figures |
| Grey page, white cards with a 12 px radius and a hairline border | Everything in cards | White page; rows, hairlines between rows, a heavier rule between sections |
| Green primary buttons, tinted pills in blue, green, amber and grey | Colour with no single job | Charcoal buttons; the pale yellow marker only on asks |
| "NEEDS YOU" and "DONE WITHOUT YOU" in tracked grey capitals | Eyebrow labels | "Asks 3" and "Ledger 14 since 21:00" as headings |
| "Outside what you have allowed, so they asked"; "Every action leaves a receipt"; "Who asked whom for what"; "Sign-ins stay on this computer" | A catchphrase under each heading; fails the subtitle test | Removed. A count or a time where there is one |
| Page title "Three things need you" with a paragraph: "Your team finished 14 jobs since yesterday evening, all inside their mandates. Nothing failed." | A headline announcing an insight, then prose restating the page | Page title "Today"; the facts are the count and the ledger |
| "A look that finds nothing new uses no model and costs nothing."; "Held by the app, not by her instructions" | Selling inside the product | Removed; the rule's state is "Blocked" |
| Pastel rounded squares with an initial for each agent | Decoration; told the user nothing the name did not | A figure per agent: a simple shape with eyes, in its own colour. Eyes follow its work, close when it rests, and the figure turns yellow when it needs the user |
| Pills for Watch, Prepare, Act, Spend in four tints | A badge on every row | Four squares, filled up to the level, plus the word |
| Chat sidebar with speech bubbles, a greeting and two suggested prompts | The reflex "AI app" panel | One input line at the foot of the page; what the chief of staff did appears as ledger entries |
| Three big numbers with small grey labels on the mandate page | Stat tiles | A five-row list with right-aligned figures |
| Four cards for the authority levels, one outlined in green | Cards for a scale | One scale of four blocks, filled up to the level |
| Agent cards in three columns with a drawn tree above them | Card grid | A table grouped by space, with a 24-hour activity strip, model and cost per agent, and subtotals |
| Rounded black square with a "K" as the logo | Stock app icon | The four-square level mark next to the wordmark |
| Count badges on Today, Team and Mandates | Counts on static lists | A count on Today only, because those items wait for the user |

## Deck: what changed

| First version | Why | Second version |
| --- | --- | --- |
| "Agents that act are here. Trust is not" | Fragment pair as a title | "Agents today hide their cost, their extensions and their model", with a table of evidence and sources |
| "Safe to leave running"; "From the grocery list to the back office"; "Free and open. A cloud when you want it" | Slogans | Claims the slide proves: "The desktop app is free and the cloud is $8 to $59 a month" |
| Closing slide: "Give your agents a mandate, not just a prompt" | "X, not Y" closer | The name and three links |
| Three cards with $536, 341 and $20–30 in 60 pt | Stat tiles | The same figures in sentences, each beside its source |
| Four pillars, each an icon in a green circle | Icon grid | A four-row table of terms, and the authority scale drawn as the product draws it |
| "80×" as a hero number | Stat tile | A table of what five kinds of run cost |
| Two-by-two positioning map | Consulting reflex; hid the facts | A table: runs on, models, how you operate it, licence |
| Four pricing cards, one dark | Card row | One table |
| Three use-case cards with icons | Icon grid | "Starter teams": eight mandates with level and limit |
| Numbered circles on a line | Stock timeline | A table: when, release, contains |
| Green accent, Arial titles at 36 pt, Calibri body | Template look | Charcoal on white, the pale marker on one fact per slide, light grey opening and closing slides, Arial throughout so it opens the same on any machine |

## Kept on purpose

These are close to known tells. Each has a reason; revisit them if the reason stops holding.

- **Charcoal in place of black.** One source lists a tinted near-black as a tell. It stays because pure black on pure white was tiring to read, which matters more than the tell.
- **One accent.** Yellow has one job: a decision is waiting. It appears on the ask and on the agent asking.
- **Coloured figures for the agents.** These sit close to the pastel avatars that were removed. They stay because they show state, because colour tells ten agents apart faster than names do, and because the operator asked for character after a monochrome page read as bland.
- **Rules between sections.** Hairlines are part of the "editorial" kit. Here they separate rows and sections in place of cards.
- **A count on the Today nav item.** Nav badges are a tell when every item has one. This one is the number of decisions waiting.
- **Budget and cap bars.** Quota bars are a tell when the numbers are invented. These show spend against a cap the user set.
- **The chief of staff has a name.** The persona is part of the product. Its voice in the interface is plain statements in the ledger.

## Mistakes made on the way

- The first pass of the redesign used a 64 px page title with tight tracking. The catalogue lists that as a hero in the wrong place; it went to 40 px.
- The first pass of the deck used one-word topic titles ("Pricing"). The research says a topic title is as empty as a slogan; they became claims.
- The first render of the deck had broken tables. Reading the source would not have shown it. Render and look.
- The second pass ran from soft defaults to the opposite extreme: pure black, pure white, a saturated yellow block, square corners, heavy rules, bold everywhere. It was distinctive and it was harsh. The fix kept the structure and turned down four things: ink to charcoal, the rail to light grey, the marker to pale yellow with rounded ends, weights from 700 to 600 with 8 px corners. Three options were rendered side by side and the operator picked one in a single reply, which was faster than another committed guess.
- The softened version was calm and correct, and the operator called it "a bit bland": it did "not really feel interactive or fun". Removing every tell had also removed the character. The figures, the Now line and the notes an agent has learned about the user went in afterwards. Plain is the floor a design starts from.
- A mandate carried a working-hours schedule. Agents do not keep office hours; the hours belonged to the user, as the times an agent may ask. Sample content has to make sense for the product, or it reads as filler.
