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
