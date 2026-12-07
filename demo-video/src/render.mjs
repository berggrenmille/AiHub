// Renders film.html frame by frame and encodes it: node render.mjs [out.mp4] [from] [to]
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import fs from "node:fs";

const ffmpeg = createRequire(import.meta.url)("ffmpeg-static");
const FPS = 30;
const out = process.argv[2] ?? "aihub-demo.mp4";
const from = Number(process.argv[3] ?? 0);
const to = Number(process.argv[4] ?? 60);
const WORKERS = 4;
const first = Math.round(from * FPS);
const total = Math.round((to - from) * FPS);

fs.rmSync("frames", { recursive: true, force: true });
fs.mkdirSync("frames");
const browser = await chromium.launch({ channel: "chrome", headless: true });
const started = Date.now();
let done = 0;
await Promise.all(
  Array.from({ length: WORKERS }, async (_, w) => {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on("pageerror", (e) => console.log("PAGE ERROR", String(e)));
    await page.goto(pathToFileURL(process.env.FILM ?? "film.html").href);
    await page.evaluate(() => document.fonts.ready);
    // Contiguous chunks, so each page changes little from one frame to the next.
    const a = Math.floor((total * w) / WORKERS);
    const b = Math.floor((total * (w + 1)) / WORKERS);
    for (let i = a; i < b; i++) {
      await page.evaluate((t) => window.seek(t), (first + i) / FPS);
      await page.screenshot({ path: `frames/${String(i).padStart(5, "0")}.jpg`, type: "jpeg", quality: 97 });
      if (++done % 150 === 0) console.log(`${done}/${total} frames, ${((Date.now() - started) / 1000).toFixed(0)}s`);
    }
    await page.close();
  }),
);
await browser.close();
console.log(`captured ${total} frames in ${((Date.now() - started) / 1000).toFixed(0)}s`);

const enc = spawn(
  ffmpeg,
  ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", "frames/%05d.jpg", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", out],
  { stdio: "inherit" },
);
await new Promise((resolve) => enc.on("exit", resolve));
console.log("wrote", out, (fs.statSync(out).size / 1e6).toFixed(1), "MB");
