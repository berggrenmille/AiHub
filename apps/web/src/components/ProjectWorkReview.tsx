import { useState } from "react";
import type { Assignment, ProjectWork } from "@aihub/shared";
import { discardProjectWork, errorText, mergeProjectWork, projectDiff } from "../api.ts";
import { Icon } from "./Icon.tsx";

// A task's work in one of the operator's projects (DESIGN.md › Projects): where it stands, what
// changed, and the operator's call on it. The daemon's event stream brings the decision back.

const STATE_TEXT: Record<ProjectWork["state"], string> = {
  starting: "Making a copy to work in",
  working: "Working in a copy",
  review: "Changes wait for your review",
  no_changes: "Nothing changed",
  merged: "Merged",
  discarded: "Discarded",
  failed: "Couldn't finish the copy",
};

export function ProjectWorkReview({ assignment }: { assignment: Assignment }) {
  const work = assignment.projectWork;
  const [diff, setDiff] = useState<{ text: string; truncated: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  if (!work) return null;

  const run = async (what: string, action: () => Promise<unknown>) => {
    setBusy(what);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(null);
    }
  };
  const showDiff = () =>
    run("diff", async () => {
      const response = await projectDiff(assignment.id);
      setDiff({ text: response.diff, truncated: response.truncated });
    });
  const added = work.files.reduce((sum, file) => sum + (file.added ?? 0), 0);
  const removed = work.files.reduce((sum, file) => sum + (file.removed ?? 0), 0);

  return (
    <section className={`project-work state-${work.state}`} aria-label={`Work in ${work.projectName}`}>
      <p className="project-work-head">
        <Icon name="code" size={15} />
        <strong>{work.projectName}</strong>
        <span className="muted small">{STATE_TEXT[work.state]}</span>
      </p>
      {work.problem && <p className="small form-error">{work.problem}</p>}
      {work.files.length > 0 && (
        <>
          <p className="small">
            {work.files.length} {work.files.length === 1 ? "file" : "files"} changed, <span className="diff-added">+{added}</span> <span className="diff-removed">−{removed}</span>
            {work.branch && work.state === "review" && (
              <>
                {" "}
                on <code>{work.branch}</code>
              </>
            )}
          </p>
          <ul className="plain-list project-files">
            {work.files.map((file) => (
              <li key={file.path}>
                <code>{file.path}</code>{" "}
                {file.added === null ? (
                  <span className="muted tiny">binary</span>
                ) : (
                  <span className="tiny">
                    <span className="diff-added">+{file.added}</span> <span className="diff-removed">−{file.removed}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {work.state === "review" && (
        <div className="project-work-actions">
          <button type="button" className="button ghost small" disabled={busy !== null} onClick={() => (diff ? setDiff(null) : void showDiff())}>
            {diff ? "Hide changes" : busy === "diff" ? "Loading…" : "Show changes"}
          </button>
          <button type="button" className="button small" disabled={busy !== null} onClick={() => void run("merge", () => mergeProjectWork(assignment.id))}>
            {busy === "merge" ? "Merging…" : "Merge into the project"}
          </button>
          {confirmingDiscard ? (
            <span className="confirm-inline">
              <span className="small">Throw these changes away? This can't be undone.</span>
              <button type="button" className="button danger small" disabled={busy !== null} onClick={() => void run("discard", () => discardProjectWork(assignment.id))}>
                Discard
              </button>
              <button type="button" className="button ghost small" onClick={() => setConfirmingDiscard(false)}>
                Keep
              </button>
            </span>
          ) : (
            <button type="button" className="button ghost small" disabled={busy !== null} onClick={() => setConfirmingDiscard(true)}>
              Discard
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="form-error small" role="alert">
          {error}
        </p>
      )}
      {diff && work.state === "review" && (
        <pre className="project-diff" aria-label="The changes">
          {diff.text.split("\n").map((line, index) => (
            <span key={index} className={diffLineClass(line)}>
              {line}
              {"\n"}
            </span>
          ))}
          {diff.truncated && <span className="muted">… The rest is longer than Kontor shows. Open the branch in your editor to see it all.</span>}
        </pre>
      )}
    </section>
  );
}

function diffLineClass(line: string): string | undefined {
  if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ") || line.startsWith("index ")) return "diff-file";
  if (line.startsWith("@@")) return "diff-hunk";
  if (line.startsWith("+")) return "diff-added";
  if (line.startsWith("-")) return "diff-removed";
  return undefined;
}
