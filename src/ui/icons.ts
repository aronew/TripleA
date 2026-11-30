/**
 * Procedural pixel icons (original). Fills are authored as small char maps or drawn with PixelCanvas,
 * then auto-outlined 1 px in ink[0] so every icon shares one silhouette language.
 *   size class: item/weapon/slot 12×12 · status/buff/currency/misc 8×8 · room 7×7 · path emblem 16×16 (medallion)
 */
import { PixelCanvas } from '@/art/core/pixel';
import { RAMPS, hexToRgba } from '@/art/core/palette';
import type { Ctx2D, IconId, PathId } from './types';

const R = RAMPS;
type Pal = Record<string, string>;
interface Def { rows: string; pal: Pal }

// ---------------------------------------------------------------- char-map fills (outline added automatically)

const W = { a: R.ember[6], b: R.ember[4], d: R.bone[2], e: R.ember[5], g: R.ember[3] };
const STEEL = { a: R.steel[4], b: R.steel[2], c: R.steel[0], d: R.bone[2], e: R.ember[4], g: R.steel[3], t: R.teal[5] };

const DEFS: Record<string, Def> = {
  'weapon.blade': {
    rows: '.........a|........ab|.......ab.|......ab..|.....ab...|..g.ab....|...gb.....|..dge.....|.d...g....|e.........',
    pal: W,
  },
  'weapon.carbine': {
    rows: '..........|..........|.aaaaaaaa.|bbbbbbbbbh|bccbbbbbb.|.dd.e.....|.dd.ee....|.d........|..........|..........',
    pal: { a: R.steel[4], b: R.steel[2], c: R.ink[4], h: R.cyan[5], d: R.ink[5], e: R.steel[1] },
  },
  'weapon.scatter': {
    rows: '..........|..........|aaaaaaaa..|bbbbbbbbbh|bbbbbbbbbh|.dccc.....|.dd.......|.dd.......|..........|..........',
    pal: { a: R.steel[3], b: R.steel[1], c: R.ember[4], h: R.ember[6], d: R.bone[2] },
  },
  'weapon.rail': {
    rows: '..........|..........|...aaaaaaa|bbbbbbbbbb|.cccccccch|bbbbbbbbbb|.dd.......|.d........|..........|..........',
    pal: { a: R.steel[4], b: R.steel[2], c: R.cyan[3], h: R.cyan[5], d: R.ink[5] },
  },
  'weapon.launcher': {
    rows: '..........|.aaaaaa...|abbbbbbaa.|abccbbbbbh|abbbbbbaa.|.aaaaaa...|..dd......|..dd......|..........|..........',
    pal: { a: R.steel[3], b: R.steel[1], c: R.ember[5], h: R.ember[6], d: R.bone[2] },
  },
  'weapon.arc': {
    rows: '..........|....c.c...|.aaaaaaa..|abbbbbbbch|abcbcbbbch|.aaaaaaa..|..dd.c.c..|..dd......|..........|..........',
    pal: { a: R.steel[3], b: R.steel[1], c: R.cyan[3], h: R.cyan[5], d: R.ink[5] },
  },
  'slot.weapon': {
    rows: '....aa....|....ab....|....ab....|....ab....|....ab....|....ab....|..gggggg..|....dd....|....dd....|....ee....',
    pal: { a: R.steel[4], b: R.steel[2], g: R.steel[3], d: R.bone[2], e: R.steel[3] },
  },
  'slot.armor': {
    rows: '.aa....aa.|aaba..abbc|abbbaabbbc|.abbbbbbc.|.abbtbbbc.|.abbbbbbc.|..abbbbc..|..abbbbc..|...abbc...|..........',
    pal: STEEL,
  },
  'slot.charm': {
    rows: '..a....a..|..a....a..|...a..a...|....aa....|...cccc...|..cgghcc..|..cgggcc..|...cggc...|....cc....|..........',
    pal: { a: R.bone[3], c: R.ember[3], g: R.cyan[2], h: R.cyan[5] },
  },
  // status 6×6
  'status.burn': { rows: '..a...|.ab..a|.bb.ab|bbbbbb|bbccbb|.bccb.', pal: { a: R.ember[5], b: R.ember[4], c: R.ember[7] } },
  'status.shock': { rows: '...aa.|..aa..|.aaaa.|..ab..|.ab...|.b....', pal: { a: R.cyan[4], b: R.cyan[2] } },
  'status.rend': { rows: '.....a|...aab|..abb.|.abb..|abb...|b..c..', pal: { a: R.crimson[5], b: R.crimson[4], c: R.crimson[3] } },
  'status.slow': { rows: 'a....a|ba..ab|.baab.|a.bb.a|ba..ab|.baab.', pal: { a: R.void[5], b: R.void[4] } },
  'buff.shield': { rows: 'aaaaaa|abbbbc|abbbbc|abbbbc|.abbc.|..bc..', pal: { a: R.cyan[5], b: R.cyan[3], c: R.cyan[1] } },
  'buff.haste': { rows: 'a..a..|ba.ba.|.ba.ba|.ba.ba|ba.ba.|a..a..', pal: { a: R.teal[6], b: R.teal[4] } },
  'buff.damage': { rows: '..aa..|.aaaa.|aabbaa|..bb..|..bb..|..bb..', pal: { a: R.ember[6], b: R.ember[4] } },
  'buff.regen': { rows: '.a..a.|abaaba|aaaaaa|.aaaa.|..aa..|......', pal: { a: R.teal[6], b: R.bone[5] } },
  'cur.scrap': { rows: '.aaaa.|abbbbc|ab..bc|ab..bc|abbbbc|.cccc.', pal: { a: R.steel[4], b: R.steel[2], c: R.steel[0] } },
  'cur.ash': { rows: '..a..|.aba.|.bcb.|abccb|.bcb.|..b..', pal: { a: R.ember[6], b: R.ember[4], c: R.ember[7] } },
  'cur.core': { rows: '.aab.|abbbc|abbbc|.bbc.|..c..', pal: { a: R.cyan[5], b: R.cyan[3], c: R.cyan[1] } },
  // misc 6×6
  'misc.lock': { rows: '.aaaa.|.a..a.|bbbbbb|bbccbb|bbccbb|bbbbbb', pal: { a: R.steel[3], b: R.steel[2], c: R.ink[2] } },
  'misc.check': { rows: '.....a|....aa|a..aa.|aaaa..|.aa...|......', pal: { a: R.teal[6] } },
  'misc.skull': { rows: '.aaaa.|aaaaaa|a.aa.a|aaaaaa|.a..a.|.aaaa.', pal: { a: R.bone[4] } },
  'misc.quest': { rows: '..aa..|..aa..|..aa..|..aa..|......|..aa..', pal: { a: R.ember[5] } },
  'misc.codex': { rows: 'aaaaaa|abbcba|abbcba|abbcba|abbcba|aaaaaa', pal: { a: R.teal[5], b: R.bone[4], c: R.teal[3] } },
  'misc.star': { rows: '..a...|..a...|aaaaa.|.aaa..|.a.a..|......', pal: { a: R.ember[6] } },
  'misc.hearth': { rows: '..a...|.aba..|.aba.a|abcbab|abccba|.aaaa.', pal: { a: R.ember[4], b: R.ember[6], c: R.ember[7] } },
  'misc.heart': { rows: '.a..a.|aaaaaa|aaaaaa|.aaaa.|..aa..|......', pal: { a: R.crimson[4] } },
  // room markers 5×5 (minimap)
  'room.boss': { rows: '.aaa.|a.a.a|aaaaa|.aaa.|.a.a.', pal: { a: R.crimson[4] } },
  'room.exit': { rows: 'aaaaa|a...a|.a.a.|..a..|aaaaa', pal: { a: R.cyan[4] } },
  'room.treasure': { rows: '.aaa.|abbba|aaaaa|abcba|aaaaa', pal: { a: R.ember[5], b: R.ember[3], c: R.ember[7] } },
  'room.shop': { rows: '..a..|.aaa.|aa.aa|.aaa.|..a..', pal: { a: R.bone[4] } },
  'room.rest': { rows: '..a..|.aa..|.aaa.|aabaa|.aaa.', pal: { a: R.teal[6], b: R.bone[5] } },
  'room.event': { rows: '.aaa.|...a.|..a..|.....|..a..', pal: { a: R.bone[5] } },
  'room.secret': { rows: '..a..|.a.a.|a...a|.a.a.|..a..', pal: { a: R.void[5] } },
  'room.elite': { rows: 'a.a.a|aaaaa|abbba|aaaaa|.....', pal: { a: R.crimson[4], b: R.crimson[2] } },
  'room.start': { rows: '.aaa.|a...a|a.a.a|a...a|.aaa.', pal: { a: R.steel[3] } },
};

