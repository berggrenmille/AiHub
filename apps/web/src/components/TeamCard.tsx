import { useId, useState, type FormEvent } from "react";
import type { ApproveTeamRequest, ModelOption, Proposal, Service, SourcePreview, StaffReader, TeamProposal, UnsafeGrant } from "@aihub/shared";
import { errorText } from "../api.ts";
import { formatDateTime } from "../format.ts";
import { lookFor } from "../lib/avatar.ts";
import { describeModel } from "../lib/models.ts";
import { describeSource } from "../lib/sources.ts";
import { Portrait } from "./office/Figure.tsx";
import { Icon } from "./Icon.tsx";
import { toggled } from "./ServiceCard.tsx";
import { UnsafeGrants } from "./UnsafeGrants.tsx";

// A whole team on one card (DESIGN.md › Recruitment and delegation): who would join and what each
// would do, the projects they'd work in, and what workers run on. The operator can leave anyone out,
// picks what only they can pick, ticks what breaks the data boundary, and approves it all at once.

interface TeamCardProps {
  team: TeamProposal | undefined;
  /** The chat message that carried the card. */
  intro: string;
  proposals: Proposal[];
  readers: StaffReader[];
  services: Service[];
  models: ModelOption[] | null;
  onPreview(proposalId: string, sourcePath: string): Promise<SourcePreview>;
  onApprove(request: ApproveTeamRequest): Promise<void>;
  onDecline(): Promise<void>;
}

const STATUS_LABELS: Record<TeamProposal["status"], string> = {
  pending: "Waiting for you",
  approved: "Approved",
  declined: "Declined",
};

const ACCESS_LABELS = { read: "reads the files", edit: "reads and changes the files", run: "reads and changes the files, and runs commands if you tick it below" } as const;

