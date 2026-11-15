// A stand-in for Claude Code's command line, for offline tests of signing in and out. Like the real
// one without a terminal, `auth login` prints the sign-in page's address and waits for a pasted code
// without ending the line; "good-code" signs in. `auth logout` signs out. Each leaves a mark in
// CLAUDE_CONFIG_DIR, so a test sees the command ran with AiHub's own folder.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const home = process.env.CLAUDE_CONFIG_DIR ?? ".";
const [group, command] = process.argv.slice(2);

if (group === "auth" && command === "logout") {
  writeFileSync(join(home, "fake-account"), "signed out");
  console.log("Successfully logged out from your Anthropic account.");
  process.exit(0);
}

if (group === "auth" && command === "login") {
  console.log("Opening browser to sign in…");
  console.log("If the browser didn't open, visit: https://claude.example.test/oauth/authorize?code=true&state=abc");
  process.stdout.write("Paste code here if prompted > ");
  createInterface({ input: process.stdin }).once("line", (code) => {
    if (code.trim() === "good-code") {
      writeFileSync(join(home, "fake-account"), "signed in");
      console.log("\nLogin successful.");
      process.exit(0);
    }
    console.error("\nOAuth error: Invalid code");
    process.exit(1);
  });
} else {
  console.error(`fake Claude Code has no ${process.argv.slice(2).join(" ")}`);
  process.exit(2);
}
