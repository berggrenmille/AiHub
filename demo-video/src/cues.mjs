// Writes cues.json: the film's own event times, for the soundtrack.
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import fs from "node:fs";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(pathToFileURL(process.env.FILM ?? "film.html").href);
const film = await page.evaluate(() => window.FILM);
await browser.close();
fs.writeFileSync(process.env.CUES ?? "cues.json", JSON.stringify(film, null, 1));
const arrivals = film.cast.flatMap((c) => c.tl.filter((e, i) => i > 0 && c.tl[i - 1].kind === "walk" && e.kind !== "walk").map((e) => `${c.id}:${e.kind}@${e.t.toFixed(2)}`));
console.log(arrivals.join("  "));
console.log("pods", film.pods.map((t) => t.toFixed(2)).join(" "), "| papers", film.papers.length, "| rings", film.rings.length);
