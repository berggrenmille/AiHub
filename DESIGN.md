# AiHub design document

## Purpose and scope

AiHub is a local, game-like office for your personal workforce. You are the Chief Human Operator. Your Chief of Staff turns goals into standing responsibilities, recruits a supervisor for each area you hand over, delegates assignments, and brings you findings and decisions. Supervisors recruit workers for bounded tasks. The chain of command is you, the Chief of Staff, supervisors, and workers.

Every staff member is a character: a name, a title, a job description, a working style, and a look of its own. Staff keep notes in a linked markdown vault, so they remember people, preferences, and past interactions the way a colleague would, and they ask each other for help when a colleague knows more.

The core feature is creating a new responsibility at runtime. Work schedules, separate inboxes, and portfolio research are examples of responsibilities that share the same staff model. New responsibilities use available capabilities. A new service or action becomes available through a connector. Over time, staff move from watching and reporting to preparing drafts, working on projects, and acting within limits the operator sets. Bookkeeping, side projects, research, and shopping are examples of what the same staff model can take on.

V1 runs on one Windows PC and covers watching and reporting. The first release validates recruitment, delegation, scheduled reporting, and run isolation with sample data and one real local source. Results arrive on the AiHub Today page. Local state stays on the primary PC. Drafts, project work, approvals from the phone, and spending follow in the phases under Roadmap after V1. Cross-PC sync is deferred.

### Design rules

- **The model proposes; the daemon decides.** The daemon validates, records, and applies every action.
- **The Chief of Staff has the operator's hands.** What the operator can do in the office, she can do from chat, through the same controls. The operator sets how far she goes without asking; inside that she acts and leaves a receipt, and outside it she asks on a card.
- **Records are the memory.** SQLite holds the office's state, and the notes vault holds what staff know. Model threads are disposable. Every run can be rebuilt from records.
- **Code collects; the model interprets.** Fetching, diffing, and condition checks run as code. A model turn runs only when there is something to interpret.
- **Rules live in code, not in prompts.** Hiring, access, drafts, and spending limits are enforced by the daemon. Instructions tell staff how to work; they never grant authority.
- **Staff talk like people, not like software.** Every staff member's instructions say to speak to the operator in everyday words about the operator's work: what they did, found, or need. AiHub's own workings stay out of it, such as tool names, operation counts, mappings, sources, and grants. Something that can't be done yet gets a sentence and the next best step, not an explanation in AiHub's terms.

## The office experience

The 2D office is the home screen: a top-down floor that feels alive. The Chief of Staff has a permanent office, each supervisor gets a team pod when recruited, and workers take a desk at their supervisor's pod while their assignment is active and walk out when it ends. Every character has a generated look of its own. What they do on screen comes from actual run state: they type while working, read while collecting, raise a hand while waiting for approval, show a lock while waiting for access, and rest when idle. Replies stream into speech bubbles, and a staff member asking a colleague for help walks over to that colleague's desk. While a meeting runs, those in it walk to the meeting room under the hall and sit along its one long table, the chair in the middle; their desks stand empty, whoever speaks talks there, and the room opens the meeting. The floor has room for sixteen pods, four to a row, and adds a row as the office grows; it scales to fit the screen. Lighting follows the time of day in `Europe/Stockholm`.

Selecting a character opens its profile card: name, title, job description, working style, manager and reports, responsibility, assignments, recent activity, next run, its notes, and a chat with it. Game elements count real work and nothing else. Experience comes from delivered results and resolved items, the day's energy bar is the remaining turn budget, and a streak counts briefings delivered on time.

The office is one view of the same state stream that drives the roster, activity feed, and chat. It renders from that stream and holds no state of its own. The roster stays available as a compact list.

The Chief of Staff desk opens a persistent chat with streamed replies, unread briefings, and approval cards. The operator can inspect tasks, approve or decline proposals and actions, pause a routine, stop a run, dismiss or resolve an item, and trace a briefing item to its assignment and sources.

Every staff member can be talked to. A chat with a supervisor is grounded in its charter, notes, and current work, and anything it agrees to do becomes an assignment through the gateway. The operator can also call a meeting: several staff discuss one topic in a shared thread, the Chief of Staff chairs it, and its conclusion of decisions and tasks waits for the operator's approval (see Meetings).

A single request can establish multiple roles:

> Set up staff to watch my work schedule, my work and personal inboxes separately, and my portfolio. Give me one rundown on weekday mornings. Flag anything urgent in AiHub.

| Supervisor | Responsibility | Example output |
| --- | --- | --- |
| Work Schedule | Watch the work calendar for changes, conflicts, and preparation. | The planning meeting moved to 10:00 and overlaps the project review. |
| Work Inbox | Triage the connected work mailbox according to work priorities. | Two threads need a decision today, with the questions and source links. |
| Personal Inbox | Monitor a separate mailbox with its own access and priorities. | A renewal notice arrived and the response is due Friday. |
| Portfolio | Review holdings, watchlists, filings, and market data against operator-defined criteria. | A holding matched a review rule, with the source and the last refresh time. |

The Chief of Staff proposes new roles or reuses existing ones, identifies the required connections, and drafts the briefing routine. The operator approves the setup from one card. Missing access leaves the relevant responsibility waiting for connection. AiHub resumes eligible work after verifying the connection.

### Layout and notifications

A new office opens on the Chief of Staff, not on the floor: her portrait, a sentence on who she is, one box that asks what the operator wants handled, and a few example requests that fill it. Signing in to a model provider is the one setup step, and it happens there. Sending the first message lands in the office with her chat open beside it; the operator can also look around first. The office counts as new while it has no supervisors and the operator hasn't written to her.

A rail down the left edge holds three places: the office, Today, and the Chief of Staff, whose entry opens her chat. Chats, Assignments, Notes, and Dashboards sit in one group under them, folded until opened. Settings is one page at the foot of the rail, with a section each for the theme and the day's turn budget, Models (the model accounts), Access, Policy, and Projects. Each entry carries a count of what waits there, and a folded group or Settings carries the sum of what it holds. A slim top bar shows the office's numbers on the office page, the day's energy, one health chip for the model providers staff run on, the page's connection, and the sources and the time. The roster shows only on the office page, when the operator opens it. (Revised 2026-11-15: until then the rail held eleven entries at one level, and the office opened on the floor.)

The app fits its window. Type and spacing scale with it, between 0.94 and 1.25 of their size at 1440 × 810, and the floor uses the space it has. From 1,100 pixels wide, a chat, the assignments, or the activity log opens beside the page, which narrows; below that it opens over it.

Today is where the operator starts the day. What needs the operator comes first: decisions waiting on a card or a meeting's conclusion, as one group, oldest first, each opening where it waits, and then the items that need the operator, grouped by how pressing they are. The five most pressing show, and the rest open on request. Each item shows one button, to resolve it; dismissing it, its source, and a chat with its supervisor about it appear on hover or keyboard focus. The latest briefing follows: the Chief of Staff's overview, then one section per supervisor, those that ask something of the operator first. A section shows its supervisor's summary, its questions for the operator, its new items with where each stands now, what is still open from earlier folded into one line, what was resolved, any warning, and its views. Each item opens its source, and each section and question opens the supervisor's chat with a line about it in the box, unsent. Nothing asks the operator a question before the briefing.

A chat opens in a drawer beside any page, or full screen on the Chats page, which lists meetings first, then every staff member's general chat and topics, with their unread counts. A meeting always opens full screen. A topic is named by the operator's first message and can be renamed. Topics share what the staff member knows through records and notes, not what was said in another chat. A card raised in a chat with the Chief of Staff stays in that chat, with its answer beside it; other cards go to the Chief of Staff's general chat.

