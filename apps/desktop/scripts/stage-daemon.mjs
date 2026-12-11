// Lays out what the installed app runs, in apps/desktop/dist/kontor, which electron-builder copies to
// the app's resources/kontor (electron-builder.config.cjs). It mirrors the repository, so the
// daemon's own paths (config.ts finds the root three folders up from its code) hold unchanged:
//
//   kontor/apps/daemon/dist/index.mjs           the daemon and the workspace packages, in one bundle
//   kontor/apps/daemon/dist/sandbox-worker.mjs  the reader sandbox's worker thread
//   kontor/apps/daemon/test/fixtures/work.ics   the fake office's calendar
//   kontor/apps/web/dist/                        the built office
//   kontor/node_modules/                         the npm packages the bundle imports, and theirs
//
// npm packages stay outside the bundle: several find files next to their own code at run time
// (Codex's and Claude's binaries, QuickJS's WebAssembly), which a bundle would break. Only the
// packages the bundle actually imports are copied, with their dependencies, for this platform.
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const daemon = join(root, "apps", "daemon");
const out = fileURLToPath(new URL("../dist/kontor", import.meta.url));

/** Packages found by path rather than by import, so esbuild doesn't see them. */
const BY_PATH = ["@openai/codex", "@anthropic-ai/claude-agent-sdk"];

console.log("Building the office…");
execSync("npm run build -w @aihub/web", { cwd: root, stdio: "inherit" });

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

console.log("Bundling the daemon…");
/** Bare imports of npm packages stay imports; the workspace's own packages go into the bundle. */
const externalPackages = {
  name: "external-packages",
  setup(builder) {
    builder.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.kind === "entry-point" || args.path.startsWith("@aihub/") || args.path.startsWith("node:") || /^[A-Za-z]:[\\/]/.test(args.path)) return undefined;
      return { path: args.path, external: true };
    });
  },
};
/** The sandbox starts its worker from a .ts file next to it, which becomes the worker's bundle here. */
const workerUrl = {
  name: "sandbox-worker-url",
  setup(builder) {
    builder.onLoad({ filter: /[\\/]sources[\\/]sandbox\.ts$/ }, (args) => ({
      contents: readFileSync(args.path, "utf8").replace('new URL("./sandbox-worker.ts", import.meta.url)', 'new URL("./sandbox-worker.mjs", import.meta.url)'),
      loader: "ts",
      resolveDir: dirname(args.path),
    }));
  },
};
const result = await build({
  absWorkingDir: daemon,
  entryPoints: { index: "src/index.ts", "sandbox-worker": join(root, "packages", "connections", "src", "sources", "sandbox-worker.ts") },
  outdir: join(out, "apps", "daemon", "dist"),
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  plugins: [externalPackages, workerUrl],
  // Some inlined code still calls require for Node's own modules.
  banner: { js: 'import { createRequire as __kontorRequire } from "node:module"; const require = __kontorRequire(import.meta.url);' },
  metafile: true,
  logLevel: "warning",
});
if (!readFileSync(join(out, "apps", "daemon", "dist", "index.mjs"), "utf8").includes("sandbox-worker.mjs")) {
  throw new Error("The sandbox's worker address wasn't rewritten; check scripts/stage-daemon.mjs against packages/connections/src/sources/sandbox.ts.");
}

const imported = new Set(BY_PATH);
for (const output of Object.values(result.metafile.outputs)) {
  for (const entry of output.imports) {
    if (!entry.external || entry.path.startsWith("node:")) continue;
    const parts = entry.path.split("/");
    imported.add(entry.path.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]);
  }
}

console.log("Copying the packages it needs…");
/** Finds a package the way Node does: in node_modules next to the one asking, then up the tree. */
function resolvePackage(name, fromDir) {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dir === root || dirname(dir) === dir) return null;
  }
}

const copied = new Set();
const queue = [...imported].map((name) => ({ name, from: daemon, optional: false }));
while (queue.length) {
  const { name, from, optional } = queue.shift();
  const found = resolvePackage(name, from);
  if (!found) {
    if (!optional) throw new Error(`${name} isn't installed; run npm install`);
    continue;
  }
  const real = realpathSync(found);
  // A workspace package is a link into the repository; the bundle holds it already.
  if (!real.includes(`${sep}node_modules${sep}`)) continue;
  if (copied.has(found)) continue;
  copied.add(found);
  cpSync(real, join(out, relative(root, found)), {
    recursive: true,
    dereference: true,
    // A package's own node_modules holds versions it needs apart from the rest; they are copied as found.
    filter: (source) => !relative(real, source).split(sep).includes("node_modules"),
  });
  const manifest = JSON.parse(readFileSync(join(found, "package.json"), "utf8"));
  for (const dep of Object.keys(manifest.dependencies ?? {})) queue.push({ name: dep, from: found, optional: false });
  // Platform packages (Codex's and Claude's binaries) are optional: only this platform's is installed.
  for (const dep of Object.keys(manifest.optionalDependencies ?? {})) queue.push({ name: dep, from: found, optional: true });
  for (const dep of Object.keys(manifest.peerDependencies ?? {})) queue.push({ name: dep, from: found, optional: true });
}

mkdirSync(join(out, "apps", "daemon", "test", "fixtures"), { recursive: true });
cpSync(join(daemon, "test", "fixtures", "work.ics"), join(out, "apps", "daemon", "test", "fixtures", "work.ics"));
cpSync(join(root, "apps", "web", "dist"), join(out, "apps", "web", "dist"), { recursive: true });
writeFileSync(join(out, "package.json"), `${JSON.stringify({ name: "kontor-daemon", private: true, type: "module" }, null, 2)}\n`);

console.log(`Staged the daemon with ${copied.size} packages in ${relative(root, out)}`);
