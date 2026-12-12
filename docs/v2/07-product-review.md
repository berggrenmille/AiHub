# Kontor v2 · Product review

12 December 2026 · Reviewed branch `v2` at `cead0cd`

**Keep the office. Make the work the most interesting thing in it.** Today the most memorable screen shows where everyone sits. The most useful feature I tested was a complete round trip from asking for a dashboard to using it, undoing its creation and seeing both events in the Ledger. Bring that level of completeness to a problem someone has every morning.

## What I would enter

**Kontor gives a solo consultant an AI office that turns client requests into decisions they can make in one screen.** Start with a scheduling conflict involving an important client. It makes the office, the division of labour, the permissions and the generated UI necessary to the same story. Expand to new scope requests and overdue client replies once this works.

Assuming the invitation is for [Burn The Chat](https://www.burnthechat.com/), enter **Application**. Existing projects qualify when OpenUI does meaningful work. My assessment uses the organizer's three equally weighted criteria, on a five-point scale. These are my judgments of the tested build.

| Criterion | Today | What would earn another point |
|---|---|---|
| Usefulness | 4/5 | A returning user can finish yesterday's outstanding work directly from Today, with evidence of the result. |
| Interface fit | 2/5 | A meeting clash produces a schedule comparison and editable draft. A quiet day produces a short brief. The model chooses the useful combination. |
| UX polish | 3/5 | The first run, phone layout, labels, pending counts and post-action feedback form a consistent experience. |

### The one-minute film

| Time | What to show |
|---|---|
| 0–6 s | Open on Elin raising her hand. “Anna moved planning. Your client review now overlaps.” One click opens that exact decision. |
| 6–16 s | OpenUI assembles a timeline from the two invites, a short message from the client and two feasible alternatives. Show the sources. |
| 16–29 s | Choose 11:30. The timeline and Oskar's draft change together. Then reveal a constraint from the email, “I have to leave by noon.” The 45-minute slot no longer fits. |
| 29–41 s | Choose 11:00. The preview now ends at 11:45. Edit the draft in place and save it. The mandate permits preparation only. Nothing has been sent or rescheduled. |
| 41–51 s | Show the saved draft in the sample mailbox and its receipt. Undo restores the previous state. No chat navigation. |
| 51–60 s | Switch to a quiet morning. The same request produces a concise brief and the next check time. End on the working office. |

Build the sample calendar and mailbox as writable, resettable local fixtures where needed. Display **Sample data**. Record a real model producing the OpenUI program and a real state change in that sandbox. The existing calendar import reads an export. It cannot itself move meetings. A saved draft is an honest, reversible finish. A send or calendar update would need a separate connector and explicit review.

The [submission rules](https://www.burnthechat.com/rules/) call for a repo or package link, a roughly one-minute YouTube or Loom demo, and a public X or LinkedIn post linking the build and tagging OpenUI. A hosted demo is optional. The cutoff is **21 December at 08:59 Stockholm time** (20 December, 23:59 Pacific). Aim to submit on 19 December.

## What worked in the build

- The illustrated staff, changing light, individual workstations, raised hands and desk activity give the product a recognizable identity. The character art carries well into the mandate view. Keep it.
- The welcome prompt filled correctly. In the empty fake office, sending the calendar and inbox example opened Vera's conversation and created a mail proposal. A new mandate could be created and a manual run completed in the populated office.
- In the empty test office I requested a dashboard, generated a separate inline chart, toggled its accessible data table and refreshed the dashboard. Runs increased from two to three. Undo removed the dashboard and added a second receipt. In the populated office, changing the date filter from 7 to 30 days changed the underlying chart data.
- The [OpenUI integration](../../apps/web/src/views/ViewFrame.tsx) is substantive. There is a [shared component vocabulary and guide](../../packages/views/src/guide.ts), validation, separate dashboard rendering, app-owned actions and failure handling. The guide currently teaches the model to treat the interface as supporting material. That design choice matters more than adding more chart types.

## Findings to address first

### Before recording

| Observed in the browser | Why it happens and what to change |
|---|---|
| Welcome and the tab say AiHub. The office says Kontor. | Use Kontor across the visible product, error messages, setup and README. Leave internal package names alone. [Welcome](../../apps/web/src/components/Welcome.tsx) |
| The demo Ledger says Oskar saved “Open threads”. Dashboards says “No dashboards yet”. Allowing the simulated bill clears the request, leaving only “Asked to pay” in the Ledger. | [The seed](../../apps/daemon/src/demo.ts) inserts a receipt without a dashboard and a question without a held operation. Generate both through the real application path. [Tests for a held mail action](../../packages/core/src/mandates/mandates.test.ts) demonstrate that the real path can complete. No payment took place. |
| The fake chart reply includes “Still say in words what matters.” The dashboard reply gives the model instructions about the operator. | [Fake replies](../../packages/runtimes/src/fake-runtime.ts) concatenate tool feedback. Give the fixture its own clean user-facing copy. Add an Open dashboard action to chat and the receipt. |
| The header showed 5, Today showed 2 waiting, and 3 items appeared below completed activity. After one answer, the dashboard showed 3 waiting while the header showed 4. | The [example query](../../packages/views/src/guide.ts) counts items. [Today](../../apps/web/src/screens/TodayPage.tsx) also knows about asks and proposals. Give them one queue with a stable ID, urgency, owner, due time, evidence, next action and outcome. Display “2 decisions • 3 items” consistently. Put all urgent work above history. |
| A request appears under “Done since 18:00 yesterday” before it has been approved. | [The filter](../../apps/web/src/lib/kontor.ts) selects by time alone. Use “Recent activity” or restrict Done to completed outcomes. Show pending, rejected, failed, completed and reversed distinctly. |
| A new job named “Prepare a weekly list of client decisions” opened as “Work Inbox Supervisor”. The form promised no reach. The detail page showed Notes. | [Naming](../../apps/web/src/lib/kontor.ts) falls back to the person's role. Use the job purpose or an editable short title. Show [the actual defaults](../../packages/core/src/mandates/mandates.ts) in [the form](../../apps/web/src/screens/MandatesPage.tsx). Suggest a weekly schedule, let the user confirm it, and display the next run. |
| On a 390 px phone the floor scrolls sideways. The main navigation drops More, including Dashboards, Notes, Assignments and Chats. | The [1280-unit map](../../apps/web/src/lib/layout.ts) at [minimum scale](../../apps/web/src/components/office/OfficeFloor.tsx) is still 704 px. [The rail](../../apps/web/src/components/Rail.module.css) hides More. Start on Today on phones. Stack Vera and the active staff as in the [phone mock](mock/phone.png), and keep a More sheet. |
| With both isolated offices open on different local ports, Run now returned an invalid token. Closing the other office and reloading fixed it. | A development and demo issue. The installations share [the same host cookie name and path](../../packages/core/src/security.ts). Scope the session to each instance. Test two offices together. |

### Before inviting real users

The following are source findings. I used no live credentials or external transactions.

1. **Remove Spend from the offer until the app can enforce it.** The [editor](../../apps/web/src/screens/MandatePage.tsx) stores an amount and currency. [Service classification](../../packages/core/src/mandates/classify.ts) currently returns Watch, Prepare or Act. The authorization decision uses level and operation rules. I found no comparison of a payment's amount and currency with the stored cap. This is separate from the model usage meter. Keep financial actions out of the demo.
2. **Make permission previews literal.** The [rule editor](../../apps/web/src/screens/MandatePage.tsx) suggests an existing-customer restriction. The check matches operation identifiers. The description cannot enforce who is an existing customer. The [Always allow path](../../packages/core/src/mandates/mandates.ts) creates an operation-wide rule. Show the actual recipient, payload and scope before confirmation. Move permanent changes into a separate rule review with examples of allowed and blocked operations.
3. **Reconcile Reach with actual grants.** A supervisor's existing grants still matter independently of the mandate editor. The [gateway test](../../packages/core/src/mandates/mandates.test.ts) permits a granted mail search under a mandate whose default reach is Notes. Either enforce both scopes together or explicitly display the effective access. Verify that narrowing scope affects the next run and pending actions.
4. **Separate estimated usage, plan usage and unknown prices.** The [price table](../../packages/shared/src/prices.ts) documents estimation gaps. The [stream guard](../../packages/core/src/mandates/mandates.ts) skips unknown costs and uses a starting balance per run. Test simultaneous runs against shared limits. Reserve budget before doing work and reconcile actual usage before promising a hard ceiling.
5. **Make BYOM the first successful action.** The [signed-out welcome](../../apps/web/src/components/Welcome.tsx) offers sign-in for manageable providers. The [API runtime](../../packages/runtimes/src/api/api-runtime.ts) explicitly rejects sign-in and expects a key or endpoint. Offer Try sample office, Use local model and Connect provider. Choose the appropriate form, test a tool call and a small OpenUI response, and resume the original request. [Project tasks](../../packages/runtimes/src/mixed-runtime.ts) can switch to a different runtime. Show that choice before starting.
6. **Keep the demo separate from real keys.** [The demo runtime](../../apps/daemon/src/index.ts) uses an unprotected vault key while [Settings](../../apps/web/src/screens/ProvidersSection.tsx) promises OS protection. Disable real credential entry in the sample office and show the actual storage mode elsewhere.

## The redesign

**Office** stays the memorable home. On my 1280 × 720 screen, four staff occupied the top row while four vacant pods, spare desks and an empty meeting table dominated the lower half. Fit the layout to active staff. Show one hiring affordance and expand the meeting room when a meeting begins. Keep labels outside the scaled artwork, at least 13 px at laptop size. Use “Review clash” instead of a truncated question. Make the desk select a person and the bubble open the exact problem.

**Today** becomes the working surface. Put one expanded decision above the fold, two compact upcoming items below, and a short history after that. Bring back the [mock's specific action labels](mock/today.png). Use a 15–16 px body, quiet secondary text, orange only for attention, and a stable location for the primary action. Let chat collapse into a single follow-up field. Preserve the decision's state across desktop and phone.

**OpenUI** composes each answer. Extend the existing library with schedule comparison, evidence, option selection and draft preview components. Let a model select components and bind source IDs. Keep the actual records, valid options, access, cost and final confirmation under application control. Use [the OpenUI renderer's structured actions and state](https://www.openui.com/docs/openui-lang/renderer) to update the preview immediately. Validate the complete program before enabling changes. Recheck source versions on save, prevent duplicate writes and retain a usable fallback if generation fails.

The key demo test is variation. A conflict calls for a timeline. A missing client reply calls for the last message and an editable draft. A quiet day needs only the next appointment and preparation notes. A reviewer should see different useful screens from the same “What needs me?” request. A fixed form with AI-written copy would miss the opportunity.

**Ledger** becomes the place people check results. Each entry opens its source, before and after state, who authorized it, model, estimated cost and available recovery. Group technical events under the outcome. Keep the fast Undo interaction. Show “Create follow-up” for actions that cannot be reversed.

## Release and business

Start with solo consultants and small client studios. They have repeat work across a calendar and inbox, a reason to check on a phone, and an identifiable cost when a commitment is missed. Test this audience before broadening to household management, investments and autonomous engineering.

| Edition | Promise | Commercial test |
|---|---|---|
| Kontor Local | Full open-source desktop, local execution, own keys or local model, schedules while running, all decision components, receipts, export and undo. No Kontor account required. | Free. The user pays any provider charges directly. |
| Kontor Cloud | Run selected jobs while the laptop is asleep, managed connections, phone approvals, sync, backups and recovery. Show where each job runs and what leaves the machine. | Test the existing plan's $24/month with BYOM. Meter included execution explicitly. Price model usage separately if offered. |

Delay the separate $8 Sync and $59 Business offers in the [business plan](04-business-strategy.md). Ask ten consultants to use one real workflow for a week. My go/no-go target is five using it on three separate days and three willing to pay for off-device execution. Measure completed decisions, corrections, unintended actions, time to first useful result and delivery cost per paying office. Those targets and the price are hypotheses.

Before going public, reconcile the README and stale planning notes, add the chosen license file (the plan proposes Apache-2.0), check redistribution rights for bundled dependencies and artwork, add contributor and issue-reporting guidance, and automate a clean install, typecheck, tests, builds and browser smoke test. Keep private office data, backup folders and personal strategy material out of the public distribution. A resettable sample with no key should be the first README command.

## Build order

- **12–13 Dec** · Fix the synthetic data, counts, visible brand and dead ends. Choose one scheduling scenario and define the before and after records.
- **14–16 Dec** · Implement the generated decision and two variants, local draft storage, receipt and undo. Record a real model trace for each, including a failed or stale response.
- **17–18 Dec** · Test the phone and laptop layouts, keyboard operation, provider setup, reload, duplicate clicks and failure recovery. Give the build to three people without instructions.
- **19 Dec** · Capture the one-minute demo, verify a fresh checkout, review public materials and submit. Keep the remaining time for fixes.
- **After the competition** · Finish the authority and cost work before general release. Run the paid pilot before building the full cloud.

## Verification boundary

Passed `npm run typecheck`, `npm test` (740 passed, zero skipped), `npm run build` and `npm run build:main -w @aihub/desktop`. Vite warned about the 731 kB main and 848 kB lazy dashboard bundles before gzip. Profile the first dashboard opening on a cold machine. Browser work used the built UI on two temporary fake-runtime databases, one seeded and one empty, at 1280 × 720 and 390 × 844. The empty fake office has simulated signed-in accounts. Live model output, real integrations, packaged installation, OS wake, notifications and paid cloud operation were outside this test. No production office data was used.
