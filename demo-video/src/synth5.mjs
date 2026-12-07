// Synthesizes the director's cut v2 soundtrack (music bed and sound effects) into soundtrack5.wav.
// Everything is generated here from sine waves and noise: no samples, no outside assets.
// The effect times come from cues5.json, which cues.mjs reads out of film5.js.
import fs from "node:fs";

const cues = JSON.parse(fs.readFileSync("cues5.json", "utf8"));
const T = cues.T;
const SR = 48000;
const DUR = T.dur;
const N = Math.round(SR * DUR);

const bus = () => ({ dry: [new Float32Array(N), new Float32Array(N)], wet: [new Float32Array(N), new Float32Array(N)] });
const MUSIC = bus();
const FX = bus();
const M2 = bus(); // the stinger's music

let seed = 20261112;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let v = seed;
  v = Math.imul(v ^ (v >>> 15), v | 1);
  v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
  return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
};
const noise = () => rnd() * 2 - 1;
const TAU = Math.PI * 2;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function put(b, t0, dur, fn, { gain = 1, pan = 0, rev = 0 } = {}) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(dur * SR);
  const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < n; i++) {
    const at = i0 + i;
    if (at < 0) continue;
    if (at >= N) break;
    const s = fn(i / SR, i);
    b.dry[0][at] += s * gl;
    b.dry[1][at] += s * gr;
    if (rev) {
      b.wet[0][at] += s * gl * rev;
      b.wet[1][at] += s * gr * rev;
    }
  }
}
function bandpass(q) {
  let low = 0;
  let band = 0;
  return (x, fc) => {
    const f = 2 * Math.sin((Math.PI * Math.min(fc, SR / 6.5)) / SR);
    low += f * band;
    const high = x - low - q * band;
    band += f * high;
    return band;
  };
}
const attack = (t, a) => (t < a ? t / a : 1);

// ---------------------------------------------------------------- instruments
function pluck(b, t, midi, vel = 1, pan = 0, rev = 0.3) {
  const f = mtof(midi);
  put(
    b,
    t,
    1.3,
    (x) =>
      attack(x, 0.004) *
      (Math.sin(TAU * f * x) * Math.exp(-x / 0.3) +
        0.45 * Math.sin(TAU * 2 * f * x) * Math.exp(-x / 0.15) +
        0.22 * Math.sin(TAU * 3 * f * x) * Math.exp(-x / 0.09) +
        0.2 * Math.sin(TAU * 4 * f * x) * Math.exp(-x / 0.06) +
        0.1 * Math.sin(TAU * 6 * f * x) * Math.exp(-x / 0.03) +
        0.25 * noise() * Math.exp(-x / 0.003)),
    { gain: 0.13 * vel, pan, rev },
  );
}
function bell(b, t, midi, vel = 1, pan = 0, rev = 0.5) {
  const f = mtof(midi);
  const parts = [
    [1, 1, 1.1],
    [2.0, 0.45, 0.7],
    [3.01, 0.22, 0.45],
    [4.2, 0.12, 0.28],
    [5.4, 0.06, 0.18],
  ];
  put(b, t, 2.6, (x) => attack(x, 0.003) * parts.reduce((s, [r, a, d]) => s + a * Math.sin(TAU * f * r * x) * Math.exp(-x / d), 0), { gain: 0.1 * vel, pan, rev });
}
function pad(b, t, dur, notes, gain = 1, bright = 1) {
  const rel = 0.7;
  for (const midi of notes) {
    for (const [det, pan] of [
      [0.9975, -0.55],
      [1.0025, 0.55],
    ]) {
      const f = mtof(midi) * det;
      const ph = rnd() * TAU;
      put(
        b,
        t,
        dur + rel,
        (x) => {
          const env = Math.min(attack(x, 0.5), x > dur ? 1 - (x - dur) / rel : 1);
          const w = TAU * f * x + ph + 0.6 * Math.sin(TAU * 0.23 * x + ph);
          return env * (Math.sin(w) + 0.4 * bright * Math.sin(2 * w) + 0.22 * bright * Math.sin(3 * w) + 0.12 * bright * Math.sin(4 * w) + 0.07 * bright * Math.sin(5 * w) + 0.04 * bright * Math.sin(6 * w));
        },
        { gain: 0.028 * gain, pan, rev: 0.35 },
      );
    }
  }
}
function bass(b, t, midi, dur, vel = 1) {
  const f = mtof(midi);
  put(b, t, dur + 0.05, (x) => attack(x, 0.006) * Math.min(1, (dur + 0.05 - x) / 0.05) * Math.exp(-x / 0.6) * (Math.sin(TAU * f * x) + 0.28 * Math.sin(TAU * 2 * f * x) + 0.08 * Math.sin(TAU * 3 * f * x)), { gain: 0.165 * vel });
}
function kick(b, t, vel = 1) {
  let phase = 0;
  put(
    b,
    t,
    0.4,
    (x) => {
      phase += (TAU * (46 + 115 * Math.exp(-x / 0.028))) / SR;
      return Math.sin(phase) * Math.exp(-x / 0.15) + 0.25 * noise() * Math.exp(-x / 0.004);
    },
    { gain: 0.36 * vel },
  );
}
function snap(b, t, vel = 1) {
  const bp = bandpass(0.9);
  put(b, t, 0.22, (x) => bp(noise(), 1900) * (Math.exp(-x / 0.012) + 0.7 * Math.exp(-Math.abs(x - 0.011) / 0.01) + 0.9 * Math.exp(-Math.max(0, x - 0.02) / 0.05) * (x > 0.02 ? 1 : 0)), { gain: 0.17 * vel, rev: 0.25, pan: 0.1 });
}
function hat(b, t, vel = 1, pan = 0.25) {
  let last = 0;
  put(
    b,
    t,
    0.08,
    (x) => {
      const n = noise();
      const hp = n - last;
      last = n;
      return hp * Math.exp(-x / 0.024);
    },
    { gain: 0.085 * vel, pan, rev: 0.1 },
  );
}

