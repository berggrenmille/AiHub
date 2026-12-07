// Third cut, made from the second: the access scene moves from Oskar's mail into the Jira sequence,
// where each tool is labelled by what it can do (Reads, Changes, Destructive), and nothing is called safe.
const fs = require("fs");
const rep = (src, a, b) => {
  if (!src.includes(a)) throw new Error("missing: " + a.slice(0, 80));
  return src.split(a).join(b);
};

let js = fs.readFileSync("film2.js", "utf8");
js = rep(
  js,
  "// AiHub demo, second cut: named sources (Outlook, Teams, Jira), a connect scene, and a Jira manager\n// who briefs on a project and brings in workers to fix what is stuck. Everything is a function of time.",
  "// AiHub demo, third cut: named sources (Outlook, Teams, Jira), a connect scene, and a Jira manager who\n// briefs on a project, brings in workers to fix what is stuck, and asks for each Jira tool they need.\n// Everything is a function of time.",
);

// Times
js = rep(js, "    fixOut: 33.4,\n    boardIn: 33.6,\n    boardMoves: [35.2, 35.6, 37.4, 38.6],\n    boardOut: 40.2,\n    accessIn: 44.1,\n    toggle: 45.6,\n    accessApprove: 46.7,\n    accessOut: 47.9,", "    fixOut: 33.2,\n    toolsIn: 33.4,\n    toolsToggle: 35.1,\n    toolsApprove: 36.3,\n    toolsOut: 37.2,\n    boardIn: 37.4,\n    boardMoves: [39.1, 39.5, 41.3, 42.5],\n    boardOut: 44.2,");
js = rep(js, "[24.0, 1.0], [33.4, 0.9], [40.1, 0.8], [47.8, 1.2],", "[24.0, 1.0], [37.2, 0.9], [44.1, 0.8], [47.8, 1.2],");

// Maja's script
js = rep(
  js,
  'm.pres.push([24.2, "collecting"], [T.fixRaise, "waiting_for_approval"], [T.fixApprove + 0.1, "working"], [37.5, "reviewing"], [40.3, "working"]);',
  'm.pres.push([24.2, "collecting"], [T.fixRaise, "waiting_for_approval"], [T.fixApprove + 0.1, "working"], [T.toolsIn, "waiting_for_approval"], [T.toolsApprove + 0.1, "working"], [T.boardMoves[2] + 0.2, "reviewing"], [T.boardOut - 0.1, "working"]);',
);
js = rep(js, '{ a: 38.9, b: 40.1, text: "Two fixes are ready for you." }', '{ a: 33.55, b: 35.4, text: "They need a few Jira tools." }, { a: T.boardMoves[3] + 0.25, b: T.boardOut - 0.15, text: "Two fixes are ready for you." }');
js = rep(js, 'pip.bub.push({ a: T.boardMoves[2] - 0.05, b: 38.75, text: "Fix is up. PR #482." });', 'pip.bub.push({ a: T.boardMoves[2] - 0.05, b: T.boardMoves[2] + 1.3, text: "Fix is up. PR #482." });');
js = rep(js, "vary(C.oskar, 22.8, 40.6, 0.3);", "vary(C.oskar, 22.8, 44.8, 0.3);");

// Maja asks Oskar, later than before; Oskar no longer asks for mail access.
js = rep(js, 'const there = walk(m, 40.9, out, "stand", { speed: 330, fadeOut: false });', 'const there = walk(m, 44.9, out, "stand", { speed: 330, fadeOut: false });');
js = rep(js, 'walk(m, 43.45, [...out].reverse(), "desk", { speed: 330, fadeIn: false });', 'walk(m, 47.55, [...out].reverse(), "desk", { speed: 330, fadeIn: false });');
js = rep(js, '{ a: there + 0.05, b: 42.3, text: "Did the client mail about ATL-207?" }', '{ a: there + 0.05, b: 46.4, text: "Did the client mail about ATL-207?" }');
js = rep(js, '{ a: 42.35, b: 43.5, text: "On Tuesday. I\'ll link it." }', '{ a: 46.45, b: 47.6, text: "On Tuesday. I\'ll link it." }');
js = rep(js, 'o.pres.push([41.1, "idle"], [43.55, "working"], [43.9, "waiting_for_approval"], [T.accessApprove + 0.1, "working"]);\n    m.pres.push([44.0, "working"]);\n    vary(m, 45.5, T.meetStart - 0.4, 0.7);', 'o.pres.push([45.1, "idle"], [47.65, "working"]);\n    m.pres.push([48.1, "working"]);');

