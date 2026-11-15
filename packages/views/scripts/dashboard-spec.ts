import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dashboardLibrary } from "../src/dashboard-library.ts";

// Writes src/dashboard-spec.json: the dashboard library's components, groups, functions and schema,
// as plain data the daemon checks programs against and writes the staff guide from, without loading
// React. Run it after changing the dashboard library's version or AiHub's functions.

export function dashboardSpecText(): string {
  return `${JSON.stringify(dashboardLibrary.toSpec(), null, 1)}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const target = fileURLToPath(new URL("../src/dashboard-spec.json", import.meta.url));
  writeFileSync(target, dashboardSpecText());
  console.log(`Wrote ${target}`);
}
