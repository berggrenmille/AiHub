// Director's cut, made from the third cut: a reworded last tile, and a satirical stinger after the
// false ending. The stinger's code lives in s4-script.js, s4-overlays.js, s4-update.js and s4-sound.js.
const fs = require("fs");
const rep = (src, a, b) => {
  if (!src.includes(a)) throw new Error("missing: " + a.slice(0, 80));
  return src.split(a).join(b);
};
const read = (f) => fs.readFileSync(f, "utf8");

let js = read("film3.js");
js = rep(js, "// AiHub demo, third cut:", "// AiHub demo, director's cut (the third cut plus a satirical stinger after the false ending):");
js = rep(js, '"Outlook, Teams, Jira, your files and the web."', '"Outlook, Teams, Jira and anything else you connect."');

// Times
js = rep(
  js,
  "    dur: 76.8,",
  "    dur: 120.0,\n    outroEnd: 76.8,\n    morning: 79.0,\n    seven2: 79.4,\n    hugo: 80.1,\n    alarm: 82.0,\n    sellIn: 89.7,\n    sell: 90.6,\n    flashIn: 94.4,\n    flashClicks: [95.5, 96.15, 96.8],\n    flashOut: 97.3,\n    veraLine: 97.7,\n    credits: 100.2,\n    addClick: 102.0,\n    declined: 103.1,\n    black: 104.6,\n    wiseIn: 105.8,\n    legalIn: 107.3,\n    wiseOut: 118.5,",
);
js = rep(js, "vary(c, T.briefingOut - 0.3 + n * 0.11, T.dur + 1, n * 0.17);", "vary(c, T.briefingOut - 0.3 + n * 0.11, T.alarm, n * 0.17);");

// The stinger's script, before the cast's timelines are sorted.
js = rep(js, "  cast.forEach((c) => {\n    c.tl.sort((a, b) => a.t - b.t);", read("s4-script.js") + "  cast.forEach((c) => {\n    c.tl.sort((a, b) => a.t - b.t);");

// World: loose paper shares the reports' renderer, and a red alarm light sits over the floor.
js = rep(js, '  papers.forEach((p) => {\n    p.el = el("div", "paper");\n    lFx.append(p.el);\n  });', '  const allPapers = papers.concat(litter);\n  allPapers.forEach((p) => {\n    p.el = el("div", "paper");\n    lFx.append(p.el);\n  });');
js = rep(js, "    for (const pp of papers) {", "    for (const pp of allPapers) {");
js = rep(js, "  camera.append(tint);", '  camera.append(tint);\n  const alarm = el("div");\n  alarm.id = "alarm";\n  camera.append(alarm);');
js = rep(js, '        c.walkEl.classList.toggle("still", st.kind === "stand");', '        c.walkEl.classList.toggle("still", st.kind === "stand");\n        c.walkEl.classList.toggle("run", c.runFrom !== undefined && t >= c.runFrom);');

