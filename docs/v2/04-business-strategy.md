# Business strategy: open source, a paid cloud, one person

Written 2026-12-07. Prices and fees were read from vendor pages that day; my own estimates are marked (est.). This is planning, not legal or tax advice.

## The model

**The desktop app is fully open source and free, with nothing held back.** People bring their own model: an API key, a local model, or a plan where the vendor allows it.

**The cloud is paid and closed.** It sells what one computer can't do alone: reaching you on your phone, running while the computer is off, and setting connections up for you.

This split is deliberate. It is the one that Langfuse used before ClickHouse bought it: the product people install is open, and the service you operate never has to be opened or relicensed later.

### Licence

| Part | Licence | Why |
| --- | --- | --- |
| Desktop app and core | **Apache-2.0** | "Fully open source" in the sense people expect. Includes a patent grant. Every acquired open-source project in this category with a known licence was MIT or Apache. |
| Cloud services (relay, cloud host control, billing, registered connector apps) | **Closed** | The business. |
| Name and logo | **Trademark** | What stops someone else from selling "Kontor Cloud". |

What I considered and set aside:

- **AGPL** deters closed forks, but desktop users don't care, and it puts off companies that might contribute or buy.
- **Fair-source licences** (FSL, BUSL, n8n's) protect a hosted business but can't honestly be called open source, and relicensing later has caused forks.

A competitor could host the open core themselves. They would still lack the brand, the verified connector apps, and the phone app's push channel. That is enough protection for a business this size.

**Do from the first public commit:** have contributors sign off their work (a contributor licence agreement, or at least the Developer Certificate of Origin), and own the code through a company. A buyer checks both.

## What is free and what is paid

| | Free | Sync | Always-on | Business |
| --- | --- | --- | --- | --- |
| Price a month | $0 | **$8** | **$24** | **$59** |
| Price a year | | $80 | $240 | $590 |
| Desktop app, all features, any model | Yes | Yes | Yes | Yes |
| Phone app with notifications | | Yes | Yes | Yes |
| Second computer | | Yes | Yes | Yes |
| Encrypted backup | | Yes | Yes | Yes |
| Team runs with your computer off | | | Yes | Yes |
| Triggers from outside (webhook, incoming mail) | | | Yes | Yes |
| Connectors set up for you | | | Yes | Yes |
| Shared spaces, up to three people | | | | Yes |
| Audit export, larger cloud host | | | | Yes |

Models are never included. A cloud user brings an API key or buys prepaid credits. No plan is "unlimited": unpredictable model cost is what breaks small AI businesses, and it is the complaint this product exists to answer.

### Why these prices

| Benchmark | Price a month |
| --- | --- |
| ChatGPT Plus (includes dots), Claude Pro | $20 |
| Grok Bot, in the Premium plan | $30 |
| Managed OpenClaw hosts, tokens extra | $19–49 typically |
| n8n Cloud | €20–50 |
| Lindy | $30 |
| The Heroes, a vertical product | $79 promotional, $158 list |

Always-on at $24 plus model cost is a worse deal on price alone than a vendor's $20 plan with the model included. Only people who value neutrality, local data and control will pay it. That is a small group, and the plan has to work at that size.

## Unit economics

Payment fees use Stripe Managed Payments from Sweden as the planning figure: about 7.5% plus $0.17 (est., blended across EU and international cards). Stripe then acts as the seller and handles VAT in 80+ countries.

| Plan | Price | Payment fee | Infrastructure | Margin | |
| --- | --- | --- | --- | --- | --- |
| Sync | $8.00 | $0.77 | $0.50 | $6.73 | 84% |
| Always-on | $24.00 | $1.97 | $3.50 | $18.53 | 77% |
| Business | $59.00 | $4.59 | $8.20 | $46.20 | 78% |

Infrastructure per user (est., from published unit prices):

| Item | Cost a month |
| --- | --- |
| Relay on Cloudflare Durable Objects, mostly hibernating | About $0.20 |
| Encrypted backup, 5 GB on R2 | About $0.08 |
| Push, email and logging | About $0.20 |
| Cloud host on Fly Machines, mostly suspended | $1.20; budgeted at $3.00 to leave room for busy users |
| Cloud host, always running, 1 GB (Business) | $6.70 |

With a mix of half Sync, 40% Always-on and 10% Business, the average customer pays **$19.50** and leaves **$15.40** after fees and infrastructure (79%).

### Prepaid model credits

Credits look like revenue and mostly aren't. Per $100 of model usage sold:

| Markup | Through OpenRouter (5.5% fee) | Direct from the provider |
| --- | --- | --- |
| 12% | **−$1.90** | $3.60 |
| 20% | $5.50 | $11.00 |
| 25% | $10.13 | $15.63 |

So: bring-your-own-key is the default; credits are a convenience at a 20% markup, bought direct from the two or three most used providers, with OpenRouter only for the long tail. Don't count on credits for profit.

## Fixed costs

Monthly, for one person (est.):

| Item | $ a month |
| --- | --- |
| Model plan and API use for building the product | 200 |
| API use for tests and for the support and triage agents | 50 |
| Error tracking | 29 |
| Fly.io control plane and a small database | 25 |
| Transactional email | 20 |
| Accounting software and year-end help | 60 |
| Windows signing (Azure Artifact Signing) | 10 |
| Apple Developer Program ($99 a year) | 8 |
| Domain and mailbox | 10 |
| Status page and analytics | 10 |
| Cloudflare Workers | 5 |
| Other | 5 |
| **Total** | **about 430** |

One-off:

| Item | Cost |
| --- | --- |
| Share capital for a Swedish AB | 25,000 SEK, which stays in the company |
| Company registration | About 2,000 SEK (check Bolagsverket's current fee) |
| EU trademark, one class | About €850 (check EUIPO's current fee) |
| A Mac for building and testing, if you don't have one | About $700 |
| Terms, privacy policy and a data processing agreement | $0 from templates to about $1,000 reviewed |
| Google's security assessment for Gmail access | Unknown; get a quote before phase 4 |

The company is not optional. Windows code signing with public trust is open to organisations in the EU but not to individuals, and validation takes up to 30 working days. An AB also gives you shares to sell later.

## What the numbers say

Open-source projects convert 0.5–2% of active users to paid. AI subscriptions under $50 a month keep only 23% of revenue over a year, which is about 11.5% of customers leaving each month. Annual plans keep far more than monthly ones.

Three pictures of month 18 after a public launch, at the mix above:

| | Low | Base | High |
| --- | --- | --- | --- |
| Active installs | 1,500 | 10,000 | 60,000 |
| Share who pay | 1.0% | 1.5% | 2.0% |
| Paying customers | 15 | 150 | 1,200 |
| Revenue a month | $290 | $2,900 | $23,400 |
| After fees and infrastructure | $230 | $2,300 | $18,500 |
| Fixed costs | $400 | $450 | $900 |
| **Left a month** | **−$170** | **$1,860** | **$17,600** |
| Left a year | −$2,000 | $22,300 | $211,000 |
| Sale value at 3.9 times profit | None | About $87,000 | About $820,000 |
| New paying customers needed each month just to stand still | 1–2 | 12–17 | 96–138 |
| New installs needed each month for that | 120–170 | 800–1,150 | 4,800–6,900 |

Three things follow.

1. **The base case pays for itself and little more.** $1,860 a month is not a salary in Sweden. The business only becomes one somewhere between Base and High.
2. **The treadmill is the real problem.** At 8–11% leaving each month, a customer is worth $130–190 in margin over their lifetime. Paid advertising can't work at that value. Growth has to come free: the open-source project, word of mouth, search.
3. **Raising the price per customer matters more than raising their number.** Customers paying $50–249 a month stay about twice as long as those paying less. Every Business customer is worth seven Sync customers.

### What to do about it

- **Sell annual plans first.** Two months free on the yearly price, shown as the default.
- **Aim the cloud at one-person businesses**, who pay for time saved, not at hobbyists, who mostly won't pay. Hobbyists are the community; businesses are the revenue.
- **Ship starter teams for specific jobs**: "back office for a consultant" (inbox, invoices, bookkeeping prep, calendar), "household" (groceries, calendar, renewals), "side project" (engineer and reviewer). A template that works on day one is the strongest reason to pay for Always-on.
- **Leave room for a vertical turn.** The Heroes charge $79–158 for one outcome. If one starter team clearly outperforms, make it a product of its own on the same engine.

## Running it alone

The rule: buy every operational function as a service, automate what remains with the product itself, and refuse work that needs a second person.

| Function | How it runs without staff | Your time |
| --- | --- | --- |
| Billing, VAT, invoices | A merchant of record (Stripe Managed Payments, or Paddle at 5% + $0.50) sells on your behalf and files tax | None |
| Bookkeeping | An agent matches transactions and prepares entries (Prepare level); an accountant does year-end | 1 hour a month |
| Builds and releases | CI builds, signs, notarizes and publishes; the app updates itself | Review per release |
| Support | Docs first. An agent drafts replies from the docs and past answers; you approve, and widen its mandate as its record allows | 2–4 hours a week at 150 customers |
| Issue triage | An agent labels, deduplicates and asks for reproduction steps | 1 hour a week |
| Infrastructure | Managed services only. One container per user. No cluster to run | Alerts only |
| Monitoring | Error tracking, a status page, spending alarms on every provider | Alerts only |
| Marketing | Build in public. The company runs on its own product, which is the demonstration | 3–5 hours a week |
| Security | A security contact, signed releases, no marketplace for code, the injection test suite | Per release |

What this can't remove, stated plainly:

- **You are the only person on call** for a paid service that acts on people's mail and money. Publish honest uptime terms and no guarantee you can't keep.
- **Liability.** Agents that act can do harm. Caps, the ledger, clear terms and insurance for the company are the answer; ask an insurer early.
- **Support grows with customers.** At $8 a month a customer who writes twice costs more than they pay. Price and docs have to carry that.
- **A buyer discounts a business that is one person.** Everything above should be written down so someone else could run it.

## Getting users

1. **Before launch.** A landing page with the mock and a waiting list for the cloud. Short videos of real mandates at work. Write up what 1.0 taught, including the security design.
2. **Launch.** The open-source release on Hacker News, the relevant subreddits and Product Hunt. Lead with the two things nobody else shows: the cost of every action, and what each agent is allowed to do.
3. **After.** One comparison page per alternative ("OpenClaw with budgets and an audit trail"). A gallery of starter teams, each a page that search can find. Monthly notes on what the team cost to run.

## Gates

Each gate is a decision to continue, change direction or stop.

| Gate | When | Continue if | Otherwise |
| --- | --- | --- | --- |
| **A** | Eight weeks after the public release | 1,500 stars or 500 weekly active installs; 30% of new installs still active in week four; 20 people on the waiting list who say what they would pay for | Don't build the cloud. Keep it as your own tool. |
| **B** | Three months after Sync and Always-on open | 100 paying customers or $2,000 a month; fewer than 8% leaving each month | Narrow to the one starter team that sells, or stop. |
| **C** | Month 18 | $10,000 a month | Sell it for what it fetches, or keep it running at low effort. |

## Exit

Build these from the first day, because they can't be added in the month before a sale:

| A buyer looks for | How to have it |
| --- | --- |
| Clean ownership | A company owns the code. Contributors signed off. Dependencies are permissively licensed. |
| Revenue that renews | Annual plans, low churn, numbers from the payment provider, not a spreadsheet. |
| An active community | Stars, installs, contributors, a public roadmap. Strategic buyers have paid for this even with little revenue. |
| A business that runs without you | The table in "Running it alone", written as runbooks. |
| Books in order | One company, one bank account, an accountant's year-end. |

Who might buy:

- **A marketplace buyer** pays about four times annual profit. Realistic from the Base case upward.
- **A strategic buyer** (a developer-tools company, a model host, an automation platform) pays for the community and the team. Needs tens of thousands of users.
- **A hire.** In OpenClaw's case the value went to the person, not a company. For a solo founder that is a real outcome, though not one a plan can aim at.

Swedish notes, to confirm with an accountant: an AB pays 20.6% corporate tax; a holding AB that owns the operating AB can normally sell its shares tax-free, with tax due when money is taken out; the 3:12 rules decide how much of a dividend or gain is taxed at 20%.

## Sources

- Fees: https://stripe.com/en-se/pricing · https://docs.stripe.com/payments/managed-payments/eligibility · https://www.paddle.com/pricing
- Infrastructure: https://docs.fly.io/about/pricing · https://developers.cloudflare.com/durable-objects/platform/pricing · https://developers.cloudflare.com/r2/pricing · https://developers.cloudflare.com/containers/pricing
- Model prices: https://platform.claude.com/docs/en/about-claude/pricing · https://developers.openai.com/api/docs/pricing · https://openrouter.ai/docs/faq
- Signing: https://developer.apple.com/programs · https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart
- Conversion and retention: https://www.lennysnewsletter.com/p/what-is-a-good-free-to-paid-conversion · https://chartmogul.com/reports/saas-retention-the-ai-churn-wave · https://www.revenuecat.com/blog/growth/ai-app-retention-study
- Valuations: https://bigideasdb.com/state-of-saas-valuations-2026