function fromRows(d: Def): PixelCanvas {
  const lines = d.rows.split('|');
  const w = Math.max(...lines.map((l) => l.length)) + 2;
  const h = lines.length + 2;
  const p = new PixelCanvas(w, h);
  lines.forEach((l, y) => {
    for (let x = 0; x < l.length; x++) {
      const col = d.pal[l[x]];
      if (col) p.px(x + 1, y + 1, col);
    }
  });
  p.outline(R.ink[0]);
  return p;
}

// ---------------------------------------------------------------- path emblems (16×16 medallions, code-drawn)

export const PATH_COLOR: Record<PathId, { rim: string; hi: string; lo: string; glyph: string; glyph2: string }> = {
  cinder: { rim: R.ember[3], hi: R.ember[5], lo: R.ember[1], glyph: R.ember[6], glyph2: R.ember[4] },
  arc: { rim: R.cyan[2], hi: R.cyan[4], lo: R.cyan[0], glyph: R.cyan[5], glyph2: R.cyan[3] },
  rend: { rim: R.crimson[3], hi: R.crimson[5], lo: R.crimson[1], glyph: R.crimson[5], glyph2: R.crimson[3] },
  gravity: { rim: R.void[3], hi: R.void[5], lo: R.void[1], glyph: R.void[5], glyph2: R.void[3] },
  bulwark: { rim: R.steel[2], hi: R.steel[4], lo: R.steel[0], glyph: R.bone[5], glyph2: R.steel[3] },
};

