// The first encounter (DESIGN.md › The office experience): a new office opens on the Chief of Staff,
// who asks what the operator wants handled. Pure functions, so they can be tested on their own.

import type { AccountStatus, Agent, ChatMessage, Conversation } from "@aihub/shared";

interface OfficeSoFar {
  agents: Agent[];
  conversations: Conversation[];
  /** Messages by conversation ID. */
  messages: Record<string, ChatMessage[]>;
}

/**
 * Whether the office is still new: there is a Chief of Staff, nobody has been hired, and the operator
 * has never written to the Chief of Staff, in the general chat or a topic.
 */
export function officeIsNew({ agents, conversations, messages }: OfficeSoFar): boolean {
  const chief = agents.find((agent) => agent.role === "chief_of_staff");
  if (!chief) return false;
  if (agents.some((agent) => agent.role === "supervisor")) return false;
  return !conversations.some(
    (conversation) => conversation.agentId === chief.id && (messages[conversation.id] ?? []).some((message) => message.author === "operator"),
  );
}

/** A request the operator can start from: the chip's words, and what it puts in the box. */
export interface WelcomeExample {
  label: string;
  text: string;
}

export const WELCOME_EXAMPLES: WelcomeExample[] = [
  {
    label: "A morning rundown of my calendar and inbox",
    text: "Watch my work calendar and my inbox, and give me one rundown on weekday mornings. Flag anything urgent as soon as you see it.",
  },
  {
    label: "A team of engineers for a code project",
    text: "Set up a team of engineers for a code project of mine: someone to plan the work, and others to build and review it. The project is ",
  },
  {
    label: "Follow the news on a topic",
    text: "Follow the news on a topic for me and tell me each morning what changed. The topic is ",
  },
  {
    label: "Keep an eye on my portfolio",
    text: "Watch my portfolio and watchlist, and tell me when a holding needs a look, with the source. My rules are ",
  },
];

/**
 * The accounts the operator can sign in to before the first message, when no provider is signed in
 * yet. Empty when one is, or when the daemon hasn't said who is signed in.
 */
export function signInNeeded(accounts: AccountStatus[]): AccountStatus[] {
  if (accounts.length === 0 || accounts.some((account) => account.signedIn)) return [];
  return accounts;
}

const SKIP_KEY = "aihub.welcome.skipped";

/** Whether the operator chose to look around first, in this browser session. */
export function welcomeSkipped(): boolean {
  try {
    return sessionStorage.getItem(SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

export function skipWelcome(): void {
  try {
    sessionStorage.setItem(SKIP_KEY, "1");
  } catch {
    // Storage can be unavailable; the skip still holds for this page.
  }
}
