# Kontor · The Headliner

[Watch the second cut](../kontor-headliner-v2.mp4) · 60 seconds · 1080p · 30 fps · Stereo

A sold-out festival loses its headliner. The organizer asks Vera for a replacement under $5,000. The office compares fees, travel and availability. A local draft goes to the organizer for review. The phone conversation illustrates what happens after the organizer copies and sends the offer.

## What runs in Kontor

The story, performers, inbox messages, access assignments and concert are fictional. The crew handoffs are animated. The film uses a scripted OpenUI program in a disposable Kontor instance. Its output is framed and enlarged for the film. There is no live model call or external booking.

`collect.mjs` runs the app’s view checker, starts a loopback server and exercises the real web renderer, follow-up, draft and Undo controls. It verifies that including the $2,300 travel cost changes the suggested offer from Jet Set to Neon Fox. The program and example data are in that script. The rendered layers are saved in `cast.js`.

## Edit and render

Use the repository root with its Node dependencies, Playwright Chromium and FFmpeg with libx264. Set `FFMPEG_PATH` to an FFmpeg executable if needed. The film uses the common motion helpers and base styles in `../kontor/`. The two films have separate frame sets and masters.

```powershell
node demo-video/headliner/render.mjs preview 1,4,10,19,26,32,35,43,50,54,58
node demo-video/headliner/render.mjs frames
node demo-video/headliner/score.mjs
node demo-video/headliner/encode.mjs
```

Frames and the synthesized soundtrack are in `kontor-film2` under the system temporary directory. Change the encoder’s output name before creating the next cut. Run `node --import tsx demo-video/headliner/collect.mjs` after building the web app only if refreshing the captured UI.

| Time | Scene | Main sources |
| --- | --- | --- |
| 0–9 s | Headliner cancellation, notification rush | concert.js, film.js |
| 9–28 s | Vera and the team | crew.js, film.js |
| 28–40 s | Cost comparison and draft request | collect.mjs, film.js |
| 40–51 s | Local save, copy and the organizer’s own message | film.js, show.css |
| 51–60 s | Empty desk, DJ reveal and end card | concert.js, film.js |

The score, sound effects and audience ambience are original synthesized audio. Edit `score.mjs` to move musical cues with the cuts.
