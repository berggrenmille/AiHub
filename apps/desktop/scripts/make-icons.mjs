// Draws Kontor's placeholder icons: a dark tile with three of four windows lit, an office at night.
// Placeholder until the redrawn office art (docs/v2/mock/art.js) gives the app its own mark.
// Run `node scripts/make-icons.mjs` after changing it; the PNGs are committed.
import { writeFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";

const TILE = [45, 42, 38];
const LIGHT = [245, 214, 150];
const DOT = [224, 108, 52];

/** Coverage of a shape at a point, as 0 or 1; sampled 4×4 per pixel for smooth edges. */
function draw(size, paint) {
  const pixels = Buffer.alloc(size * size * 4);
  const samples = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0, 0];
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const colour = paint((x + (sx + 0.5) / samples) / size, (y + (sy + 0.5) / samples) / size);
          if (!colour) continue;
          for (let i = 0; i < 3; i++) sum[i] += colour[i];
          sum[3] += colour[3] ?? 255;
        }
      }
      const count = samples * samples;
      const alpha = sum[3] / count;
      const offset = (y * size + x) * 4;
      for (let i = 0; i < 3; i++) pixels[offset + i] = alpha ? Math.round(sum[i] / ((sum[3] / 255) || 1)) : 0;
      pixels[offset + 3] = Math.round(alpha);
    }
  }
  return png(size, pixels);
}

function roundedSquare(x, y, inset, radius) {
  const lo = inset + radius;
  const hi = 1 - inset - radius;
  const dx = Math.max(lo - x, 0, x - hi);
  const dy = Math.max(lo - y, 0, y - hi);
  return x >= inset && x <= 1 - inset && y >= inset && y <= 1 - inset && dx * dx + dy * dy <= radius * radius;
}

/** The lit windows' top-left corners; the top right one is dark. */
const WINDOWS = [
  [0.27, 0.27],
  [0.27, 0.53],
  [0.53, 0.53],
];

function windowAt(x, y) {
  const cell = 0.2;
  return WINDOWS.some(([cx, cy]) => x >= cx && x <= cx + cell && y >= cy && y <= cy + cell);
}

function icon({ tile, light, dot, inset }) {
  return (x, y) => {
    if (dot && (x - 0.82) ** 2 + (y - 0.18) ** 2 <= 0.17 ** 2) return [...DOT, 255];
    if (!roundedSquare(x, y, inset, 0.2)) return null;
    if (windowAt(x, y)) return light ? [...LIGHT, 255] : null;
    return [...tile, 255];
  };
}

function png(size, rgba) {
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    rows[y * (size * 4 + 1)] = 0;
    rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

const out = (name) => new URL(`../assets/${name}`, import.meta.url);
writeFileSync(out("icon.png"), draw(1024, icon({ tile: TILE, light: true, inset: 0.06 })));
writeFileSync(out("tray.png"), draw(32, icon({ tile: TILE, light: true, inset: 0 })));
writeFileSync(out("tray-attention.png"), draw(32, icon({ tile: TILE, light: true, dot: true, inset: 0 })));
// macOS menu bar: black with holes for the windows; the system tints it.
writeFileSync(out("trayTemplate.png"), draw(16, icon({ tile: [0, 0, 0], light: false, inset: 0.04 })));
writeFileSync(out("trayTemplate@2x.png"), draw(32, icon({ tile: [0, 0, 0], light: false, inset: 0.04 })));
writeFileSync(out("trayAttentionTemplate.png"), draw(16, icon({ tile: [0, 0, 0], light: false, dot: true, inset: 0.04 })));
writeFileSync(out("trayAttentionTemplate@2x.png"), draw(32, icon({ tile: [0, 0, 0], light: false, dot: true, inset: 0.04 })));