// The card: Jira tools by what they can do.
const before = js.length;
js = js.replace(
  /const cardAccess = ov\([\s\S]*?\n  \);\n/,
  `const cardTools = ov(
    "card-tools",
    "card",
    \`<div class="eyebrow"><span class="dot"></span>Access request</div><h3>Which Jira tools may the workers use?</h3>
    <div class="row"><div class="toggle on"></div><div class="who"><b>Read issues and comments</b><span>Maja already has this</span></div><span class="chip">Reads</span></div>
    <div class="row"><div class="toggle unsafe" id="tog-change"></div><div class="who"><b>Comment and move tickets</b><span>To report progress on the board</span></div><span class="chip high">Changes</span></div>
    <div class="row"><div class="toggle"></div><div class="who"><b>Delete issues</b><span>Asked for on its own, never with the rest</span></div><span class="chip unsafe">Destructive</span></div>
    <div class="btns"><div class="btn" id="btn-tools">\${ico.check(24)}<span>Allow</span></div><div class="btn ghost">Decline</div></div>\`,
  );
`,
);
if (js.length === before) throw new Error("access card not replaced");
js = rep(
  js,
  '    // Access\n    show(cardAccess, t, T.accessIn, T.accessOut, { dy: 40, k: 1.1 });\n    $("#tog-send").classList.toggle("on", t >= T.toggle + 0.06);\n    button("#btn-allow", t, T.accessApprove, "Allowed");',
  '    // Access: the Jira tools the workers may use\n    show(cardTools, t, T.toolsIn, T.toolsOut, { dy: 40, k: 1.1 });\n    $("#tog-change").classList.toggle("on", t >= T.toolsToggle + 0.06);\n    button("#btn-tools", t, T.toolsApprove, "Allowed");',
);

// Camera, captions, cursor
js = rep(
  js,
  "    [25.0, JIRA],\n    [33.4, JIRA],\n    [34.3, [1110, 285, 1.62]],\n    [40.1, [1110, 285, 1.62]],\n    [40.9, [900, 250, 1.9]],\n    [43.7, [900, 250, 1.9]],\n    [44.3, [878, 250, 1.85]],\n    [47.8, [878, 250, 1.85]],",
  "    [25.0, JIRA],\n    [37.2, JIRA],\n    [38.1, [1110, 285, 1.62]],\n    [44.1, [1110, 285, 1.62]],\n    [44.9, [900, 250, 1.9]],\n    [47.8, [900, 250, 1.9]],",
);
js = rep(js, '{ a: 29.7, b: 33.4, k: "Projects", h: "Then she offers to <b>bring in workers to fix it.</b>" },', '{ a: 29.7, b: 33.3, k: "Projects", h: "Then she offers to <b>bring in workers to fix it.</b>" },\n    { a: 33.5, b: 37.2, k: "Access", h: "Every tool that changes something <b>needs its own tick.</b>" },');
js = rep(js, '{ a: 33.6, b: 40.1, k: "Workers", h: "They do the work. <b>You review the result.</b>" },', '{ a: 37.4, b: 44.1, k: "Workers", h: "They do the work. <b>You review the result.</b>" },');
js = rep(js, '{ a: 40.4, b: 43.7, k: "Teamwork", h: "They <b>ask each other</b>, like colleagues do." },\n    { a: 44.0, b: 47.9, k: "Access", h: "Anything done in your name <b>needs its own tick.</b>" },', '{ a: 44.4, b: 47.9, k: "Teamwork", h: "They <b>ask each other</b>, like colleagues do." },');
js = rep(js, '[32.7, "#btn-fix"], [33.3, [1960, 1130]]]', '[32.7, "#btn-fix"], [33.15, [1800, 930]]]');
js = rep(
  js,
  '{ keys: [[44.85, [1720, 1010]], [45.48, "#tog-send"], [45.95, "#tog-send"], [46.58, "#btn-allow"], [47.1, "#btn-allow"], [47.75, [1960, 1130]]], clicks: [T.toggle, T.accessApprove] },',
  '{ keys: [[34.3, [1800, 930]], [34.98, "#tog-change"], [35.5, "#tog-change"], [36.16, "#btn-tools"], [36.7, "#btn-tools"], [37.2, [1960, 1130]]], clicks: [T.toolsToggle, T.toolsApprove] },',
);
// Cursor sessions must stay in time order for the frame loop.
fs.writeFileSync("film3.js", js);

fs.writeFileSync("film3.html", fs.readFileSync("film2.html", "utf8").replace("film2.js", "film3.js"));
let css = fs.readFileSync("film2-extra.css", "utf8");
if (!css.includes("#card-tools")) css = css.replace("#card-jira, #card-fix { left: 1216px; top: 170px; }", "#card-jira, #card-fix, #card-tools { left: 1216px; top: 170px; }");
fs.writeFileSync("film2-extra.css", css);

let syn = fs.readFileSync("synth2.mjs", "utf8");
syn = rep(syn, "second cut's soundtrack", "third cut's soundtrack");
syn = rep(syn, "soundtrack2.wav", "soundtrack3.wav");
syn = rep(syn, "cues2.json", "cues3.json");
syn = rep(syn, "film2.js", "film3.js");
syn = rep(
  syn,
  "// Access.\ncard(T.accessIn);\nclick(T.toggle, 1.0);\ntick(T.toggle + 0.07, 2.0, 1300, 0.3);\nclick(T.accessApprove, 1.1);\n[76, 83].forEach((m, i) => bell(FX, T.accessApprove + 0.1 + i * 0.1, m, 0.9, 0.3));",
  "// Access: the Jira tools.\ncard(T.toolsIn);\n[0, 1, 2].forEach((i) => tick(T.toolsIn + 0.35 + i * 0.15, 1.2, 1700 + i * 150, 0.4));\nclick(T.toolsToggle, 1.0);\ntick(T.toolsToggle + 0.07, 2.0, 1300, 0.3);\nclick(T.toolsApprove, 1.1);\n[76, 83].forEach((m, i) => bell(FX, T.toolsApprove + 0.1 + i * 0.1, m, 0.9, 0.3));",
);
fs.writeFileSync("synth3.mjs", syn);
console.log("third cut written");
