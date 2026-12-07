// Director's cut v2, made from the third cut. The stinger no longer flashes back to you ticking the
// boxes: you ask Vera why everything was sold, she says you ticked them, and you open Nils's access,
// where the view closes in on the box. The stinger's code is in s5-script.js (written here from
// s4-script.js), s5-overlays.js, s5-update.js and s5-sound.js.
const fs = require("fs");
const rep = (src, a, b) => {
  if (!src.includes(a)) throw new Error("missing: " + a.slice(0, 80));
  return src.split(a).join(b);
};
const read = (f) => fs.readFileSync(f, "utf8");

let script = read("s4-script.js");
script = rep(script, '{ a: T.veraLine, b: T.credits - 0.55, text: "You did tick that box." }', '{ a: T.veraLine, b: T.veraLine + 1.9, text: "You ticked the boxes." }');
script = rep(script, 'vera.pres.push([T.alarm + 0.2, "waiting_for_approval"], [T.flashOut, "idle"]);', 'vera.pres.push([T.alarm + 0.2, "waiting_for_approval"], [T.askIn, "idle"]);');
script = rep(script, 'C.nils.pres.push([T.alarm, "working"]);', 'C.nils.pres.push([T.alarm, "working"], [T.sell + 2.3, "done"]);');
fs.writeFileSync("s5-script.js", script);

let js = read("film3.js");
js = rep(js, "// AiHub demo, third cut:", "// AiHub demo, director's cut v2 (the third cut plus a satirical stinger after the false ending):");
js = rep(js, '"Outlook, Teams, Jira, your files and the web."', '"Outlook, Teams, Jira and anything else you connect."');

// Times
js = rep(
  js,
  "    dur: 76.8,",
  "    dur: 124.0,\n    outroEnd: 76.8,\n    morning: 79.0,\n    seven2: 79.4,\n    hugo: 80.1,\n    alarm: 82.0,\n    sellIn: 89.7,\n    sell: 90.6,\n    askIn: 94.4,\n    askType: [94.95, 96.05],\n    askSend: 96.25,\n    veraLine: 96.9,\n    huh: 98.5,\n    nilsCam: 98.85,\n    nilsClick: 99.75,\n    accessIn: 99.95,\n    zoomIn: 100.9,\n    oh: 102.3,\n    accessOut: 103.75,\n    credits: 103.9,\n    addClick: 105.7,\n    declined: 106.8,\n    black: 108.3,\n    wiseIn: 109.5,\n    legalIn: 111.0,\n    wiseOut: 122.2,",
);
js = rep(js, "vary(c, T.briefingOut - 0.3 + n * 0.11, T.dur + 1, n * 0.17);", "vary(c, T.briefingOut - 0.3 + n * 0.11, T.alarm, n * 0.17);");

// The stinger's script, before the cast's timelines are sorted.
js = rep(js, "  cast.forEach((c) => {\n    c.tl.sort((a, b) => a.t - b.t);", script + "  cast.forEach((c) => {\n    c.tl.sort((a, b) => a.t - b.t);");

// World: loose paper shares the reports' renderer, and a red alarm light sits over the floor.
js = rep(js, '  papers.forEach((p) => {\n    p.el = el("div", "paper");\n    lFx.append(p.el);\n  });', '  const allPapers = papers.concat(litter);\n  allPapers.forEach((p) => {\n    p.el = el("div", "paper");\n    lFx.append(p.el);\n  });');
js = rep(js, "    for (const pp of papers) {", "    for (const pp of allPapers) {");
js = rep(js, "  camera.append(tint);", '  camera.append(tint);\n  const alarm = el("div");\n  alarm.id = "alarm";\n  camera.append(alarm);');
js = rep(js, '        c.walkEl.classList.toggle("still", st.kind === "stand");', '        c.walkEl.classList.toggle("still", st.kind === "stand");\n        c.walkEl.classList.toggle("run", c.runFrom !== undefined && t >= c.runFrom);');

// Overlays and their update code
js = rep(js, '  const caption = ov("caption", "", `<div class="k"></div><div class="h"></div>`);', read("s5-overlays.js") + '  const caption = ov("caption", "", `<div class="k"></div><div class="h"></div>`);');
js = rep(js, "    // Cursor\n    let curOn = false;", read("s5-update.js") + "    // Cursor\n    let curOn = false;");

