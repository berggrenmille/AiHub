import { useId, useState, type FormEvent } from "react";
import type { Agent, Project, ProjectAccess } from "@aihub/shared";
import { errorText } from "../api.ts";
import { Icon } from "./Icon.tsx";

// Project folders (DESIGN.md › Projects): folders in git on this PC that supervisors may work in.
// Each task works in a copy of its own, and the operator reviews its changes before they reach the
// folder. Running commands is unsafe, so it takes a tick of its own.

export const ACCESS_LABELS: Record<ProjectAccess, string> = {
  read: "Read the files",
  edit: "Read and change",
  run: "Change and run commands",
};

interface ProjectsDrawerProps {
  projects: Project[];
  agents: Agent[];
  onAdd(name: string, path: string): Promise<void>;
  onRemove(projectId: string): Promise<void>;
  onGrant(projectId: string, agentId: string, access: ProjectAccess | null, unsafe: boolean): Promise<void>;
  onClose(): void;
}

export function ProjectsDrawer(props: ProjectsDrawerProps) {
  const id = useId();
  const supervisors = props.agents.filter((agent) => agent.role === "supervisor");
  return (
    <aside className="drawer projects-drawer" aria-labelledby={`${id}-title`}>
      <header className="drawer-head">
        <span className="drawer-icon" aria-hidden="true">
          <Icon name="code" size={20} />
        </span>
        <div className="drawer-title">
          <h2 id={`${id}-title`}>Projects</h2>
          <p className="muted small">Folders on this PC your supervisors may work in, such as an app's code.</p>
        </div>
        <button type="button" className="icon-button" onClick={props.onClose} title="Close projects">
          <Icon name="close" />
          <span className="visually-hidden">Close projects</span>
        </button>
      </header>
      <div className="drawer-body projects-body">
        <p className="muted small">Workspace and Trusted developer tasks use Codex or Claude. If you choose a local model or API provider, project context can go to a signed-in plan.</p>
        {props.projects.length === 0 ? (
          <p className="muted">No projects yet. Add a folder below, then let a supervisor in.</p>
        ) : (
          <ul className="plain-list project-list">
            {props.projects.map((project) => (
              <ProjectRow key={project.id} project={project} supervisors={supervisors} onRemove={props.onRemove} onGrant={props.onGrant} />
            ))}
          </ul>
        )}
        <AddProject onAdd={props.onAdd} />
        <p className="muted tiny">
          Staff never change your folder directly. Each task works in a copy on a branch of its own, and you see what changed on the task's card, where you merge it or throw it away.
        </p>
      </div>
    </aside>
  );
}