// ---------------------------------------------------------------- effects
function pop(t, f0, f1, vel = 1, pan = 0) {
  let phase = 0;
  put(
    FX,
    t,
    0.16,
    (x) => {
      phase += (TAU * (f0 + (f1 - f0) * clamp(x / 0.06))) / SR;
      return attack(x, 0.002) * Math.sin(phase) * Math.exp(-x / 0.045);
    },
    { gain: 0.16 * vel, pan, rev: 0.25 },
  );
}
const note = (t, midi, vel = 1, pan = 0) => pop(t, mtof(midi), mtof(midi), vel, pan);
function click(t, vel = 1) {
  put(FX, t, 0.03, (x) => noise() * Math.exp(-x / 0.0018) * 0.8 + Math.sin(TAU * 1500 * x) * Math.exp(-x / 0.006), { gain: 0.2 * vel, rev: 0.1 });
}
function tick(t, vel = 1, f = 2600, pan = 0) {
  put(FX, t, 0.02, (x) => (Math.sin(TAU * f * x) + 0.5 * noise()) * Math.exp(-x / 0.0035), { gain: 0.07 * vel, pan });
}
function whoosh(t, dur, f0, f1, vel = 1, pan0 = 0, pan1 = 0) {
  const bp = bandpass(0.5);
  const i0 = Math.round(t * SR);
  const n = Math.round(dur * SR);
  for (let i = 0; i < n && i0 + i < N; i++) {
    const p = i / n;
    const s = bp(noise(), f0 * (f1 / f0) ** p) * Math.sin(Math.PI * p) ** 1.6 * 0.11 * vel;
    const pan = pan0 + (pan1 - pan0) * p;
    FX.dry[0][i0 + i] += s * Math.cos(((pan + 1) * Math.PI) / 4);
    FX.dry[1][i0 + i] += s * Math.sin(((pan + 1) * Math.PI) / 4);
    FX.wet[0][i0 + i] += s * 0.2;
    FX.wet[1][i0 + i] += s * 0.2;
  }
}
function thump(t, vel = 1, pan = 0) {
  put(FX, t, 0.2, (x) => Math.sin(TAU * (150 - 280 * x) * x) * Math.exp(-x / 0.035), { gain: 0.1 * vel, pan });
}
function success(t, vel = 1) {
  [79, 86, 91].forEach((m, i) => bell(FX, t + i * 0.075, m, 0.95 * vel, 0.1 * (i - 1)));
}
function impact(t, vel = 1) {
  put(FX, t, 1.2, (x) => Math.sin(TAU * (48 + 40 * Math.exp(-x / 0.05)) * x) * Math.exp(-x / 0.3), { gain: 0.42 * vel });
  const bp = bandpass(0.7);
  put(FX, t, 0.5, (x) => bp(noise(), 900) * Math.exp(-x / 0.09), { gain: 0.16 * vel, rev: 0.5 });
}
/** A card sliding in. */
function card(t, pan = 0.4) {
  whoosh(t - 0.05, 0.45, 700, 2200, 0.9, pan + 0.3, pan);
  pop(t + 0.05, 380, 560, 0.7, pan);
}
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93];

