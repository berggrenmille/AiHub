# Live model and integration verification

12 December 2026 · Windows · Branch `v2`

## What worked

| Check | GPT-6.2 Sol via Codex | Claude Sonnet 5.5 via Claude |
| --- | --- | --- |
| Same question across three synthetic offices | 3 first attempts accepted | 3 first attempts accepted |
| Scheduling decision linked to the requested item in an office chat | Passed | Passed |
| 11:30 blocked, 11:00 saved once, duplicate rejected, undo restored item | Passed | Passed |
| Public Learn search with a live model and OpenUI reference card | Passed | Passed |
| Desktop and phone checks in Chromium using recorded screens | Passed | Passed |

The [recordings](../../apps/daemon/fixtures/2026-12-12/) contain generated programs and token counts. The rehearsal files also show the synthetic records, question and attempts. The verification files contain the two office chat results for each model. These are selected successful runs. They establish compatibility on those inputs. They do not measure production reliability.

The first drafts sometimes promised a finish by noon even when the user selected 11:30. The daemon rejected that save. We changed the guide to request wording that holds across choices and kept fallback text out of the screen. Both models produced requests for confirmation on the rerun. Check future drafts for meaning even after validation.

## What was connected

The verifier used existing plan sessions with an in-memory office, temporary files and synthetic records. Each full chat was explicitly told which task and tools to use. The scheduling chat had the standard view guide, including an example close to the test case. Separately, the three-screen rehearsal omitted the two decision examples. It gave each model one preview tool and asked “What needs me?” against different records. No model had to discover the source data independently.

The [Microsoft Learn MCP server](https://learn.microsoft.com/training/support/mcp) advertised three read tools. We allowed only `microsoft_docs_search` for “Azure Functions overview”. Without a grant the gateway blocked the operation. With the grant and matching mandate it succeeded. Removing the operation from the mandate blocked the same assignment again. A separate direct chat used the standing grant. Both models returned [What is Azure Functions?](https://learn.microsoft.com/azure/azure-functions/functions-overview). The verifier checked the card title and link against the returned text.

A separate live GitHub connector read returned `octocat/Hello-World` in structured data. The plain text was only an acknowledgement. Tool discovery succeeded for GitHub, Atlassian, ChatGPT Space, Outlook Calendar, Outlook Email, Sites and Video Understanding. We did not open private records or send messages, post content or modify external records. Discovery alone leaves account-specific operations untested.

## Reproduce

Follow the [signed-in verification steps](../../README.md#verify-a-signed-in-plan). For the competition use the [recorded tour](../../README.md#replay-recorded-screens-offline) when connectivity is uncertain. Label it as playback. Run `npm run test:browser -- --replay=apps/daemon/fixtures/2026-12-12/claude-rehearsal.json` after building the web app and installing Chromium. Substitute `codex-rehearsal.json` for the other recording.

Ollama had no installed model and LM Studio was unavailable. Local model quality, fresh sign-in and token refresh, private account reads, writes, installed desktop recovery and hosted operation remain unverified.
