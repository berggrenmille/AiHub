import type { OperationKey, ServiceSource } from "@aihub/shared";
import type { Caller } from "../gateway/gateway.ts";
import type { Office } from "../office.ts";
import { undoOfficeChange } from "../staff/office-changes.ts";
import type { AgentRecord } from "../store/store.ts";
import { OFFICE_FOLDER, safeTitle, STAFF_FOLDER, type Frontmatter } from "../notes/vault.ts";
import { builtInKey, matches } from "./classify.ts";

// The undo registry (docs/v2/03-technical-plan.md › Authority and undo). An operation with an exact
// inverse registers it here: what to keep before it runs, what to keep once it ran, and how to put
// things back. A receipt offers an undo only for an operation registered here.

export interface CallContext {
  office: Office;
  caller: Caller;
  agent: AgentRecord;
}

export interface Inverse<State = unknown> {
  kind: "undo" | "compensate";
  /** Before the operation runs: what putting it back needs. */
  capture?: (input: Record<string, unknown>, context: CallContext) => State | null | Promise<State | null>;
  /** Once it ran: the state to keep, or null when there is nothing to put back, such as a change that waits on a card. */
  settle?: (state: State | null, input: Record<string, unknown>, context: CallContext) => State | null;
  /** The button's text, such as "Put the note back as it was". */
  label: (state: State) => string;
  /** Puts things back. Throws with what went wrong. */
  run: (state: State, office: Office) => void | Promise<void>;
}

export class UndoRegistry {
  private readonly inverses: Array<{ pattern: OperationKey; inverse: Inverse<never> }> = [];

  /** Registers an operation's inverse. A pattern may end in `*`; the first registered match wins. */
  register<State>(pattern: OperationKey, inverse: Inverse<State>) {
    this.inverses.push({ pattern, inverse: inverse as unknown as Inverse<never> });
  }

  find(operation: OperationKey): Inverse | null {
    return (this.inverses.find((entry) => matches(entry.pattern, operation))?.inverse as Inverse | undefined) ?? null;
  }

  has(operation: OperationKey): boolean {
    return this.find(operation) !== null;
  }
}

interface NoteState {
  path: string;
  title: string;
  previous: { frontmatter: Frontmatter; body: string } | null;
}

interface DashboardState {
  title: string;
  agentId: string;
  previous: { id: string; runId: string | null; title: string; program: string; source: ServiceSource | null } | null;
  createdId?: string;
}

/** The inverses of AiHub's own tools that have one. Mandate and space tools hand theirs in themselves. */
export function registerBuiltInInverses(registry: UndoRegistry) {
  registry.register<NoteState>(builtInKey("aihub_write_note"), {
    kind: "undo",
    capture: (input, { office, agent }) => {
      const title = safeTitle(String(input.title));
      const path = input.folder === "office" ? `${OFFICE_FOLDER}/${title}.md` : `${STAFF_FOLDER}/${agent.id}/${title}.md`;
      const vault = office.notebook.vault;
      const note = vault.read(path);
      const frontmatter = vault.frontmatterOf(path);
      return { path, title, previous: note && frontmatter ? { frontmatter, body: note.body } : null };
    },
    label: (state) => (state.previous ? `Put "${state.title}" back as it was` : `Remove the note "${state.title}"`),
    run: (state, office) => {
      const vault = office.notebook.vault;
      if (!state.previous) return vault.remove(state.path);
      const note = vault.write(state.path, state.previous.frontmatter, state.previous.body);
      office.bus.publish({ type: "note", note });
    },
  });

  // An office change the Chief of Staff made at once has its own undo; one that waits on a card has nothing to put back.
  registry.register<{ after: number; ids?: number[] }>(builtInKey("aihub_change_staff"), {
    kind: "undo",
    capture: (_input, { office }) => ({ after: Math.max(0, ...office.store.listOfficeChanges(200).map((change) => change.id)) }),
    settle: (state, _input, { office, caller }) => {
      const ids = office.store
        .listOfficeChanges(200)
        .filter((change) => change.id > (state?.after ?? 0) && change.runId === caller.runId && change.status === "applied")
        .map((change) => change.id);
      return ids.length ? { after: state?.after ?? 0, ids } : null;
    },
    label: () => "Put the staff back as they were",
    run: async (state, office) => {
      for (const id of state.ids ?? []) await undoOfficeChange(office, id);
    },
  });

  registry.register<DashboardState>(builtInKey("aihub_save_dashboard"), {
    kind: "undo",
    capture: (input, { office, agent }) => {
      const found = office.store.findDashboard(agent.id, String(input.title));
      return {
        title: String(input.title),
        agentId: agent.id,
        previous: found ? { id: found.id, runId: found.runId, title: found.title, program: found.program, source: office.store.dashboardSourceOf(found.id) } : null,
      };
    },
    settle: (state, _input, { office }) => {
      if (!state || state.previous) return state;
      const created = office.store.findDashboard(state.agentId, state.title);
      return created ? { ...state, createdId: created.id } : null;
    },
    label: (state) => (state.previous ? `Put the dashboard "${state.title}" back as it was` : `Remove the dashboard "${state.title}"`),
    run: (state, office) => {
      if (state.previous) {
        const { id, runId, title, program, source } = state.previous;
        const view = office.store.updateView(id, { runId, title, program, dashboardSource: source });
        office.bus.publish({ type: "view", view });
      } else if (state.createdId && office.store.removeView(state.createdId)) {
        office.bus.publish({ type: "view_removed", viewId: state.createdId });
      }
    },
  });
}
