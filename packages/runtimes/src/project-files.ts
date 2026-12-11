import { existsSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type { ProjectAccess } from "./types.ts";

// What a run may do in a project copy (DESIGN.md › Projects). On Claude, Claude Code's file tools by
// the grant, and a check AiHub runs before every call that holds each path to the copy. On Codex, the
// same check holds each file change Codex asks to make outside its sandbox. Commands, for the unsafe
// "run" grant, can't be held to a folder, which is why that grant is unsafe.

const READ_TOOLS = ["Read", "Glob", "Grep"];
const EDIT_TOOLS = ["Edit", "Write"];
const RUN_TOOLS = ["Bash"];

/** Claude Code's tools for a grant. */
export function projectTools(access: ProjectAccess): string[] {
  return [...READ_TOOLS, ...(access === "read" ? [] : EDIT_TOOLS), ...(access === "run" ? RUN_TOOLS : [])];
}

/** The file tools whose paths AiHub checks. */
export const CHECKED_TOOLS = [...READ_TOOLS, ...EDIT_TOOLS];

/**
 * Why a file tool's call reaches outside the copy, or null when it stays inside. Paths resolve from
 * the copy, through links, and git's own files are out of bounds: the copy's ".git" points into
 * the operator's project.
 */
export function outsideCopy(root: string, tool: string, input: unknown): string | null {
  const fields = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const paths: string[] = [];
  const patterns: string[] = [];
  const text = (name: string) => (typeof fields[name] === "string" ? (fields[name] as string) : null);
  switch (tool) {
    case "Read":
    case "Edit":
    case "Write": {
      const path = text("file_path");
      if (!path) return "It names no file.";
      paths.push(path);
      break;
    }
    case "Glob":
      if (text("path")) paths.push(text("path")!);
      if (text("pattern")) patterns.push(text("pattern")!);
      break;
    case "Grep":
      if (text("path")) paths.push(text("path")!);
      if (text("glob")) patterns.push(text("glob")!);
      break;
    default:
      return `AiHub doesn't check ${tool}.`;
  }
  for (const pattern of patterns) {
    if (isAbsolute(pattern) || /^[a-z]:/i.test(pattern) || pattern.split(/[\\/]/).includes("..")) return `The pattern ${pattern} reaches outside the project.`;
  }
  return pathsOutsideCopy(root, paths);
}

/**
 * Why a path reaches outside the copy, or null when every one stays inside. Paths resolve from the
 * copy, through links, and git's own files are out of bounds.
 */
export function pathsOutsideCopy(root: string, paths: string[]): string | null {
  const top = realpathSync.native(root);
  for (const path of paths) {
    const full = realOf(resolve(top, path));
    if (!inside(full, top)) return `${path} is outside the project.`;
    if (relative(top, full).split(/[\\/]/).includes(".git")) return "Git's own files are off limits.";
  }
  return null;
}

/** The real path, through links: of the path itself, or of the nearest folder above it that exists. */
function realOf(path: string): string {
  let existing = path;
  const rest: string[] = [];
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return path;
    rest.unshift(existing.slice(parent.length).replace(/^[\\/]/, ""));
    existing = parent;
  }
  return resolve(realpathSync.native(existing), ...rest);
}

function inside(path: string, folder: string): boolean {
  const from = relative(folder, path);
  return from === "" || (from !== ".." && !from.startsWith(`..${sep}`) && !isAbsolute(from));
}