// Camera: shake during the alarm, and the stinger's moves
js = rep(
  js,
  "    const [cx, cy, z] = cam(t);",
  "    let [cx, cy, z] = cam(t);\n    const sh = shake(t);\n    cx += sh * Math.sin(t * 47);\n    cy += sh * Math.cos(t * 61);\n    const al = alarmAmt(t);\n    const wt = Math.min(t, T.credits); // the office's own clock stops when the credits run out",
);
js = rep(
  js,
  "world.style.filter = `brightness(${(lights * (1.07 - 0.4 * n)).toFixed(3)}) saturate(${(1.16 - 0.3 * n).toFixed(3)})`;",
  "world.style.filter = `brightness(${(lights * (1.07 - 0.4 * n) * (1 - 0.16 * al)).toFixed(3)}) saturate(${(1.16 - 0.3 * n).toFixed(3)})`;\n    alarm.style.opacity = al * (0.5 + 0.2 * Math.sin(wt * Math.PI * 2 * 1.4));\n    alarm.style.background = `conic-gradient(from ${(wt * 230) % 360}deg at 50% 46%, rgba(255, 40, 40, 0.55), rgba(255, 40, 40, 0.08) 22%, rgba(255, 40, 40, 0.08) 50%, rgba(255, 40, 40, 0.55) 52%, rgba(255, 40, 40, 0.08) 74%, rgba(255, 40, 40, 0.08))`;",
);
js = rep(
  js,
  "    [T.dur, [880, 455, 0.9], E.out],\n  ]);",
  "    [T.outroEnd, [880, 455, 0.9], E.out],\n    [T.outroEnd + 0.1, WIDE, E.lin],\n    [79.5, WIDE],\n    [80.3, [762, 545, 1.7]],\n    [T.alarm - 0.05, [762, 545, 1.7]],\n    [T.alarm + 0.35, WIDE, E.out],\n    [82.9, WIDE],\n    [83.5, [1180, 300, 1.5]],\n    [86.7, [1180, 300, 1.5]],\n    [87.3, [430, 300, 1.6]],\n    [88.8, [430, 300, 1.6]],\n    [89.6, [1160, 560, 1.85]],\n    [T.askIn - 0.1, [1160, 560, 1.85]],\n    [T.askIn + 0.55, [470, 300, 1.85]],\n    [T.nilsCam, [470, 300, 1.85]],\n    [T.nilsCam + 0.65, [1160, 560, 1.85]],\n    [T.credits - 0.02, [1160, 560, 1.85]],\n    [T.credits + 0.35, WIDE, E.out],\n    [T.dur, WIDE],\n  ]);",
);

// The office freezes when the credits run out: its cast and effects run on the stopped clock.
js = rep(js, "    // Cast\n    for (const c of cast) {", "    // Cast and effects, on the office's own clock\n    ((t) => {\n    for (const c of cast) {");
js = rep(js, "    // Brand and caption", "    })(wt);\n\n    // Brand and caption");
js = rep(js, "      a.currentTime = t * 1000;", "      a.currentTime = Math.min(t, T.credits) * 1000;");

// Light, dim and blur after the false ending
js = rep(js, "    [T.seven + 1.8, 0],\n  ]);", "    [T.seven + 1.8, 0],\n    [T.morning - 0.1, 0],\n    [T.morning, 1],\n    [T.morning + 2.2, 0],\n  ]);");
js = rep(js, "    [T.outroLogo + 0.35, 0.72],\n  ]);", "    [T.outroLogo + 0.35, 0.72],\n    [T.outroEnd + 1.9, 0.72],\n    [T.outroEnd + 2.0, 0],\n  ]);");
js = rep(js, "    [T.outroLogo + 0.35, 7],\n  ]);", "    [T.outroLogo + 0.35, 7],\n    [T.outroEnd + 1.9, 7],\n    [T.outroEnd + 2.0, 0],\n  ]);");
js = rep(js, "    shade.style.opacity = clamp((t - 6.6) / 0.6) * (1 - clamp((t - T.briefingOut) / 0.5));", "    shade.style.opacity = Math.max(clamp((t - 6.6) / 0.6) * (1 - clamp((t - T.briefingOut) / 0.5)), clamp((t - T.alarm - 0.3) / 0.5) * (1 - clamp((t - T.credits) / 0.4)));");
js = rep(js, "    fade.style.opacity = E.inOut(clamp((t - (T.dur - 0.5)) / 0.45));", "    fade.style.opacity = fadeT(t);");
js = rep(js, "    if (t >= T.outroLogo - 0.15) {", "    if (t >= T.outroLogo - 0.15 && t < T.outroEnd) {");
js = rep(js, "    show(hudBrand, t, 7.0, T.outroLogo - 0.1, { dy: -16, s0: 1 });", "    if (t < T.outroEnd) show(hudBrand, t, 7.0, T.outroLogo - 0.1, { dy: -16, s0: 1 });\n    else show(hudBrand, t, T.morning + 0.2, T.black + 0.9, { dy: -16, s0: 1 });");

