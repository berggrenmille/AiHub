// Bundles the shell's main process into one CommonJS file Electron loads (package.json "main").
// electron-updater goes into the bundle too, so the packaged app needs no node_modules of its own.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const desktop = fileURLToPath(new URL("..", import.meta.url));

await build({
  absWorkingDir: desktop,
  entryPoints: ["src/main.ts"],
  outfile: "dist/main/main.cjs",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  sourcemap: "linked",
  logLevel: "warning",
});
