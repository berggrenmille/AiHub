// ---------------------------------------------------------------- the stinger's sound
// The main score fades out at the false ending and never comes back. The stinger has its own music bus.
const gMain = (t) => (t < T.outroEnd - 1.0 ? 1 : clamp((T.outroEnd - 0.1 - t) / 0.9));
const cutAt = (t, at, len) => (t < at ? 1 : clamp((at + len - t) / len));
// Panic music stops dead when the credits run out; the calm close starts after the fade to black.
const g2 = (t) => (t < T.black ? cutAt(t, T.credits, 0.12) : 1);
const gFx = (t) => (t > T.outroEnd - 0.02 ? 1 : gMain(t)) * (t < T.black ? 1 : t < T.black + 0.95 ? clamp((T.black + 0.9 - t) / 0.9) : 1);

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
// The alarm: a two-tone siren, loud at first, then under the scene, silent in the flashback.
{
  const level = (t) => (t < T.alarm + 1.6 ? 1 : t < T.flashIn ? 0.4 : t < T.flashOut ? 0 : t < T.credits ? 0.34 : 0);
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
    { gain: 0.085, rev: 0.3 },
  );
}
impact(T.alarm, 0.9);
// Panic music: 150 BPM, minor, everything on the beat.
{
  const PCH = [
    [45, [57, 60, 64, 69]],
    [41, [53, 57, 60, 65]],
    [38, [50, 53, 57, 62]],
    [40, [52, 56, 59, 64]],
  ];
  const panic = (t0, t1, vel) => {
    for (let b = 0; t0 + b * 0.4 < t1; b++) {
      const t = t0 + b * 0.4;
      const [low, arp] = PCH[Math.floor(b / 4) % 4];
      kick(M2, t, 0.9 * vel);
      if (b % 2 === 1) snap(M2, t, 0.9 * vel);
      hat(M2, t + 0.2, 0.9 * vel);
      if (b % 4 === 0) bass(M2, t, low, 1.4, 0.9 * vel);
      else if (b % 4 === 2) bass(M2, t, low, 0.3, 0.6 * vel);
      for (let k = 0; k < 4; k++) pluck(M2, t + k * 0.1, arp[(b + k) % 4] + 12, (k === 0 ? 0.9 : 0.6) * vel, k % 2 ? 0.4 : -0.4);
    }
  };
  panic(T.alarm, T.flashIn, 1);
  pad(M2, T.alarm, T.flashIn - T.alarm - 0.6, [45, 52, 57, 60], 1.0, 1.3);
  panic(T.flashOut + 0.1, T.credits, 0.75);
  pad(M2, T.flashOut, T.credits - T.flashOut - 0.7, [45, 52, 57, 60], 1.0, 1.3);
}
// Nils sells: a stamp for each holding.
card(T.sellIn);
[0, 1, 2, 3, 4].forEach((i) => {
  const t = T.sell + i * 0.42;
  thump(t, 2.0, 0.4);
  note(t + 0.02, 64 - i * 2, 0.9, 0.4);
});
// The flashback: three careless ticks and a cheerful chime.
whoosh(T.flashIn - 0.1, 0.6, 2400, 300, 1.2);
T.flashClicks.forEach((t) => click(t, 1.1));
success(T.flashClicks[2] + 0.06, 0.9);
whoosh(T.flashOut - 0.2, 0.5, 300, 2400, 1.0);
// Out of credits.
impact(T.credits, 1.1);
click(T.addClick, 1.1);
[0.35, 0.6, 0.85].forEach((d) => tick(T.addClick + d, 1.4, 1200));
[0, 0.19].forEach((d) => {
  put(FX, T.declined + d, 0.15, (x) => (Math.sin(TAU * 140 * x) + 0.5 * Math.sin(TAU * 280 * x) + 0.3 * Math.sin(TAU * 420 * x)) * Math.min(1, x / 0.005, (0.15 - x) / 0.01), { gain: 0.3 });
});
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
