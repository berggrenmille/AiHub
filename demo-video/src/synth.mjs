// Synthesizes the film's soundtrack (music bed and sound effects) into soundtrack.wav.
// Everything is generated here from sine waves and noise: no samples, no outside assets.
import fs from "node:fs";

const SR = 48000;
const DUR = 60;
const N = SR * DUR;
const cues = JSON.parse(fs.readFileSync("cues.json", "utf8"));

// Two stereo buses (music and effects), each with a reverb send.
const bus = () => ({ dry: [new Float32Array(N), new Float32Array(N)], wet: [new Float32Array(N), new Float32Array(N)] });
const MUSIC = bus();
const FX = bus();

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

/** Adds a sound to a bus: fn(time since start) returns one sample. */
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
/** A band-pass filter with a centre frequency that can move, for noise. */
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
  put(b, t, 1.3, (x) => attack(x, 0.004) * (Math.sin(TAU * f * x) * Math.exp(-x / 0.3) + 0.45 * Math.sin(TAU * 2 * f * x) * Math.exp(-x / 0.15) + 0.22 * Math.sin(TAU * 3 * f * x) * Math.exp(-x / 0.09) + 0.2 * Math.sin(TAU * 4 * f * x) * Math.exp(-x / 0.06) + 0.1 * Math.sin(TAU * 6 * f * x) * Math.exp(-x / 0.03) + 0.25 * noise() * Math.exp(-x / 0.003)), { gain: 0.13 * vel, pan, rev });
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
  [79, 86, 91].forEach((m, i) => bell(FX, t + i * 0.075, m, 1.1 * vel, 0.1 * (i - 1)));
}
function impact(t, vel = 1) {
  put(FX, t, 1.2, (x) => Math.sin(TAU * (48 + 40 * Math.exp(-x / 0.05)) * x) * Math.exp(-x / 0.3), { gain: 0.42 * vel });
  const bp = bandpass(0.7);
  put(FX, t, 0.5, (x) => bp(noise(), 900) * Math.exp(-x / 0.09), { gain: 0.16 * vel, rev: 0.5 });
}
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93];

// ---------------------------------------------------------------- music
const BAR = 2.4;
const BEAT = 0.6;
const CH = {
  C: { bass: 36, pad: [48, 55, 62, 64], arp: [60, 64, 67, 72, 74] },
  G: { bass: 43, pad: [47, 55, 62, 67], arp: [59, 62, 67, 71, 74] },
  Am: { bass: 45, pad: [45, 52, 60, 64], arp: [57, 60, 64, 69, 72] },
  F: { bass: 41, pad: [53, 57, 60, 67], arp: [57, 60, 65, 69, 72] },
};
//            0     1     2    3     4    5    6    7    8     9    10   11   12    13   14   15   16    17   18   19   20    21   22   23   24
const BARS = ["Am", "Am", "C", "Am", "F", "G", "C", "G", "Am", "F", "C", "G", "Am", "F", "C", "G", "Am", "F", "C", "G", "Am", "F", "G", "C", "C"];
const ARP = [0, 2, 1, 3, 2, 4, 3, 1];
const section = (bar) => (bar < 2 ? "intro" : bar === 2 ? "open" : bar < 6 ? "light" : bar < 13 ? "groove" : bar < 16 ? "meeting" : bar === 16 ? "night" : bar < 23 ? "groove2" : "outro");

