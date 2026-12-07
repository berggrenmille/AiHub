# Catalogue of tells

Researched 2026-12-07. Letters in brackets point to the source list at the end. One tell proves nothing; density is the signal [W, K]. Items marked (inference) are not stated by a source.

## Contents

1. Wording
2. Heading with a catchy subtitle
3. Interface: colour, type, layout, components, icons, copy
4. Decks
5. What practitioners do instead
6. Second-order tells
7. Sources and their limits

## 1. Wording

| # | Pattern | Example | Plain alternative |
| --- | --- | --- | --- |
| 1 | "It's not X, it's Y" [W, T, I] | "It's not bold. It's backwards." | State Y |
| 2 | "Not X. Not Y. Just Z." [W, T] | | State Z |
| 3 | "Y rather than X" as an opener, the 2026 variant [W] | | State Y |
| 4 | Triplets [W, T] | "fast, simple, secure" | The one that matters |
| 5 | Dash pivots and "WORD, then a fragment" labels [W, T, A2] | | One sentence |
| 6 | Fragment stacks [T] | "Openly. In a book." | One sentence |
| 7 | Aphorism as a closer [T, I] | | Cut it or state the fact |
| 8 | Question-and-answer drama [T] | "The result? Devastating." | The result |
| 9 | "Here's the thing", "Here's the kicker" [T] | | Cut |
| 10 | Announcing [T] | "Let's break this down", "It's worth noting" | Just say it |
| 11 | "serves as", "stands as", "boasts" [W, T] | | "is", "has" |
| 12 | Inflation [W] | pivotal, testament, landscape, underscores | The concrete noun |
| 13 | Trailing "-ing" significance [W, T] | "…, highlighting its importance" | Cut |
| 14 | Older vocabulary [W, T] | delve, tapestry, robust, vibrant, foster, showcase, leverage | Plain verb |
| 15 | 2026 vocabulary [W, G] | quietly, matters, dependable, practical, steady | Cut or be specific |
| 16 | Intensifying adverbs [T, G] | deeply, fundamentally, genuinely | Cut |
| 17 | Filler verbs [L, I] | empower, unlock, transform | send, track, add |
| 18 | Weightless headline [9, I] | "Build faster. Ship smarter." | Who it is for and what it does |
| 19 | Subhead that restates the headline in softer words [M] | | A new fact, or nothing |
| 20 | Coined labels [T, I] | "the supervision paradox", "X is theater" | Describe the thing |
| 21 | Vague authority [W, T, L] | "experts argue", "trusted by leading brands" | Name them |
| 22 | Stock transitions [W, T, G] | "Despite these challenges", "In conclusion", "Looking ahead" | Cut |
| 23 | Summaries restated at every level [T] | | Say it once |
| 24 | Synonym cycling [T, SH] | dashboard, portal, hub for one thing | One term per thing |
| 25 | Formatting habits [W, T, 2S] | Title Case, bold-first bullets, emoji headings, "Topic: Subtitle" | Sentence case, plain headings |
| 26 | Counting and "Why X matters" headers [T] | "Five things…" | A heading that names the content |
| 27 | Hedges [W, G] | "based on available information" | State what is known and what is not |
| 28 | Fake specifics [L] | "10,000+ users", "Sarah J., CEO", "Acme" | Real ones, or a marked placeholder |

## 2. Heading with a catchy subtitle

The pattern: every section gets a heading and an explanatory or promotional line under it ("Done without you" over "Every action leaves a receipt").

- One community list bans it by name: section notes "everywhere explaining what the UI does", decorative page-header copy, and the eyebrow, heading and paragraph "headline block" [U].
- GOV.UK: if the interface needs explaining, "that's a sign something has gone wrong". Add help text only when research shows the need. Write "Total cost", not "This is the total cost". "Aim to be boring." [GOV]
- Apple: avoid being "too cute or clever" with labels; label practically and explain only when the label is not enough [HIG].
- Anthropic's frontend-design skill lists "unnecessary typographic labels above content" as a tell and says specific beats clever [A2].
- Nielsen Norman Group, 1997: removing promotional language alone improved measured usability by 27% [NN]. Mailchimp: it is "always more important to be clear than entertaining" [MC].
- Checkable rule (inference): the heading is the noun users would search for, and a subtitle survives only if it adds a fact (count, scope, state, consequence) found nowhere else on screen.

## 3. Interface

### Colour