// ---------------------------------------------------------------- music: 32 bars of 2.4 s at 100 BPM
const BAR = 2.4;
const BEAT = 0.6;
const CH = {
  C: { bass: 36, pad: [48, 55, 62, 64], arp: [60, 64, 67, 72, 74] },
  G: { bass: 43, pad: [47, 55, 62, 67], arp: [59, 62, 67, 71, 74] },
  Am: { bass: 45, pad: [45, 52, 60, 64], arp: [57, 60, 64, 69, 72] },
  F: { bass: 41, pad: [53, 57, 60, 67], arp: [57, 60, 65, 69, 72] },
};
const BARS = ["Am", "Am", "C", "Am", "F", "G", "C", "G", "Am", "F", "C", "G", "Am", "F", "C", "G", "Am", "F", "C", "G", "Am", "F", "Am", "F", "C", "G", "Am", "F", "Am", "G", "C", "C"];
const ARP = [0, 2, 1, 3, 2, 4, 3, 1];
const section = (bar) => (bar < 2 ? "intro" : bar === 2 ? "open" : bar < 6 ? "light" : bar < 10 ? "groove" : bar < 13 ? "focus" : bar < 20 ? "groove" : bar < 22 ? "meeting" : bar === 22 ? "night" : bar < 30 ? "groove" : "outro");

BARS.forEach((name, bar) => {
  const t = bar * BAR;
  const ch = CH[name];
  const sec = section(bar);
  if (sec === "intro") {
    if (bar === 0) pad(MUSIC, 0, 3.7, [45, 52, 57, 60], 0.9, 0.5);
    for (let i = 0; i < 8; i++) {
      const at = t + i * 0.3;
      if (at < 3.85) tick(at, 0.35 + at * 0.14, 1900, i % 2 ? 0.3 : -0.3);
    }
    return;
  }
  if (sec === "open") {
    pad(MUSIC, T.logo, 3.3, [48, 55, 60, 64, 67], 1.2, 1.1);
    [60, 67, 72, 76].forEach((m, i) => pluck(MUSIC, 4.25 + i * 0.15, m, 0.8, 0.2 * (i - 1.5), 0.5));
    return;
  }
  const night = sec === "night";
  pad(MUSIC, t, BAR, night ? [45, 52, 57] : ch.pad, night ? 0.9 : sec === "outro" ? 1.25 : 1, night ? 0.25 : 1);
  if (night) return;
  if (sec === "outro") {
    if (bar === 30) {
      kick(MUSIC, t, 0.8);
      bass(MUSIC, t, 36, 2.2, 0.9);
      [76, 79, 84].forEach((m, i) => bell(MUSIC, t + i * BEAT, m, 1.1, 0.15 * (i - 1)));
      ARP.forEach((k, i) => pluck(MUSIC, t + i * 0.3, ch.arp[k], 0.55, i % 2 ? 0.25 : -0.25));
    } else {
      bass(MUSIC, t, 36, 2.3, 0.7);
      [79, 76, 72].forEach((m, i) => bell(MUSIC, t + i * BEAT, m, 1.0, 0.15 * (1 - i)));
      pluck(MUSIC, t + 1.8, 60, 0.6, 0, 0.6);
    }
    return;
  }
  const full = sec === "groove";
  const focus = sec === "focus";
  const soft = sec === "light" || sec === "meeting";
  ARP.forEach((k, i) => {
    if (sec === "meeting" && i % 2 === 1 && i !== 7) return;
    const vel = (i % 2 === 0 ? 1 : 0.7) * (soft ? 0.62 : focus ? 0.8 : 0.95) * (0.92 + rnd() * 0.16);
    pluck(MUSIC, t + i * 0.3, ch.arp[k], vel, i % 2 ? 0.3 : -0.3);
  });
  if (full || focus) {
    bass(MUSIC, t, ch.bass, 0.5, 1);
    bass(MUSIC, t + 0.9, ch.bass, 0.22, 0.7);
    bass(MUSIC, t + 1.2, ch.bass, 0.5, 0.95);
    bass(MUSIC, t + 2.1, ch.bass + 7, 0.22, 0.65);
  } else {
    bass(MUSIC, t, ch.bass, 1.1, 0.8);
    if (sec === "meeting") bass(MUSIC, t + 1.5, ch.bass, 0.5, 0.55);
  }
  if (full) {
    kick(MUSIC, t, 1);
    kick(MUSIC, t + 1.2, 0.95);
    kick(MUSIC, t + 2.1, 0.5);
    snap(MUSIC, t + BEAT, 1);
    snap(MUSIC, t + 3 * BEAT, 1);
    for (let i = 0; i < 16; i++) hat(MUSIC, t + i * 0.15 + 0.004, i % 4 === 2 ? 0.5 : 0.28, -0.35);
  }
  if (focus) {
    kick(MUSIC, t, 0.8);
    kick(MUSIC, t + 1.2, 0.6);
  }
  if (full || focus || bar >= 4) for (let i = 0; i < 8; i++) hat(MUSIC, t + i * 0.3, (i % 2 ? 1 : 0.55) * (soft ? 0.6 : focus ? 0.8 : 1), i % 2 ? 0.35 : 0.15);
  if (full && [9, 19, 29].includes(bar)) [0, 1, 2].forEach((i) => hat(MUSIC, t + 1.8 + i * 0.15, 1.2, 0.3));
  if (bar === 12) [0, 1, 2].forEach((i) => hat(MUSIC, t + 1.8 + i * 0.15, 1.2, 0.3));
});
// A bell line from the briefing to the end, where the film peaks.
[
  [57.6, 76], [58.2, 79], [58.8, 84], [59.4, 81], [59.7, 79],
  [60.0, 74], [60.6, 79], [61.2, 83], [61.8, 81],
  [62.4, 76], [63.0, 72], [63.6, 76],
  [64.8, 77], [65.4, 81], [66.0, 84],
  [67.2, 76], [67.8, 81], [68.4, 84],
  [69.6, 79], [70.2, 83], [70.8, 86],
].forEach(([t, m]) => bell(MUSIC, t, m, 0.8, 0.2));

