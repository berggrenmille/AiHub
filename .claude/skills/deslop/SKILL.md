---
name: deslop
description: Review and rewrite interface designs, mockups, in-product copy, landing pages and slide decks so they don't look or read as AI-generated ("AI slop"). Use this whenever you create or revise any UI screen, design mock, product text, marketing page or presentation, and whenever someone says the work looks generic, templated, sloppy, "AI-made", or doesn't catch the eye, even if they never say the word slop. Also use it to audit existing work and report what gives it away.
---

# Deslop

## What slop is

Work reads as machine-made when it is assembled from defaults: the first font, the first palette, the first layout, the first phrase. One default is harmless. Ten on one page are recognised in a second, and after that the reader stops trusting the rest.

There are two families:

- **Defaults.** Choices that would fit any product: Inter, a card around everything, an indigo button, "Get started".
- **Selling inside the product.** Copy that explains or praises the interface where a label belongs. A section headed "Done without you" with "Every action leaves a receipt" under it is the typical case: the heading is a slogan and the subtitle is a pitch, and neither tells the user anything they can act on.

Scrubbing tells one at a time does not fix this. It produces the next default down the list (Inter becomes Space Grotesk, purple becomes cream and terracotta), and those replacements are now tells of their own. The fix is to make each choice for a reason that comes from the subject, and then to check.

## How to work

1. **Say what the screen or slide is for**, and list the facts it has to carry. If you can't, styling won't help; go back to the content.
2. **Take the look from the subject's world.** A ledger product can look like a ledger. Name the direction in one sentence, with its reason. Pick one memorable device and give it a job (for example: a yellow marker that appears only on what needs a decision).
3. **Write the copy as labels and facts** before you style anything. See Wording.
4. **Build it.**
5. **Run the four tests below**, then scan `references/tells.md` for anything you missed.
6. **Render it and look at it.** Most problems are visible in the picture and invisible in the source. Fix what you see.
7. **Report** the direction you chose and why, and what you changed. When auditing someone else's work, list findings as: what, where, why it reads as default, what to do.

When the direction is a matter of taste and someone is there to ask, show two or three rough directions before finishing one. A committed guess is still a guess.

## The four tests

Each can be checked by looking, without judgement calls.

**Swap test.** Would this heading, sentence, palette or layout sit unchanged in a different product? If yes, it is a default. Replace it with something that is only true here.

**Information test.** Every border, label, divider, number, colour and icon carries information. Point at each and say what it tells the user. Delete what tells them nothing. A count badge on a list of static things fails; a count of things waiting for a decision passes.

**Subtitle test.** A heading is the noun the user would search for ("Ledger"). A line under it survives only if it adds a fact found nowhere else on screen: a count, a scope, a state, a consequence ("14 since 21:00"). A line that explains what the section is for means the label or the layout has failed; fix that and remove the line.

**First-look test.** Squint at the render. One thing should stand out, and it should be the thing that matters most. If everything has equal weight, or the loudest element is decoration, the hierarchy is wrong.

## Wording

Write what a careful colleague would write on a form.

- **Headings name the thing.** Sentence case, no colon, no full stop. "Asks", "Budget", "Handoffs".
- **Buttons say what happens.** "Send", "Order", "Move review to 11:00". "Continue" and "Submit" say nothing.
- **Give the fact, with its number.** "14 since 21:00" in place of "Your team finished 14 jobs overnight, all inside their mandates."
- **One term per thing.** If it is a mandate, it is never also a task, a job and a responsibility.
- **Cut praise and reassurance.** "Held by the app, not by her instructions" is a pitch. In the product, the rule simply says "Blocked".
- **No stock rhetoric.** The patterns below are the most recognised; `references/tells.md` has the full list.

| Pattern | Example | Write |
| --- | --- | --- |
| "It's not X, it's Y" and "X, not Y" | "A mandate, not just a prompt" | State Y: "Each agent holds a mandate" |
| Three-part lists for rhythm | "fast, simple, secure" | The one that matters, with evidence |
| Aphorism as heading or closer | "Safe to leave running" | The claim it stands for |
| Slogan with a catchphrase under it | "Done without you / Every action leaves a receipt" | "Ledger" and a count |
| Dash pivots and fragment stacks | "Agents are here. Trust is not." | One plain sentence |
| Headline that announces an insight | "Three things need you" as a page title | "Today", with "Asks 3" below |
| Filler verbs | unlock, empower, transform, streamline | send, track, add, cap |
| Vague authority and fake specifics | "trusted by teams", "10,000+ users" | A named source, or nothing |