export const PATH_NAME: Record<PathId, string> = { cinder: 'Cinder', arc: 'Arc', rend: 'Rend', gravity: 'Gravity', bulwark: 'Bulwark' };
export const PATH_TAG: Record<PathId, string> = { cinder: 'burn', arc: 'shock', rend: 'rend', gravity: 'slow', bulwark: 'bulwark' };

/** Octagonal medallion with path-coloured bevelled rim. */
function medallion(p: PixelCanvas, n: number, col: (typeof PATH_COLOR)[PathId]) {
  const cut = Math.round(n * 0.28);
  const inOct = (x: number, y: number, inset: number) => {
    const a = inset, b = n - 1 - inset;
    if (x < a || y < a || x > b || y > b) return false;
    const c = cut - inset * 0.4;
    return x - a + (y - a) >= c && b - x + (y - a) >= c && x - a + (b - y) >= c && b - x + (b - y) >= c;
  };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!inOct(x, y, 0)) continue;
      if (!inOct(x, y, 1)) p.px(x, y, R.ink[0]);
      else if (!inOct(x, y, 2)) p.px(x, y, x + y < n ? col.hi : col.lo);
      else if (!inOct(x, y, 3)) p.px(x, y, R.ink[0]);
      else p.px(x, y, R.ink[2]);
    }
}

function emblemGlyph(path: PathId, n: number): PixelCanvas {
  // glyph drawn in a (n-6)² box, outlined, then blitted onto the medallion centre
  const g = n - 6;
  const p = new PixelCanvas(g + 2, g + 2);
  const c = PATH_COLOR[path];
  const o = 1;
  const k = g / 10; // authored for 10, scaled for larger medallions
  const P = (x: number, y: number, col: string) => p.px(o + Math.round(x * k), o + Math.round(y * k), col);
  const L = (x0: number, y0: number, x1: number, y1: number, col: string) =>
    p.line(o + Math.round(x0 * k), o + Math.round(y0 * k), o + Math.round(x1 * k), o + Math.round(y1 * k), col);
  if (path === 'cinder') {
    const rows = '....a.....|....ab....|...abb..a.|.a.abbb.b.|.b.abbbbb.|.bbabccbb.|.bbbcccbb.|.bbcccccb.|..bcccccb.|...bbbbb..';
    const pal: Pal = { a: c.hi, b: c.glyph2, c: c.glyph };
    rows.split('|').forEach((l, y) => [...l].forEach((ch, x) => pal[ch] && P(x, y, pal[ch])));
  } else if (path === 'arc') {
    const rows = '......aaa.|.....aab..|....aab...|...aab....|..aaaaaab.|.bbbbaab..|.....ab...|....ab....|...ab.....|..ab......';
    const pal: Pal = { a: c.glyph, b: c.glyph2 };
    rows.split('|').forEach((l, y) => [...l].forEach((ch, x) => pal[ch] && P(x, y, pal[ch])));
  } else if (path === 'rend') {
    for (let s = 0; s < 3; s++) {
      const x0 = 3 + s * 3;
      L(x0, 0, x0 - 4, 9, c.glyph);
      L(x0 + 1, 0, x0 - 3, 9, s === 1 ? c.glyph : c.glyph2);
    }
  } else if (path === 'gravity') {
    // orbit ring + mass + satellite
    for (let a = 0; a < 64; a++) {
      const t = (a / 64) * Math.PI * 2;
      P(4.5 + Math.cos(t) * 4.5, 4.5 + Math.sin(t) * 2.2, c.glyph2);
    }
    for (let y = 2; y <= 7; y++) for (let x = 2; x <= 7; x++) {
      const d = Math.hypot(x - 4.5, y - 4.5);
      if (d <= 2.3) P(x, y, d < 1.2 ? R.void[5] : c.glyph);
    }
    P(8, 2, R.bone[5]); P(9, 2, R.bone[5]);
  } else {
    const rows = 'aaaaaaaaaa|abbbccbbbd|abbbccbbbd|abbbccbbbd|accccccccd|abbbccbbbd|.abbccbbd.|.abbccbbd.|..abccbd..|....dd....';
    const pal: Pal = { a: R.steel[4], b: R.steel[2], c: R.bone[4], d: R.steel[0] };
    rows.split('|').forEach((l, y) => [...l].forEach((ch, x) => pal[ch] && P(x, y, pal[ch])));
  }
  p.outline(R.ink[0]);
  return p;
}

