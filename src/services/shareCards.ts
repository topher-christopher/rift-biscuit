// Shareable "biscuit recipe" cards, drawn with Canvas 2D (no dependencies) and shared through the
// phone's share sheet (or saved as a PNG). Cards only ever show public market facts, your thesis,
// and — if you choose — WHEN you secured biscuits. Never balances.
import { formatPrice, shortDate } from '../lib/format';
import type { AssetMeta, AssetSnapshot, Badge, Evaluation, FearGreed } from '../types';
import { BADGE_ORDER } from '../types';
import { patienceLine, type BakeReport } from './bakeReport';
import { ingredientLines } from './plainEnglish';

const W = 1080;
const PAD = 84;
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Inter, system-ui, sans-serif';
const C = {
  bg: '#111315',
  panel: '#16191b',
  line: '#2c3135',
  text: '#eef1ef',
  sub: '#a3ada8',
  faint: '#6c7672',
  gold: '#e1d197',
  ice: '#d7e9ec',
  biscuit: '#dcb262',
  rim: '#b8893f',
  dot: '#8a6430',
};

const TIER: Record<Badge, { name: string; sub: string; short: string; hex: string }> = {
  BLUE_RIBBON: { name: 'Blue Ribbon', sub: 'Dream Entry', short: 'Blue Ribbon', hex: '#8aaef5' },
  GOLDEN_BISCUIT: { name: 'Golden Biscuit', sub: 'Amazing Entry', short: 'Golden', hex: '#7fc49f' },
  WARM_BISCUIT: { name: 'Warm Biscuit', sub: 'DCA Only', short: 'Warm', hex: '#c98446' },
  STILL_BAKING: { name: 'Still Baking', sub: 'Look Elsewhere', short: 'Still baking', hex: '#7c8fa3' },
};

const font = (px: number, weight = 400, italic = false) => `${italic ? 'italic ' : ''}${weight} ${px}px ${FONT}`;

// ---------------- drawing helpers ----------------

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number, align: 'left' | 'right' = 'left') {
  const chars = [...text];
  const width = chars.reduce((s, ch) => s + ctx.measureText(ch).width + spacing, -spacing);
  let cx = align === 'right' ? x - width : x;
  const prev = ctx.textAlign;
  ctx.textAlign = 'left';
  for (const ch of chars) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + spacing;
  }
  ctx.textAlign = prev;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, px: number, weight: number, minPx = 40) {
  let size = px;
  ctx.font = font(size, weight);
  while (ctx.measureText(text).width > maxW && size > minPx) {
    size -= 4;
    ctx.font = font(size, weight);
  }
}

