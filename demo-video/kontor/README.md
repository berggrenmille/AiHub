# Kontor · What needs me?

The first competition cut runs for 60 seconds at 1920 × 1080 and 30 frames per second. The master is [kontor-what-needs-me-v1.mp4](../kontor-what-needs-me-v1.mp4).

## What the film shows

The character scenes and camera moves are animated. The product sequence uses HTML and SVG captured from a disposable Kontor office with the [recorded Claude responses](../../apps/daemon/fixtures/2026-12-12/claude-rehearsal.json). It restages those controls for readability, animates the cursor, and adds emphasis to the client’s deadline. Saving, blocking an invalid time and undoing the draft were exercised against the sample office. There is no live inbox, calendar change or send.

| Time | Scene |
| --- | --- |
| 0–9 s | Monday morning, Elin flags a problem and Vera gets the first question |
| 9–20 s | A scheduling conflict, an apparently free slot and Mia’s reply |
| 20–28 s | The noon deadline and 15-minute overrun |
| 28–39 s | Choose 11:00, edit, save and inspect the receipt |
| 39–51 s | Repeat the question for Erik’s draft and a quiet brief |
| 51–60 s | Undo, Elin’s reaction and Kontor end card |

## Iterate

Run from the repository root with the workspace dependencies, Playwright Chromium and an FFmpeg build with libx264. Set `FFMPEG_PATH` to the executable if FFmpeg is outside PATH. Render intermediates go to `kontor-film1` under the system temporary directory.

```powershell
node demo-video/kontor/render.mjs preview 3.5,8,11,22,37,53,55,58
node demo-video/kontor/render.mjs frames
node demo-video/kontor/score.mjs
node demo-video/kontor/encode.mjs
```

The encoder writes the v1 master. Change its output filename before making another version. To replace a few sections in an existing frame set, use `node demo-video/kontor/render.mjs frames '9,13;34,40'`. The second number in each pair is exclusive.

- Edit the dialogue, title and prompt in `film.js`, `film.html` and `actors.js`.
- Edit product captions, pointer paths and timings in `sequence.js`. Keep music and click cues aligned in `score.mjs`.
- `score.mjs` synthesizes the music, room reverb and sound effects. It uses no external recordings.
- The captured layers are in `sample.js`. To refresh them after a product change, build the web workspace and run `node demo-video/kontor/capture.mjs`. Inspect the resulting shots if markup changes. The script starts and stops its own local sample daemon.
