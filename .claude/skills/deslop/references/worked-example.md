# Worked example: the Kontor mock and pitch deck

On 2026-12-07 the first design mock and deck for Kontor were judged "generic and sloppy". This is what was wrong and what replaced it.

The second version described here was itself scrapped on 2026-12-11, for a reason this skill's checks did not catch; see "Third version". The screens in `docs/v2/mock/` and the deck `docs/v2/kontor-pitch.pptx` now show the third version. The tables for the first two stay, because the reasons in them still apply.

## The direction of the second version

**Ledger.** Kontor's subject is authority and receipts, so the interface borrows from a ledger sheet: rows and rules, tabular figures, totals. One typeface, Familjen Grotesk, a Swedish grotesk for a product with a Swedish name. Charcoal (#23262B) on white, with a light grey rail. One pale yellow marker (#FFF1A8), and its job is to mark what needs the user's decision; nothing else on a page is coloured.

The second pass used pure black, pure white and a saturated yellow block. The operator found it "old and harsh on the eyes" and chose the softer version from three rendered options. See "Mistakes made on the way".

## Mock: first to second version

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

## Deck: first to second version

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

## Third version

The second version passed every check in this skill. The operator scrapped it: the living office of version 1.0 was what made the product its own, and a ledger with shapes for agents had dropped it. Abstract sketches of an office were scrapped next, with the instruction to take the 1.0 design and give it new graphics that keep its soul. The third version is that office, redrawn.

| Second version | Why it fell | Third version |
| --- | --- | --- |
| Today, a ledger page, as the home screen | Correct, and it could have been any product | The office floor as the home screen. Today is one click away |
| A shape with eyes for each agent | Character added on top of a table | The people from 1.0, each with a generated look, drawn larger so a face reads from across the room |
| White page, rows and hairlines everywhere | The ledger was the whole look | Rows and hairlines where the content is a list: Today, the ledger, a mandate's rules. The floor is a drawing |
| A pale yellow marker | Too quiet against a coloured room | One orange (#FF8A5B) with the same single job: this waits for you |
| A Team table with a 24-hour strip per agent | It replaced the office | Removed. Each desk says what its owner is doing now |
| A Now line of figures at the top of Today | A small copy of the office | Removed. The people who wait for you stand in their rows on Today |
| Four squares as the logo | Belonged to the ledger look | A small orange house |
| Deck: the Today screen on the title slide, screens in portrait beside the text | Showed the scrapped look | The office on the title slide, each screen at full width, and one slide with the office at night beside the phone |

What the third version keeps from the second: one typeface, charcoal in place of black, no card grids, no slogans under headings, headings that are a name and a count, the authority scale as four blocks, money in place of energy, and a count only where something waits.

## Kept on purpose

These are close to known tells. Each has a reason; revisit them if the reason stops holding.

- **Charcoal in place of black.** One source lists a tinted near-black as a tell. It stays because pure black on pure white was tiring to read, which matters more than the tell.
- **One accent.** Orange has one job: a decision is waiting. It is on the bubble over a desk, on the lock, on the count in the top bar and on the row in Today. Buttons are charcoal.
- **Cartoon people.** A friendly figure per agent is what every agent product reaches for. These stay because they are the product's own from 1.0, because each look is generated from the agent and stays the same on every screen, and because pose and screen show state.
- **Pastel pods.** Tinted panels are a tell when the tint means nothing. Here the tint is the person's colour, so a pod can be found again by its colour.
- **Speech bubbles on the floor.** A bubble appears only over someone who needs the user, and says what they need.
- **A count on the Today nav item.** Nav badges are a tell when every item has one. This one is the number of decisions waiting.
- **The spend bar.** Quota bars are a tell when the numbers are invented. This one shows spend against a cap the user set.
- **The chief of staff has a name.** The persona is part of the product. In the interface she states facts: who needs the user, and for what.

## Mistakes made on the way

- The first pass of the redesign used a 64 px page title with tight tracking. The catalogue lists that as a hero in the wrong place; it went to 40 px.
- The first pass of the deck used one-word topic titles ("Pricing"). The research says a topic title is as empty as a slogan; they became claims.
- The first render of the deck had broken tables. Reading the source would not have shown it. Render and look.
- The second pass ran from soft defaults to the opposite extreme: pure black, pure white, a saturated yellow block, square corners, heavy rules, bold everywhere. It was distinctive and it was harsh. The fix kept the structure and turned down four things: ink to charcoal, the rail to light grey, the marker to pale yellow with rounded ends, weights from 700 to 600 with 8 px corners. Three options were rendered side by side and the operator picked one in a single reply, which was faster than another committed guess.
- The softened version was calm and correct, and the operator called it "a bit bland": it did "not really feel interactive or fun". Removing every tell had also removed the character. The figures, the Now line and the notes an agent has learned about the user went in afterwards. Plain is the floor a design starts from.
- The ledger version removed every tell and was still the wrong design. These checks find what makes work look machine-made. They do not say whether the product has kept what is its own, and only the operator could say that. Ask what must survive before redesigning.
- Told that the office should come back, the next pass drew new abstract offices. The operator wanted the existing one redrawn. "New graphics" was read as "new design".
- In the third deck one variable set the text size of table cells. Raising it for one slide overflowed three later slides, and the validator passed. The render showed it.
- A mandate carried a working-hours schedule. Agents do not keep office hours; the hours belonged to the user, as the times an agent may ask. Sample content has to make sense for the product, or it reads as filler.