// ---------------------------------------------------------------- effects on the film's events
// Notifications pile up, then collapse into the logo.
for (let i = 0; i < 12; i++) {
  const at = 0.15 + ((i * 5) % 12) * 0.19 + 0.3;
  const [m, m2] = [[76, 81], [81, 84], [79, 84], [84, 88], [77, 81], [83, 86]][i % 6];
  note(at, m, 0.55 + at * 0.12, i % 2 ? 0.5 : -0.5);
  note(at + 0.09, m2, 0.5 + at * 0.12, i % 2 ? 0.5 : -0.5);
}
whoosh(3.2, 0.85, 300, 5200, 2.2);
{
  let phase = 0;
  put(
    FX,
    3.25,
    0.72,
    (x) => {
      phase += (TAU * (180 + 900 * (x / 0.72) ** 2)) / SR;
      return Math.sin(phase) * (x / 0.72) ** 2;
    },
    { gain: 0.07, rev: 0.3 },
  );
}
impact(T.logo, 1);
bell(FX, T.logo + 0.02, 84, 1.3, 0, 0.6);
bell(FX, T.logo + 0.02, 72, 1.0, 0, 0.6);
pop(4.25, 520, 700, 0.5);
pop(4.75, 620, 830, 0.45);
whoosh(5.7, 0.8, 2400, 260, 1.3);
// The lights come on.
[0.02, 0.14, 0.25].forEach((d, i) => tick(T.lights + d, 1.5, 3200 - i * 300));
put(FX, T.lights + 0.3, 0.9, (x) => Math.sin(TAU * 120 * x) * Math.sin(Math.PI * clamp(x / 0.9)) * 0.5 + Math.sin(TAU * 240 * x) * Math.sin(Math.PI * clamp(x / 0.9)) * 0.2, { gain: 0.06 });
[72, 76, 79, 84].forEach((m, i) => bell(FX, T.lights + 0.37 + i * 0.07, m, 0.6, 0.1 * i));
// Camera moves, speech bubbles, and people taking their seats.
T.camMoves.forEach(([t, d], i) => whoosh(t, d, 500, 1500, 0.5, i % 2 ? -0.5 : 0.5, i % 2 ? 0.5 : -0.5));
for (const c of cues.cast) for (const b of c.bub) pop(b.a, 420, 640, 0.6, c.id === "vera" ? -0.3 : 0.1);
for (const c of cues.cast) {
  c.tl.forEach((e, i) => {
    if (i === 0 || c.tl[i - 1].kind !== "walk") return;
    if (e.kind === "desk" || e.kind === "meet") thump(e.t, c.small ? 0.6 : 1, e.kind === "meet" ? 0.2 : -0.1);
  });
}
// Typing to Vera, and sending it.
pop(T.composerIn, 500, 760, 0.6, 0.4);
for (let i = 0; i < 46; i++) tick(T.typeStart + (i * (T.typeEnd - T.typeStart)) / 46 + (rnd() - 0.5) * 0.012, 0.7 + rnd() * 0.5, 2100 + rnd() * 900, 0.4);
click(T.send, 0.9);
whoosh(T.send + 0.15, 0.55, 1800, 500, 1.2, 0.5, -0.5);
// Vera's proposal.
note(T.raise, 79, 0.9, -0.4);
note(T.raise + 0.12, 84, 0.9, -0.4);
card(T.proposalIn);
[0, 1, 2, 3].forEach((i) => tick(T.proposalIn + 0.3 + i * 0.17, 1.3, 1700 + i * 200, 0.4));
click(T.approve, 1.1);
success(T.approve + 0.06);
// Pods appear.
cues.pods.forEach((t, i) => note(t, PENTA[i % 10] - 12, i < 4 ? 0.7 : 1.0, (i % 5) / 2.5 - 0.8));
cues.rings.forEach((t, i) => bell(FX, t + 0.05, PENTA[i + 2], 0.6, (i % 5) / 2.5 - 0.8, 0.5));
// Connections: one rising pair per account.
card(T.connectIn, -0.5);
click(T.connectClick, 1.1);
T.connected.forEach((t, i) => {
  note(t, [72, 76, 79][i], 0.9, -0.2 + i * 0.2);
  bell(FX, t + 0.08, [79, 84, 88][i], 0.9, -0.2 + i * 0.2);
});
// The Jira project.
card(T.jiraIn);
[0, 1, 2, 3].forEach((i) => tick(T.jiraIn + 0.3 + i * 0.22, 1.3, 1700 + i * 150, 0.4));
[0, 1, 2].forEach((i) => pop(T.jiraFlag + i * 0.12, 330, 290, 0.8, 0.4));
note(T.fixRaise, 79, 0.9, -0.1);
note(T.fixRaise + 0.12, 84, 0.9, -0.1);
card(T.fixIn);
click(T.fixApprove, 1.1);
success(T.fixApprove + 0.06);
card(T.boardIn);
T.boardMoves.forEach((t, i) => {
  whoosh(t, 0.4, 900, 2600, 0.6, 0.3, 0.6);
  tick(t + 0.4, 1.6, 1500, 0.5);
  if (i >= 2) bell(FX, t + 0.42, i === 2 ? 84 : 88, 0.9, 0.4);
});
// Access: the Jira tools.
card(T.toolsIn);
[0, 1, 2].forEach((i) => tick(T.toolsIn + 0.35 + i * 0.15, 1.2, 1700 + i * 150, 0.4));
click(T.toolsToggle, 1.0);
tick(T.toolsToggle + 0.07, 2.0, 1300, 0.3);
click(T.toolsApprove, 1.1);
[76, 83].forEach((m, i) => bell(FX, T.toolsApprove + 0.1 + i * 0.1, m, 0.9, 0.3));
// The meeting.
[79, 76].forEach((m, i) => bell(FX, T.meetStart + i * 0.22, m, 1.0, 0.2, 0.6));
note(T.meetLive, 81, 0.7, -0.5);
// Night: the clock runs, then strikes seven.
whoosh(T.nightIn, 0.9, 1600, 300, 1.0);
for (let t = T.clockRoll[0]; t < T.clockRoll[1] - 0.03; t += 0.062) tick(t, 0.9, 1500 + (t - T.clockRoll[0]) * 500, Math.sin(t * 9) * 0.4);
bell(FX, T.seven, 84, 2.0, 0, 0.7);
bell(FX, T.seven, 91, 1.1, 0.2, 0.7);
bell(FX, T.seven, 72, 1.4, -0.2, 0.7);
[65, 69, 72, 77, 81].forEach((m, i) => pluck(FX, T.seven + 0.17 + i * 0.09, m, 0.9, 0.2 * (i - 2), 0.5));
// Reports fly to Vera.
cues.papers.forEach((t, i) => {
  whoosh(t, 0.5, 2600, 5200, 0.5, (i % 5) / 2.5 - 0.6, -0.7);
  note(t + 0.05, PENTA[i], 0.4, (i % 5) / 2.5 - 0.6);
});
// The briefing.
whoosh(T.briefingIn - 0.1, 0.6, 400, 2000, 1.3);
[0, 1, 2].forEach((i) => pop(T.briefingIn + 0.55 + i * 0.4, 400 + i * 40, 600 + i * 60, 0.7, -0.3));
[0, 1, 2, 3].forEach((i) => note(T.briefingIn + 1.4 + i * 0.12, PENTA[i + 1], 0.5, 0.4));
click(T.resolve, 1.1);
success(T.resolve + 0.06);
whoosh(T.briefingOut - 0.45, 0.5, 1800, 500, 0.9);
// Values.
pop(T.valuesH, 420, 600, 0.5);
T.tiles.forEach((t, i) => {
  pop(t, 380, 560, 0.7, i - 1);
  bell(FX, t + 0.04, [72, 76, 79][i], 0.8, (i - 1) * 0.6);
});
// Outro.
whoosh(T.outroLogo - 0.55, 0.7, 500, 2600, 1.1);
impact(T.outroLogo + 0.02, 0.7);
bell(FX, T.outroLogo + 0.05, 79, 1.2, 0, 0.7);

