import { lazy, Suspense, type ComponentType, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Agent } from "@aihub/shared";
import { ActivityLog, ActivityTicker, Toasts } from "./components/Activity.tsx";
import { AccountsDrawer, accountsOf } from "./components/AccountsDrawer.tsx";
import { HireDialog } from "./components/HireDialog.tsx";
import { OfficeFloor } from "./components/office/OfficeFloor.tsx";
import { Rail, type Badge, type Page, type Theme } from "./components/Rail.tsx";
import { SettingsPage, type SettingsSection } from "./components/SettingsPage.tsx";
import { Roster } from "./components/Roster.tsx";
import { DraftWorkspace, DraftShelf } from "./views/Drafts.tsx";
import { ViewFrame } from "./views/LazyViewFrame.tsx";
import reviewStyles from "./views/Decision.module.css";
import { DashboardLink, LedgerLinks } from "./screens/Receipts.tsx";
import type { MandateActions } from "./screens/MandatePage.tsx";
import type { PersonTab } from "./screens/PersonPanel.tsx";
import { IntegrationSetup, type SetupRoute } from "./components/ConnectionChoices.tsx";
import { Integrations } from "./screens/Integrations.tsx";
import { ProvidersSection } from "./screens/ProvidersSection.tsx";
import { RunNotes } from "./screens/RunNotes.tsx";
import type { ReceiptFilter } from "./lib/kontor.ts";
import { TopBar } from "./components/TopBar.tsx";
import { Welcome } from "./components/Welcome.tsx";
import { officeIsNew, skipWelcome, welcomeSkipped } from "./lib/welcome.ts";
import { nameOf, openAssignmentCount } from "./lib/assignments.ts";
import { lookFor } from "./lib/avatar.ts";
import { chatPartner, chatScope, chatsOf, shownConversation } from "./lib/chat.ts";
import { openCount } from "./lib/inbox.ts";
import { runningMeeting } from "./lib/meetings.ts";
import { unsafeRows } from "./lib/access.ts";
import { resolveWikilink } from "./lib/notes.ts";
import { decisionsWaiting, itemsWaiting, type Decision } from "./lib/today.ts";
import { pendingPolicy } from "./lib/policy.ts";
import { asksWaiting } from "./lib/needs.ts";
import { daylightAt } from "./lib/daylight.ts";
import { presenceOf, type Presence } from "./lib/presence.ts";
import { clockShift, paletteFor, parseThemeChoice } from "./lib/theme.ts";
import type { ToastContext } from "./lib/toasts.ts";
import { dashboardsOf, viewsByMessage } from "./lib/views.ts";
import { isActive, rosterOrder } from "./state.ts";
import { useOffice } from "./useOffice.ts";
import { useUiScale } from "./useUiScale.ts";
import { useUnread } from "./useUnread.ts";
import personStyles from "./screens/PersonPanel.module.css";

type Drawer = "chat" | "activity" | "assignments" | null;

/** In development, `?at=22:40` or `?t=night` moves the office's clock, to check it at another hour. */
const CLOCK_SHIFT = import.meta.env.DEV ? clockShift(window.location.search, new Date()) : 0;

/** Presences that count as working in the top bar. */
// Keep the office and welcome fast. An opening drawer suspends only its own contents.
function panel<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  const Screen = lazy(async () => ({ default: await load() }));
  return function Deferred(props: Props) {
    return <Suspense fallback={<div role="status" className="panel-loading">Opening…</div>}>
      <Screen {...props} />
    </Suspense>;
  };
}

const AccessPanel = panel(() => import("./components/AccessPanel.tsx").then(m => m.AccessPanel));
const AssignmentsDrawer = panel(() => import("./components/Assignments.tsx").then(m => m.AssignmentsDrawer));
const ProjectsDrawer = panel(() => import("./components/ProjectsDrawer.tsx").then(m => m.ProjectsDrawer));
const CallMeeting = panel(() => import("./components/CallMeeting.tsx").then(m => m.CallMeeting));
const ChatPanel = panel(() => import("./components/ChatPanel.tsx").then(m => m.ChatPanel));
const ChatsPage = panel(() => import("./components/ChatsPage.tsx").then(m => m.ChatsPage));
const Dashboards = panel(() => import("./components/Dashboards.tsx").then(m => m.Dashboards));
const MeetingPanel = panel(() => import("./components/MeetingPanel.tsx").then(m => m.MeetingPanel));
const NotesView = panel(() => import("./components/NotesView.tsx").then(m => m.NotesView));
const PolicyDrawer = panel(() => import("./components/PolicyDrawer.tsx").then(m => m.PolicyDrawer));
const ProfileCard = panel(() => import("./components/ProfileCard.tsx").then(m => m.ProfileCard));
const TodayItems = panel(() => import("./components/Today.tsx").then(m => m.TodayItems));
const LedgerPage = panel(() => import("./screens/LedgerPage.tsx").then(m => m.LedgerPage));
const MandatePage = panel(() => import("./screens/MandatePage.tsx").then(m => m.MandatePage));
const MandatesPage = panel(() => import("./screens/MandatesPage.tsx").then(m => m.MandatesPage));
const PersonPanel = panel(() => import("./screens/PersonPanel.tsx").then(m => m.PersonPanel));
const TodayPage = panel(() => import("./screens/TodayPage.tsx").then(m => m.TodayPage));

const WORKING: ReadonlySet<Presence> = new Set(["collecting", "working", "reviewing"]);