Chatty assistant voice inside a product ("Morning. Quiet night.") is the same problem in a different costume. Keep what it knows and drop the greeting.

## Interface

- **Choose a typeface for a reason** and say the reason. Inter, Roboto and system fonts are the first-order default; Space Grotesk, Geist, Instrument Serif, Fraunces and Syne are what models reach for when told to avoid those. One or two families is enough. Get contrast from size and weight.
- **One accent colour, with a job.** Used at full strength in few places, it reads as intent. Tinted pills in five hues read as a template. Gradients, glows and glass add nothing a user can read.
- **Cards only for things that act independently.** Rows, rules, alignment and white space separate everything else. A card inside a card is always a mistake.
- **Tables for tabular facts.** A grid of stat tiles with big numbers and small grey labels is the reflex; a table with a total is usually what the data wanted.
- **No eyebrow labels.** Tiny tracked capitals above a heading are among the most recognised marks. If a section needs a label, that label is its heading.
- **Open on content.** An internal tool has a page title at a normal size. A giant heading with tight tracking is a landing-page hero in the wrong place.
- **Icons carry meaning or go.** An icon in a tinted circle above each feature, emoji as bullets and a sparkle for "AI" are decoration. Label anything ambiguous.
- **No chat sidebar by reflex.** A panel with a greeting and three suggested prompts says "AI app" before it says what the product does. Put the assistant where its output lands.
- **Small, consistent radii and no decorative shadow.** One large radius on everything, with a hairline border and a soft shadow under each box, is the stock component look.
- **Status as text or a simple mark.** A badge on every row and a pulsing "Live" dot are noise once there are many of them.
- **Character is welcome when it works.** People like a product with a face, and a page stripped of every tell can end up bland. Give a figure or mascot a job: its eyes, pose or colour shows real state, and it moves only when that state changes. One that only decorates is the tell.
- **Distinctive is no licence to be harsh.** Running from soft defaults to pure black, pure white and a saturated block gives a page that is tiring to read. Charcoal ink, a pale accent, lighter weights and modest corner radii keep the same structure and are easier on the eyes. Someone has to look at this all day.

## Decks

- **The title is a claim the slide proves**, in a sentence: "Output prices span $0.50 to $40, so each agent gets the model its job needs". A slogan ("Safe to leave running") gives the audience nothing to check, and a bare topic ("Pricing") gives them nothing at all.
- **One proof per slide.** A table, a chart or a real screenshot. Three icon cards in a row are layout without content.
- **Evidence beats stat tiles.** Put the number in a sentence beside its source.
- **Vary the slides by what they carry**, so the deck does not repeat title-plus-three-bullets.
- **No accent bars, underlined titles, eyebrow capitals or "Thank you" slide.** Close with what the audience should do and where.
- **Real screenshots, real data, named sources** in the notes.

## Second-order tells

These became common because people told models to avoid the first set. Swapping one for the other changes nothing.

| Avoided | Now overused in its place |
| --- | --- |
| Inter | Space Grotesk, Geist, Instrument Serif, Fraunces, Bricolage Grotesque |
| Purple gradient | Warm cream with terracotta; near-black with an acid accent |
| Three feature cards | Bento grid |
| Plain sans page | "Editorial" kit: italic-serif accent word, mono labels, 01/02/03 markers, middle dots, arrows |
| Em dashes | Colons and semicolons doing the same pivot; short uniform sentences |
| "Not X but Y" | "Y rather than X" |
| delve, tapestry, robust | quietly, matters, dependable, honest, real |

If the design uses something from the right-hand column, it needs a reason you can state. "Charcoal on white, yellow only where a decision is waiting, and one soft colour per agent so they can be told apart" is a reason. "It looked more designed" is the default talking.

## References

- `references/tells.md`: the full catalogue of wording, interface and deck tells, what practitioners do instead, and the sources. Read it for an audit or when a piece still feels generic after the four tests.
- `references/worked-example.md`: this project's mock and pitch deck before and after, element by element, with the choices that were kept on purpose.