1. Indigo or violet button and a purple-to-blue gradient, from Tailwind's default indigo [A1, D, K]
2. Gradient backgrounds and gradient text [K, I, U]
3. Radial halo, aurora or spotlight glow; coloured shadows [I, F, K]
4. Permanent dark mode with mid-grey text and neon or cyan accents [K, U, F]
5. Tinted near-black standing in for black; gradient washes [A2]
6. Colour with no meaning: rainbow side tabs, arbitrary status dots [F]

### Type

7. Inter, Roboto or the system font for everything, with flat hierarchy [A1, I, K]
8. Geist, Space Grotesk, Instrument Serif, Syne, Fraunces [K]
9. An italic-serif accent word in a sans headline [K, I, A2]
10. Tracked capitals as an eyebrow above every heading [A2, I, U, K]
11. Monospace data labels; 01, 02, 03 markers [A2, I]
12. Oversized page heading with extreme negative tracking [I]

### Layout

13. Centred hero: pill badge, headline, soft subhead, two equal buttons [K, I, L, M]
14. Three or six identical icon cards [K, 9, M]
15. Everything in cards; cards inside cards [I, F, L]
16. Big-number stat tiles; a "10,000+ users, 99.9% uptime" banner; a KPI grid as the default dashboard [A2, U, I, K]
17. A hero block inside an internal tool [U]
18. Eyebrow, heading and muted paragraph on every section [U]
19. Uniform spacing, over-padding, dead space [I, L, U]
20. Numbered 1-2-3 "how it works" [K]
21. Bento grid as the "designed" option (seen in a search snippet only)

### Components

22. Unmodified shadcn/ui [K]
23. One 20 to 32 px radius everywhere; pills on everything [U, I, HN]
24. Hairline border plus a wide soft shadow under each card [I, A2, HN]
25. Coloured stripe on a card's left or top edge [K, I, F, R]
26. Glassmorphism; a detached floating sidebar [K, U, L]
27. Badges for every status, pulsing "Live" dots, count badges on every nav item [U, I]
28. Decorative donuts and quota bars with invented numbers [U]
29. Fade-and-slide-up on every section; hover-lift on every card; bounce easing [A2, I, U]

### Icons

30. Emoji as navigation, header or bullet icons [K, F, L, R]
31. An icon in a rounded tinted tile above each heading [I, U]
32. An unlabelled sparkle for AI. In NN/g's survey no participant read it as AI [NN]
33. Interchangeable line icons: lightbulb, gear, handshake [9, SD]

### Copy in the interface

34. An arrow on links and buttons; "A · B · C" strings of metadata [A2, U]
35. Generic buttons: "Continue", "Get started", "Submit" [I, A2]
36. Ornamental labels: "live pulse", "operator checklist" [U]
37. A chat panel with a second-person placeholder, three suggested prompts and a sparkle (seen in a search snippet only)

Pastel monogram avatars appear in no source; the closest is "unstyled initials avatars" [L]. Treat as an inference.

## 4. Decks

1. An accent line under titles, "a hallmark of AI-generated slides" [A3]
2. Colour bars on headers, footers and card edges [A3, P]
3. Eyebrows in capitals ("TRAINING COST") [P]
4. An italic-serif flourish ending a title [P]
5. Cream background with muted red; default blue [P, A3]
6. A title and three or four equal-length, verb-led bullets on every slide [2S]
7. Three columns with a tidy icon over each heading [SD]
8. "Dashboard" slides: rows of stat tiles, often with invented numbers [P, SD]
9. Title Case, about six words, "Topic: Subtitle"; topic titles ("Q3 Results") in place of claims [2S, SD]
10. Overview filler, restated slides, an arbitrary slide count [SD]
11. "In today's fast-paced world" as an opener; "Thank you / Questions?" as a close [2S, SD]
12. Flat hierarchy; overfilled or text-only slides; centred body text [B, A3]
13. Glossy 3D imagery; default gradients [2S, SD]
14. Slogan titles and "X, not Y" closing lines (inference, extending wording tells 1 and 7)

## 5. What practitioners do instead

1. One dominant colour, one accent, one neutral, and the accent has a defined job [F, A1, A3]
2. Take palette and type from the subject's world, not the product category [A2, 9]
3. One or two families; contrast through large jumps in size and weight [A1, A2]
4. Cards only for independently actionable items; otherwise white space, proximity and type [F]
5. One memorable element, with everything around it restrained [A2]
6. "Every border, label, divider, or number should carry information" [A2]
7. Radii by role, light shadow or none, 1 px borders [U; one opinionated source]
8. Internal tools open on content, with no hero and no reflex KPI row [U]
9. One icon set, 16 to 20 px, monochrome; label ambiguous icons [U, L, NN]
10. One orchestrated motion moment; otherwise state changes of 100 to 200 ms [A2, U]
11. Headings name the thing or action, in sentence case, with no colon or full stop [GOV, ADS, MS]
12. Help text only where need is shown, next to the control, saying what the label cannot [GOV, HIG]
13. Buttons say what happens ("Save changes"); one term per concept [A2, HIG, SH]
14. Real numbers, named customers and real screenshots [L, M]
15. Decks: the title is the claim, and one chart proves it [SD, P]
16. Write rules that can be checked by eye, not "generous padding" [R]

