# Kontor · The Headliner, extended

[Watch the extended cut](../kontor-headliner-extended-v3.mp4) · 88 seconds · 1080p · 30 fps · Stereo

The first minute uses the [original festival cut](../kontor-headliner-v2.mp4) with its closing credits. The additional scenes use a new score based on the festival theme.

| Film time | Scene |
| --- | --- |
| 1:00–1:02 | Two other offices |
| 1:02–1:12 | Rut fixes offline tickets for the festival app. The user reviews and merges the change. |
| 1:12–1:22 | The family switches Dad’s birthday plans from a picnic to an indoor party. |
| 1:22–1:28 | Nils returns for the living room disco. Kontor signs off. |

## How the scenes were made

`collect.mjs` runs two separate local Kontor instances with scripted responses. It hires two supervisors in each, then captures the app's office floor and the interactive views used for the film.

The first instance creates a temporary Git repository for a small ticket example. The script assigns Rut a change in a working copy and confirms the offline case there. It checks that the original file stays unchanged until the user action, clicks the review and merge controls, then tests the merged file. The second instance exercises the OpenUI rain switch and verifies the updated schedule. The web controls are enlarged and selectively framed for legibility. The phone, forecast, staff movements and party are animated illustrations. No actual deployment, forecast lookup or invitation occurs.

## Rendering

Use Node with the repository dependencies, Playwright Chromium and an FFmpeg build with libx264. Set `FFMPEG_PATH` if necessary. Run these commands at the repository root.

```powershell
node demo-video/encore/render.mjs preview 1,4,8,10,14,18,20,23,27
node demo-video/encore/render.mjs frames
node demo-video/encore/score.mjs
node demo-video/encore/encode.mjs
```

All animation times in this folder start at the one-minute mark. Frames and audio use the `kontor-film3` folder under the system temporary directory. The encoder stream-copies the first minute of video and combines the two scores. It uses the original WAV from `kontor-film2` when available and falls back to the original film's audio.

The capture is already in `cast.js`. To refresh it, build the web application and run `node --import tsx demo-video/encore/collect.mjs`. The shots also reference the festival cast and shared styles under `../headliner/` and `../kontor/`.