function glyph(ctx: CanvasRenderingContext2D, badge: Badge, cx: number, cy: number, r: number, color = TIER[badge].hex) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.24);
  ctx.beginPath();
  if (badge === 'BLUE_RIBBON') {
    rosette(ctx, cx, cy, r, color);
  } else if (badge === 'GOLDEN_BISCUIT') {
    const k = r * 0.3;
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + k, cy - k);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx + k, cy + k);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - k, cy + k);
    ctx.lineTo(cx - r, cy);
    ctx.lineTo(cx - k, cy - k);
    ctx.closePath();
    ctx.fill();
  } else if (badge === 'WARM_BISCUIT') {
    ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.8, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Prize rosette: a disc with two ribbon tails (the Blue Ribbon glyph). */
function rosette(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, ring = 'rgba(17,19,21,.4)') {
  ctx.save();
  ctx.fillStyle = color;
  const tail = (dir: 1 | -1) => {
    ctx.beginPath();
    ctx.moveTo(cx - dir * r * 0.35, cy + r * 0.35);
    ctx.lineTo(cx - dir * r * 0.55, cy + r * 1.15);
    ctx.lineTo(cx - dir * r * 0.25, cy + r * 0.98);
    ctx.lineTo(cx - dir * r * 0.05, cy + r * 1.2);
    ctx.lineTo(cx + dir * r * 0.08, cy + r * 0.5);
    ctx.closePath();
    ctx.globalAlpha = 0.8;
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  tail(1);
  tail(-1);
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.05, r * 0.68, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ring;
  ctx.lineWidth = Math.max(1.5, r * 0.13);
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.05, r * 0.38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Bite circles (unit space, relative to the biscuit radius) — matches public/icon.svg. */
const BITE: Array<[number, number, number]> = [
  [0.96, -0.55, 0.27],
  [0.75, -0.84, 0.29],
  [0.45, -1.03, 0.27],
];

/** The emblem: a fluted golden biscuit with a bite out of it; Blue Ribbon adds a prize rosette. */
function biscuit(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, badge: Badge) {
  ctx.save();
  ctx.fillStyle = TIER[badge].hex;
  ctx.globalAlpha = 0.12;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Draw the biscuit on its own layer, then cut the bite out of it.
  const size = Math.ceil(r * 2.5);
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const o = off.getContext('2d')!;
  const ox = size / 2;
  const oy = size / 2;
  o.fillStyle = C.rim;
  o.beginPath();
  o.arc(ox, oy, r, 0, Math.PI * 2);
  o.fill();
  for (let i = 0; i < 22; i++) {
    const a = (Math.PI * 2 * i) / 22;
    o.beginPath();
    o.arc(ox + Math.cos(a) * r * 0.985, oy + Math.sin(a) * r * 0.985, r * 0.107, 0, Math.PI * 2);
    o.fill();
  }
  o.fillStyle = badge === 'STILL_BAKING' ? '#c9a464' : C.biscuit;
  o.beginPath();
  o.arc(ox, oy, r * 0.89, 0, Math.PI * 2);
  o.fill();
  o.strokeStyle = '#c99a4b';
  o.lineWidth = r * 0.055;
  o.beginPath();
  o.arc(ox, oy, r * 0.62, 0, Math.PI * 2);
  o.stroke();
  // the biscuit's thickness shows along the bite
  o.fillStyle = C.rim;
  for (const [bx, by, br] of BITE) {
    o.beginPath();
    o.arc(ox + bx * r, oy + by * r, (br + 0.1) * r, 0, Math.PI * 2);
    o.fill();
  }
  o.globalCompositeOperation = 'destination-out';
  for (const [bx, by, br] of BITE) {
    o.beginPath();
    o.arc(ox + bx * r, oy + by * r, br * r, 0, Math.PI * 2);
    o.fill();
  }
  o.globalCompositeOperation = 'source-over';
  o.fillStyle = C.dot;
  for (const [dx, dy] of [
    [-0.33, -0.33],
    [0.25, -0.31],
    [0, 0.03],
    [-0.38, 0.33],
    [0.33, 0.31],
  ]) {
    o.beginPath();
    o.arc(ox + dx * r, oy + dy * r, r * 0.087, 0, Math.PI * 2);
    o.fill();
  }
  ctx.drawImage(off, cx - ox, cy - oy);

  // two crumbs where the bite was
  ctx.fillStyle = C.rim;
  for (const [dx, dy, dr] of [
    [1.17, -1.03, 0.075],
    [1.33, -0.77, 0.05],
  ]) {
    ctx.beginPath();
    ctx.arc(cx + dx * r, cy + dy * r, dr * r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (badge === 'BLUE_RIBBON') rosette(ctx, cx + r * 0.95, cy + r * 0.82, r * 0.42, TIER.BLUE_RIBBON.hex);
  ctx.restore();
}

function gauge(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, doneness: number, badge: Badge) {
  const zones = [...BADGE_ORDER].reverse();
  const gap = 6;
  const zw = (w - gap * 3) / 4;
  zones.forEach((z, i) => {
    ctx.globalAlpha = z === badge ? 0.95 : 0.22;
    ctx.fillStyle = TIER[z].hex;
    rr(ctx, x + i * (zw + gap), y, zw, 22, i === 0 || i === 3 ? 11 : 3);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.font = font(24, 600);
    ctx.textAlign = 'center';
    ctx.fillStyle = z === badge ? TIER[z].hex : C.faint;
    const label = TIER[z].short;
    const lw = ctx.measureText(label).width;
    const mid = x + i * (zw + gap) + zw / 2;
    glyph(ctx, z, mid - lw / 2 - 16, y + 62, 9, z === badge ? TIER[z].hex : C.faint);
    ctx.fillText(label, mid + 6, y + 70);
  });
  const mx = x + Math.min(0.985, Math.max(0.015, doneness)) * w;
  ctx.fillStyle = C.text;
  ctx.strokeStyle = C.bg;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(mx, y + 11, 18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fill();
  ctx.textAlign = 'left';
}

function background(ctx: CanvasRenderingContext2D, h: number, accent: string) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, h);
  const g = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, 900);
  g.addColorStop(0, 'rgba(238,223,166,0.12)');
  g.addColorStop(1, 'rgba(238,223,166,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, h);
  const g2 = ctx.createRadialGradient(0, h, 0, 0, h, 800);
  g2.addColorStop(0, `${accent}22`);
  g2.addColorStop(1, `${accent}00`);
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, h);
}

function header(ctx: CanvasRenderingContext2D, right: string) {
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.gold;
  ctx.font = font(26, 700);
  spaced(ctx, 'RIFT BISCUIT', PAD, 116, 6);
  ctx.fillStyle = C.faint;
  ctx.font = font(24, 600);
  spaced(ctx, right.toUpperCase(), W - PAD, 116, 3, 'right');
  ctx.fillStyle = C.line;
  ctx.fillRect(PAD, 148, W - PAD * 2, 2);
}

function sectionLabel(ctx: CanvasRenderingContext2D, text: string, y: number, x = PAD) {
  ctx.fillStyle = C.gold;
  ctx.font = font(24, 700);
  spaced(ctx, text.toUpperCase(), x, y, 4);
}

function footer(ctx: CanvasRenderingContext2D, y: number, chefName: string): number {
  ctx.fillStyle = C.line;
  ctx.fillRect(PAD, y, W - PAD * 2, 2);
  y += 60;
  ctx.font = font(26, 500);
  ctx.fillStyle = C.faint;
  ctx.textAlign = 'left';
  ctx.fillText('Bake time: patient. Education, not financial advice.', PAD, y);
  if (chefName) {
    ctx.font = font(26, 700);
    ctx.fillStyle = C.gold;
    ctx.textAlign = 'right';
    ctx.fillText(`Baked by ${chefName}`, W - PAD, y);
    ctx.textAlign = 'left';
  }
  y += 44;
  ctx.font = font(24, 700);
  ctx.fillStyle = C.sub;
  spaced(ctx, 'RISK IT FOR THE BISCUIT', PAD, y, 4);
  return y + 70;
}

async function finish(src: HTMLCanvasElement, height: number): Promise<Blob> {
  const out = document.createElement('canvas');
  out.width = W;
  out.height = Math.ceil(height);
  out.getContext('2d')!.drawImage(src, 0, 0, W, out.height, 0, 0, W, out.height);
  return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the card'))), 'image/png'));
}

async function canvas(h = 2600): Promise<[HTMLCanvasElement, CanvasRenderingContext2D]> {
  try {
    await (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
  } catch {
    /* ignore */
  }
  const c = document.createElement('canvas');
  c.width = W;
  c.height = h;
  return [c, c.getContext('2d')!];
}

const pctText = (d: number | null) =>
  d == null ? '' : Math.abs(d) < 0.01 ? 'at fair value' : `${Math.round(Math.abs(d) * 100)}% ${d > 0 ? 'below' : 'above'} fair`;

// ---------------- Biscuit Recipe card ----------------

export interface RecipeInput {
  meta: AssetMeta;
  ev: Evaluation;
  snap: AssetSnapshot;
  fearGreed: FearGreed | null;
  chefName: string;
  now?: number;
}

export async function renderRecipeCard({ meta, ev, snap, fearGreed, chefName, now = Date.now() }: RecipeInput): Promise<Blob> {
  const [cv, ctx] = await canvas();
  const t = TIER[ev.badge];
  background(ctx, cv.height, t.hex);
  header(ctx, `Recipe card · ${shortDate(now)}`);

  biscuit(ctx, W - PAD - 118, 300, 104, ev.badge);
  ctx.fillStyle = C.text;
  fitText(ctx, meta.symbol, W - PAD * 2 - 300, 132, 800, 64);
  ctx.fillText(meta.symbol, PAD, 330);
  ctx.font = font(40, 500);
  ctx.fillStyle = C.sub;
  ctx.fillText(meta.name, PAD, 392);

  let y = 486;
  glyph(ctx, ev.badge, PAD + 18, y - 15, 18);
  ctx.font = font(44, 800);
  ctx.fillStyle = t.hex;
  const tierText = t.name.toUpperCase();
  ctx.fillText(tierText, PAD + 50, y);
  const tw = ctx.measureText(tierText).width;
  ctx.font = font(36, 500);
  ctx.fillStyle = C.sub;
  ctx.fillText(`— ${ev.badgeSource === 'dream' ? 'at your Dream Entry' : t.sub}`, PAD + 50 + tw + 16, y);

  y += 70;
  ctx.font = font(52, 700);
  ctx.fillStyle = C.text;
  const price = formatPrice(snap.price);
  ctx.fillText(price, PAD, y);
  const pw = ctx.measureText(price).width;
  ctx.font = font(34, 500);
  ctx.fillStyle = C.sub;
  const fairBits = [pctText(ev.discountPct), ev.fairPrice ? `fair ≈ ${formatPrice(ev.fairPrice)}` : ''].filter(Boolean).join('  ·  ');
  if (fairBits) ctx.fillText(`  ·  ${fairBits}`, PAD + pw, y);

  y += 56;
  gauge(ctx, PAD, y, W - PAD * 2, ev.doneness, ev.badge);
  y += 160;

  sectionLabel(ctx, 'Ingredients', y);
  y += 64;
  const ingredients = ingredientLines({
    snapshot: snap,
    sma200: ev.sma200,
    drawdownPct: ev.drawdownPct,
    qualityScore: ev.qualityScore,
    moat: ev.moat,
    fearGreed,
  });
  ctx.font = font(36, 500);
  for (const line of ingredients) {
    glyph(ctx, 'GOLDEN_BISCUIT', PAD + 10, y - 12, 9, C.gold);
    ctx.fillStyle = C.text;
    for (const l of wrap(ctx, line, W - PAD * 2 - 44)) {
      ctx.fillText(l, PAD + 40, y);
      y += 52;
    }
    y += 6;
  }

  y += 40;
  sectionLabel(ctx, 'Method', y);
  y += 62;
  ctx.font = font(36, 400);
  ctx.fillStyle = C.text;
  for (const l of wrap(ctx, ev.explanations.priceVerdictPlainEnglish, W - PAD * 2)) {
    ctx.fillText(l, PAD, y);
    y += 52;
  }

  y += 40;
  const moatName = { FORTRESS: 'Fortress moat', WIDE: 'Wide moat', NARROW: 'Narrow moat' }[ev.moat];
  sectionLabel(ctx, `Buffett Moat Check · ${moatName}`, y);
  y += 60;
  ctx.font = font(32, 400);
  for (const b of ev.explanations.longTermThesis.slice(0, 3)) {
    ctx.fillStyle = C.gold;
    ctx.beginPath();
    ctx.arc(PAD + 9, y - 10, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.sub;
    for (const l of wrap(ctx, b, W - PAD * 2 - 40)) {
      ctx.fillText(l, PAD + 36, y);
      y += 46;
    }
    y += 8;
  }

  y += 40;
  const end = footer(ctx, y, chefName);
  return finish(cv, Math.max(end, 1350));
}

// ---------------- Monthly Bake Report ----------------

export interface ReportInput {
  report: BakeReport;
  includeSecures: boolean;
  chefName: string;
  now?: number;
}

const MOOD_STOPS: Array<[number, string]> = [
  [0, '#8aaef5'],
  [0.28, '#7fc49f'],
  [0.52, '#c98446'],
  [0.78, '#7c8fa3'],
  [1, '#7c8fa3'],
];

function moodColor(v: number): string {
  return v <= 25 ? '#8aaef5' : v <= 45 ? '#7fc49f' : v <= 55 ? '#dfe4e1' : v < 75 ? '#c98446' : '#7c8fa3';
}

export async function renderBakeReport({ report: r, includeSecures, chefName, now = Date.now() }: ReportInput): Promise<Blob> {
  const [cv, ctx] = await canvas();
  const topBadge: Badge = r.ribbons.length ? 'BLUE_RIBBON' : r.best[0]?.badge ?? 'WARM_BISCUIT';
  background(ctx, cv.height, TIER[topBadge].hex);
  header(ctx, `Bake report · ${shortDate(now)}`);

  const [month, year] = r.monthLabel.split(' ');
  biscuit(ctx, W - PAD - 110, 300, 96, topBadge);
  ctx.fillStyle = C.text;
  fitText(ctx, month, W - PAD * 2 - 280, 128, 800, 72);
  ctx.fillText(month, PAD, 330);
  ctx.font = font(40, 500);
  ctx.fillStyle = C.sub;
  ctx.fillText(`${year}${r.soFar ? ' · so far' : ''} · your month in biscuits`, PAD, 392);

  // ---- mood panel ----
  let y = 450;
  const panelH = r.mood ? 330 : 150;
  ctx.fillStyle = C.panel;
  rr(ctx, PAD, y, W - PAD * 2, panelH, 36);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.stroke();
  const inset = PAD + 40;
  sectionLabel(ctx, 'Market mood this month', y + 64, inset);
  if (r.mood) {
    ctx.font = font(60, 800);
    ctx.fillStyle = moodColor(r.mood.average);
    const head = `${r.mood.label} · avg ${r.mood.average}`;
    ctx.fillText(head, inset, y + 140);
    // Axis words live in a left gutter so they never sit on the line.
    ctx.font = font(22, 600);
    ctx.fillStyle = C.faint;
    ctx.textAlign = 'right';
    const gutter = inset + 70;
    const cy0 = y + 180;
    const ch = 110;
    ctx.fillText('greed', gutter, cy0 + 20);
    ctx.fillText('fear', gutter, cy0 + ch - 4);
    ctx.textAlign = 'left';
    const cx0 = gutter + 18;
    const cx1 = W - PAD - 40;
    const grad = ctx.createLinearGradient(0, cy0 + ch, 0, cy0);
    for (const [s, c] of MOOD_STOPS) grad.addColorStop(s, c);
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = grad;
    rr(ctx, cx0, cy0, cx1 - cx0, ch, 16);
    ctx.fill();
    ctx.globalAlpha = 1;
    const pts = r.mood.points;
    if (pts.length > 1) {
      ctx.strokeStyle = C.text;
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = cx0 + (i / (pts.length - 1)) * (cx1 - cx0);
        const py = cy0 + ch - 10 - (p.value / 100) * (ch - 20);
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      });
      ctx.stroke();
      // today's reading as a dot
      const last = pts[pts.length - 1];
      ctx.fillStyle = moodColor(last.value);
      ctx.beginPath();
      ctx.arc(cx1, cy0 + ch - 10 - (last.value / 100) * (ch - 20), 9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.font = font(36, 500);
    ctx.fillStyle = C.sub;
    ctx.fillText('No mood readings yet this month.', inset, y + 116);
  }
  y += panelH + 80;

  // ---- tier mix ----
  sectionLabel(ctx, 'On the tray right now', y);
  y += 40;
  const total = BADGE_ORDER.reduce((s, b) => s + r.tierCounts[b], 0) || 1;
  let x = PAD;
  const barW = W - PAD * 2;
  for (const b of BADGE_ORDER) {
    const n = r.tierCounts[b];
    if (!n) continue;
    const w = (n / total) * barW - 4;
    ctx.globalAlpha = b === 'STILL_BAKING' ? 0.35 : 0.92;
    ctx.fillStyle = TIER[b].hex;
    rr(ctx, x, y, Math.max(w, 8), 28, 8);
    ctx.fill();
    ctx.globalAlpha = 1;
    x += w + 4;
  }
  y += 80;
  const colW = barW / 4;
  BADGE_ORDER.forEach((b, i) => {
    const cx = PAD + i * colW;
    glyph(ctx, b, cx + 14, y - 12, 13);
    ctx.font = font(34, 800);
    ctx.fillStyle = C.text;
    const n = String(r.tierCounts[b]);
    ctx.fillText(n, cx + 38, y);
    const nw = ctx.measureText(n).width;
    ctx.font = font(26, 500);
    ctx.fillStyle = C.sub;
    ctx.fillText(TIER[b].short, cx + 46 + nw, y);
  });

  // ---- best on the tray ----
  y += 90;
  sectionLabel(ctx, 'Best biscuits right now', y);
  y += 70;
  if (!r.best.length) {
    ctx.font = font(34, 500);
    ctx.fillStyle = C.sub;
    ctx.fillText('No biscuits today — the dough is still rising.', PAD, y);
    y += 60;
  }
  for (const b of r.best) {
    glyph(ctx, b.badge, PAD + 16, y - 14, 16);
    ctx.font = font(46, 800);
    ctx.fillStyle = C.text;
    ctx.fillText(b.symbol, PAD + 48, y);
    const sw = ctx.measureText(b.symbol).width;
    ctx.font = font(30, 600);
    ctx.fillStyle = TIER[b.badge].hex;
    ctx.fillText(TIER[b.badge].name, PAD + 64 + sw, y);
    ctx.font = font(32, 600);
    ctx.fillStyle = C.sub;
    ctx.textAlign = 'right';
    ctx.fillText(pctText(b.discountPct), W - PAD, y);
    ctx.textAlign = 'left';
    y += 78;
  }

  // ---- secured (optional) ----
  if (includeSecures) {
    y += 40;
    sectionLabel(ctx, 'Biscuits secured', y);
    y += 84;
    ctx.font = font(72, 800);
    ctx.fillStyle = C.text;
    const n = String(r.secured.total);
    ctx.fillText(n, PAD, y);
    const nw = ctx.measureText(n).width;
    ctx.font = font(34, 500);
    ctx.fillStyle = C.sub;
    ctx.fillText(r.secured.total === 1 ? 'time this month' : 'times this month', PAD + nw + 18, y);
    y += 62;
    if (r.secured.bySymbol.length) {
      ctx.font = font(34, 600);
      ctx.fillStyle = C.gold;
      const chips = r.secured.bySymbol.map((s) => `${s.symbol} ×${s.count}`).join('   ·   ');
      for (const l of wrap(ctx, chips, W - PAD * 2)) {
        ctx.fillText(l, PAD, y);
        y += 50;
      }
      y += 6;
    }
    ctx.font = font(32, 400, true);
    ctx.fillStyle = C.sub;
    for (const l of wrap(ctx, patienceLine(r), W - PAD * 2)) {
      ctx.fillText(l, PAD, y);
      y += 46;
    }
  }

  y += 60;
  const end = footer(ctx, y, chefName);
  return finish(cv, Math.max(end, 1350));
}

// ---------------- share / save ----------------

export function saveImage(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function canShareFiles(): boolean {
  try {
    const probe = new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' });
    return typeof navigator.share === 'function' && Boolean(navigator.canShare?.({ files: [probe] }));
  } catch {
    return false;
  }
}

export async function shareImage(blob: Blob, filename: string, title: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = new File([blob], filename, { type: 'image/png' });
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
    }
  }
  saveImage(blob, filename);
  return 'saved';
}
