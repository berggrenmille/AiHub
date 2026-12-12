# Kontor Local · implementation and rehearsal

12 December 2026 · Branch `v2` · [Setup and commands](../../README.md)

## A one-minute walkthrough

| Seconds | Show | Say |
| --- | --- | --- |
| 0–6 | Elin’s **Review clash** bubble | “My client review just collided with planning. Elin spotted the change.” |
| 6–15 | Open Today. Point to both intervals. | “Kontor built a comparison from two appointments and a reply.” |
| 15–25 | Pick 11:30. Read Mia’s message. | “That looked free, but Mia leaves at noon. We’d run fifteen minutes over.” |
| 25–36 | Choose 11:00, edit the draft and save. | “This works. I can change the wording. Only the draft is saved.” |
| 36–45 | Show the saved draft and the new receipt. | “I can see the outcome and undo it. Nobody has touched the calendar.” |
| 45–55 | Ask Vera “What needs me?” Show Erik’s reply. Save, ask again and show the quiet brief. | “Same question. With one message left I get an editor. When I’m clear, just my next appointment.” |
| 55–60 | Undo Mia’s draft in the Ledger. Return to Office. | “The decision goes back on Elin’s desk.” |

For a reproducible tour use `npm run demo`. Each launch creates a temporary office. For generated screens use the [local rehearsal command](../../README.md#rehearse-with-a-local-model). Inspect the trace and keep the sample label visible. Distinguish recorded model output from a live call. See the [live verification results](09-live-verification.md) for the models and operations exercised. A failed validation should leave the item open for correction. The standard sample uses scripted programs.

## What changes in the office

- Today shows the active queue above recent activity. Phone layouts start there. A draft can be prepared from chat or a linked item. The same proposal shares edits during navigation. An explicit save persists the draft locally and records a receipt. A linked item closes atomically. Undo removes the draft and restores the item if its version and resolution still match.
- The appointment options and message are model output. The daemon checks the allowed times, overlap, finish constraint, proposal version and linked inbox item. It does not independently confirm the content of a model quotation, re-read a live inbox or write to an external calendar.
- Mandate reach intersects with existing grants. The rule editor describes operation-wide matching. A held request shows its payload and needs a fresh check when answered. Payment automation is unsupported. Service descriptions cannot establish that an arbitrary third-party tool is safe.
- Local runs, plan use and priced calls have different cost semantics. Concurrent background work reserves an estimate. Reports can arrive late. Use provider billing controls for financial limits.
- A clean source archive excludes the planning directory, demo production assets and development history. `git archive` exclusions do not protect the private branch if someone publishes its history. Review dependencies, logos and artwork before distribution.

## Paid pilot after the entry

Offer consultants one hosted benefit first. Run a selected client follow-up job while their computer is asleep. Keep the self-hosted application complete and free. Treat $24 per office per month with BYOM as a price to test.

For ten consenting pilot users, ask for a weekly totals export and a short interview. The export contains seven Stockholm dates with drafts saved, reversals, failed actions and estimated API usage. It omits prompts, people and draft bodies. The separate receipt export includes descriptions and should remain private. A reversal can mean a demonstration or a change of mind. Ask what happened before counting it as a product mistake.

Advance if five people use a real workflow on three separate days and three commit to paying for off-device execution. Measure time to first useful action and ask about incorrect or surprising actions. Keep pilot and sample figures separate. There is no automatic analytics upload.

A hosted pilot still needs separate tenant storage, account and device authentication, per-job consent and data previews, protected credentials, idempotent scheduling, cancellation, backup and restore, and a tested billing flow. Keep the local daemon on loopback. A cloud service must not expose the desktop API.

## Before publishing

Run the [contributor checks](../../CONTRIBUTING.md) on the candidate archive. Rehearse on an actual local model, test private reads and writes with dedicated test accounts, and verify packaged installation, wake and recovery on the target OS. Review the license and third-party notices. Prepare the public source package from the reviewed archive, record the walkthrough, and confirm the competition requirements against the invitation. No submission or public post is automated.
