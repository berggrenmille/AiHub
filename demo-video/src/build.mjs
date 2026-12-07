import { createRequire } from "node:module";
const require = createRequire("C:/My Projects/AiHub/package.json");
const esbuild = require("esbuild");
await esbuild.build({
  entryPoints: ["art.tsx"],
  bundle: true,
  outfile: "art.js",
  format: "iife",
  platform: "browser",
  jsx: "automatic",
  alias: { "@web": "C:/My Projects/AiHub/apps/web/src" },
  nodePaths: ["C:/My Projects/AiHub/node_modules"],
  define: { "process.env.NODE_ENV": '"production"' },
  minify: true,
  logLevel: "info",
});