function ProjectRow({
  project,
  supervisors,
  onRemove,
  onGrant,
}: {
  project: Project;
  supervisors: Agent[];
  onRemove: ProjectsDrawerProps["onRemove"];
  onGrant: ProjectsDrawerProps["onGrant"];
}) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [adding, setAdding] = useState<{ agentId: string; access: ProjectAccess; unsafe: boolean }>({ agentId: "", access: "edit", unsafe: false });
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (failure) {
      setError(errorText(failure));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const nameOf = (agentId: string) => supervisors.find((agent) => agent.id === agentId)?.name ?? "A former staff member";
  const outside = supervisors.filter((agent) => !project.grants.some((grant) => grant.agentId === agent.id));
  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!adding.agentId) return;
    if (await run(() => onGrant(project.id, adding.agentId, adding.access, adding.unsafe))) setAdding({ agentId: "", access: "edit", unsafe: false });
  };

  return (
    <li className="project-row" aria-labelledby={`${id}-name`}>
      <div className="project-head">
        <Icon name="folder" size={18} />
        <div>
          <h3 id={`${id}-name`}>{project.name}</h3>
          <p className="tiny muted project-path">{project.path}</p>
        </div>
        {confirming ? (
          <span className="confirm-inline">
            <button type="button" className="button danger small" disabled={busy} onClick={() => void run(() => onRemove(project.id))}>
              Remove
            </button>
            <button type="button" className="button ghost small" onClick={() => setConfirming(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className="icon-button" title={`Remove ${project.name} from Kontor`} onClick={() => setConfirming(true)}>
            <Icon name="trash" size={16} />
            <span className="visually-hidden">Remove {project.name} from Kontor</span>
          </button>
        )}
      </div>
      {confirming && <p className="small">Remove {project.name}? Staff lose access to it. The folder and any branches staff made stay as they are.</p>}
      {project.grants.length > 0 && (
        <ul className="plain-list project-grants">
          {project.grants.map((grant) => (
            <li key={grant.agentId}>
              <span>{nameOf(grant.agentId)}</span>
              <select
                aria-label={`What ${nameOf(grant.agentId)} may do in ${project.name}`}
                value={grant.access}
                disabled={busy}
                onChange={(event) => {
                  const access = event.target.value as ProjectAccess;
                  // Running commands is unsafe: picking it here asks for the tick below instead.
                  if (access === "run") setAdding({ agentId: grant.agentId, access, unsafe: false });
                  else void run(() => onGrant(project.id, grant.agentId, access, false));
                }}
              >
                {(Object.keys(ACCESS_LABELS) as ProjectAccess[]).map((access) => (
                  <option key={access} value={access}>
                    {ACCESS_LABELS[access]}
                  </option>
                ))}
              </select>
              {grant.access === "run" && (
                <span className="pill tiny unsafe-required" title="Commands can reach anything on this PC and the internet">
                  Unsafe
                </span>
              )}
              <button type="button" className="button ghost small" disabled={busy} onClick={() => void run(() => onGrant(project.id, grant.agentId, null, false))}>
                Take away
              </button>
            </li>
          ))}
        </ul>
      )}
      {supervisors.length === 0 ? (
        <p className="tiny muted">No supervisors yet. Ask your Chief of Staff to recruit one.</p>
      ) : (
        (outside.length > 0 || adding.agentId) && (
          <form className="project-grant-form" onSubmit={add}>
            <select aria-label={`Who may work in ${project.name}`} value={adding.agentId} onChange={(event) => setAdding({ ...adding, agentId: event.target.value })}>
              <option value="">Let a supervisor in…</option>
              {supervisors
                .filter((agent) => agent.id === adding.agentId || outside.includes(agent))
                .map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
            </select>
            <select aria-label="What they may do" value={adding.access} onChange={(event) => setAdding({ ...adding, access: event.target.value as ProjectAccess, unsafe: false })}>
              {(Object.keys(ACCESS_LABELS) as ProjectAccess[]).map((access) => (
                <option key={access} value={access}>
                  {ACCESS_LABELS[access]}
                </option>
              ))}
            </select>
            {adding.access === "run" && (
              <label className="unsafe-tick small">
                <input type="checkbox" checked={adding.unsafe} onChange={(event) => setAdding({ ...adding, unsafe: event.target.checked })} />
                <span>
                  <strong>
                    <Icon name="warning" size={14} /> Let them run commands
                  </strong>
                  <span className="block tiny">
                    Commands run on this PC with your access and can reach the internet. Text in the project's files could steer them. Give this only for code you trust.
                  </span>
                </span>
              </label>
            )}
            <button type="submit" className="button small" disabled={busy || !adding.agentId || (adding.access === "run" && !adding.unsafe)}>
              Let in
            </button>
          </form>
        )
      )}
      {error && (
        <p className="form-error small" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

function AddProject({ onAdd }: { onAdd: ProjectsDrawerProps["onAdd"] }) {
  const id = useId();
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onAdd(name, path);
      setName("");
      setPath("");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="add-project" onSubmit={submit} aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>Add a project</h3>
      <div className="field">
        <label htmlFor={`${id}-path`}>Folder</label>
        <input
          id={`${id}-path`}
          value={path}
          placeholder="C:\Projects\my-app"
          onChange={(event) => {
            setPath(event.target.value);
            // A name from the folder, until the operator types one.
            if (!name || path.split(/[\\/]/).filter(Boolean).at(-1) === name) setName(event.target.value.split(/[\\/]/).filter(Boolean).at(-1) ?? "");
          }}
          required
        />
        <p className="tiny muted">The top folder of a git repository with at least one commit.</p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-name`}>Name</label>
        <input id={`${id}-name`} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} required />
      </div>
      {error && (
        <p className="form-error small" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button" disabled={busy || !name.trim() || !path.trim()}>
        {busy ? "Adding…" : "Add project"}
      </button>
    </form>
  );
}