export function App() {
  const { state, commands, models, officeDefault, workerModel } = useOffice();
  const realNow = useNow(1000);
  // The office's own clock, which a development address can move to another hour (lib/theme.ts).
  const now = realNow + CLOCK_SHIFT;
  useUiScale();
  // The hiring card and the profile card name models, so ask for the list once the session has its
  // token, with the first snapshot. The profile card asks again if this fails.
  const loaded = state.loaded;
  useEffect(() => {
    if (loaded) commands.loadModels().catch(() => undefined);
  }, [commands, loaded]);
  const [page, setPage] = useState<Page>(() => window.matchMedia("(max-width: 680px)").matches ? "today" : "office");
  const [drawer, setDrawer] = useState<Drawer>(null);
  // The chat the drawer or the Chats page shows. Null shows the Chief of Staff's general chat.
  const [chatId, setChatId] = useState<string | null>(null);
  // The Chats page shows the form for calling a meeting in place of a chat.
  const [calling, setCalling] = useState(false);
  // The profile card, from a person's panel: their name, look, model and access.
  const [profileId, setProfileId] = useState<string | null>(null);
  // The person whose panel is open beside the page, its tab, and the chat it shows.
  const [personId, setPersonId] = useState<string | null>(null);
  const [personTab, setPersonTab] = useState<PersonTab>("talk");
  const [personChatId, setPersonChatId] = useState<string | null>(null);
  // The mandate the Mandates page shows, or null for the list; and a holder to start a new one for.
  const [mandateId, setMandateId] = useState<string | null>(null);
  const [newMandateFor, setNewMandateFor] = useState<string | null>(null);
  // What the Ledger opens filtered by, such as from a person's panel.
  const [dashboardId, setDashboardId] = useState<string | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState<ReceiptFilter>({});
  // The floor shows everyone already, so the staff list starts closed and the floor gets the room.
  const [hiring, setHiring] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [notePath, setNotePath] = useState<string | null>(null);
  const [notesTab, setNotesTab] = useState<"note" | "graph">("note");
  // A responsibility the Today page opens at, from a pod's sign.
  const [todayFocus, setTodayFocus] = useState<string | null>(null);
  // The staff member the Access panel shows alone, from a profile card's link.
  const [accessFocus, setAccessFocus] = useState<string | null>(null);
  // The section Settings shows. Null picks one: where something waits for the operator, or the first.
  const [setupRoute, setSetupRoute] = useState<SetupRoute>();
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  // A message a dashboard's button puts in a chat box, for the operator to edit or send.
  const [prefill, setPrefill] = useState<{ conversationId: string; text: string; key: number } | null>(null);
  const [theme, setTheme] = useTheme(now);

  const roster = useMemo(() => rosterOrder(state.agents), [state.agents]);
  const chief = state.agents.find((agent) => agent.role === "chief_of_staff") ?? null;
  const chiefChat = chief ? (state.conversations.find((conversation) => conversation.agentId === chief.id && conversation.kind === "general") ?? null) : null;
  const chat = shownConversation(state.conversations, chief?.id ?? null, chatId);
  const lastSeen = useLastSeen(state.agents);
  const chiefLook = useMemo(() => (chief ? lookFor(chief.avatar) : null), [chief?.avatar]);
  const partner = chat ? chatPartner(chat, state.agents, lastSeen) : null;
  const chatMessages = chat ? (state.messages[chat.id] ?? []) : [];
  // Replies stream into whichever chat is open.
  const streaming = useMemo(() => Object.values(state.streaming).filter((reply) => reply.conversationId === chat?.id), [state.streaming, chat?.id]);
  const onChatsPage = page === "chats";
  const drawerChatOpen = drawer === "chat" && !onChatsPage;
  const visibleChat = (drawerChatOpen || (onChatsPage && !calling)) && chat ? chat : null;
  const person = state.agents.find((agent) => agent.id === personId) ?? null;
  const personChat = person
    ? (state.conversations.find((conversation) => conversation.id === personChatId && conversation.agentId === person.id) ??
      state.conversations.find((conversation) => conversation.agentId === person.id && conversation.kind === "general") ??
      null)
    : null;
  const unread = useUnread(state.conversations, state.messages, personChat && personTab === "talk" ? personChat.id : (visibleChat?.id ?? null));
  const totalUnread = useMemo(() => [...unread.values()].reduce((sum, count) => sum + count, 0), [unread]);
  // Briefings, proposals and notices arrive in the Chief of Staff's chats. Meetings she chairs count on the Chats page.
  const chiefUnread = useMemo(
    () =>
      state.conversations
        .filter((conversation) => conversation.agentId === chief?.id && conversation.kind !== "meeting")
        .reduce((sum, conversation) => sum + (unread.get(conversation.id) ?? 0), 0),
    [state.conversations, chief?.id, unread],
  );
  const chiefOpen = drawerChatOpen && chat !== null && chat.kind !== "meeting" && chat.agentId === chief?.id;
  const partnerChats = useMemo(() => (partner ? chatsOf(partner.agent.id, state.conversations, state.messages) : []), [partner, state.conversations, state.messages]);
  const inbox = useMemo(() => openCount(state.items), [state.items]);
  const waiting = useMemo(() => itemsWaiting(state.items), [state.items]);
  const { meetings, proposals, staffChanges, changes, policies, services, messages } = state;
  const decisions = useMemo(
    () => decisionsWaiting({ meetings, proposals, staffChanges, changes, policies, services, messages }, models),
    [meetings, proposals, staffChanges, changes, policies, services, messages, models],
  );
  const asks = useMemo(() => asksWaiting(state.asks), [state.asks]);
  // Everything that waits for the operator: asks, decisions in the Chief of Staff's chat, and items.
  const needsYou = asks.length + decisions.length + waiting.length;
  const reviews = useMemo(() => {
    const linked = Object.values(state.views).filter(v => v.decisionItemId).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
    return waiting.flatMap(item => {
      const view = linked.find(v => v.decisionItemId === item.id);
      return view ? [{ item, view }] : [];
    }).sort((a, b) => Number(b.item.responsibilityId === todayFocus) - Number(a.item.responsibilityId === todayFocus));
  }, [waiting, state.views, todayFocus]);
  const floorCounts = useMemo(() => {
    let supervisors = 0;
    let helpers = 0;
    let working = 0;
    for (const agent of state.agents) {
      if (agent.role === "supervisor") supervisors += 1;
      if (agent.role === "worker") helpers += 1;
      if (WORKING.has(presenceOf(agent, state.runs, now))) working += 1;
    }
    return { supervisors, helpers, working };
  }, [state.agents, state.runs, now]);
  const asksEveryTime = !state.chiefPermissions.manageStaff;
  const changeCards = useMemo(
    () => ({ changes, asksEveryTime, approve: commands.approveChange, decline: commands.declineChange, undo: commands.undoChange }),
    [changes, asksEveryTime, commands],
  );
  const briefingViews = useMemo(
    () => (state.briefing ? Object.values(state.views).filter((view) => view.messageId === state.briefing!.messageId) : []),
    [state.views, state.briefing],
  );
  const openAssignments = useMemo(() => openAssignmentCount(state.assignments), [state.assignments]);
  const profile = state.agents.find((agent) => agent.id === profileId) ?? null;
  // A staff review in progress, from its run.
  const reviewRunning = Object.values(state.runs).some((run) => run.kind === "review" && isActive(run));
  const messageViews = useMemo(() => viewsByMessage(state.views), [state.views]);
  const dashboards = useMemo(() => dashboardsOf(state.views), [state.views]);
  const viewActions = useMemo(() => ({ resolve: commands.resolve, dismiss: commands.dismiss }), [commands]);
  const clearPrefill = useCallback(() => setPrefill(null), []);
  const unsafeCount = useMemo(() => unsafeRows(state.services, state.serviceGrants, state.agents).length, [state.services, state.serviceGrants, state.agents]);
  const serviceActions = useMemo(
    () => ({ approve: commands.approveService, decline: commands.declineService, signIn: commands.signInService, refresh: commands.refreshService, answerLook: commands.answerLook }),
    [commands],
  );
  const teamActions = useMemo(() => ({ approve: commands.approveTeam, decline: commands.declineTeam }), [commands]);
  const toastContext = useMemo<ToastContext>(
    () => ({
      runKind: (runId) => state.runs[runId]?.kind,
      cardsInView: visibleChat !== null && visibleChat.kind !== "meeting" && visibleChat.agentId === chief?.id,
      meetingInView: visibleChat?.kind === "meeting",
    }),
    [state.runs, visibleChat, chief?.id],
  );
  const accountsWaiting = accountsOf(state.runtime).filter((account) => account.inUse && !account.signedIn).length;
  const policyPending = pendingPolicy(state.policies) !== null;
  // What waits for the operator in Settings, by section, and summed on the rail.
  const settingsBadges = useMemo<Partial<Record<SettingsSection, Badge>>>(
    () => ({
      ...(accountsWaiting > 0 && { models: { count: accountsWaiting, tone: "ask", label: `${accountsWaiting} signed out` } }),
      ...(unsafeCount > 0 && { access: { count: unsafeCount, tone: "ask", label: `${unsafeCount} unsafe grant${unsafeCount === 1 ? "" : "s"}` } }),
      ...(policyPending && { policy: { count: 1, tone: "ask", label: "a proposed change waits for you" } }),
    }),
    [accountsWaiting, unsafeCount, policyPending],
  );
  const settingsWaiting = useMemo(() => {
    const badges = Object.values(settingsBadges);
    return { count: badges.reduce((sum, badge) => sum + badge.count, 0), label: badges.map((badge) => badge.label).join(", ") };
  }, [settingsBadges]);

  // Workers who have left still have names: their assignments keep them.
  const agentName = useCallback(
    (agentId: string | null) => (agentId ? (nameOf(agentId, state.agents, state.assignments) ?? agentId) : "Kontor"),
    [state.agents, state.assignments],
  );

  const goTo = useCallback((next: Page) => {
    setPage(next);
    if (next !== "today") setTodayFocus(null);
    if (next !== "mandates") setNewMandateFor(null);
    // A person's panel belongs to the page it opened on.
    setPersonId(null);
    // The Chats page shows the chat the drawer had; one place is enough.
    if (next === "chats") setDrawer((current) => (current === "chat" ? null : current));
  }, []);

  /** Opens Settings at one of its sections. */
  const openSettings = useCallback(
    (section: SettingsSection) => {
      setSettingsSection(section);
      setProfileId(null);
      goTo("settings");
    },
    [goTo],
  );
  const openAccess = useCallback(
    (agentId: string | null) => {
      setAccessFocus(agentId);
      openSettings("access");
    },
    [openSettings],
  );

  const openNote = useCallback(
    (path: string) => {
      setProfileId(null);
      setNotePath(path);
      setNotesTab("note");
      goTo("notes");
    },
    [goTo],
  );

  /** Shows a chat where chats are on screen: the Chats page if it is open, else the drawer. A meeting opens full screen. */
  const showChat = useCallback(
    (conversationId: string | null) => {
      setChatId(conversationId);
      setProfileId(null);
      setPersonId(null);
      setCalling(false);
      if (conversationId?.startsWith("meeting-")) goTo("chats");
      else if (!onChatsPage) setDrawer("chat");
    },
    [onChatsPage, goTo],
  );

  const openChiefChat = useCallback(() => showChat(null), [showChat]);

  /** Opens a person's panel beside the page, on their conversation. It takes the place of a chat drawer. */
  const openPerson = useCallback((agentId: string, tab: PersonTab = "talk") => {
    setPersonId(agentId);
    setPersonTab(tab);
    setPersonChatId(null);
    setDrawer((current) => (current === "chat" ? null : current));
  }, []);

  const openMandate = useCallback(
    (id: string | null) => {
      setMandateId(id);
      goTo("mandates");
    },
    [goTo],
  );

  const openLedger = useCallback(
    (filter: ReceiptFilter = {}) => {
      setLedgerFilter(filter);
      goTo("ledger");
    },
    [goTo],
  );

  const mandateActions = useMemo<MandateActions>(
    () => ({
      update: commands.updateMandate,
      setRunning: commands.setMandateRunning,
      run: commands.runMandate,
      undo: commands.undoReceipt,
      answer: commands.answerAsk,
    }),
    [commands],
  );

  // A person's panel opens on their chat, which starts the first time it is needed.
  const personNeedsChat = person !== null && !state.conversations.some((conversation) => conversation.agentId === person.id && conversation.kind === "general");
  useEffect(() => {
    if (personNeedsChat && personId) commands.openChat(personId).catch(() => undefined);
  }, [personNeedsChat, personId, commands]);

  // A person who leaves the office takes their panel with them.
  useEffect(() => {
    if (personId && state.loaded && !state.agents.some((agent) => agent.id === personId)) setPersonId(null);
  }, [personId, state.agents, state.loaded]);

  /** Opens where a decision waits: the meeting, the policy in Settings, or the chat with its card. */
  const openDecision = useCallback(
    (decision: Decision) => {
      if (decision.kind === "policy") openSettings("policy");
      else showChat(decision.conversationId);
    },
    [showChat, openSettings],
  );

  /** Opens the operator's general chat with anyone on staff, starting it if there is none yet. */
  const openChatWith = useCallback(
    async (agentId: string) => {
      const conversation =
        state.conversations.find((candidate) => candidate.agentId === agentId && candidate.kind === "general") ?? (await commands.openChat(agentId));
      showChat(conversation.id);
      return conversation;
    },
    [state.conversations, commands, showChat],
  );

  const startTopic = useCallback(
    async (agentId: string) => {
      const conversation = await commands.startTopic(agentId);
      showChat(conversation.id);
    },
    [commands, showChat],
  );

  /** Opens a chat with a message in the box, unsent: the author's, or the Chief of Staff's once the author has left. */
  const askStaff = useCallback(
    (agentId: string, text: string) => {
      const target = state.agents.some((agent) => agent.id === agentId) ? agentId : chief?.id;
      if (!target) return;
      openChatWith(target).then(
        (conversation) => setPrefill((current) => ({ conversationId: conversation.id, text, key: (current?.key ?? 0) + 1 })),
        () => undefined,
      );
    },
    [state.agents, chief?.id, openChatWith],
  );

  // Wikilinks in chat resolve as the staff member would: its folder, then Office, then anyone's.
  const chatLinkFrom = useMemo(() => ({ ownerId: partner?.agent.id ?? chief?.id ?? null }), [partner?.agent.id, chief?.id]);
  const resolveChatLink = useCallback(
    (target: string) => {
      const found = resolveWikilink(target, chatLinkFrom, state.notes);
      return { exists: found !== null, title: found?.path };
    },
    [chatLinkFrom, state.notes],
  );
  const openChatLink = useCallback(
    (target: string) => {
      const found = resolveWikilink(target, chatLinkFrom, state.notes);
      if (found) openNote(found.path);
    },
    [chatLinkFrom, state.notes, openNote],
  );

  // A new office opens on the Chief of Staff, until the operator writes to her, hires, or looks around first.
  const [lookingAround, setLookingAround] = useState(welcomeSkipped);
  const firstEncounter = chief !== null && !lookingAround && officeIsNew(state);
  const signInActions = useMemo(() => ({ onSignIn: commands.signInAccount, onSubmitCode: commands.submitAccountCode, onCancel: commands.cancelAccountSignIn }), [commands]);
  /** Sends the first message, and lands in the office with the Chief of Staff's chat open beside it. */
  const sendFirst = useCallback(
    async (text: string, upload?: import("@aihub/shared").ChatUpload) => {
      if (!chief) return;
      const conversation = chiefChat ?? (await commands.openChat(chief.id));
      await commands.send(conversation.id, text, upload);
      setPage("office");
      setChatId(null);
      setDrawer("chat");
    },
    [chief, chiefChat, commands],
  );

  // Escape closes the drawer, then the person's panel. The profile dialog handles its own Escape.
  // Ctrl+K (Cmd+K) opens the Chief of Staff's chat from anywhere, with the cursor in its box.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (page === "chats") {
          setCalling(false);
          setChatId(null);
        } else openChiefChat();
        return;
      }
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open], [role='dialog'], [role='listbox'], [role='menu']")) return;
      if (drawer) setDrawer(null);
      else if (personId) setPersonId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer, personId, page, openChiefChat]);

  if (!state.loaded) {
    return (
      <div className="app app-loading">
        <main className="loading">
          {state.error ? (
            <div className="card notice-error" role="alert">
              <h2>Can't reach the office</h2>
              <p>{state.error}</p>
              <p className="muted">
                Trying again in a moment. Start the daemon with <code>npm run dev</code> if it isn't running.
              </p>
            </div>
          ) : (
            <div className="loading-door" role="status">
              <span className="loading-dot" />
              <p className="muted">Unlocking the office…</p>
            </div>
          )}
        </main>
      </div>
    );
  }

  if (firstEncounter && chief) {
    return (
      <>
        {state.error && (
          <p className="banner welcome-banner" role="status">
            {/[.!?…]$/.test(state.error) ? state.error : `${state.error}.`} Trying again…
          </p>
        )}
        <Welcome
          chief={chief}
          accounts={accountsOf(state.runtime)}
          models={models}
          officeDefault={officeDefault}
          onDefault={commands.setOfficeDefault}
          onChiefModel={model => commands.setModel(chief.id, { model, effort: null })}
          onReload={commands.loadModels}
          signIn={signInActions}
          onSend={sendFirst}
          onSkip={() => {
            skipWelcome();
            setLookingAround(true);
          }}
        />
      </>
    );
  }

  const togglePanel = (panel: Exclude<Drawer, "chat" | null>) => setDrawer((current) => (current === panel ? null : panel));
  // Settings opens where something waits for the operator, unless they picked a section.
  const shownSection: SettingsSection = settingsSection ?? (Object.keys(settingsBadges)[0] as SettingsSection | undefined) ?? "general";
  const closeSettings = () => goTo("office");
  // The Chief of Staff's chat, from the rail: beside the page, or picked on the Chats page.
  const chiefShown = chiefOpen || (onChatsPage && !calling && chat !== null && chat.kind === "general" && chat.agentId === chief?.id);
  const personOf = (agentId: string) => state.agents.find((agent) => agent.id === agentId) ?? lastSeen.get(agentId) ?? null;
  const chatPanel = (variant: "drawer" | "page") =>
    chat?.kind === "meeting" ? (
      <MeetingPanel
        key={chat.id}
        conversation={chat}
        meeting={state.meetings.find((meeting) => meeting.id === chat.id) ?? null}
        messages={chatMessages}
        runs={state.runs}
        streaming={streaming}
        personOf={personOf}
        onSay={(text) => commands.sayInMeeting(chat.id, text)}
        onApprove={(outcomeId) => commands.approveMeeting(chat.id, outcomeId)}
        onEnd={() => commands.endMeeting(chat.id)}
        onOpenProfile={openPerson}
        resolveLink={resolveChatLink}
        onOpenLink={openChatLink}
      />
    ) : chat && partner ? (
      <ChatPanel
        key={chat.id}
        variant={variant}
        agent={partner.agent}
        present={partner.present}
        conversation={chat}
        chats={partnerChats}
        unread={unread}
        messages={chatMessages}
        runs={state.runs}
        streaming={streaming}
        meetings={state.meetings}
        onOpenMeeting={showChat}
        briefing={state.briefing}
        onOpenToday={() => {
          setDrawer(null);
          goTo("today");
        }}
        proposals={state.proposals}
        teams={state.teams}
        teamActions={teamActions}
        policies={state.policies}
        staffChanges={state.staffChanges}
        changeCards={changeCards}
        models={models}
        readers={state.readers}
        services={state.services}
        serviceActions={serviceActions}
        scope={chatScope(partner.agent)}
        back={chief && chiefChat && chat.agentId !== chief.id ? { name: chief.name, unread: chiefUnread } : null}
        onBack={openChiefChat}
        onSelectChat={showChat}
        onNewTopic={() => startTopic(partner.agent.id)}
        onRename={(title) => commands.renameTopic(chat.id, title)}
        attachmentsEnabled={!state.sampleOffice}
        onSend={(text, upload) => commands.send(chat.id, text, upload)}
        onPreview={commands.preview}
        onApprove={commands.approve}
        onDecline={commands.decline}
        onApprovePolicy={commands.approvePolicy}
        onDeclinePolicy={commands.declinePolicy}
        onApproveStaffChange={commands.approveStaffChange}
        onDeclineStaffChange={commands.declineStaffChange}
        onExpand={() => goTo("chats")}
        onClose={() => setDrawer(null)}
        onOpenProfile={() => setProfileId(partner.agent.id)}
        resolveLink={resolveChatLink}
        onOpenLink={openChatLink}
        views={messageViews}
        items={state.items}
        viewActions={viewActions}
        nameOf={agentName}
        prefill={prefill && prefill.conversationId === chat.id ? prefill : null}
        onPrefilled={clearPrefill}
        runNotes={runNotes}
      />
    ) : (
      <aside className={variant === "page" ? "chat-page" : "drawer chat-drawer"} aria-label="Chat">
        <p className="empty">Nobody is on staff to chat with yet.</p>
      </aside>
    );

  /** What a run did, under its last message in any chat: its receipts, each with its undo. */
  const runNotes = (runId: string) => {
    const done = state.receipts.filter((receipt) => receipt.runId === runId);
    if (!done.length && !dashboards.some(d => d.runId === runId)) return null;
    return <><DashboardLink runId={runId} />{done.length > 0 && <RunNotes receipts={done} onUndo={commands.undoReceipt} />}</>;
  };

  /** The conversation in a person's panel: their chat, with what each run did written under it. */
  const personConversation = (agent: Agent) => {
    if (!personChat) return <p className="empty">Opening the chat with {agent.name}…</p>;
    const messages = state.messages[personChat.id] ?? [];
    return (
      <ChatPanel
        key={personChat.id}
        variant="embedded"
        className={personStyles.embeddedChat}
        agent={agent}
        present
        conversation={personChat}
        chats={chatsOf(agent.id, state.conversations, state.messages)}
        unread={unread}
        messages={messages}
        runs={state.runs}
        streaming={Object.values(state.streaming).filter((reply) => reply.conversationId === personChat.id)}
        meetings={state.meetings}
        onOpenMeeting={showChat}
        briefing={state.briefing}
        onOpenToday={() => goTo("today")}
        proposals={state.proposals}
        teams={state.teams}
        teamActions={teamActions}
        policies={state.policies}
        staffChanges={state.staffChanges}
        changeCards={changeCards}
        models={models}
        readers={state.readers}
        services={state.services}
        serviceActions={serviceActions}
        scope={chatScope(agent)}
        back={null}
        onBack={openChiefChat}
        onSelectChat={setPersonChatId}
        onNewTopic={async () => setPersonChatId((await commands.startTopic(agent.id)).id)}
        onRename={(title) => commands.renameTopic(personChat.id, title)}
        attachmentsEnabled={!state.sampleOffice}
        onSend={(text, upload) => commands.send(personChat.id, text, upload)}
        onPreview={commands.preview}
        onApprove={commands.approve}
        onDecline={commands.decline}
        onApprovePolicy={commands.approvePolicy}
        onDeclinePolicy={commands.declinePolicy}
        onApproveStaffChange={commands.approveStaffChange}
        onDeclineStaffChange={commands.declineStaffChange}
        onExpand={() => {
          setChatId(personChat.id);
          setPersonId(null);
          goTo("chats");
        }}
        onClose={() => setPersonId(null)}
        onOpenProfile={() => setProfileId(agent.id)}
        resolveLink={resolveChatLink}
        onOpenLink={openChatLink}
        views={messageViews}
        items={state.items}
        viewActions={viewActions}
        nameOf={agentName}
        prefill={prefill && prefill.conversationId === personChat.id ? prefill : null}
        onPrefilled={clearPrefill}
        runNotes={runNotes}
      />
    );
  };

  // Staff who have left keep their chats, readable, under their names as last known.
  const departed = [...new Set(state.conversations.map((conversation) => conversation.agentId))]
    .filter((agentId) => !state.agents.some((agent) => agent.id === agentId))
    .map((agentId) => chatPartner(state.conversations.find((conversation) => conversation.agentId === agentId && conversation.kind === "general") ?? state.conversations.find((conversation) => conversation.agentId === agentId)!, state.agents, lastSeen).agent);

  return (
    <LedgerLinks.Provider value={{ dashboards, drafts: state.drafts, runs: state.runs, mandates: state.mandates, followUp: askStaff,
      openDashboard: id => { setDashboardId(id); setDrawer(null); goTo("dashboards"); } }}>
    <IntegrationSetup.Provider value={state.sampleOffice ? null : route => {
      setDrawer(null);
      setSetupRoute(route);
      openSettings("integrations");
    }}>
    <DraftWorkspace drafts={state.drafts}>
    <div className={`app${drawer ? " with-drawer" : ""}`}>
      <Rail
        page={page}
        onPage={goTo}
        onIntegrations={state.sampleOffice ? undefined : () => { setSetupRoute(undefined); setDrawer(null); openSettings("integrations"); }}
        today={{ waiting: needsYou }}
        unread={totalUnread - chiefUnread}
        assignments={openAssignments}
        assignmentsOpen={drawer === "assignments"}
        onToggleAssignments={() => togglePanel("assignments")}
        settings={settingsWaiting}
      />
      <div className="app-column">
        <TopBar sample={state.sampleOffice}
          floor={page === "office" ? { rosterOpen, onToggleRoster: () => setRosterOpen((open) => !open), ...floorCounts } : null}
          waiting={{ count: needsYou, onOpen: () => goTo("today") }}
          spending={state.spending}
          chief={
            chief && {
              name: chief.name,
              look: chiefLook,
              open: chiefShown,
              unread: chiefUnread,
              // On the Chats page the chat is already there: this picks the Chief of Staff's.
              onToggle: () => {
                setPersonId(null);
                if (onChatsPage) {
                  setCalling(false);
                  setChatId(null);
                } else if (chiefOpen) setDrawer(null);
                else openChiefChat();
              },
            }
          }
          runtime={state.runtime}
          onOpenAccounts={() => openSettings("models")}
          connection={state.connection}
          error={state.error}
          sources={state.connections}
          now={now}
        />
        {state.error && (
          <p className="banner" role="status">
            {/[.!?…]$/.test(state.error) ? state.error : `${state.error}.`} Trying again…
          </p>
        )}

        <div className="stage">
          {page === "office" && rosterOpen && (
            <Roster entries={roster} runs={state.runs} now={now} selectedId={personId} onSelect={openPerson} onClose={() => setRosterOpen(false)} />
          )}
          <main className="main" id="main">
            <Toasts entries={state.activity} loaded={state.loaded} agentName={agentName} context={toastContext} onOpenLog={() => setDrawer("activity")} onOpenToday={() => goTo("today")} />
            {page === "office" && (
              <OfficeFloor
                state={state}
                now={now}
                decisions={decisions.length}
                selectedId={personId}
                onSelectAgent={openPerson}
                onOpenChat={openChiefChat}
                onHire={() => setHiring(true)}
                onOpenToday={(responsibilityId) => {
                  goTo("today");
                  setTodayFocus(responsibilityId ?? null);
                }}
                onOpenMeeting={showChat}
              />
            )}
            {page === "today" && (
              <TodayPage
                tour={state.sampleOffice && chief && <section className={reviewStyles.tour}>
                  <strong>Try the sample office</strong>
                  <p>Review Mia’s message. Choose a time, edit the reply and save it locally. Undo is in the Ledger.</p>
                  <p>Ask {chief.name} the same question after each decision to see how the answer changes.</p>
                  <button className="button" onClick={() => askStaff(chief.id, "What needs me?")}>What needs me?</button>
                </section>}
                itemCount={waiting.length} reviewCount={reviews.length}
                asks={state.asks}
                receipts={state.receipts}
                mandates={state.mandates}
                responsibilities={state.responsibilities}
                agents={state.agents}
                runs={state.runs}
                spending={state.spending}
                decisions={decisions}
                chiefName={chief?.name ?? "the Chief of Staff"}
                now={now}
                nameOf={agentName}
                onAnswer={commands.answerAsk}
                onUndo={commands.undoReceipt}
                onSelectAgent={openPerson}
                onOpenDecision={openDecision}
                onOpenLedger={() => openLedger()}
                onOpenMandate={openMandate}
              >
                <DraftShelf />
                {reviews.map(({ item, view }, index) => {
                  const content = <>
                    <p>{item.detail}</p>
                    {item.link && <a target="_blank" rel="noopener noreferrer" href={item.link}>Open source record</a>}
                    <ViewFrame view={view} items={state.items} actions={{ resolve: commands.resolve, dismiss: commands.dismiss, ask: text => askStaff(view.agentId, text) }} />
                    <div className={reviewStyles.row}>
                      <button className="link-button" onClick={() => askStaff(view.agentId, `About "${item.title}": `)}>Ask {agentName(view.agentId)}</button>
                      <button className="link-button" onClick={() => void commands.dismiss(item.id)}>Dismiss item</button>
                    </div>
                  </>;
                  return index === 0 ? <article key={view.id} className={reviewStyles.panel}>
                    <small>{agentName(view.agentId)} · {item.urgency === "urgent" ? "Urgent" : "For review"}</small>
                    <h3>{item.title}</h3>{content}
                  </article> : <details key={view.id} className={reviewStyles.panel}>
                    <summary>{item.title} · {agentName(view.agentId)}</summary>{content}
                  </details>;
                })}
                <TodayItems
                  items={state.items}
                  waiting={waiting.filter(item => !reviews.some(review => review.item.id === item.id))}
                  responsibilities={state.responsibilities}
                  agents={state.agents}
                  chief={chief}
                  briefing={state.briefing}
                  views={briefingViews}
                  routines={state.routines}
                  now={now}
                  focus={todayFocus}
                  nameOf={agentName}
                  onDismiss={commands.dismiss}
                  onResolve={commands.resolve}
                  onDiscuss={askStaff}
                  onSelectAgent={openPerson}
                />
              </TodayPage>
            )}
            {page === "mandates" &&
              (() => {
                const shown = mandateId ? state.mandates.find((mandate) => mandate.id === mandateId) : undefined;
                return shown ? (
                  <MandatePage
                    key={shown.id}
                    mandate={shown}
                    agents={state.agents}
                    spaces={state.spaces}
                    responsibilities={state.responsibilities}
                    receipts={state.receipts}
                    asks={state.asks}
                    runs={state.runs}
                    connections={state.connections}
                    services={state.services}
                    projects={state.projects}
                    models={models}
                    chief={chief}
                    now={now}
                    nameOf={agentName}
                    actions={mandateActions}
                    onBack={() => setMandateId(null)}
                    onTalk={(agentId) => openPerson(agentId, "talk")}
                    onOpenProfile={setProfileId}
                    onSelectAgent={openPerson}
                  />
                ) : (
                  <MandatesPage
                    key={newMandateFor ?? "list"}
                    mandates={state.mandates}
                    spaces={state.spaces}
                    agents={state.agents}
                    responsibilities={state.responsibilities}
                    nameOf={agentName}
                    newFor={newMandateFor}
                    onOpen={(id) => {
                      setNewMandateFor(null);
                      setMandateId(id);
                    }}
                    onCreate={commands.createMandate}
                  />
                );
              })()}
            {page === "ledger" && (
              <LedgerPage
                receipts={state.receipts}
                agents={state.agents}
                mandates={state.mandates}
                responsibilities={state.responsibilities}
                spending={state.spending}
                now={now}
                initial={ledgerFilter}
                nameOf={agentName}
                onUndo={commands.undoReceipt}
                onSelectAgent={openPerson}
              />
            )}
            {page === "chats" && (
              <ChatsPage
                staff={roster.map((entry) => entry.agent)}
                departed={departed}
                conversations={state.conversations}
                meetings={state.meetings}
                messages={state.messages}
                unread={unread}
                selectedId={calling ? null : (chat?.id ?? null)}
                onSelect={(conversationId) => {
                  setCalling(false);
                  setChatId(conversationId);
                }}
                calling={calling}
                onCallMeeting={() => setCalling(true)}
                onOpenGeneral={(agentId) => void openChatWith(agentId).catch(() => undefined)}
                onNewTopic={(agentId) => void startTopic(agentId).catch(() => undefined)}
              >
                {calling ? (
                  <CallMeeting
                    supervisors={roster.map((entry) => entry.agent).filter((agent) => agent.role === "supervisor")}
                    chief={chief}
                    running={runningMeeting(state.meetings)}
                    onCall={commands.callMeeting}
                    onCalled={(meeting) => showChat(meeting.id)}
                    onOpenRunning={showChat}
                    onCancel={() => setCalling(false)}
                  />
                ) : (
                  chatPanel("page")
                )}
              </ChatsPage>
            )}
            {page === "dashboards" && (
              <Dashboards key={dashboardId} initialId={dashboardId}
                dashboards={dashboards}
                items={state.items}
                now={now}
                nameOf={agentName}
                onAsk={askStaff}
                onResolve={commands.resolve}
                onDismiss={commands.dismiss}
                onData={commands.viewData}
                onRemove={commands.removeDashboard}
              />
            )}
            {page === "notes" && (
              <NotesView
                notes={state.notes}
                agents={roster.map((entry) => entry.agent)}
                openPath={notePath}
                tab={notesTab}
                now={now}
                onOpen={setNotePath}
                onTab={setNotesTab}
                onSave={commands.saveNote}
                onSelectAgent={openPerson}
              />
            )}
            {page === "settings" && (
              <SettingsPage
                section={shownSection}
                onSection={section => { setSetupRoute(undefined); setSettingsSection(section); }}
                badges={settingsBadges}
                theme={theme}
                onTheme={setTheme}
              >
                {shownSection === "policy" && (
                  <PolicyDrawer policies={state.policies} agentName={agentName} onSave={commands.savePolicy} onOpenProposal={openChiefChat} onClose={closeSettings} />
                )}
                {shownSection === "integrations" && (state.sampleOffice
                  ? <p>Connect accounts and MCP servers in your live office. This sample stays offline.</p>
                  : <Integrations initial={setupRoute} services={state.services} actions={serviceActions}
                      grants={state.serviceGrants} agents={state.agents} nameOf={agentName} onRemove={commands.removeService}
                      onAccess={() => openAccess(null)} />)}
                {shownSection === "access" && (
                  <AccessPanel
                    services={state.services}
                    grants={state.serviceGrants}
                    connections={state.connections}
                    readers={state.readers}
                    agents={state.agents}
                    focusId={accessFocus}
                    onFocus={setAccessFocus}
                    agentName={agentName}
                    onSelectAgent={openPerson}
                    onRevokeGrant={commands.revokeServiceGrant}
                    onRevokeSource={commands.revokeSource}
                    onSetWeb={commands.setWeb}
                    onSetTrustedDeveloper={commands.setTrustedDeveloper}
                    onSignIn={commands.signInService}
                    onRefresh={commands.refreshService}
                    onRemove={commands.removeService}
                    onAnswerLook={commands.answerLook}
                    chiefName={chief?.name ?? "The Chief of Staff"}
                    chiefLooksUnasked={state.chiefPermissions.lookIntoAccounts}
                    onClose={closeSettings}
                  />
                )}
                {shownSection === "projects" && (
                  <ProjectsDrawer
                    projects={state.projects}
                    agents={state.agents}
                    onAdd={commands.addProject}
                    onRemove={commands.removeProject}
                    onGrant={commands.grantProject}
                    onClose={closeSettings}
                  />
                )}
                {shownSection === "keys" && (state.sampleOffice ? <p>Sample data · Real credentials and provider calls are disabled.</p> : <ProvidersSection />)}
                {shownSection === "models" && (
                  <AccountsDrawer
                    runtime={state.runtime}
                    agents={state.agents}
                    models={models}
                    officeDefault={officeDefault}
                    workerModel={workerModel}
                    onLoadModels={commands.loadModels}
                    onSignIn={commands.signInAccount}
                    onSubmitCode={commands.submitAccountCode}
                    onCancel={commands.cancelAccountSignIn}
                    onSignOut={commands.signOutAccount}
                    onSetDefault={commands.setOfficeDefault}
                    onSetWorkerModel={commands.setWorkerModel}
                    onSetModel={(agentId, model) => commands.setModel(agentId, { model, effort: null })}
                    onClose={closeSettings}
                  />
                )}
              </SettingsPage>
            )}
          </main>

          {hiring && chief && (
            <HireDialog
              chief={chief.name}
              onStart={async title => (await commands.startTopic(chief.id, title)).id}
              onSend={async (topicId, text) => {
                await commands.send(topicId, text);
                setHiring(false);
                showChat(topicId);
              }}
              onClose={() => setHiring(false)}
            />
          )}
          {drawerChatOpen && chat?.kind !== "meeting" && chatPanel("drawer")}
          {person && (
            <PersonPanel
              key={person.id}
              agent={person}
              agents={state.agents}
              mandates={state.mandates}
              responsibilities={state.responsibilities}
              receipts={state.receipts}
              runs={state.runs}
              connections={state.connections}
              models={models}
              now={now}
              tab={personTab}
              onTab={setPersonTab}
              conversation={personConversation(person)}
              nameOf={agentName}
              onUndo={commands.undoReceipt}
              onOpenMandate={(id) => openMandate(id)}
              onNewMandate={(agentId) => {
                openMandate(null);
                setNewMandateFor(agentId);
              }}
              onOpenLedger={(agentId) => openLedger({ agentId })}
              onOpenProfile={() => setProfileId(person.id)}
              onClose={() => setPersonId(null)}
            />
          )}
          {drawer === "activity" && <ActivityLog entries={state.activity} agentName={agentName} onClose={() => setDrawer(null)} />}
          {drawer === "assignments" && (
            <AssignmentsDrawer assignments={state.assignments} agents={state.agents} now={now} onSelectAgent={openPerson} onClose={() => setDrawer(null)} />
          )}
        </div>

        <ActivityTicker entries={state.activity} agentName={agentName} onOpenLog={() => setDrawer("activity")} />
      </div>

      {profile && (
        <ProfileCard
          agent={profile}
          agents={state.agents}
          responsibilities={state.responsibilities}
          routines={state.routines}
          connections={state.connections}
          services={state.services}
          serviceGrants={state.serviceGrants}
          runs={state.runs}
          activity={state.activity}
          assignments={state.assignments}
          notes={state.notes}
          readers={state.readers}
          now={now}
          onClose={() => setProfileId(null)}
          onSelectAgent={(agentId) => {
            setProfileId(null);
            openPerson(agentId);
          }}
          onOpenChat={() => openChatWith(profile.id).then(() => undefined)}
          onOpenNote={openNote}
          onUpdate={(changes) => commands.updateAgent(profile.id, changes)}
          onSetWeb={(web) => commands.setWeb(profile.id, web)}
          onSetTrustedDeveloper={(enabled) => commands.setTrustedDeveloper(profile.id, enabled)}
          onOpenAccess={() => openAccess(profile.id)}
          models={models}
          onLoadModels={commands.loadModels}
          onSetModel={(choice) => commands.setModel(profile.id, choice)}
          onRunRoutine={commands.runRoutine}
          onSetWeekends={commands.setWeekends}
          onSetRoutineOn={commands.setRoutineOn}
          staffReview={
            profile.role === "chief_of_staff"
              ? { lastAt: state.office?.staffReviewAt ?? null, running: reviewRunning, onRun: commands.reviewStaff }
              : null
          }
          chiefPermissions={profile.role === "chief_of_staff" ? { permissions: state.chiefPermissions, onChange: commands.setChiefPermissions } : null}
        />
      )}
    </div>
    </DraftWorkspace>
    </IntegrationSetup.Provider>
    </LedgerLinks.Provider>
  );
}

/** The current time, updated every `intervalMs`. Drives the clock, the lighting, and short-lived badges. */
function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

const THEME_KEY = "kontor.theme";

/**
 * Day and night: by default the palette follows the light over the office, and the operator can fix
 * one in Settings. The choice is remembered in this browser.
 */
function useTheme(now: number): [Theme, (theme: Theme) => void] {
  const [choice, setChoice] = useState<Theme>(() => {
    try {
      return parseThemeChoice(localStorage.getItem(THEME_KEY));
    } catch {
      return "auto";
    }
  });
  const palette = paletteFor(choice, daylightAt(new Date(now)));
  useEffect(() => {
    document.documentElement.dataset.theme = palette;
  }, [palette]);
  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, choice);
    } catch {
      // Storage can be unavailable; the choice still applies for this visit.
    }
  }, [choice]);
  return [choice, setChoice];
}

/**
 * Every staff member as last seen on the roster. Someone who leaves drops off it, but a chat open
 * with them still shows who they were.
 */
function useLastSeen(agents: Agent[]): ReadonlyMap<string, Agent> {
  const seen = useRef(new Map<string, Agent>());
  for (const agent of agents) seen.current.set(agent.id, agent);
  return seen.current;
}