// ---------------------------------------------------------------- the stinger's sound
// The main score fades out at the false ending and never comes back. The stinger has its own music bus.
const gMain = (t) => (t < T.outroEnd - 1.0 ? 1 : clamp((T.outroEnd - 0.1 - t) / 0.9));
const cutAt = (t, at, len) => (t < at ? 1 : clamp((at + len - t) / len));
// Panic music stops dead when the credits run out; the calm close starts after the fade to black.
const g2 = (t) => (t < T.black ? cutAt(t, T.credits, 0.12) : 1);
const gFx = (t) => (t > T.outroEnd - 0.02 ? 1 : gMain(t)) * (t < T.black ? 1 : t < T.black + 0.95 ? clamp((T.black + 0.9 - t) / 0.9) : 1);

/**
 * A wordless voice for the viewer's reactions: a pitched buzz and a little breath through three
 * formant resonators. It is a synthesized vowel, not a recording.
 */
function voice(t0, dur, f0a, f0b, formants, { breath = 0.06, gain = 0.3, pan = 0 } = {}) {
  const n = Math.round((dur + 0.06) * SR);
  const buf = new Float32Array(n);
  const res = formants.map(([F, bw, amp]) => {
    const r = Math.exp((-Math.PI * bw) / SR);
    return { a1: 2 * r * Math.cos((TAU * F) / SR), a2: -r * r, g: (1 - r) * amp, y1: 0, y2: 0 };
  });
  let phase = 0;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    const p = clamp(x / dur);
    const f0 = (f0a + (f0b - f0a) * p * p * (3 - 2 * p)) * (1 + 0.012 * Math.sin(TAU * 5.5 * x));
    phase += (TAU * f0) / SR;
    let buzz = 0;
    for (let k = 1; k <= 14; k++) buzz += Math.sin(k * phase) / k ** 1.15;
    const voiced = clamp((x - breath * 0.6) / 0.04);
    const src = buzz * voiced + noise() * 0.7 * (1 - clamp((x - breath) / 0.05)) + noise() * 0.03;
    let y = 0;
    for (const r of res) {
      const o = src * r.g + r.a1 * r.y1 + r.a2 * r.y2;
      r.y2 = r.y1;
      r.y1 = o;
      y += o;
    }
    buf[i] = y * Math.min(1, x / 0.025) * Math.min(1, (dur + 0.06 - x) / 0.08);
    peak = Math.max(peak, Math.abs(buf[i]));
  }
  put(FX, t0, n / SR, (_x, i) => buf[i] / peak, { gain, pan, rev: 0.18 });
}
const huh = (t) => voice(t, 0.3, 170, 262, [[640, 90, 1], [1190, 110, 0.5], [2390, 160, 0.25]], { breath: 0.09, gain: 0.48 });
const hmm = (t) => voice(t, 0.55, 152, 128, [[280, 70, 1], [1000, 150, 0.12], [2200, 200, 0.05]], { breath: 0, gain: 0.37 });
const oh = (t) => voice(t, 0.5, 190, 104, [[520, 90, 1], [880, 100, 0.6], [2500, 170, 0.15]], { breath: 0.02, gain: 0.46 });