## 6. Second-order tells

- **Fonts.** Anthropic's 2025 guidance bans Inter and suggests Space Grotesk, JetBrains Mono, Playfair Display, Fraunces and Bricolage Grotesque, and notes convergence on Space Grotesk [A1]. One detector now flags Space Grotesk, Instrument Serif, Geist, Syne and Fraunces [K].
- **Palette.** Avoiding purple produced warm cream with terracotta, or near-black with acid green or vermilion [A2, I, P].
- **The "editorial" kit.** Italic-serif accent word, broadsheet hairlines, mono labels, 01/02/03 markers, eyebrows, middle dots, arrows [A2, I, K].
- **Motion and texture.** "Staggered reveals" became fade-up everywhere; layered gradients and patterns became halos and grid backgrounds [A1 against A2, I]. The causal link is an inference.
- **Other swaps.** Hard offset "brutalist" shadows [I]; bento replacing three cards.
- **Prose.** Suppressing em dashes produced comma and full-stop monotony with uniform sentence lengths [W]. "Not X but Y" became "rather than" [W]. "Delve" gave way to "quietly", "matters", "dependable" [W, G]. One model used em dashes 99% less while its total count of tells barely moved [G].
- **Inference, unsourced.** Colons and semicolons replacing dashes; "honest", "actually" and "real" as sincerity markers.

Wikipedia's warning applies to all of the above: removing signs without fixing substance "could just make detection harder" [W].

## 7. Sources and their limits

- W: https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing
- T: https://tropes.fyi/directory
- G: Graphite study, via https://gizmodo.com/this-matters-researchers-identify-thousands-of-new-tells-in-ai-writing-2000820447
- A1: https://platform.claude.com/cookbook/coding-prompting-for-frontend-aesthetics and https://claude.com/resources/articles/improving-frontend-design-through-skills
- A2: https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md
- A3: https://raw.githubusercontent.com/anthropics/skills/main/skills/pptx/SKILL.md
- K: https://www.adriankrebs.ch/blog/design-slop/
- I: https://impeccable.style/slop
- U: https://cdn.jsdelivr.net/gh/cyxzdev/uncodixfy@main/SKILL.md
- F: https://www.thefountaininstitute.com/blog/signs-vibe-coded-ui
- L: https://github.com/Laith0003/ux-skill/wiki/Anti-AI-slop-ban-list
- D: https://dev.to/alanwest/why-every-ai-built-website-looks-the-same-blame-tailwinds-indigo-500-3h2p
- 9: https://www.925studios.co/blog/ai-slop-design-tells
- M: https://www.mindstudio.ai/blog/avoid-vibecoded-landing-pages
- R: https://robotsonpayroll.substack.com/p/how-to-avoid-that-vibe-coded-look
- HN: https://news.ycombinator.com/item?id=49290499
- NN: https://www.nngroup.com/articles/ai-sparkles-icon-problem/ and https://www.nngroup.com/articles/concise-scannable-and-objective-how-to-write-for-the-web/
- P: https://plusai.com/blog/how-to-make-ai-slides-that-dont-look-like-ai-slop
- 2S: https://2slides.com/blog/can-ai-make-slides-that-dont-look-ai-generated
- SD: https://dev.to/superdots/how-to-make-ai-presentations-that-dont-look-ai-generated-bhk
- B: https://www.beautiful.ai/blog/ai-can-build-slides-fast--but-great-presentations-still-need-design-rules
- GOV: https://www.gov.uk/service-manual/design/writing-for-user-interfaces
- HIG: https://developer.apple.com/design/human-interface-guidelines/writing
- ADS: https://atlassian.design/llms-content.txt
- MS: https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice
- MC: https://styleguide.mailchimp.com/voice-and-tone/
- SH: https://shopify.dev/docs/apps/design/content

Limits:

- Quoted fragments were read through a summarising fetch. Check them against the page before publishing them word for word.
- P, 2S, SD and B sell slide tools. U and L are opinionated community lists that contradict themselves in places.
- The Tailwind indigo story rests on a 2025 post seen only through secondary write-ups.
- The pattern frequencies in K were taken from a secondary summary and are left out here.