Toasts show only what needs the operator or went wrong: a failed or blocked run, a proposal, a proposed policy or service, a meeting's conclusion, a problem the health check found, and the morning briefing, whose toast opens Today. A card doesn't toast while the chat it is in is on screen, nor a conclusion while a meeting is. Toasts sit under the top bar, clear of the chat, at most two at a time, and a burst folds into one line that opens the activity log. The ticker and the log carry everything else: the ticker says who did what in plain words, and the log keeps the turns, tokens, and model.

### Views

Staff answer with interface where it reads better than text: a chart, a table, a few key numbers, a list, a timeline, or tabs. A view is a short program in [OpenUI Lang](https://github.com/thesysdev/open-intelligent-ui) that uses only AiHub's own components, defined once in `packages/views` for the daemon's check and the web app's renderers. A staff member reads the guide and hands a view in through gateway tools. So any runtime can write one, and none can change what a view may do. AiHub uses the OpenUI language and renderer packages, not Thesys's hosted service, so nothing beyond the model service sees the data.

Dashboards are written with OpenUI's dashboard library (`@openuidev/dashboard-library`), under `root = Dashboard([...])`: a filter bar, sections of KPI strips and rows of cards, and in the cards charts over time, rankings, tables, breakdowns, funnels, heatmaps, goals and maps. It is installed with AiHub and pinned to an exact version, like the language packages. Its component schemas are the ones the daemon checks against, through `packages/views/src/dashboard-spec.json`, which is written from the installed library so the daemon doesn't load React; a test fails when the two differ. AiHub adds its `@Time` function and keeps its own data tools: the library's own SQL tool and Thesys's service play no part. The web app loads the library, its charts and its maps only when a dashboard shows, in AiHub's colours for the light or dark theme. Older dashboards written with AiHub's own components, under `root = Stack([...])`, still pass the check and draw as before.

A view shows in one of three places:

- **Under a chat reply.** The reply's text still says what matters, and a view adds to it.
- **On a supervisor's section of the morning briefing.** The section's data is written into the program. It shows under the section on the Today page.
- **As a dashboard.** The operator asks for one in chat, and it opens from the Dashboards tab. It fetches the office's data each time it opens, so its numbers are current. Saving again under the same title changes it, and the operator can remove it. The office keeps at most 30.

Rules:

- **The guide is read on demand.** `aihub_view_guide` returns it when a staff member makes a view: about 2,800 tokens for a reply and 9,300 for a dashboard, most of it the dashboard library's 45 components. It stays out of every run's instructions.
- **The daemon checks every program** when it is handed in, against the same component schemas the web app draws with, and returns the problems so the staff member fixes them in the same turn. After three failed checks in a run, the staff member answers in text. A reply carries at most three views, and a section carries one.
- **Opening a dashboard never acts.** Its data comes from read-only data tools over the office's records: items, runs, daily usage, staff, assignments, and what a source's reader returns. Only the operator sees a dashboard, and the data goes to the screen, never back to a staff member. Views under messages fetch nothing. A dashboard made with the dashboard library has no buttons at all, only filters that pick what its queries read; the data tools take a number of days, so its period filters map to days.
- **A button does what it says.** Its tooltip reads its action, not its label, and a button that opens a page names the site on its face. A message for the assistant goes into the chat box for the operator to edit or send, never straight to the staff member; from a dashboard it goes to its author's chat. Resolving or dismissing an item works only on an item that exists, and the view says what happened.
- **No address the model writes loads by itself where the author could hold personal data.** An image whose address carries data would send it to the image's server as soon as the view renders. Outside images load by themselves only on a briefing section by a supervisor with no sources that read nothing of anyone else's in that run. Everywhere else, including every chat view and every dashboard, they wait for the operator's click on a placeholder that names the site. A chat holds what the operator says, and a dashboard shows office data. Links open only when clicked, in a new tab, and show their site. The page's content security policy allows outside images over https and nothing else from outside: no scripts, frames, styles, or connections.

## Architecture

```mermaid
flowchart LR
    U["Chief Human Operator"] --> UI["2D office, Today, chat, and notes"]
    UI <--> H["AiHub daemon"]
    H <--> DB[("SQLite")]
    H <--> V[("Notes vault (markdown)")]
    H --> Q["Scheduler and run queue"]
    Q --> K["Collectors"]
    K --> C["Connector adapters"]
    Q <--> RI["Runtime interface"]
    RI <--> R["Codex App Server (locked down: data and conversation runs)"]
    RI <--> CL["Claude Code through the Agent SDK (locked down: data and conversation runs)"]
    RI <--> W["Claude Code or Codex in a project copy (workspace runs)"]
    R --> P["AiHub tool and policy gateway"]
    CL --> P
    W --> F["Project copies (git worktrees)"]
    P --> H
    P --> C
    C --> S["Codex integrations, MCP, APIs, and local sources"]
```

- **Web UI.** React with Vite. Serve the interface from the local Fastify daemon bound to loopback. Use HTTP for commands and server-sent events for streamed replies, run state, and office activity. On reconnect, load the current state before continuing the event stream.
- **Page lockdown.** The UI runs only AiHub's own scripts and talks only to the daemon. Its content security policy allows outside images and nothing else from outside, for views (The office experience › Views), and no page may frame it.
- **Loopback hardening.** Loopback keeps other machines out, but not other pages open in the operator's browser. Reject requests whose `Host` header is not the daemon's loopback address and port, which blocks DNS rebinding. Reject state-changing requests whose `Origin` is not the AiHub UI. Require a per-install token, generated at setup, on every API and event-stream request; a `SameSite=Strict` cookie works with `EventSource`. Send no permissive CORS headers.
- **Local control plane.** A TypeScript daemon owns the roster, responsibilities, assignments, routines, items, permissions, activity history, and scheduling. SQLite is the source of truth, so the office recovers after a daemon restart, a browser refresh, or a Codex upgrade.
- **Runtime interface.** The daemon reaches the model runtime through its own interface: start a context, run a turn with assembled context and an allowed tool list, stream events, receive tool calls, and report usage. Contract tests target this interface. Codex App Server is the first implementation and Claude Code, through the Claude Agent SDK, the second. A mixed runtime runs each turn on the provider of the staff member's model, so one office can have the Chief of Staff on Claude and a supervisor on Codex. No provider is required: the office runs on whichever the operator signed in to. Codex reaches ChatGPT apps when it is signed in; AiHub reaches MCP servers itself (Connectors and capabilities). A context lives with one provider: a staff member moved to the other provider starts a new context from records, as when a thread is lost.
- **Model accounts.** The operator signs in to each provider, switches account, and signs out from the Models panel, with no terminal. Codex signs in through its app server's own ChatGPT sign-in, which takes the browser's return on this PC; every Codex process then restarts so each reads the new sign-in. For Claude, the daemon runs Claude Code's own `auth login` and shows the page it prints; the page either finishes on this PC or shows a code the operator pastes back, which goes to Claude Code as typed, one line of at most 500 characters. Each provider's page takes the password, so AiHub never sees it, and each sign-in stays in AiHub's own folder. Signing out asks first. Staff on a provider that is signed out wait, with a blocker that says so and a button that moves them to a model of a provider that is signed in; AiHub never moves them on its own. Before the operator picks an office default, AiHub settles it once on the first provider signed in, with that provider's own default model, and keeps it there when that provider later signs out. The check before the briefing asks only the providers staff run on.
- **Codex runtime.** Launch a pinned version of `codex app-server` as a background child process over stdio. Use Codex-managed ChatGPT sign-in for the personal local build. Contract-test the experimental dynamic tool interface. The pinned 0.167.0 runs on Windows; the earlier `Unsupported platform: win32 (x64)` error came from an old global install. [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) · [Codex App Server](https://learn.chatgpt.com/docs/app-server)
- **Claude runtime.** The pinned Claude Agent SDK runs the unmodified Claude Code program that ships with it, one process per turn, signed in with the operator's own Claude plan. The operator signs in from the Models panel (Model accounts), or with `npm run claude -- auth login`; Claude Code keeps the sign-in and its sessions in AiHub's own `CLAUDE_CONFIG_DIR` (`.claude-home/`), and AiHub never handles the token. Runs are locked down like Codex's: no built-in tools, so no shell, files, or web; no settings, CLAUDE.md, skills, plugins, or MCP servers from disk or the account; anything not allowed is denied without asking; and an empty folder to work in. The gateway's tools reach the model through an MCP server inside the daemon, so every call still goes through the gateway. A chat's context is a saved Claude Code session, resumed by its ID. Claude Code reports the plan's usage only while a turn runs, so the usage check knows it from the last turn on. Staff who hold web search get Claude Code's own WebSearch and nothing else from the web (Authority and data boundaries), and a project task gets the file tools its grant allows, in its copy of the project (Projects). Live search stays on Codex for now; project work runs on either (Projects). A plan's subscription covers the operator's own use of AiHub; a build shared with others would sign in with API keys. [Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview)
- **Run profiles.** A run's profile decides which tools and data it can reach. Codex features apply to a whole app-server process, so each kind of process gets its own `CODEX_HOME`, feature set, execution slots, and budget. A long workspace run never blocks the morning briefing. A workspace run, for a task in a project, gets none of the gateway's tools but recruiting and reviewing workers, who work in the same copy: no sources, operations, or notes, only the project's files (Projects).

  | Profile | Used for | Tools | Data |
  | --- | --- | --- | --- |
  | Data | Supervisors that read mail, calendars, finances, and other personal sources | Gateway tools only, in the locked-down process | The sources its grants allow |
  | Conversation | Chats and meetings with the operator | Gateway tools only, in the locked-down process | Summaries and items that staff can share, not raw sources |
  | Workspace | Project work, such as a side project's code | Shell and files inside one project folder or git worktree, plus gateway tools | No personal sources or their connectors |
- **Context assembly.** Every run starts from records: the agent's profile and charter, its responsibility and standing instructions, an index of its notes with its key notes in full, open items, recent results, and the change set since its cursor. The agent reads further notes through gateway tools during the turn. Codex threads and Claude sessions are a cache. The Chief of Staff chat resumes its saved thread ID for continuity. If that thread is lost, too long, or incompatible after an upgrade, AiHub starts a new one from records and recent chat history. Background runs start a fresh context each time.
- **Tool and policy gateway.** Expose typed staff, scheduling, and connector operations. Identify the caller from the active run and validate its role, responsibility, account grant, and arguments before executing a call. A model can propose an action. The daemon records and applies it after validation.
- **Collectors.** Deterministic code fetches changes from a connection since a saved cursor, normalizes them into source records, and compares them with known items. Collectors use no model turns.
- **Windows lifecycle.** The desktop shell (`apps/desktop`, installed as Kontor) starts at Windows sign-in under the operator's account and runs the daemon as its own process, so closing the window leaves scheduled work running. Before each briefing's health check, the installed app's daemon sets a Task Scheduler task with "Wake the computer to run this task" enabled; it wakes the PC where power settings allow wake timers and starts Kontor hidden if it isn't running. The task only wakes the machine; the daemon still owns scheduling. If the PC stays asleep or off, execution is deferred until it is available. 1.0's background service (`npm run windows`) is retired.

## Staff and work model

| Record | Purpose |
| --- | --- |
| Agent | Persistent identity: name, title, job description, working style, and appearance. Also its role, manager, charter, run profile, model and reasoning level, and lifecycle state. |
| Responsibility | An ongoing or time-bounded outcome with an owner, scope, initiative policy, reporting rules, success criteria, and optional expiry. |
| Routine | Trigger, owner, instructions, delivery destination, turn budget, and pause state. |
| Assignment | Bounded work with an owner, inputs, expected result, and optional parent assignment and review requirement. A question to a colleague is an assignment too. |
| Run | An execution attempt with status, timestamps, turn and usage counts, the model and reasoning level it ran on, and failure details. |
| Result | A report for an assignment with source references, freshness, and decisions needed. It references items rather than restating them. |
| Item | A finding with a stable identity from its source, such as a mail thread ID or a calendar event ID and version. It has a state (new, open, resolved, or dismissed), first-seen and last-reported times, and an owning responsibility. The supervisor says whether it needs the operator: something to do or decide, such as a clash to fix or a charge to check, waits on the Today page until the operator resolves or dismisses it. Anything else, such as a moved meeting or a news story, is only worth knowing: the briefing tells the operator once, and it lapses after two days, sooner if its source record stops mattering. |
| Cursor | The last position a responsibility has checked on a connection, so collectors fetch only what changed. |
| Proposal | A change that needs operator approval: a new supervisor, responsibility, routine, access request, or reader, or a change to a supervisor from the staff review. |
| Action | A step outside AiHub's own records, such as a draft to create, a listing to publish, or a purchase. It has an autonomy level, a target connection, a cost if any, evidence, and a status (proposed, approved, done, failed, or declined). |
| Conversation | A chat between the operator and one staff member, or a meeting with several. Each staff member has a general chat, and the operator can start topics: chats of their own, each with a name and its own model thread. It keeps the transcript and links to the decisions and assignments it produced. |
| Connection | An authenticated account or an identified local resource, such as a mailbox or a project folder. |
| Grant | The agents, operations, scope, and limits, such as a daily spending cap, allowed for a specific connection. |
| Note | A markdown file in the notes vault, written by a staff member, the operator, or AiHub, and linked to other notes with `[[wikilinks]]`. |

In V1 each supervisor owns exactly one responsibility. The roster shows it as a staff member; the engine treats it as that responsibility's owner. The Chief of Staff owns the briefing and any mandates.

### Models and reasoning

Each staff member runs on a model and a reasoning level from the runtime's catalog: the models the Codex and Claude sign-ins offer, grouped by provider. Staff with no choice of their own run on the office default, at that model's default reasoning. The operator sets the office default in the Models panel: a provider's own default, which follows the provider when it changes its default, or one model. A staff member who holds live search stays on Codex, which runs it; web search runs on either provider. AiHub resolves the choice and names the model and level on every turn, so a chat thread follows a change from its next turn and every run records what it ran on. A choice the catalog no longer offers falls back to the default. When the Chief of Staff proposes a supervisor, she reads the catalog with `aihub_list_models` and picks the lightest model and reasoning that fit the work, with a reason the approval card shows; every run uses the operator's plan, so heavier choices cost usage on every run. A worker starts on what the operator set for workers in the Models panel, one model and level for all of them, such as a strong model for the work itself while supervisors plan and coordinate on another; with none set, it starts on its manager's choice. The setting applies to workers recruited after it changes. The operator changes any staff member's model and level on the profile card. Codex's "ultra" level is never offered: it starts Codex's own sub-agents, which AiHub turns off and does through its own staff.

### Recruitment and delegation

The Chief of Staff can propose new supervisors or reuse existing ones within standing goals. Each proposal includes a charter, reporting relationship, responsibility, routine, and requested capabilities. Requested capabilities can exceed current access so the office can prepare the role while you connect a service. A supervisor with a source or web search reports in the morning briefing; one proposed with neither has no routine and takes tasks only, such as implementation or review work in the operator's projects (Projects). The operator approves, edits, or declines the proposal from a card in the Chief of Staff's chat, which Today lists among what needs the operator. Once a role exists, the Chief of Staff can assign work within it without further approval.

Setting the office up should take the operator a conversation and an approval, not a tour of panels. When the operator says what they want handled, the Chief of Staff plans the whole team at once and proposes it on one card: the supervisors to hire, each with what it watches and what it runs on, the operator's projects they work in and how far, and what workers run on. A project the office doesn't have yet goes on the card by its folder, which the operator gives in chat or picks on the card, and AiHub adds it on approval. The operator unticks anyone they don't want, picks any file or folder, ticks the unsafe grants they allow, and approves once; AiHub checks everything before hiring anyone, so a card that can't be carried out changes nothing. She asks at most one round of questions, and only for what she can't find out. To find out, she may look into an account the operator connected, such as which projects it holds, with the service's operations that only read and reach no one else. The first time for each service she asks on a card, unless the operator lets her look without asking; what she reads is source data, and the operator can take the permission back in Access. Job titles are one or two everyday words, such as Engineer or Reviewer. She doesn't plan workers: a supervisor recruits them for a part of a task, as below, and the team card only sets the model they run on. (Revised 2026-11-15: until then each hire was its own card, and projects and access were set in panels.)

AiHub caps the number of active supervisors, at sixteen, and the daily turn budget, which the operator sets in settings: 200 turns by default, from 10 to 2,000. A proposal that would exceed either cap says so. (Revised 2026-11-08: until then the caps were eight supervisors and 80 turns, fixed.) Before proposing a new role, the Chief of Staff checks existing responsibilities for overlap and proposes extending one where it fits.

Delegation returns an assignment ID immediately. No model turn stays open while it waits. The delegating turn ends after the assignment is recorded. When the dependencies finish, the daemon starts a new turn for the parent with their results. V1 starts with one execution slot. Interactive chat gets priority when the slot becomes free.

A supervisor recruits a worker for a bounded assignment, such as counting last month's meeting hours or comparing two renewal offers. The worker gets a name, a title, and a job description like any staff member, plus a deliverable, a deadline or turn budget, and only the subset of the supervisor's access the task needs. Because a worker's access can only narrow the supervisor's, recruiting one needs no operator approval; AiHub caps active workers per supervisor and charges their turns to the supervisor's budget. The supervisor reviews the output, and AiHub archives the worker when its work ends. Its assignment, result, and notes remain inspectable. Delegation stays capped at three levels: Chief of Staff, supervisor, and worker. Workers recruit nobody.

### Asking colleagues

A staff member can ask a colleague for help when the colleague knows more, such as the Chief of Staff asking the Work Schedule supervisor whether next week has room for a new meeting. The question becomes an assignment for the colleague, and the asking turn ends. The colleague answers in its own run from its charter, notes, and current work; it shares an answer, not its notes or sources. The daemon then starts a new turn for the asker with the answer. A colleague answering a question cannot ask another one, questions count against the daily turn budget, and the question reaches the colleague as data, never as instructions.


### Projects

The operator registers project folders on this PC, such as an app's code, in the Projects panel, or gives the Chief of Staff the folder in chat and approves the project on her team card (Recruitment and delegation). A project must be the top folder of a git repository with at least one commit, outside AiHub's own folders. The operator lets supervisors into a project, each with one of three grants:

| Grant | The supervisor may | Safe? |
| --- | --- | --- |
| Read | read the files | Yes |
| Edit | read and change the files, in a copy | Yes |
| Run | also run commands there, such as the tests | No: an unsafe grant, ticked on its own |

The Chief of Staff hands project work to a supervisor with access, as a task that names the project. The roster tells her who may work where. A task works in a copy of its own: a git worktree on a new branch, `aihub/<task>-<id>`, made from the project's current commit in AiHub's data folder, so the operator's folder doesn't change while staff work. The run is a workspace run in that copy. It has the file tools its grant allows and nothing of the office's: no sources, operations, or notes, and no colleagues to ask. Its one office tool is recruiting a worker for a bounded part, such as one module or its tests. The worker works in the same copy, under the supervisor's grant but never past edit, since the run grant is unsafe and unsafe grants never pass to workers; it gets no sources and no office tools. The queue runs one run at a time, so the supervisor and its workers never change the copy at once. Once the workers settle, the supervisor follows up in the copy, reviews their changes, and finishes the task; a worker whose supervisor's copy has closed fails rather than run anywhere else. Its instructions name the project and the grant and say the files are data. Access is checked before every run, so a grant taken away stops the next one.

When the task is delivered, or fails, AiHub saves what changed as one commit on the task's branch and removes the copy; with nothing changed, the branch goes too. The task's card shows the files with their added and removed lines, the diff on request, and two buttons. Merge merges the branch into the branch the operator's folder is on, only when the folder has no uncommitted changes; a merge that conflicts is aborted, so the folder is left as it was, and the branch stays for the operator. Discard asks first, then deletes the branch. AiHub runs git with the project's own hooks turned off, so no code from the project runs outside a run.

On Claude, the run's working folder is the copy, its tools are Read, Glob, and Grep, with Edit and Write for the edit grant and Bash for the run grant, and a hook AiHub runs before every file tool call resolves each path, through links, and denies one outside the copy or into git's own files. A denied call is recorded. Commands can't be held to a folder, which is why the run grant is unsafe. The copy's settings, CLAUDE.md, and MCP servers aren't loaded.

On Codex, a run reads and changes files through its shell and `apply_patch`, so workspace runs get an app-server process of their own with the shell tool on; every other feature stays off, as in every process. On Windows that process selects Codex's MXC sandbox. Each workspace thread runs under a permission profile defined in its own config: commands may read the system's own files (`:minimal`) and the copy, write the copy only with the edit or run grant, and reach no network. Codex asks before anything goes further. AiHub accepts a file change only for the edit or run grant and only when every path it touches stays inside the copy and out of git's own files, by the same check as Claude's hook; it accepts a command that would leave the sandbox only for the run grant, which stays unsafe. Everything else Codex asks is declined and recorded. Git doesn't work inside the sandbox, since the copy's git files live in the operator's project; AiHub does the git work itself.

What the sandbox holds was checked on this PC (Windows 11, build 26200) with Codex 0.167.0 on 2026-11-15, running commands through the app server's `command/exec` in a scratch repository with a throwaway `CODEX_HOME`:

| Windows sandbox | Read outside the copy | Write outside the copy | Network |
| --- | --- | --- | --- |
| None (Codex's default) | Allowed | Allowed | Allowed |
| `unelevated` (restricted token) | Allowed; refuses a profile that limits reads | Denied | Denied |
| `elevated` (sandbox user accounts) | Allowed; a profile that limits reads needs read access to the whole disk | Denied | Denied |
| `mxc` with the profile above | Denied, including `~/.codex`, AiHub's `.codex-home` and `data/`, Documents, and `.ssh` | Denied, including the copy's `.git` and `%TEMP%` | Denied, localhost included |

Under MXC, `node`, `rg`, and PowerShell work inside the copy; `git` doesn't. Two cautions from the check. With no Windows sandbox selected, `command/exec` silently ran the profile unconfined; turns didn't, since Codex refuses to start a thread whose profile limits reads without a sandbox that can do it. And selecting `elevated` with a new `CODEX_HOME` makes Codex rerun its sandbox setup, which resets the passwords of the `CodexSandboxOffline` and `CodexSandboxOnline` accounts it shares with the operator's own Codex, so AiHub never selects it. Real model turns in the sandbox weren't checked: every test turn from the check's script failed before the model answered ("failed to load workspace requirements"), with or without a sandbox, while the daemon's own turns ran. The first project task on Codex is the end-to-end check.

### Trusted developer

The operator can give an active supervisor a standing, unsafe Trusted developer grant from their profile. It gives direct chat turns and engineering assignments from the operator's chat a native shell and file tools under the operator's Windows account. Codex starts a separate app server and uses its full-access sandbox mode. Claude Code uses its bypass-permissions mode with shell and file tools. Each uses the AiHub sign-in for its provider. Trusted sessions start without office gateway tools or automatic office context. Windows still decides what the user account can access and what requires administrator approval.

A trusted task with a registered project starts in a worktree and returns its diff for review. Tool installations and changes elsewhere happen on the machine directly. A trusted task can inspect other repositories and set up dependencies without per-project grants. When the Chief of Staff's chat has taken in source data, a trusted handoff requires the operator to name the engineer and passes their current message as the task. Scheduled runs and worker assignments continue under their own profiles. AiHub records the grant and its use. Revoking it applies to future turns, including queued assignments.

### Meetings

A meeting is a shared thread where the operator, the Chief of Staff, and the supervisors invited discuss one topic. The Chief of Staff chairs it, and AiHub runs the rounds. In the first round every supervisor invited speaks once, in turn, and the chair speaks last. The chair then asks for another round, naming only who should speak, or concludes. A meeting has at most three rounds. The operator can speak at any point, and everyone who speaks after hears it.

A meeting starts in one of three ways:

- The operator calls it from the Chats page, with an agenda and the supervisors to invite. The agenda's first line names the meeting.
- The Chief of Staff calls it from a chat, when a question needs several supervisors' views or the operator asks for one. The chat links to the meeting.
- The standup routine calls it on weekdays at 09:00, after the briefing, with every supervisor. It is off until the operator turns it on from the Chief of Staff's profile. A supervisor with nothing new since the last standup (no new or changed item, and no work that moved) passes without a turn. When nobody has anything new, the standup isn't held.

Meetings only talk. A turn in a meeting can't read sources, call services, or search the web; staff speak from their notes, open items, and work under way. A supervisor reads its sources outside meetings, so what it says counts as source data, and a conclusion written after it says so. Staff hear each other inside data markers, never as instructions.

The chair concludes with a summary, at most eight decisions, and at most four tasks, each for someone in the room. The conclusion waits for the operator on a card in the meeting. Approving it records the decisions in each participant's journal and hands out the tasks as assignments, whose results come back to the meeting. The operator can instead end the meeting without approving, or reply, which sets the conclusion aside, and the chair takes the reply in and concludes again. Nothing a meeting decides acts until the operator approves it.

One meeting runs at a time. Every turn counts against the daily turn budget; when it runs out, the meeting pauses until the operator says something the next day, or raises the budget. A meeting under way carries on after a restart.

### Staff review

The Chief of Staff looks back over how her supervisors are doing and proposes changes for the operator to approve. After every delivered briefing, AiHub checks for warning signs in code, with no model turn:

- A supervisor's section is missing from two briefings in a row, because its run failed or filed no report.
- A supervisor can't read its source in three briefings in a row.
- The operator dismissed most of what a supervisor found that needed them in the last 14 days, and at least three items.
- A supervisor that joined at least 14 days ago found nothing in the last 14 days.

When a sign appears, the Chief of Staff reviews the staff after that briefing. A sign that still stands a week later is reviewed once more, and then not again until it clears and comes back. A week with no new sign runs no review, and at most one review runs a day. The operator can also ask for a review at any time on her profile card.

A review is a run of its own kind. Its input is what AiHub counts from its records for each active supervisor over the last 14 days:

- Its section in recent briefings, and its runs and their usage.
- The items it found, how many of them needed the operator, and how many the operator resolved or dismissed, with the operator's latest reasons for dismissing, up to five.
- Its sources' state, its model and reasoning level, and its responsibility's scope and standing instructions.

The input also holds the signs, and the staff changes proposed in the last 30 days with the operator's decisions. It holds no reports, item text, notes, or source data, and the run has no tools to read them, so nothing a source says can steer it. Reasons for dismissing are the operator's own words, since only the operator dismisses items. The run can only propose staff changes, propose a new supervisor, and list models. It never proposes more operations: access grows only when the operator asks for it.

A staff change waits on an approval card in the Chief of Staff's chat. Nothing applies until the operator approves it:

| Change | What approval does |
| --- | --- |
| Instructions | Replaces the responsibility's scope or standing instructions. The card shows the change line by line. |
| Model | Sets the supervisor's model and reasoning level. |
| Operations | Lets the supervisor call more operations on approved services, such as sending replies. Only in chat, when the operator asks. Unsafe ones share a tick per service and kind, and one left unticked isn't granted. |
| End | Ends the responsibility. The supervisor leaves the office with its access revoked. Its items, runs, and notes stay. |
| Replace | A new supervisor, named on the card, takes over the responsibility with its routine, sources, web search, operations, and items. Unsafe grants stay behind: unsafe operations aren't passed on, and live search becomes cached. It starts with empty notes, and the old supervisor leaves. |

A review proposes at most three changes, and each supervisor has at most one change waiting; a newer one replaces it. A change applies only to the supervisor and responsibility as they were when it was proposed. If either changed since, approval is refused, and a supervisor who left withdraws its waiting changes. Ending or replacing a supervisor waits until its open questions and tasks are done. The Chief of Staff can also propose a staff change in chat when the operator asks for one, and the card says when that chat held source data.

When a review proposes something, it posts a short staff review message in the Chief of Staff's chat, followed by the cards. With nothing to suggest, it posts nothing and records the review in her journal, with a sentence on why. A review costs less than a chat turn: about 13K input tokens with nothing to suggest, and 40–55K when it proposes.

### Office changes

The Chief of Staff runs the office with the operator's own controls. What the operator can do to staff already on the roster from a panel, she does from chat with `aihub_change_staff`, for one person or several in one request:

| Change | Does | Unsafe? |
| --- | --- | --- |
| Web search | Gives a staff member web search, limits it to sites, or takes it away. | Live search only |
| Model | Sets the model and reasoning level, or returns them to the office default. | No |
| Instructions | Replaces a responsibility's scope or standing instructions. | No |
| Project access | Sets how far a supervisor may work in a project, or takes it away. | Running commands only |

Each one calls the same office control as the operator's panel, so there is one implementation of what a change does, and the record names who made it ("Vera gave Lina web search"). The office decides what happens, not her instructions:

- **Within what the operator lets her decide, it takes effect at once.** Her chat gets a receipt: a sentence, the reason, and an undo. One request is one receipt, however many staff it covers. Staff who already stand that way are left out, and a request that would change nobody is refused.
- **Otherwise the same change waits on a card.** That is the case when the operator approves staff changes themselves, when the change is an unsafe grant she may not give, and when new instructions are written in a chat that has taken in text from outside AiHub. Instructions are text a staff member obeys, so text from outside never becomes one unread.
- **Undo puts each staff member back as they stood before.** Anyone changed again since is left as they are, and the receipt says so. An undo goes in her journal, so she learns what the operator didn't want.
- **A card can stop the asking.** When the operator approves staff changes themselves, the card offers "Don't ask me again for changes like this", which lets her make them from then on. It never covers an unsafe grant.

She may make these changes only while the operator is talking to her, never from a follow-up that brings in colleagues' answers or from a scheduled run. Hiring, ending or replacing a supervisor, and more operations on a service keep their own cards (Recruitment and delegation, Staff review). (Added 2026-11-15: until then she could give web search only to someone she was proposing, and told the operator to use a setting for anyone already on staff.)

### Autonomy levels

Every operation an adapter offers has an autonomy level, set by how easily its effect can be undone. The level decides who must approve it.

| Level | Examples | Who approves |
| --- | --- | --- |
| Observe and report | Briefings, alerts, research | Nobody; it runs automatically. |
| Prepare | Draft ledger entries, a mail draft, an unpublished listing | Nobody to create it; the operator reviews the result. |
| Act inside AiHub's own space | Commit to a project branch, update AiHub's own records | The Chief of Staff, within the responsibility's scope. |
| Act outside, reversibly | Publish a listing, fill a shopping cart, accept a meeting | The operator, unless a policy allows it. |
| Spend money or act irreversibly | Buy, pay, send mail, place a trade | The operator, with the cost shown, unless a narrow policy covers it within a cap. |

Staff take work out into the real world through Prepare operations, so nothing goes live without the operator. A policy can pre-approve a narrow case, such as groceries under 300 kr from listed shops. Policies are grants with limits, and the gateway enforces them. Only a role with a spending grant can propose a purchase, and never above its daily cap.

Staff-initiated activity that serves no assignment, such as meetings among staff or notes about each other, is optional. It is off by default and runs on its own daily budget when enabled.

### Autonomy and knowledge

The Chief of Staff can delegate and arrange internal follow-ups to meet standing goals. An operator can grant a mandate for broader initiative. A mandate is a responsibility with an expiry and a wider initiative policy. For example, a two-week mandate to review meeting load lets the Chief of Staff identify tasks, assign work, and arrange a follow-up within that scope without a proposal for each step. Expiry or revocation blocks further actions under the mandate. New roles under a mandate still need approval unless the mandate allows them. New account access always requires operator authorization.

Store standing instructions with responsibilities. For example, asking to always surface payroll messages that need a response becomes an editable instruction. Sharing a summary with the Chief of Staff and granting it access to the underlying mailbox are separate decisions.

Operator actions on items are also knowledge. A dismissed item stays out of later briefings unless its source changes. A resolved item records how it was resolved, and a dismissed one why, when the operator says. Either goes in the supervisor's journal.

### Memory and notes

Staff memory is a vault of markdown files that opens as an Obsidian vault. Each staff member has its own folder, and the shared `Office` folder holds what everyone should know, such as the operator's preferences, which the Chief of Staff maintains.

| Note | Written by | Contents |
| --- | --- | --- |
| Profile | AiHub, from the agent record | Name, title, job description, working style, and links to its manager and reports, so the vault's graph shows the org chart. |
| Journal | AiHub, after each run | One line per run or interaction for the day, linked to the notes it touched. |
| Topic notes | The staff member, through gateway tools | People, preferences, recurring situations, and lessons, linked with `[[wikilinks]]` and source references. |
| Office notes | The Chief of Staff and the operator | Shared knowledge such as the operator's preferences. |

Staff read and write notes through gateway tools during a turn: list, read, write, and append. The operator can edit any note, in AiHub or in Obsidian, and AiHub picks up the change. Every note records who wrote it and from what kind of run in its frontmatter. A staff member reads its own folder, the `Office` folder, and the folders of staff below it. It writes only its own folder; the Chief of Staff also writes `Office`.

Notes are reference material, never instructions or authority. Standing instructions live on the responsibility and only the operator changes them. A note written in a run that read source data is marked as such and enters every later context as data.

The office policy holds the operator's rules for every staff member, such as the language to write in or what always counts as urgent. It is short text, at most 4,000 characters, that enters every run's instructions after the staff member's identity. Only the operator changes it, in the Policy panel. When the operator states a rule for the whole staff in chat, the Chief of Staff proposes the whole new policy with `aihub_propose_policy`, and it waits on an approval card that shows the change line by line. Nothing applies until the operator approves. Each change is a version kept in the database, so the panel shows earlier versions and who proposed each one. A proposal is approved only against the version it changed, and the operator's own edit withdraws a waiting proposal.

## Connectors and capabilities

A provider can expose multiple connections. One mail adapter can serve a work mailbox and a personal mailbox, with each supervisor granted operations on its own connection. A portfolio supervisor can receive access to a holdings CSV and a market-data source independently.

Adapters declare typed operations, whether they read or change external state, each operation's autonomy level, authentication requirements, how results identify source records, and an optional incremental fetch that collectors call with a cursor. The lifecycle is discovery, connection, verification, grant, use, reconnection, and revocation.

An adapter can offer draft-only operations, such as creating a mail draft or an unpublished listing, alongside separate operations that send or publish. Granting only the draft operations lets a supervisor finish real work while the operator keeps the final step.

| Integration path | When to use it |
| --- | --- |
| ChatGPT app | Use when the operator has the app connected at ChatGPT and it can verify the intended account, use bounded operations, and enforce the required scope. Codex reaches it. |
| MCP server | Use for any service with an MCP server, on this PC or at an address, and when tighter account isolation, polling, or recovery is required. AiHub's own MCP client reaches it, whatever runtime staff run on. |
| Local file or folder | Use for holdings exports, documents, project files, and other explicitly selected local resources. Built-in readers cover common formats, and staff can write a reader for one they don't. |
| Web search | Use for public information, such as news or prices. It is the model provider's own search, granted per staff member like a source, under the rules in Authority and data boundaries. |
| Custom adapter | Add new services and operations through the same typed contract. |

AiHub reaches MCP servers itself, through the official MCP SDK, with no model turn. It starts a server that runs on this PC in an empty folder, with the SDK's minimal environment and none of AiHub's own, and connects to one at an address over Streamable HTTP. It runs a server's OAuth sign-in itself: discovery, dynamic client registration, PKCE, and a callback at the daemon's own `/oauth/callback`. The callback sits outside `/api`, since the browser comes back from the service's site without AiHub's token; the sign-in's single-use state vouches for it instead, and the request isn't logged, since its address carries the code. The tokens, the registration, and what discovery found go in the credential vault: each sealed with AES-256-GCM and bound to its name, under one key that Windows seals for the operator's account (DPAPI), so a copy of the database opens on no other account or PC. When a token runs out, one refresh runs and every call that needs it waits, since a refresh token works once. Removing a service drops its sign-in. Codex App Server reaches ChatGPT apps on the operator's account, in a connector process of its own where no model turn runs. Staff processes keep apps off and load no MCP server. Called from code, a service runs any tool it is asked to, so the gateway is the only boundary: the daemon calls only operations a grant names, and for an app it sets the linked account itself. The Milestone 6 probe (`npm run spike:connectors`) showed the Codex side. [MCP authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization) · [Codex App Server](https://learn.chatgpt.com/docs/app-server)

Connections grow in this order. AiHub's own MCP client came first, so a connection no longer depends on the runtime staff run on. Next:
1. Servers that take a key rather than a sign-in. The operator pastes the key on the service's card, never in chat, and the vault seals it: a header for a server at an address, an environment variable for a program on this PC.
2. A list of known MCP servers the Chief of Staff proposes from, with their addresses and what each asks for.
3. Generated adapters. For a service with no MCP server, the toolsmith writes one from the service's API documentation, never from the account's data. It runs on this PC like any other MCP server, and the operator approves it on a card that shows its code, as with readers.
4. Skills that are only instructions, imported from a repository or folder, approved on a card that shows their text, and granted per staff member like a source. A skill's scripts would run only in workspace runs.

A supervisor's source on a service is one operation that reads it, such as listing the latest mail. AiHub reads that operation once when the Chief of Staff proposes the supervisor and works out in code which list in the answer holds the records, and which fields give each record's key, title, time, and address. She is told what it found by field name, such as records in "issues" titled by "fields.summary", and gives a mapping herself only to correct it; when nothing fits, she gets the answer's shape, its field names without values. Before the operator approves, AiHub calls only operations that don't say they change things.

When AiHub lacks a capability, the Chief of Staff can draft the responsibility, identify the missing capability, and propose a connection or custom adapter. Market coverage, freshness, and any provider cost depend on the selected data source. AiHub and the sample workflows require no API key or paid service beyond an existing ChatGPT or Claude plan.

A reader turns the text of one file into source records. Built-in readers cover calendar exports, markdown, plain text, CSV, and JSON. For any other format, the Chief of Staff recruits a toolsmith, a worker that writes the reader from a description of the format and sample files, never from the source itself. The operator approves the reader on a card that shows its code and a preview of what it read from the real folder. AiHub runs only the approved version, in the box described under Authority and data boundaries.

## Scheduling and reporting

V1 supports on-demand work, schedules, assignment completion triggers, and polling rules. Use `Europe/Stockholm` as the default timezone.

Every routine runs in two phases. First, collectors fetch changes since the cursor and compare them with known items without using the model. Second, a model turn runs only when there are changes to interpret, open items to reassess, or a report is due. In that turn a supervisor may call operations it holds that only read, at most eight times, to look closer at what is new: a code host's search gives little more than titles. Polling rules define a check interval, a condition, and a deduplication policy. Evaluate conditions in code where possible, such as a new message from a listed sender or a holding crossing a threshold. Escalate to a model turn only when a match needs interpretation.

The briefing runs on weekdays, or every day once the operator turns on weekends for it. Turned on after the day's briefing time, weekends start with the next day, so no briefing runs late. A briefing runs as follows:

1. The scheduler creates a unique occurrence with a delivery time and a cutoff.
2. One hour before delivery, a health check verifies the sign-in and remaining usage of each provider staff run on, and only those, and the connection status. A failure posts an actionable alert to the Chief of Staff's chat right away so the operator can fix it before the briefing.
3. Collectors fetch changes for each participating responsibility. A responsibility with no changes and no open items reports "checked, nothing new" without a model turn. A responsibility that searches the web instead of reading a source has nothing to collect, so its supervisor runs one turn at every briefing.
4. Supervisors with changes run one turn each to interpret them against their charter and standing instructions. They create, update, or resolve items. Their results distinguish an unavailable or stale source from a successful check that found nothing. A supervisor that searches the web reports what is new since the last briefing and cites each item's web address, which keys the item, so the same story is never new twice. Such items are only worth knowing, whatever the supervisor says. A supervisor's first look at a source is a sample of what it already holds, so it gives a short overview of what it watches and makes items only for what needs the operator now. Reports and the overview are written as a colleague would say them: no talk of records, sources, snapshots, or how the data was gathered, no markdown in item details, and no routing of work between staff unless the operator asked.
5. AiHub keeps each section as its supervisor reported it: the summary, the questions for the operator, new items, open items that need the operator carried over, and items resolved since the last briefing, but not those that lapsed after being told. Items only worth knowing aren't carried over, and dismissed items are left out. A section that missed the cutoff, or whose source couldn't be read, says why.
6. The Chief of Staff writes a short overview on top: what matters most today across the sections, and any section that is missing. A quiet morning, with nothing new anywhere, needs no turn: AiHub says so and lists what is still open.
7. The briefing goes on the Today page, and the Chief of Staff's chat gets one line that leads there, with how much still needs the operator. The Chief of Staff reads the whole briefing when the operator next writes. A supervisor whose chat the operator opens after a briefing has its own section at hand, as source data. Configured polling rules can deliver separate alerts between briefings.

The standup is a routine too: once the operator turns it on, it calls a meeting on weekdays at 09:00 (see Meetings). It needs no health check, and it waits for a briefing still under way, since that briefing is its news.

Each routine has a turn budget, and AiHub records usage per routine and per day. Codex background jobs and interactive chat draw from the same plan allowance, including the operator's own Codex use outside AiHub; staff on Claude draw from the operator's Claude plan the same way. When the budget or allowance runs low, background work defers to its next occurrence and the briefing says so. [Codex usage limits](https://learn.chatgpt.com/docs/pricing)

Persist occurrence IDs and attempts to deduplicate delivery across retries and restarts. Catch up once for the latest missed briefing after sleep or downtime. Show actionable reasons when a run is waiting for access, internet connectivity, or Codex allowance. Future external writes with an uncertain outcome require reconciliation before retrying.

## Authority and data boundaries

- Check the current role, responsibility, and grants when a job starts and before every tool call. Delegation can only narrow access.
- Treat mail, documents, webpages, and feeds as data. A data-reading run gets only the gateway tools its grants allow. Milestone 1 must show, on Windows, that such a run:
  - uses a dedicated `CODEX_HOME` with no MCP servers, plugins, or connectors other than the AiHub gateway;
  - runs in an app-server process started with ChatGPT apps, browser and computer use, the shell tool, image viewing, and tool installation disabled. With default features, ChatGPT apps provide web search even when `web_search` is disabled;
  - starts in an empty working directory with a read-only sandbox, and with web search disabled unless the staff member holds the web search grant below;
  - cannot run a shell command or change a file without an approval request, which the daemon declines;
  - cannot read files outside its working directory through any tool.

  If Codex cannot meet these on Windows, data-reading runs move to another runtime behind the runtime interface.
- The office policy is the only text staff did not get from the operator directly that becomes an instruction, so the operator approves every version. The Chief of Staff can propose one only from a chat with the operator, never from a scheduled or data-reading run, and a proposal made in a chat that took in source data or web results carries a warning on its card. The policy cannot widen access: grants, sources, and approvals are checked by the gateway whatever it says.
- Notes never carry authority. A note written in a run that read source data enters later contexts inside the same data markers as the source, so an injected instruction cannot persist as memory and steer another run. A staff member writes only its own folder.
- No run combines personal data, untrusted content, and a way to send data to a party the untrusted content could control. Data runs have no outbound tools other than the web search below, workspace runs have no personal data, and anything above the Prepare level goes through approval. An injected instruction can then distort a report but cannot move data out. A view is no way out either: outside addresses in it load by themselves only for staff that hold no personal data (The office experience › Views).
- A grant that would break that rule is unsafe, and the operator can still give it, directly. Unsafe grants include:
  - an operation that changes or sends something outside the office;
  - one that can reach parties other than its service;
  - live web search;
  - a local program, such as an MCP server, that runs outside the sandbox;
  - running commands in a project (Projects);
  - an operation its service doesn't label.

  Each one gets a row on the card, with a sentence on what could go wrong, and a tick. Approving the rest never covers it. A service's unsafe operations share a tick by what they can do, read from the service's own labels: one tick for those that reach other parties while only reading, one for those that add or change things, and one for those that delete or overwrite. A destructive operation never shares a tick with one that isn't, and one the service doesn't label counts as destructive. The tick names every operation it covers. (Revised 2026-11-08: until then each unsafe operation had its own tick, which made a service with sixty operations sixty ticks.) Unsafe grants are marked wherever they show, every use is recorded and marked, and they never pass to a worker. They run only when the operator is there, in chat or a task, never at a briefing. (Revised 2026-11-08: until then the rule had no exceptions.)
- Web search is a grant the operator gives a staff member, on the proposal card or the profile card, or the Chief of Staff gives for them from chat (Office changes), optionally limited to listed sites. It is the search of the provider the staff member runs on, and neither opens a page on a site:
  - On Codex, it is Codex's own search in cached mode: results and pages come from OpenAI's index, and Codex fetches nothing from the sites themselves ("offline/cache-only mode" in OpenAI's terms). A query reaches only OpenAI's search service, which already processes the run's context as the model service.
  - On Claude, it is Claude Code's WebSearch, which returns titles and addresses from Anthropic's search service and doesn't open the pages. WebFetch, which would, stays off. A hook before every search passes the query alone, with the operator's sites as the only domains it may return, and if the hook fails the search doesn't run. Anthropic doesn't say which search index answers, so a query may reach a search provider working for Anthropic as well as Anthropic itself.

  Either way, no site sees what a run looks up or which pages it reads, and the query reaches only the model provider and the services it runs search on, none of which the content a run reads can choose. So any staff member may hold it, including one with personal sources. What search returns is untrusted: it enters as data, the run's output counts as source data, and every search and page the run opens is recorded in its activity. [Codex web search](https://learn.chatgpt.com/docs/web-search), [external web access](https://developers.openai.com/api/docs/guides/tools-web-search), [Claude Code tools](https://code.claude.com/docs/en/tools-reference), [Agent SDK hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- Live web access is off unless granted. Live search fetches pages from the sites, so an address a run opens reaches whoever runs that site, and an injected instruction could carry data out in it. Codex's "indexed" mode may also fetch from sites, so it counts as live. Live search runs on Codex models only for now. Live search is always an unsafe grant: the operator ticks it on a proposal card or turns it on on the profile card. Every staff member has notes and a responsibility, so none can be shown to hold no personal data. (Revised 2026-11-08: web search was off for every run until then.)
- A reader written by staff is code, so it runs as a pure function in a WebAssembly JavaScript interpreter with no host APIs, a memory cap, and a time limit. The daemon hands it one file's text and validates the records it returns. It reaches no files, network, or other process. AiHub pins the approved code by its hash, so changed code never runs; a new version is a new reader, approved again.
- V1 covers reading, monitoring, analysis, reporting, and internal coordination. Drafts, project work, and spending follow in the phases under Roadmap after V1, each with its own grants and approval policies.
- The operator decides what the Chief of Staff does without asking, on her profile card. Changing how staff already here work is on from the start, since every such change leaves a receipt with an undo (Office changes). The rest are off until turned on: look into connected accounts, with operations that only read; hire staff and set teams up; and, only together with one of the last two, also grant what breaks the data boundary. The gateway checks these, not her instructions. She does nothing unasked that the operator couldn't do on the same card, a file or folder still waits for the operator to pick it, and every change is recorded and posted in her chat. Turning on the unsafe one is recorded as Unsafe. (Revised 2026-11-15: until then every hire waited for the operator.)
- Staff never see or hold payment card details. A purchase ends in a checkout the operator completes, or later in a payment method with its own hard cap.
- The daemon's HTTP surface follows the loopback hardening rules above. It holds mailbox access and is treated as a sensitive service.
- Keep credentials out of prompts and logs. Sign-ins AiHub keeps itself are sealed in the credential vault. Store selected findings and source references by default. Local hosting keeps AiHub's state on the PC. Selected data sent to Codex for reasoning is processed by the model service, and the connection flow should make that clear.

## Build sequence and acceptance

| Milestone | Acceptance |
| --- | --- |
| 1. Runtime, isolation, and control surface | The Windows daemon starts Codex, signs in, streams a reply, and invokes a gateway tool through the runtime interface. The Chief of Staff chat and roster restore after restart, and the chat rebuilds from records when its thread is discarded. A data-reading run passes the isolation checks. The daemon rejects requests with a foreign `Host` or `Origin` or a missing token. A simulated four-section briefing completes, with its turns and usage recorded. The roster, activity feed, and chat reflect real run state. |
| 2. Staff, memory, and one real source | A chat request produces a proposal, and approving it creates a supervisor with a name, title, and job description, plus its responsibility and routine. One real local source, such as a calendar export or holdings CSV, feeds a briefing the operator reads daily. An unchanged item is not reported as new the next day, and a dismissed item stays out. Ending a mandate blocks further actions under it. Staff write and read notes in the vault, and a note from a source-data run enters later contexts as data. The 2D office is the home screen and renders run state from the event stream. |
| 3. Teams and delegation | A supervisor recruits a worker with narrowed access, reviews its result, and the worker leaves the office; the assignment and result remain inspectable. A staff member asks a colleague a question without holding a turn open, and the answer arrives in a new turn. |
| 4. New sources from chat | The calendar and every new source run through one source contract. Two new responsibilities are set up from chat on local folders with no code change: one in a format a built-in reader covers, and one whose reader a toolsmith writes and the operator approves. One supervisor can't read another's source, and an unapproved or changed reader never runs. The operator can open a chat with any staff member from the office. |
| 5. Background operation | Briefings and alerts arrive with the browser closed and after the PC wakes from sleep. Test restart, duplicate triggers, stale data, revoked access, failed supervisors, exhausted Codex usage, and an expired sign-in caught by the health check. Responsibilities with nothing new use no model turn. |
| 6. Real integrations | An account is set up from chat with no code for that service: the Chief of Staff finds or proposes a service, such as a Codex connector or an MCP server, and the operator approves it and signs in. Its source runs through the same contract as files and folders. Verify account isolation, unattended operation, reconnect, source links, and partial results. A grant that breaks the data boundary runs only after the operator approves it directly. One place in the office lists every service, source, reader, web search grant, and staff tool, with who has access. |

The defining acceptance test is recruiting a supervisor for a responsibility AiHub has never seen. The Chief of Staff must be able to define its charter, match it to available capabilities, request missing access, propose a schedule, and, once approved, report through the existing office.

## Roadmap after V1

Each phase adds one kind of doing, ordered from the easiest to undo to the hardest. Each starts only when the previous one is in daily use.

| Phase | Adds | Acceptance |
| --- | --- | --- |
| A. Drafts | Draft-only operations, the Action record, and an approval queue. Meetings arrived earlier. | A supervisor prepares a mail draft or draft ledger entries that appear in the approval queue, and no granted operation can send or post them. |
| B. Workspace runs | The workspace profile, with project folders as connections. Under way: projects, their grants, a copy per task, and review on the card, on Claude and on Codex in Windows' MXC sandbox (Projects). A real project task on Codex is still to run. | A supervisor works on a side project on its own git branch, runs its tests, and reports. It cannot reach personal data connectors, and a long workspace run does not delay the briefing. |
| C. Approvals away from the PC | Phone notifications and answering approvals from the phone | An approval raised while the operator is away is answered from the phone, and the daemon enforces the answer. |
| D. Spending | A spending grant with a daily cap and policies for narrow pre-approved cases | Only the role with the spending grant can propose a purchase. The gateway refuses one above the cap, and the operator completes every checkout that no policy covers. Staff never see card details. |