// The record stops.
{
  const bp = bandpass(0.6);
  put(FX, T.outroEnd, 0.34, (x) => bp(noise(), 3200 * Math.exp(-x * 9) + 150) * (1 - x / 0.34), { gain: 0.5 });
  let phase = 0;
  put(
    FX,
    T.outroEnd,
    0.32,
    (x) => {
      phase += (TAU * (700 * Math.exp(-x * 8) + 60)) / SR;
      return Math.sin(phase) * (1 - x / 0.32);
    },
    { gain: 0.2 },
  );
}
// The next morning: seven strikes again, a semitone wrong.
bell(FX, T.outroEnd + 0.5, 60, 0.6, 0, 0.7);
bell(FX, T.seven2, 84, 1.7, 0, 0.7);
bell(FX, T.seven2, 85, 1.5, 0.15, 0.7);
bell(FX, T.seven2 + 0.03, 78, 1.0, -0.2, 0.7);
// The alarm: a two-tone siren, loud at first, then under the scene.
{
  const level = (t) => (t < T.alarm + 1.6 ? 1 : t < T.askIn ? 0.4 : t < T.askIn + 0.4 ? 0.4 - 0.45 * (t - T.askIn) : 0.22);
  put(
    FX,
    T.alarm,
    T.credits - T.alarm,
    (x) => {
      const seg = x % 0.36;
      const f = Math.floor(x / 0.36) % 2 ? 660 : 880;
      const w = TAU * f * seg;
      const edge = Math.min(1, seg / 0.012, (0.36 - seg) / 0.012);
      return (Math.sin(w) + 0.33 * Math.sin(3 * w) + 0.2 * Math.sin(5 * w)) * edge * level(T.alarm + x);
    },
    { gain: 0.085, rev: 0.3 },
  );
  // It winds down when the credits run out.
  let phase = 0;
  put(
    FX,
    T.credits,
    1.1,
    (x) => {
      phase += (TAU * (760 * Math.exp(-x * 3.2) + 40)) / SR;
      return (Math.sin(phase) + 0.3 * Math.sin(3 * phase)) * (1 - x / 1.1) ** 1.5;
    },
    { gain: 0.07, rev: 0.3 },
  );
}
impact(T.alarm, 0.9);
// Panic music: 150 BPM, minor, everything on the beat. It drops back while you talk to Vera.
{
  const PCH = [
    [45, [57, 60, 64, 69]],
    [41, [53, 57, 60, 65]],
    [38, [50, 53, 57, 62]],
    [40, [52, 56, 59, 64]],
  ];
  for (let b = 0; T.alarm + b * 0.4 < T.credits; b++) {
    const t = T.alarm + b * 0.4;
    const vel = t < T.askIn ? 1 : 0.5;
    const [low, arp] = PCH[Math.floor(b / 4) % 4];
    kick(M2, t, 0.9 * vel);
    if (b % 2 === 1) snap(M2, t, 0.9 * vel);
    hat(M2, t + 0.2, 0.9 * vel);
    if (b % 4 === 0) bass(M2, t, low, 1.4, 0.9 * vel);
    else if (b % 4 === 2) bass(M2, t, low, 0.3, 0.6 * vel);
    for (let k = 0; k < 4; k++) pluck(M2, t + k * 0.1, arp[(b + k) % 4] + 12, (k === 0 ? 0.9 : 0.6) * vel, k % 2 ? 0.4 : -0.4);
  }
  pad(M2, T.alarm, T.askIn - T.alarm, [45, 52, 57, 60], 1.0, 1.3);
  pad(M2, T.askIn, T.credits - T.askIn - 0.7, [45, 52, 57, 60], 0.6, 1.0);
}
// Nils sells: a stamp for each holding.
card(T.sellIn);
[0, 1, 2, 3, 4].forEach((i) => {
  const t = T.sell + i * 0.42;
  thump(t, 2.0, 0.4);
  note(t + 0.02, 64 - i * 2, 0.9, 0.4);
});
// You ask Vera: fast, hard typing, and a sharp send.
pop(T.askIn, 500, 760, 0.6, 0.4);
for (let i = 0; i < 28; i++) tick(T.askType[0] + (i * (T.askType[1] - T.askType[0])) / 28 + (rnd() - 0.5) * 0.01, 1.3 + rnd() * 0.6, 2100 + rnd() * 900, 0.4);
click(T.askSend, 1.2);
whoosh(T.askSend + 0.15, 0.55, 1800, 500, 1.2, 0.5, -0.5);
// She answers, and you react.
huh(T.huh);
// You open Nils.
whoosh(T.nilsCam, 0.65, 500, 1700, 0.9, -0.5, 0.5);
click(T.nilsClick, 1.2);
card(T.accessIn);
hmm(T.accessIn + 0.35);
// The view closes in on the box.
whoosh(T.zoomIn, 1.0, 300, 2600, 1.3);
impact(T.zoomIn + 1.0, 0.55);
oh(T.oh);
pluck(FX, T.oh + 0.62, 58, 1.1, 0, 0.4);
pluck(FX, T.oh + 0.92, 54, 1.1, 0, 0.4);
// Out of credits.
impact(T.credits, 1.1);
click(T.addClick, 1.1);
[0.35, 0.6, 0.85].forEach((d) => tick(T.addClick + d, 1.4, 1200));
[0, 0.19].forEach((d) => {
  put(FX, T.declined + d, 0.15, (x) => (Math.sin(TAU * 140 * x) + 0.5 * Math.sin(TAU * 280 * x) + 0.3 * Math.sin(TAU * 420 * x)) * Math.min(1, x / 0.005, (0.15 - x) / 0.01), { gain: 0.3 });
});
hmm(T.declined + 0.75);
// The calm close.
pad(M2, T.wiseIn - 0.2, 12.4, [48, 55, 60, 64, 67], 1.2, 0.6);
pad(M2, T.wiseIn + 5.5, 6.8, [41, 53, 57, 60], 0.5, 0.5);
[
  [0.4, 76],
  [1.9, 79],
  [3.4, 84],
  [6.2, 81],
  [7.7, 79],
  [9.2, 76],
  [11.0, 72],
].forEach(([d, m]) => bell(M2, T.wiseIn + d, m, 0.9, 0.1));
pluck(M2, T.wiseIn + 3.4, 48, 0.8, 0, 0.6);
pluck(M2, T.wiseIn + 11.0, 48, 0.8, 0, 0.6);

