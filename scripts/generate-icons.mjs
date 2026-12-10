// Generates the PWA / Apple touch icons as PNGs with zero dependencies.
// Design (matches public/icon.svg): a golden fluted biscuit with docking holes and a bite taken
// out of it (risk it for the biscuit), two crumbs, on deep matte charcoal.
// Run with: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'public');
mkdirSync(outDir, { recursive: true });

const BG = [20, 22, 24];
const BISCUIT = [220, 178, 98];
const RIM = [184, 137, 63];
const RING = [201, 154, 75];
const DOT = [138, 100, 48];

const BITE = [
  [51.1, 21.0, 5.2],
  [46.7, 15.6, 5.6],
  [40.9, 11.9, 5.2],
];
const HOLES = [
  [25.5, 25.5],
  [37, 26],
  [32, 32.5],
  [24.5, 38.5],
  [38.5, 38],
];
const CRUMBS = [
  [55.2, 11.4, 1.5],
  [58.4, 16.6, 1],
];

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Returns the color for a point in unit space (0..1), or null for background.
// Geometry is the 64-unit SVG, centred and scaled by `scale` for maskable safe zones.
function shade(x, y, scale) {
  const X = 32 + (x - 0.5) * (64 / scale);
  const Y = 32 + (y - 0.5) * (64 / scale);
  const d = Math.hypot(X - 32, Y - 32);

  for (const [cx, cy, r] of CRUMBS) if (Math.hypot(X - cx, Y - cy) <= r) return RIM;
  // the bite: nothing there; within 2 units of its edge, the biscuit's thickness shows
  let biteGap = Infinity;
  for (const [cx, cy, r] of BITE) biteGap = Math.min(biteGap, Math.hypot(X - cx, Y - cy) - r);
  if (biteGap <= 0) return null;

  let inEdge = d <= 19.6;
  for (let i = 0; i < 22 && !inEdge; i++) {
    const a = (2 * Math.PI * i) / 22;
    inEdge = Math.hypot(X - (32 + 19.3 * Math.cos(a)), Y - (32 + 19.3 * Math.sin(a))) <= 2.1;
  }
  if (!inEdge) return null;
  for (const [hx, hy] of HOLES) if (Math.hypot(X - hx, Y - hy) <= 1.7) return DOT;
  if (d > 17.4 || biteGap <= 2) return RIM;
  if (Math.abs(d - 12.2) <= 0.55) return RING;
  return BISCUIT;
}

function render(size, { scale = 1, roundedBg = false } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const ss = 4; // supersampling for smooth edges
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const x = (px + (sx + 0.5) / ss) / size;
          const y = (py + (sy + 0.5) / ss) / size;
          let inBg = true;
          if (roundedBg) {
            const k = 0.2;
            const qx = Math.max(Math.abs(x - 0.5) - (0.5 - k), 0);
            const qy = Math.max(Math.abs(y - 0.5) - (0.5 - k), 0);
            inBg = qx * qx + qy * qy <= k * k;
          }
          if (!inBg) continue;
          const c = shade(x, y, scale) ?? BG;
          r += c[0];
          g += c[1];
          b += c[2];
          a += 255;
        }
      }
      const n = ss * ss;
      const i = (py * size + px) * 4;
      const cov = a / 255;
      buf[i] = cov ? Math.round(r / cov) : 0;
      buf[i + 1] = cov ? Math.round(g / cov) : 0;
      buf[i + 2] = cov ? Math.round(b / cov) : 0;
      buf[i + 3] = Math.round(a / n);
    }
  }
  return encodePng(size, buf);
}

writeFileSync(join(outDir, 'pwa-192.png'), render(192, { roundedBg: true }));
writeFileSync(join(outDir, 'pwa-512.png'), render(512, { roundedBg: true }));
writeFileSync(join(outDir, 'pwa-maskable-512.png'), render(512, { scale: 0.78 }));
writeFileSync(join(outDir, 'apple-touch-icon.png'), render(180));
console.log('Icons written to public/');