// Captions and cursor
js = rep(
  js,
  '{ a: 58.0, b: 65.0, k: "Morning briefing", h: "One briefing. <b>Every item links to its source.</b>" },',
  '{ a: 58.0, b: 65.0, k: "Morning briefing", h: "One briefing. <b>Every item links to its source.</b>" },\n    { a: T.alarm + 0.6, b: 87.0, k: "Breaking news", h: "The AI bubble has popped. <b>The office takes it badly.</b>" },\n    { a: T.sellIn + 0.1, b: T.askIn - 0.15, k: "Portfolio", h: "Nils was allowed to sell. <b>So he is selling.</b>" },\n    { a: T.zoomIn + 1.15, b: T.accessOut, k: "Three weeks ago", h: "You ticked it. <b>You did not read it.</b>" },',
);
js = rep(
  js,
  '{ keys: [[62.0, [1560, 1040]], [62.75, "#btn-resolve"], [63.3, "#btn-resolve"], [64.0, [1960, 1130]]], clicks: [T.resolve] },',
  '{ keys: [[62.0, [1560, 1040]], [62.75, "#btn-resolve"], [63.3, "#btn-resolve"], [64.0, [1960, 1130]]], clicks: [T.resolve] },\n    { keys: [[95.75, [1700, 1010]], [96.18, "#send"], [96.5, "#send"], [96.85, [1840, 1080]]], clicks: [T.askSend] },\n    { keys: [[99.0, [1380, 960]], [99.62, [748, 468]], [100.2, [748, 468]], [100.6, [690, 600]]], clicks: [T.nilsClick] },\n    { keys: [[104.6, [1560, 1000]], [105.55, "#btn-credits"], [107.7, "#btn-credits"], [108.3, [1620, 1040]]], clicks: [T.addClick] },',
);
fs.writeFileSync("film5.js", js);
fs.writeFileSync("film5.html", read("film3.html").replace("film3.js", "film5.js").replace('<link rel="stylesheet" href="film2-extra.css">', '<link rel="stylesheet" href="film2-extra.css">\n<link rel="stylesheet" href="film5-extra.css">'));
fs.writeFileSync(
  "film5-extra.css",
  read("film4-extra.css")
    .replace(/#veil \{[^\n]*\n/, "")
    .replace(/#card-flash \{[^\n]*\n/, "") +
    "\n/* v2: Nils's access, opened by the viewer, with the view closing in on one row. */\n#card-nils { left: 1216px; top: 176px; z-index: 31; background: #151a24; }\n#card-nils .head2 { display: flex; gap: 16px; align-items: center; margin-bottom: 18px; }\n#card-nils .head2 h3 { margin: 6px 0 0; }\n#card-nils .row { transform-origin: 50% 50%; }\n",
);

// Soundtrack
let syn = read("synth3.mjs");
syn = rep(syn, "third cut's soundtrack", "director's cut v2 soundtrack");
syn = rep(syn, "soundtrack3.wav", "soundtrack5.wav");
syn = rep(syn, "cues3.json", "cues5.json");
syn = rep(syn, "film3.js", "film5.js");
syn = rep(syn, "const FX = bus();", "const FX = bus();\nconst M2 = bus(); // the stinger's music");
syn = rep(syn, "// ---------------------------------------------------------------- reverb, mix, write", read("s5-sound.js") + "\n// ---------------------------------------------------------------- reverb, mix, write");
syn = rep(
  syn,
  "  const wetF = reverb(FX.wet[ch], ch * 0.0006);\n  for (let n = 0; n < N; n++) out[ch][n] = MUSIC_GAIN * (MUSIC.dry[ch][n] + 0.9 * wetM[n]) + FX_GAIN * (FX.dry[ch][n] + 0.9 * wetF[n]);",
  "  const wetF = reverb(FX.wet[ch], ch * 0.0006);\n  const wet2 = reverb(M2.wet[ch], ch * 0.0006);\n  for (let n = 0; n < N; n++) {\n    const t = n / SR;\n    out[ch][n] = MUSIC_GAIN * gMain(t) * (MUSIC.dry[ch][n] + 0.9 * wetM[n]) + MUSIC_GAIN * g2(t) * (M2.dry[ch][n] + 0.9 * wet2[n]) + FX_GAIN * gFx(t) * (FX.dry[ch][n] + 0.9 * wetF[n]);\n  }",
);
syn = rep(syn, '["outro", 72, 76.8]]', '["outro", 72, 76.8], ["morning", 76.8, 82], ["panic", 82, 94.4], ["ask", 94.4, 98.4], ["huh", 98.45, 98.9], ["open", 98.9, 102.2], ["oh", 102.25, 102.9], ["credits", 103.9, 108.3], ["close", 109.3, 123]]');
fs.writeFileSync("synth5.mjs", syn);
console.log("director's cut v2 written");
