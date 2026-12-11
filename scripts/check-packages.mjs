// Keeps the workspace's packages in layers (docs/v2/06-build.md › Packages). Each package may import
// only from packages in layers before its own, and must list each one it imports in its package.json:
//
//   shared, views, codex-protocol -> runtimes -> connections -> core -> server -> apps/daemon
//
// The web app and the desktop shell sit outside the daemon's layers and may import only the first.
// No file may reach into another package by a relative path. Runs before the tests (npm test).
// Usage: node scripts/check-packages.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const LAYERS = [
  ["@aihub/shared", "@aihub/views", "@aihub/codex-protocol"],
  ["@aihub/runtimes"],
  ["@aihub/connections"],
  ["@aihub/core"],
  ["@aihub/server"],
  ["@aihub/daemon"],
];
/** Workspaces outside the daemon's layers, and the layer they count as: they import only from layers before it. */
const OUTSIDE = { "@aihub/web": 1, "@aihub/desktop": 1 };

const layerOf = (name) => OUTSIDE[name] ?? LAYERS.findIndex((layer) => layer.includes(name));
/** Generated or built code a workspace keeps but doesn't write. */
const SKIP = new Set(["node_modules", "dist", "release", ".vite"]);
const IMPORTS = [
  /(?:^|[\s;])(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\sfrom\s+)?["']([^"']+)["']/g,
  /\bimport\(\s*["']([^"']+)["']\s*\)/g,
];

function sourceFiles(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...sourceFiles(path));
    else if (/\.(ts|tsx|mts|mjs|js|cjs)$/.test(name) && !name.endsWith(".d.ts")) found.push(path);
  }
  return found;
}

const workspaces = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).workspaces
  .flatMap((pattern) => {
    const base = join(root, pattern.replace(/\/\*$/, ""));
    return readdirSync(base).map((name) => join(base, name));
  })
  .filter((dir) => statSync(join(dir, "package.json"), { throwIfNoEntry: false })?.isFile());

const problems = [];
for (const dir of workspaces) {
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const name = manifest.name;
  const layer = layerOf(name);
  if (layer < 0) {
    problems.push(`${name} has no layer: add it to LAYERS or OUTSIDE in scripts/check-packages.mjs`);
    continue;
  }
  const declared = new Set(Object.keys({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.peerDependencies }).filter((dep) => dep.startsWith("@aihub/")));
  const allowed = (dep) => layerOf(dep) >= 0 && layerOf(dep) < layer;
  for (const dep of declared) {
    if (!allowed(dep)) problems.push(`${name} lists ${dep} in package.json, which it may not depend on`);
  }
  const folder = relative(root, dir).split(sep).join("/");
  // codex-protocol is generated (npm run codex:protocol) and imports nothing of ours.
  const files = name === "@aihub/codex-protocol" ? [] : sourceFiles(dir);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const where = relative(root, file).split(sep).join("/");
    for (const pattern of IMPORTS) {
      for (const [, specifier] of text.matchAll(pattern)) {
        if (specifier.startsWith(".")) {
          const target = relative(dir, resolve(dirname(file), specifier));
          if (target.startsWith("..")) problems.push(`${where} reaches out of ${folder} with "${specifier}"; import the package instead`);
          continue;
        }
        const dep = /^@aihub\/[^/]+/.exec(specifier)?.[0];
        if (!dep || dep === name) continue;
        if (!allowed(dep)) problems.push(`${where} imports ${specifier}, but ${name} may not depend on ${dep}`);
        else if (!declared.has(dep)) problems.push(`${where} imports ${specifier}, but ${dep} isn't in ${folder}/package.json`);
      }
    }
  }
}

if (problems.length) {
  console.error(`The packages break their layers (scripts/check-packages.mjs):\n${problems.map((problem) => `  ${problem}`).join("\n")}`);
  process.exit(1);
}
console.log(`Packages keep their layers: ${workspaces.length} workspaces checked.`);