export function TeamCard({ team, intro, proposals, readers, services, models, onPreview, onApprove, onDecline }: TeamCardProps) {
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const [paths, setPaths] = useState<Record<string, string>>({});
  const [folders, setFolders] = useState<Record<string, string>>({});
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<"approve" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  if (!team) {
    return (
      <div className="card proposal-card">
        <p>{intro}</p>
        <p className="muted small">This proposal is no longer on file.</p>
      </div>
    );
  }

  const members = team.memberIds.map((memberId) => proposals.find((proposal) => proposal.id === memberId)).filter((proposal) => proposal !== undefined);
  const pending = team.status === "pending";
  const included = members.filter((member) => !leftOut.has(member.id));
  const includedNames = new Set(included.map((member) => member.payload.profile.name.toLowerCase()));
  const leftOutNames = new Set(members.filter((member) => leftOut.has(member.id)).map((member) => member.payload.profile.name.toLowerCase()));
  // A project opens when someone still on the team, or already on staff, works in it.
  const projects = team.projects.filter((project) => project.access.some((entry) => !leftOutNames.has(entry.member.toLowerCase())));
  // A project grant's key ends in the member's name, such as "project-run:my app/erik".
  const teamUnsafe = team.unsafe.filter((grant) => !leftOutNames.has(grant.key.split("/").at(-1) ?? ""));
  const memberUnsafe = (member: Proposal): UnsafeGrant[] => (member.payload.unsafe ?? []).map((grant) => ({ ...grant, key: `${member.id}|${grant.key}` }));

  const run = async (kind: "approve" | "decline") => {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "decline") await onDecline();
      else {
        const request: ApproveTeamRequest = { members: {}, leaveOut: [...leftOut], folders, unsafe: [...ticked].filter((key) => !key.includes("|")) };
        for (const member of included) {
          const own = [...ticked].filter((key) => key.startsWith(`${member.id}|`)).map((key) => key.slice(member.id.length + 1));
          request.members[member.id] = { ...(paths[member.id]?.trim() && { sourcePath: paths[member.id]!.trim() }), unsafe: own };
        }
        await onApprove(request);
      }
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(null);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void run("approve");
  };

  const title = members.length ? `${members.length === 1 ? "One new supervisor" : `${members.length} new supervisors`}` : "Set up the team";

  return (
    <article className={`card proposal-card team-card status-${team.status}`} aria-label="Proposal: a team">
      <p className="proposal-intro">{intro}</p>
      <header className="team-head">
        <div>
          <p className="eyebrow">Your team</p>
          <h3>{title}</h3>
          <p className="muted small">{team.reason}</p>
        </div>
        <span className={`pill proposal-status status-${team.status}`}>{STATUS_LABELS[team.status]}</span>
      </header>

      <form onSubmit={onSubmit}>
        {members.length > 0 && (
          <ul className="plain-list team-members">
            {members.map((member) => (
              <TeamMember
                key={member.id}
                member={member}
                pending={pending && member.status === "pending"}
                included={!leftOut.has(member.id)}
                readers={readers}
                services={services}
                models={models}
                path={paths[member.id] ?? ""}
                busy={busy !== null}
                ticked={ticked}
                unsafe={memberUnsafe(member)}
                onInclude={(on) => setLeftOut(toggled(leftOut, member.id, !on))}
                onPath={(value) => setPaths({ ...paths, [member.id]: value })}
                onPreview={(path) => onPreview(member.id, path)}
                onTick={(key, on) => setTicked(toggled(ticked, key, on))}
              />
            ))}
          </ul>
        )}

        {projects.length > 0 && (
          <section className="team-section" aria-label="Projects">
            <p className="eyebrow">Projects</p>
            <ul className="plain-list team-projects">
              {projects.map((project) => {
                const fieldId = `${id}-${project.name}`;
                const who = project.access.filter((entry) => !leftOutNames.has(entry.member.toLowerCase()));
                return (
                  <li key={project.name} className="team-project">
                    <p>
                      <Icon name="code" size={15} /> <strong>{project.name}</strong>{" "}
                      <span className="muted small">
                        {project.projectId ? "already in Kontor" : project.path ? project.path : pending ? "" : "a new project"}
                      </span>
                    </p>
                    {pending && !project.projectId && !project.path && (
                      <div className="field">
                        <label htmlFor={fieldId} className="small">
                          The folder of {project.name}
                        </label>
                        <input
                          id={fieldId}
                          type="text"
                          value={folders[project.name] ?? ""}
                          spellCheck={false}
                          autoComplete="off"
                          placeholder="C:\Projects\my-app"
                          onChange={(event) => setFolders({ ...folders, [project.name]: event.target.value })}
                        />
                      </div>
                    )}
                    <ul className="plain-list small">
                      {who.map((entry) => (
                        <li key={entry.member}>
                          {entry.member} {entry.access === "run" && team.status !== "pending" ? "reads and changes the files; running commands as you ticked" : ACCESS_LABELS[entry.access]}
                          {!includedNames.has(entry.member.toLowerCase()) && <span className="muted"> (already on staff)</span>}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
            <p className="muted tiny">Each task works in a copy of the project, and changes wait for you to merge them.</p>
          </section>
        )}

        {team.workerModel && (
          <section className="team-section" aria-label="Workers">
            <p className="eyebrow">Workers</p>
            <p className="small">
              Run on {describeModel(team.workerModel.id, team.workerModel.effort, models)}.{" "}
              <span className="muted">Supervisors bring workers in for a part of a task when they need help, and the workers leave when it's done.</span>
            </p>
          </section>
        )}

        {pending && <UnsafeGrants grants={teamUnsafe} ticked={ticked} disabled={busy !== null} onToggle={(key, on) => setTicked(toggled(ticked, key, on))} />}

        {pending ? (
          <div className="proposal-actions">
            <div className="button-row">
              <button type="submit" className="button primary" disabled={busy !== null || (members.length > 0 && included.length === 0 && projects.length === 0 && !team.workerModel)}>
                <Icon name="check" />
                {busy === "approve" ? "Setting up…" : included.length === members.length ? "Approve the team" : `Approve ${included.length ? included.map((member) => member.payload.profile.name).join(", ") : "the rest"}`}
              </button>
              <button type="button" className="button ghost" disabled={busy !== null} onClick={() => void run("decline")}>
                {busy === "decline" ? "Declining…" : "Decline"}
              </button>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </div>
        ) : (
          <p className={`proposal-outcome status-${team.status}`}>
            <strong>{STATUS_LABELS[team.status]}</strong>
            {team.decidedAt && <span className="muted"> · {formatDateTime(team.decidedAt)}</span>}
            {team.outcome && <span className="block">{team.outcome}</span>}
          </p>
        )}
      </form>
    </article>
  );
}

interface TeamMemberProps {
  member: Proposal;
  pending: boolean;
  included: boolean;
  readers: StaffReader[];
  services: Service[];
  models: ModelOption[] | null;
  path: string;
  busy: boolean;
  ticked: ReadonlySet<string>;
  unsafe: UnsafeGrant[];
  onInclude(on: boolean): void;
  onPath(value: string): void;
  onPreview(path: string): Promise<SourcePreview>;
  onTick(key: string, on: boolean): void;
}

/** One member of a proposed team, in a few lines, with the details folded away. */
function TeamMember({ member, pending, included, readers, services, models, path, busy, ticked, unsafe, onInclude, onPath, onPreview, onTick }: TeamMemberProps) {
  const [preview, setPreview] = useState<{ status: "idle" | "loading" | "done" | "failed"; text: string }>({ status: "idle", text: "" });
  const pathId = useId();
  const { profile, responsibility, source, web, model, reason } = member.payload;
  const operations = member.payload.operations ?? [];
  const service = source?.kind === "service" ? services.find((candidate) => candidate.id === source.service?.serviceId) : undefined;
  const watches = source
    ? source.kind === "service"
      ? `Watches ${source.label}${service ? ` in ${service.name}` : ""}, and reports in the morning briefing.`
      : `Watches ${source.label}, and reports in the morning briefing.`
    : web
      ? `Searches the web${web.sites.length ? ` on ${web.sites.join(", ")}` : ""}, and reports in the morning briefing.`
      : "Takes tasks from you through the Chief of Staff.";
  const pickNeeded = pending && included && source !== null && source.kind !== "service";
  const described = source ? describeSource(source, readers, service?.name) : null;

  const runPreview = async () => {
    setPreview({ status: "loading", text: "" });
    try {
      const result = await onPreview(source?.kind === "service" ? "" : path.trim());
      setPreview({ status: "done", text: result.summary });
    } catch (failure) {
      setPreview({ status: "failed", text: errorText(failure) });
    }
  };

  return (
    <li className={`team-member${included ? "" : " left-out"}`}>
      <div className="team-member-head">
        <Portrait look={lookFor(profile.name)} size={48} label={`How ${profile.name} might look`} />
        <div className="team-member-text">
          <p>
            <strong>{profile.name}</strong> <span className="muted">· {profile.title}</span>
          </p>
          <p className="small">{profile.description}</p>
          <p className="small muted">
            {watches}
            {model && ` Runs on ${describeModel(model.id, model.effort, models)}.`}
          </p>
        </div>
        {pending && (
          <label className="team-include small">
            <input type="checkbox" checked={included} disabled={busy} onChange={(event) => onInclude(event.target.checked)} /> Hire
          </label>
        )}
      </div>
      {included && pending && (
        <>
          {pickNeeded && described && (
            <div className="field">
              <label htmlFor={pathId} className="small">
                {source!.label}: {described.pick}
              </label>
              <div className="path-row">
                <input id={pathId} type="text" value={path} spellCheck={false} autoComplete="off" placeholder={described.placeholder} onChange={(event) => onPath(event.target.value)} />
                <button type="button" className="button small" disabled={busy || !path.trim() || preview.status === "loading"} onClick={() => void runPreview()}>
                  Preview
                </button>
              </div>
            </div>
          )}
          {source?.kind === "service" && (
            <button type="button" className="link-button small" disabled={busy || preview.status === "loading"} onClick={() => void runPreview()}>
              {preview.status === "loading" ? "Reading…" : `See what ${profile.name} would watch`}
            </button>
          )}
          {preview.status === "done" && <p className="small preview-panel">{preview.text}</p>}
          {preview.status === "failed" && <p className="small form-error">{preview.text}</p>}
          <UnsafeGrants grants={unsafe} ticked={ticked} disabled={busy} onToggle={onTick} />
        </>
      )}
      <details className="team-member-more">
        <summary className="small">More about {profile.name}</summary>
        <dl className="facts small">
          <div>
            <dt>Responsibility</dt>
            <dd>
              <strong>{responsibility.title}</strong>
              {responsibility.scope && <span className="block">{responsibility.scope}</span>}
            </dd>
          </div>
          {responsibility.standingInstructions && (
            <div>
              <dt>Standing instructions</dt>
              <dd>{responsibility.standingInstructions}</dd>
            </div>
          )}
          {operations.length > 0 && (
            <div>
              <dt>May also</dt>
              <dd>
                {operations.map((operation) => (
                  <span key={`${operation.serviceId}/${operation.operation}`} className="block">
                    <code>{operation.operation}</code> on {operation.serviceName}: {operation.why}
                  </span>
                ))}
              </dd>
            </div>
          )}
          {model && (
            <div>
              <dt>Why this model</dt>
              <dd>{model.why}</dd>
            </div>
          )}
          <div>
            <dt>Why</dt>
            <dd>{reason}</dd>
          </div>
        </dl>
      </details>
    </li>
  );
}