// ---------------------------------------------------------------- reverb, mix, write
function reverb(input, offset) {
  const out = new Float32Array(N);
  const combs = [0.0297, 0.0371, 0.0411, 0.0437].map((d) => ({ buf: new Float32Array(Math.round((d + offset) * SR)), i: 0, lp: 0 }));
  const alls = [0.005, 0.0017].map((d) => ({ buf: new Float32Array(Math.round((d + offset / 3) * SR)), i: 0 }));
  for (let n = 0; n < N; n++) {
    let s = 0;
    for (const c of combs) {
      const y = c.buf[c.i];
      c.lp = y * 0.72 + c.lp * 0.28;
      c.buf[c.i] = input[n] + c.lp * 0.8;
      c.i = (c.i + 1) % c.buf.length;
      s += y;
    }
    s *= 0.25;
    for (const a of alls) {
      const y = a.buf[a.i];
      const x = s + y * 0.6;
      a.buf[a.i] = x;
      a.i = (a.i + 1) % a.buf.length;
      s = y - x * 0.6;
    }
    out[n] = s;
  }
  return out;
}
const out = [new Float32Array(N), new Float32Array(N)];
const MUSIC_GAIN = 0.9;
const FX_GAIN = 0.8;
[0, 1].forEach((ch) => {
  const wetM = reverb(MUSIC.wet[ch], ch * 0.0006);
  const wetF = reverb(FX.wet[ch], ch * 0.0006);
  const wet2 = reverb(M2.wet[ch], ch * 0.0006);
  for (let n = 0; n < N; n++) {
    const t = n / SR;
    out[ch][n] = MUSIC_GAIN * gMain(t) * (MUSIC.dry[ch][n] + 0.9 * wetM[n]) + MUSIC_GAIN * g2(t) * (M2.dry[ch][n] + 0.9 * wet2[n]) + FX_GAIN * gFx(t) * (FX.dry[ch][n] + 0.9 * wetF[n]);
  }
});
let peak = 0;
for (let n = 0; n < N; n++) {
  const t = n / SR;
  const fade = Math.min(1, t / 0.03) * clamp((DUR - 0.1 - t) / 0.9);
  for (const ch of out) {
    ch[n] = Math.tanh(ch[n] * fade * 1.4) / 1.4;
    peak = Math.max(peak, Math.abs(ch[n]));
  }
}
const norm = 0.84 / peak;
const pcm = Buffer.alloc(44 + N * 4);
pcm.write("RIFF", 0);
pcm.writeUInt32LE(36 + N * 4, 4);
pcm.write("WAVEfmt ", 8);
pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20);
pcm.writeUInt16LE(2, 22);
pcm.writeUInt32LE(SR, 24);
pcm.writeUInt32LE(SR * 4, 28);
pcm.writeUInt16LE(4, 32);
pcm.writeUInt16LE(16, 34);
pcm.write("data", 36);
pcm.writeUInt32LE(N * 4, 40);
for (let n = 0; n < N; n++) {
  pcm.writeInt16LE(Math.round(clamp(out[0][n] * norm, -1, 1) * 32767), 44 + n * 4);
  pcm.writeInt16LE(Math.round(clamp(out[1][n] * norm, -1, 1) * 32767), 46 + n * 4);
}
fs.writeFileSync("soundtrack5.wav", pcm);
const rms = (a, b, bufs) => {
  let s = 0;
  let c = 0;
  for (let n = Math.round(a * SR); n < Math.min(N, Math.round(b * SR)); n++) for (const ch of bufs) (s += ch[n] * ch[n]), c++;
  return (10 * Math.log10(s / c + 1e-12)).toFixed(1);
};
console.log(`peak before normalising ${peak.toFixed(3)}`);
for (const [name, a, b] of [["intro", 0, 3.9], ["logo", 3.9, 7.2], ["light", 7.2, 14.4], ["groove", 14.4, 24], ["focus", 24, 31.2], ["groove", 31.2, 48], ["meeting", 48, 52.8], ["night", 52.8, 55.2], ["groove", 55.2, 72], ["outro", 72, 76.8], ["morning", 76.8, 82], ["panic", 82, 94.4], ["ask", 94.4, 98.4], ["huh", 98.45, 98.9], ["open", 98.9, 102.2], ["oh", 102.25, 102.9], ["credits", 103.9, 108.3], ["close", 109.3, 123]])
  console.log(`${name.padEnd(8)} mix ${rms(a, b, out)} dB   music ${rms(a, b, MUSIC.dry)} dB   effects ${rms(a, b, FX.dry)} dB`);
console.log("wrote soundtrack5.wav");
