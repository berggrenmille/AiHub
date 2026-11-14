// Runs the Claude Code program that ships with the Agent SDK, with AiHub's own CLAUDE_CONFIG_DIR
// (.claude-home/), so AiHub never picks up your personal ~/.claude settings, MCP servers, or sign-in,
// and your own Claude Code never sees AiHub's sessions (DESIGN.md › Authority and data boundaries).
// Usage: npm run claude -- <args>, for example `npm run claude -- auth login` to sign in with your
// Claude plan, or `npm run claude -- auth status`.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const claudeHome = join(root, ".claude-home");
mkdirSync(claudeHome, { recursive: true });

const platform = `${process.platform}-${process.arch}`;
const binary = join(root, "node_modules", "@anthropic-ai", `claude-agent-sdk-${platform}`, process.platform === "win32" ? "claude.exe" : "claude");
if (!existsSync(binary)) {
  console.error(`Claude Code for ${platform} isn't installed. Run npm install in the AiHub folder.`);
  process.exit(1);
}

const result = spawnSync(binary, process.argv.slice(2), { stdio: "inherit", env: { ...process.env, CLAUDE_CONFIG_DIR: claudeHome } });
process.exit(result.status ?? 1);