function emblem(path: PathId, n = 16): PixelCanvas {
  if (n >= 32) {
    // hero size: integer 2× of the 16 px emblem keeps the authored pixel shapes intact
    const b = emblem(path, 16);
    const q = new PixelCanvas(32, 32);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) q.data[y * 32 + x] = b.data[(y >> 1) * 16 + (x >> 1)];
    return q;
  }
  const p = new PixelCanvas(n, n);
  medallion(p, n, PATH_COLOR[path]);
  const g = emblemGlyph(path, n);
  p.blit(g, Math.floor((n - g.w) / 2), Math.floor((n - g.h) / 2));
  return p;
}

// ---------------------------------------------------------------- cache + draw

const cache = new Map<string, HTMLCanvasElement>();

/** Remap every colour to a steel/ink grey by luminance (disabled / locked state). */
function desaturate(p: PixelCanvas): PixelCanvas {
  const q = p.clone();
  const ramp = [R.ink[0], R.ink[3], R.ink[5], R.steel[0], R.steel[1], R.steel[2]];
  for (let i = 0; i < q.data.length; i++) {
    const v = q.data[i];
    if (v >>> 24 === 0) continue;
    const r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255;
    const l = 0.3 * r + 0.59 * g + 0.11 * b;
    const idx = Math.min(ramp.length - 1, Math.floor((l / 256) * ramp.length * 1.1));
    q.data[i] = hexToRgba(ramp[idx]) >>> 0;
  }
  return q;
}

function mono(p: PixelCanvas, hex: string): PixelCanvas {
  const q = p.clone();
  const col = hexToRgba(hex) >>> 0;
  const inkV = hexToRgba(R.ink[0]) >>> 0;
  for (let i = 0; i < q.data.length; i++) if (q.data[i] >>> 24 !== 0 && q.data[i] !== inkV) q.data[i] = col;
  return q;
}

export interface IconOpts { dim?: boolean; mono?: string; size?: number }

export function iconCanvas(id: IconId, opts: IconOpts = {}): HTMLCanvasElement {
  const key = id + (opts.dim ? ':dim' : '') + (opts.mono ? ':' + opts.mono : '') + (opts.size ? ':' + opts.size : '');
  let cv = cache.get(key);
  if (cv) return cv;
  let p: PixelCanvas;
  if (id.startsWith('path.')) p = emblem(id.slice(5) as PathId, opts.size ?? 16);
  else {
    const d = DEFS[id] ?? DEFS['room.event'];
    p = fromRows(d);
  }
  if (opts.dim) p = desaturate(p);
  if (opts.mono) p = mono(p, opts.mono);
  cv = p.toCanvas();
  cache.set(key, cv);
  return cv;
}

/** Draw an icon with its top-left at x,y. Returns its width. */
export function drawIcon(ctx: Ctx2D, id: IconId, x: number, y: number, opts: IconOpts = {}): number {
  const cv = iconCanvas(id, opts);
  ctx.drawImage(cv, Math.round(x), Math.round(y));
  return cv.width;
}

/** Draw an icon centred on cx,cy. */
export function drawIconC(ctx: Ctx2D, id: IconId, cx: number, cy: number, opts: IconOpts = {}): void {
  const cv = iconCanvas(id, opts);
  ctx.drawImage(cv, Math.round(cx - cv.width / 2), Math.round(cy - cv.height / 2));
}

export function iconSize(id: IconId, opts: IconOpts = {}): { w: number; h: number } {
  if (id.startsWith('path.')) return { w: opts.size ?? 16, h: opts.size ?? 16 };
  const d = DEFS[id];
  if (!d) return { w: 7, h: 7 };
  const lines = d.rows.split('|');
  return { w: Math.max(...lines.map((l) => l.length)) + 2, h: lines.length + 2 };
}

export const ALL_ICONS: IconId[] = [
  ...(Object.keys(DEFS) as IconId[]),
  'path.cinder', 'path.arc', 'path.rend', 'path.gravity', 'path.bulwark',
];