BARS.forEach((name, bar) => {
  const t = bar * BAR;
  const ch = CH[name];
  const sec = section(bar);
  if (sec === "intro") {
    // An uneasy hum and a pulse that tightens as the notifications pile up.
    if (bar === 0) pad(MUSIC, 0, 3.7, [45, 52, 57, 60], 0.9, 0.5);
    for (let i = 0; i < 8; i++) {
      const at = t + i * 0.3;
      if (at < 3.85) tick(at, 0.35 + at * 0.14, 1900, i % 2 ? 0.3 : -0.3);
    }
    return;
  }
  if (sec === "open") {
    // The logo lands on a held chord, which carries into the office.
    pad(MUSIC, 3.95, 3.3, [48, 55, 60, 64, 67], 1.2, 1.1);
    [60, 67, 72, 76].forEach((m, i) => pluck(MUSIC, 4.25 + i * 0.15, m, 0.8, 0.2 * (i - 1.5), 0.5));
    return;
  }
  const night = sec === "night";
  pad(MUSIC, t, BAR, night ? [45, 52, 57] : ch.pad, night ? 0.9 : sec === "outro" ? 1.25 : 1, night ? 0.25 : 1);
  if (night) return;
  if (sec === "outro") {
    if (bar === 23) {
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
  const full = sec === "groove" || sec === "groove2";
  const soft = sec === "light" || sec === "meeting";
  // Arpeggio on eighths.
  ARP.forEach((k, i) => {
    if (sec === "meeting" && i % 2 === 1 && i !== 7) return;
    const vel = (i % 2 === 0 ? 1 : 0.7) * (soft ? 0.62 : 0.95) * (0.92 + rnd() * 0.16);
    pluck(MUSIC, t + i * 0.3, ch.arp[k], vel, i % 2 ? 0.3 : -0.3);
  });
  // Bass.
  if (full) {
    bass(MUSIC, t, ch.bass, 0.5, 1);
    bass(MUSIC, t + 0.9, ch.bass, 0.22, 0.7);
    bass(MUSIC, t + 1.2, ch.bass, 0.5, 0.95);
    bass(MUSIC, t + 2.1, ch.bass + 7, 0.22, 0.65);
  } else {
    bass(MUSIC, t, ch.bass, 1.1, 0.8);
    if (sec === "meeting") bass(MUSIC, t + 1.5, ch.bass, 0.5, 0.55);
  }
  // Drums.
  if (full) {
    kick(MUSIC, t, 1);
    kick(MUSIC, t + 1.2, 0.95);
    kick(MUSIC, t + 2.1, 0.5);
    snap(MUSIC, t + BEAT, 1);
    snap(MUSIC, t + 3 * BEAT, 1);
  }
  if (full || bar >= 4) for (let i = 0; i < 8; i++) hat(MUSIC, t + i * 0.3, (i % 2 ? 1 : 0.55) * (soft ? 0.6 : 1), i % 2 ? 0.35 : 0.15);
  if (full) for (let i = 0; i < 16; i++) hat(MUSIC, t + i * 0.15 + 0.004, i % 4 === 2 ? 0.5 : 0.28, -0.35);
  // A short lift into each new four-bar phrase.
  if (full && (bar === 9 || bar === 12 || bar === 21)) [0, 1, 2].forEach((i) => hat(MUSIC, t + 1.8 + i * 0.15, 1.2, 0.3));
});
// A bell line over the briefing, where the film peaks.
[
  [43.2, 76],
  [43.8, 79],
  [44.4, 84],
  [45.0, 81],
  [45.3, 79],
  [45.6, 74],
  [46.2, 79],
  [46.8, 83],
  [47.4, 81],
  [48.0, 76],
  [48.6, 72],
  [49.2, 76],
  [50.4, 77],
  [51.0, 81],
  [51.6, 84],
  [52.8, 79],
  [53.4, 83],
  [54.0, 86],
].forEach(([t, m]) => bell(MUSIC, t, m, 0.8, 0.2));

// ---------------------------------------------------------------- effects on the film's events
// Notifications fly in: pairs of blips, more insistent as they pile up.
for (let i = 0; i < 12; i++) {
  const at = 0.15 + ((i * 5) % 12) * 0.19 + 0.3;
  const [m, m2] = [[76, 81], [81, 84], [79, 84], [84, 88], [77, 81], [83, 86]][i % 6];
  pop(at, mtof(m), mtof(m), 0.55 + at * 0.12, i % 2 ? 0.5 : -0.5);
  pop(at + 0.09, mtof(m2), mtof(m2), 0.5 + at * 0.12, i % 2 ? 0.5 : -0.5);
}
// They collapse into the logo.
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
impact(3.95, 1);
bell(FX, 3.97, 84, 1.3, 0, 0.6);
bell(FX, 3.97, 72, 1.0, 0, 0.6);
pop(4.25, 520, 700, 0.5);
pop(4.75, 620, 830, 0.45);
whoosh(5.7, 0.8, 2400, 260, 1.3);
// The lights come on.
[6.27, 6.39, 6.5].forEach((t, i) => tick(t, 1.5, 3200 - i * 300));
put(FX, 6.55, 0.9, (x) => Math.sin(TAU * 120 * x) * Math.sin(Math.PI * clamp(x / 0.9)) * 0.5 + Math.sin(TAU * 240 * x) * Math.sin(Math.PI * clamp(x / 0.9)) * 0.2, { gain: 0.06 });
[72, 76, 79, 84].forEach((m, i) => bell(FX, 6.62 + i * 0.07, m, 0.6, 0.1 * i));
// Camera moves.
[
  [7.3, 1.3],
  [14.5, 1.4],
  [20.7, 0.95],
  [24.1, 0.85],
  [27.7, 0.8],
  [31.4, 1.0],
  [33.0, 1.1],
  [38.0, 1.1],
  [48.5, 0.85],
].forEach(([t, d], i) => whoosh(t, d, 500, 1500, 0.55, i % 2 ? -0.5 : 0.5, i % 2 ? 0.5 : -0.5));
// Speech bubbles.
for (const c of cues.cast) for (const b of c.bub) pop(b.a, 420, 640, 0.6, c.id === "vera" ? -0.3 : 0.1);
// Typing to Vera, and sending it.
pop(8.3, 500, 760, 0.6, 0.4);
for (let i = 0; i < 49; i++) tick(8.75 + (i * 1.75) / 49 + (rnd() - 0.5) * 0.012, 0.7 + rnd() * 0.5, 2100 + rnd() * 900, 0.4);
click(10.7, 0.9);
whoosh(10.85, 0.55, 1800, 500, 1.2, 0.5, -0.5);
// Vera's proposal.
pop(11.6, mtof(79), mtof(79), 0.9, -0.4);
pop(11.72, mtof(84), mtof(84), 0.9, -0.4);
whoosh(11.95, 0.45, 700, 2200, 0.9, 0.7, 0.4);
pop(12.05, 380, 560, 0.7, 0.4);
[0, 1, 2, 3].forEach((i) => tick(12.3 + i * 0.17, 1.3, 1700 + i * 200, 0.4));
click(14.2, 1.1);
success(14.26, 1);
// Pods appear, and people take their seats.
cues.pods.forEach((t, i) => pop(t, mtof(PENTA[i % 10] - 12), mtof(PENTA[i % 10] - 12) * 1.02, i < 4 ? 0.7 : 1.0, (i % 5) / 2.5 - 0.8));
cues.rings.forEach((t, i) => bell(FX, t + 0.05, PENTA[i + 2], 0.7, (i % 5) / 2.5 - 0.8, 0.5));
for (const c of cues.cast) {
  c.tl.forEach((e, i) => {
    if (i === 0 || c.tl[i - 1].kind !== "walk") return;
    if (e.kind === "desk" || e.kind === "meet") thump(e.t, c.small ? 0.6 : 1, e.kind === "meet" ? 0.2 : -0.1);
  });
}
// Access for Saga.
whoosh(28.35, 0.45, 700, 2200, 0.9, 0.7, 0.4);
pop(28.45, 380, 560, 0.7, 0.4);
click(29.7, 1.1);
tick(29.78, 2.2, 1300, -0.2);
[76, 83].forEach((m, i) => bell(FX, 29.82 + i * 0.1, m, 1.0, -0.2));
// The meeting.
[79, 76].forEach((m, i) => bell(FX, 31.8 + i * 0.22, m, 1.1, 0.2, 0.6));
pop(33.7, mtof(81), mtof(81), 0.8, -0.5);
whoosh(36.65, 0.45, 700, 2200, 0.9);
pop(36.75, 380, 560, 0.7);
click(37.7, 1.1);
success(37.76, 1);
// Night: the clock runs, then strikes seven.
whoosh(38.6, 0.9, 1600, 300, 1.0);
for (let t = 39.15; t < 40.42; t += 0.062) tick(t, 0.9, 1500 + (t - 39.15) * 500, Math.sin(t * 9) * 0.4);
bell(FX, 40.45, 84, 2.2, 0, 0.7);
bell(FX, 40.45, 91, 1.2, 0.2, 0.7);
bell(FX, 40.45, 72, 1.5, -0.2, 0.7);
[65, 69, 72, 77, 81].forEach((m, i) => pluck(FX, 40.62 + i * 0.09, m, 0.9, 0.2 * (i - 2), 0.5));
// Reports fly to Vera.
cues.papers.forEach((t, i) => {
  whoosh(t, 0.5, 2600, 5200, 0.5, (i % 5) / 2.5 - 0.6, -0.7);
  pop(t + 0.05, mtof(PENTA[i]), mtof(PENTA[i]), 0.45, (i % 5) / 2.5 - 0.6);
});
// The briefing.
whoosh(43.1, 0.6, 400, 2000, 1.3);
[0, 1, 2].forEach((i) => pop(43.75 + i * 0.4, 400 + i * 40, 600 + i * 60, 0.7, -0.3));
[0, 1, 2, 3, 4].forEach((i) => pop(44.6 + i * 0.12, mtof(PENTA[i + 1]), mtof(PENTA[i + 1]), 0.5, 0.4));
click(46.65, 1.1);
success(46.71, 1);
[84, 88, 91].forEach((m, i) => pop(46.9 + i * 0.07, mtof(m), mtof(m), 0.6, 0.1));
whoosh(48.35, 0.5, 1800, 500, 0.9);
// Values, and experience for work delivered.
pop(49.2, 420, 600, 0.5);
[72, 76, 79].forEach((m, i) => {
  pop(49.7 + i * 0.75, 380, 560, 0.7, i - 1);
  bell(FX, 49.74 + i * 0.75, m, 0.8, (i - 1) * 0.6);
});
cues.floaters.filter((t) => t > 49).forEach((t, i) => pop(t, mtof(88 + (i % 3) * 3), mtof(88 + (i % 3) * 3), 0.3, (i % 3) - 1));
// Outro.
whoosh(54.3, 0.7, 500, 2600, 1.1);
impact(54.87, 0.7);
bell(FX, 54.9, 79, 1.2, 0, 0.7);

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
const FX_GAIN = 0.85;
[0, 1].forEach((ch) => {
  const wetM = reverb(MUSIC.wet[ch], ch * 0.0006);
  const wetF = reverb(FX.wet[ch], ch * 0.0006);
  for (let n = 0; n < N; n++) out[ch][n] = MUSIC_GAIN * (MUSIC.dry[ch][n] + 0.9 * wetM[n]) + FX_GAIN * (FX.dry[ch][n] + 0.9 * wetF[n]);
});
// Fades, a gentle soft limit, and headroom.
let peak = 0;
for (let n = 0; n < N; n++) {
  const t = n / SR;
  const fade = Math.min(1, t / 0.03) * clamp((59.9 - t) / 0.9);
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
fs.writeFileSync("soundtrack.wav", pcm);
// Per-section levels, to see the balance without hearing it.
const rms = (a, b, bufs) => {
  let s = 0;
  let c = 0;
  for (let n = Math.round(a * SR); n < Math.round(b * SR); n++) for (const ch of bufs) (s += ch[n] * ch[n]), c++;
  return (10 * Math.log10(s / c + 1e-12)).toFixed(1);
};
console.log(`peak before normalising ${peak.toFixed(3)}`);
for (const [name, a, b] of [["intro", 0, 3.9], ["logo", 3.9, 7.2], ["light", 7.2, 14.4], ["groove", 14.4, 31.2], ["meeting", 31.2, 38.4], ["night", 38.4, 40.8], ["groove2", 40.8, 55.2], ["outro", 55.2, 60]])
  console.log(`${name.padEnd(8)} mix ${rms(a, b, out)} dB   music ${rms(a, b, MUSIC.dry)} dB   effects ${rms(a, b, FX.dry)} dB`);
console.log("wrote soundtrack.wav");