// Overlays and their update code
js = rep(js, '  const caption = ov("caption", "", `<div class="k"></div><div class="h"></div>`);', read("s4-overlays.js") + '  const caption = ov("caption", "", `<div class="k"></div><div class="h"></div>`);');
js = rep(js, "    // Cursor\n    let curOn = false;", read("s4-update.js") + "    // Cursor\n    let curOn = false;");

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
  "    [T.outroEnd, [880, 455, 0.9], E.out],\n    [T.outroEnd + 0.1, WIDE, E.lin],\n    [79.5, WIDE],\n    [80.3, [762, 545, 1.7]],\n    [T.alarm - 0.05, [762, 545, 1.7]],\n    [T.alarm + 0.35, WIDE, E.out],\n    [82.9, WIDE],\n    [83.5, [1180, 300, 1.5]],\n    [86.7, [1180, 300, 1.5]],\n    [87.3, [430, 300, 1.6]],\n    [88.8, [430, 300, 1.6]],\n    [89.6, [1160, 560, 1.85]],\n    [T.flashOut, [1160, 560, 1.85]],\n    [T.flashOut + 0.5, [470, 300, 1.85]],\n    [T.credits - 0.75, [470, 300, 1.85]],\n    [T.credits - 0.2, WIDE, E.out],\n    [T.dur, WIDE],\n  ]);",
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
  '{ a: 58.0, b: 65.0, k: "Morning briefing", h: "One briefing. <b>Every item links to its source.</b>" },\n    { a: T.alarm + 0.6, b: 87.0, k: "Breaking news", h: "The AI bubble has popped. <b>The office takes it badly.</b>" },\n    { a: T.sellIn + 0.1, b: T.flashIn - 0.15, k: "Portfolio", h: "Nils was allowed to sell. <b>So he is selling.</b>" },\n    { a: T.flashIn + 0.3, b: T.flashOut, k: "Three weeks ago", h: "You were in a <b>hurry.</b>" },',
);
js = rep(
  js,
  '{ keys: [[62.0, [1560, 1040]], [62.75, "#btn-resolve"], [63.3, "#btn-resolve"], [64.0, [1960, 1130]]], clicks: [T.resolve] },',
  '{ keys: [[62.0, [1560, 1040]], [62.75, "#btn-resolve"], [63.3, "#btn-resolve"], [64.0, [1960, 1130]]], clicks: [T.resolve] },\n    { keys: [[94.85, [1560, 1010]], [95.42, "#tog-sell"], [95.75, "#tog-sell"], [96.08, "#tog-never"], [96.4, "#tog-never"], [96.74, "#btn-flash"], [97.05, "#btn-flash"], [97.3, [1500, 900]]], clicks: T.flashClicks },\n    { keys: [[100.9, [1560, 1000]], [101.85, "#btn-credits"], [104.0, "#btn-credits"], [104.6, [1620, 1040]]], clicks: [T.addClick] },',
);
fs.writeFileSync("film4.js", js);
fs.writeFileSync("film4.html", read("film3.html").replace("film3.js", "film4.js").replace('<link rel="stylesheet" href="film2-extra.css">', '<link rel="stylesheet" href="film2-extra.css">\n<link rel="stylesheet" href="film4-extra.css">'));

// Soundtrack
if (fs.existsSync("s4-sound.js")) {
  let syn = read("synth3.mjs");
  syn = rep(syn, "third cut's soundtrack", "director's cut soundtrack");
  syn = rep(syn, "soundtrack3.wav", "soundtrack4.wav");
  syn = rep(syn, "cues3.json", "cues4.json");
  syn = rep(syn, "film3.js", "film4.js");
  syn = rep(syn, "const FX = bus();", "const FX = bus();\nconst M2 = bus(); // the stinger's music");
  syn = rep(syn, "// ---------------------------------------------------------------- reverb, mix, write", read("s4-sound.js") + "\n// ---------------------------------------------------------------- reverb, mix, write");
  syn = rep(
    syn,
    "  const wetF = reverb(FX.wet[ch], ch * 0.0006);\n  for (let n = 0; n < N; n++) out[ch][n] = MUSIC_GAIN * (MUSIC.dry[ch][n] + 0.9 * wetM[n]) + FX_GAIN * (FX.dry[ch][n] + 0.9 * wetF[n]);",
    "  const wetF = reverb(FX.wet[ch], ch * 0.0006);\n  const wet2 = reverb(M2.wet[ch], ch * 0.0006);\n  for (let n = 0; n < N; n++) {\n    const t = n / SR;\n    out[ch][n] = MUSIC_GAIN * gMain(t) * (MUSIC.dry[ch][n] + 0.9 * wetM[n]) + MUSIC_GAIN * g2(t) * (M2.dry[ch][n] + 0.9 * wet2[n]) + FX_GAIN * gFx(t) * (FX.dry[ch][n] + 0.9 * wetF[n]);\n  }",
  );
  syn = rep(syn, '["outro", 72, 76.8]]', '["outro", 72, 76.8], ["morning", 76.8, 82], ["panic", 82, 94.4], ["flash", 94.4, 97.3], ["peak", 97.3, 100.2], ["credits", 100.2, 104.6], ["close", 105.6, 119]]');
  fs.writeFileSync("synth4.mjs", syn);
}
console.log("director's cut written");
