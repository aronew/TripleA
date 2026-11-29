/**
 * Bitmap font engine: glyph masks → white atlases → per-colour tinted atlases (cached).
 * Pure layout functions (measureText / wrapText / parseRich) never touch the DOM, so they run in node tests.
 *
 * Rich text: `{burn}Burn{/}` switches colour; tags are semantic names (TAG_COLORS) or ramp refs like `{ember5}`.
 * `{{` is a literal '{'. measureText ignores tags.
 */
import { RAMPS, SEMANTIC, type RampName } from '@/art/core/palette';
import { BODY_GLYPHS } from './fontBody';
import { HEAD_GLYPHS } from './fontHead';
import { NUM_GLYPHS } from './fontNum';
import type { Ctx2D } from './types';

export type FontId = 'body' | 'head' | 'num';

/** Currency glyphs inside the body font. */
export const CUR = { scrap: '', ash: '', core: '' } as const;

interface Glyph { w: number; mask: Uint8Array; slot: number }
export interface FontDef {
  id: FontId;
  rows: number; // mask rows incl. descenders
  cap: number; // cap height in px
  lineHeight: number;
  spacing: number;
  upperOnly: boolean;
  glyphs: Map<string, Glyph>;
  slotW: number; // atlas slot width (max glyph w + 2)
}

function buildFont(id: FontId, src: Record<string, string>, rows: number, cap: number, lineHeight: number, spacing: number, upperOnly: boolean): FontDef {
  const glyphs = new Map<string, Glyph>();
  let maxW = 0;
  let slot = 0;
  for (const ch of Object.keys(src)) {
    const lines = src[ch].split('|');
    const w = Math.max(...lines.map((l) => l.length));
    const mask = new Uint8Array(w * rows);
    lines.forEach((l, y) => {
      if (y >= rows) return;
      for (let x = 0; x < l.length; x++) if (l[x] === '#') mask[y * w + x] = 1;
    });
    glyphs.set(ch, { w, mask, slot: slot++ });
    maxW = Math.max(maxW, w);
  }
  return { id, rows, cap, lineHeight, spacing, upperOnly, glyphs, slotW: maxW + 2 };
}

export const FONTS: Record<FontId, FontDef> = {
  body: buildFont('body', BODY_GLYPHS, 9, 7, 9, 1, false),
  head: buildFont('head', HEAD_GLYPHS, 12, 11, 14, 1, true),
  num: buildFont('num', NUM_GLYPHS, 7, 7, 9, 1, false),
};

function glyphFor(f: FontDef, ch: string): Glyph {
  if (f.upperOnly) ch = ch.toUpperCase();
  return f.glyphs.get(ch) ?? f.glyphs.get('?') ?? f.glyphs.get(' ')!;
}

// ---------------------------------------------------------------- rich text

export const TAG_COLORS: Record<string, string> = {
  burn: SEMANTIC.burn, fire: SEMANTIC.burn, shock: SEMANTIC.shock, arc: SEMANTIC.shock, rend: SEMANTIC.rend,
  slow: SEMANTIC.slow, gravity: SEMANTIC.slow, bulwark: RAMPS.steel[4], cinder: SEMANTIC.burn,
  good: RAMPS.teal[6], bad: RAMPS.crimson[5], gold: RAMPS.ember[5], reward: RAMPS.ember[5],
  dim: RAMPS.steel[3], hi: RAMPS.cyan[3], key: RAMPS.cyan[4], text: SEMANTIC.uiText, white: RAMPS.bone[5],
  common: SEMANTIC.rarity.common, uncommon: SEMANTIC.rarity.uncommon, rare: SEMANTIC.rarity.rare,
  relic: SEMANTIC.rarity.relic, ascendant: SEMANTIC.rarity.ascendant,
};

export interface RichSeg { text: string; color: string | null }

function tagColor(name: string): string | null | undefined {
  if (name === '/') return null;
  if (TAG_COLORS[name]) return TAG_COLORS[name];
  const m = /^([a-z]+)(\d)$/.exec(name);
  if (m && m[1] in RAMPS) {
    const r = RAMPS[m[1] as RampName] as readonly string[];
    return r[Math.min(r.length - 1, +m[2])];
  }
  return undefined; // not a tag → literal
}

export function parseRich(text: string): RichSeg[] {
  const out: RichSeg[] = [];
  let cur: string | null = null;
  let buf = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') {
      if (text[i + 1] === '{') { buf += '{'; i++; continue; }
      const end = text.indexOf('}', i);
      if (end > i) {
        const col = tagColor(text.slice(i + 1, end));
        if (col !== undefined) {
          if (buf) out.push({ text: buf, color: cur });
          buf = '';
          cur = col;
          i = end;
          continue;
        }
      }
    }
    buf += ch;
  }
  if (buf) out.push({ text: buf, color: cur });
  return out;
}

export function stripTags(text: string): string {
  return parseRich(text).map((s) => s.text).join('');
}

// ---------------------------------------------------------------- measuring

/** Advance width of a single line (no tags, no newlines) in unscaled px. */
function lineWidthPlain(line: string, f: FontDef, tr = 0): number {
  let w = 0;
  for (const ch of line) w += glyphFor(f, ch).w + f.spacing + tr;
  return line.length ? w - f.spacing - tr : 0;
}

/** Width in px of `text` (longest line; tags ignored). */
export function measureText(text: string, font: FontId = 'body', scale = 1, tracking = 0): number {
  const f = FONTS[font];
  let max = 0;
  for (const line of stripTags(text).split('\n')) max = Math.max(max, lineWidthPlain(line, f, tracking));
  return max * scale;
}

export function lineHeight(font: FontId = 'body', scale = 1): number {
  return FONTS[font].lineHeight * scale;
}

/** Visual cap height (for vertical centring). */
export function capHeight(font: FontId = 'body', scale = 1): number {
  return FONTS[font].cap * scale;
}

/**
 * Word-wrap rich text to `maxW` px. Colour tags that are open at a break are re-opened on the next line,
 * so each returned line can be drawn independently. Explicit '\n' breaks are honoured. Words longer than
 * a line are hard-split.
 */
export function wrapText(text: string, maxW: number, font: FontId = 'body', scale = 1): string[] {
  const f = FONTS[font];
  const limit = Math.max(1, Math.floor(maxW / scale));
  const width = (s: string) => lineWidthPlain(stripTags(s), f);
  const lastTag = (s: string, prev: string) => {
    let open = prev;
    const re = /\{([^{}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      if (s[m.index - 1] === '{') continue;
      const col = tagColor(m[1]);
      if (col === undefined) continue;
      open = m[1] === '/' ? '' : `{${m[1]}}`;
    }
    return open;
  };
  const lines: string[] = [];
  let open = '';
  for (const para of text.split('\n')) {
    let line = '';
    const push = () => { lines.push(open + line); open = lastTag(line, open); line = ''; };
    for (const word of para.split(' ')) {
      if (!word) { if (line) line += ''; continue; }
      const cand = line ? line + ' ' + word : word;
      if (width(cand) <= limit) { line = cand; continue; }
      if (line) push();
      if (width(word) <= limit) { line = word; continue; }
      // hard-split an over-long word
      let chunk = '';
      for (const ch of stripTags(word)) {
        if (chunk && lineWidthPlain(chunk + ch, f) > limit) { line = chunk; push(); chunk = ''; }
        chunk += ch;
      }
      line = chunk;
    }
    push();
  }
  return lines;
}

// ---------------------------------------------------------------- atlases (DOM only)

type Variant = 'all' | 'mid' | 'hi' | 'lo' | 'dil';
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

function mkCanvas(w: number, h: number): AnyCanvas {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}

const maskAtlas = new Map<string, AnyCanvas>();
const tintAtlas = new Map<string, AnyCanvas>();

function variantMask(f: FontDef, g: Glyph, v: Variant, x: number, y: number): boolean {
  const on = (i: number, j: number) => i >= 0 && j >= 0 && i < g.w && j < f.rows && g.mask[j * g.w + i] === 1;
  // atlas coords include a 1px border
  const gx = x - 1, gy = y - 1;
  if (v === 'dil') {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (on(gx + i, gy + j)) return true;
    return false;
  }
  if (!on(gx, gy)) return false;
  if (v === 'all') return true;
  const top = !on(gx, gy - 1);
  const bot = !on(gx, gy + 1);
  if (v === 'hi') return top;
  if (v === 'lo') return bot && !top;
  return !top && !bot; // mid
}

function getMaskAtlas(f: FontDef, v: Variant): AnyCanvas {
  const key = f.id + ':' + v;
  let cv = maskAtlas.get(key);
  if (cv) return cv;
  const h = f.rows + 2;
  const W = f.slotW * f.glyphs.size;
  cv = mkCanvas(W, h);
  const ctx = cv.getContext('2d') as CanvasRenderingContext2D;
  const img = ctx.createImageData(W, h);
  const px = new Uint32Array(img.data.buffer);
  for (const g of f.glyphs.values()) {
    const ox = g.slot * f.slotW;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < g.w + 2; x++) if (variantMask(f, g, v, x, y)) px[y * W + ox + x] = 0xffffffff;
  }
  ctx.putImageData(img, 0, 0);
  maskAtlas.set(key, cv);
  return cv;
}

function getTinted(f: FontDef, v: Variant, color: string): AnyCanvas {
  const key = f.id + ':' + v + ':' + color;
  let cv = tintAtlas.get(key);
  if (cv) return cv;
  const m = getMaskAtlas(f, v);
  cv = mkCanvas(m.width, m.height);
  const ctx = cv.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, m.width, m.height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(m as CanvasImageSource, 0, 0);
  tintAtlas.set(key, cv);
  return cv;
}

// ---------------------------------------------------------------- palette helpers

const RAMP_INDEX = new Map<string, [RampName, number]>();
for (const r of Object.keys(RAMPS) as RampName[]) (RAMPS[r] as readonly string[]).forEach((hex, i) => RAMP_INDEX.set(hex, [r, i]));

/** Step a palette colour along its ramp (d = +1 lighter, -1 darker). Unknown colours are returned unchanged. */
export function shade(hex: string, d: number): string {
  const e = RAMP_INDEX.get(hex);
  if (!e) return hex;
  const r = RAMPS[e[0]] as readonly string[];
  return r[Math.max(0, Math.min(r.length - 1, e[1] + d))];
}

// ---------------------------------------------------------------- drawing

export interface TextOpts {
  color?: string;
  font?: FontId;
  align?: 'left' | 'center' | 'right';
  /** true = ink[0] 1px drop shadow, or a colour */
  shadow?: boolean | string;
  /** true = ink[0] 1px outline (8-neighbour), or a colour */
  outline?: boolean | string;
  /** chisel bevel (heading default true): lit top edges + shaded bottom edges */
  bevel?: boolean | { hi: string; lo: string };
  scale?: 1 | 2 | 3;
  /** line height override in unscaled px */
  lineHeight?: number;
  /** max characters to draw (typewriter); tags don't count */
  maxChars?: number;
  /** extra px between glyphs (spaced caps headers) */
  tracking?: number;
}

/**
 * Draw (rich) text with its top-left (or top-centre / top-right) at x,y. Returns the drawn width.
 * Coordinates are rounded to whole logical pixels.
 */
export function drawText(ctx: Ctx2D, text: string, x: number, y: number, opts: TextOpts = {}): number {
  const fontId = opts.font ?? 'body';
  const f = FONTS[fontId];
  const s = opts.scale ?? 1;
  const base = opts.color ?? SEMANTIC.uiText;
  const lh = (opts.lineHeight ?? f.lineHeight) * s;
  const bevel = opts.bevel ?? fontId === 'head';
  const shadowCol = opts.shadow === true ? RAMPS.ink[0] : opts.shadow || null;
  const outlineCol = opts.outline === true ? RAMPS.ink[0] : opts.outline || null;
  ctx.imageSmoothingEnabled = false;
  const lines = text.split('\n');
  let maxW = 0;
  let budget = opts.maxChars ?? Infinity;
  // carry colour across lines
  let carry: string | null = null;
  for (let li = 0; li < lines.length; li++) {
    let segs = parseRich(lines[li]);
    if (carry !== null && segs.length && segs[0].color === null) segs[0] = { ...segs[0], color: carry };
    const plain = segs.map((q) => q.text).join('');
    const tr = opts.tracking ?? 0;
    const w = lineWidthPlain(plain, f, tr) * s;
    maxW = Math.max(maxW, w);
    let px = Math.round(opts.align === 'center' ? x - w / 2 : opts.align === 'right' ? x - w : x);
    const py = Math.round(y + li * lh);
    for (const seg of segs) {
      const col = seg.color ?? base;
      for (const ch of seg.text) {
        if (budget <= 0) return maxW;
        budget--;
        const g = glyphFor(f, ch);
        if (ch !== ' ') blitGlyph(ctx, f, g, px, py, s, col, bevel, shadowCol, outlineCol);
        px += (g.w + f.spacing + tr) * s;
      }
    }
    if (segs.length) carry = segs[segs.length - 1].color;
  }
  return maxW;
}

function blit(ctx: Ctx2D, atlas: AnyCanvas, f: FontDef, g: Glyph, x: number, y: number, s: number) {
  const sw = g.w + 2, sh = f.rows + 2;
  ctx.drawImage(atlas as CanvasImageSource, g.slot * f.slotW, 0, sw, sh, x - s, y - s, sw * s, sh * s);
}

function blitGlyph(
  ctx: Ctx2D, f: FontDef, g: Glyph, x: number, y: number, s: number, col: string,
  bevel: boolean | { hi: string; lo: string }, shadow: string | null, outline: string | null,
) {
  if (outline) blit(ctx, getTinted(f, 'dil', outline), f, g, x, y, s);
  if (shadow) blit(ctx, getTinted(f, 'all', shadow), f, g, x, y + s, s);
  if (bevel) {
    const hi = typeof bevel === 'object' ? bevel.hi : shade(col, 1);
    const lo = typeof bevel === 'object' ? bevel.lo : shade(col, -1);
    blit(ctx, getTinted(f, 'mid', col), f, g, x, y, s);
    blit(ctx, getTinted(f, 'hi', hi), f, g, x, y, s);
    blit(ctx, getTinted(f, 'lo', lo), f, g, x, y, s);
  } else {
    blit(ctx, getTinted(f, 'all', col), f, g, x, y, s);
  }
}

/** Draw wrapped rich text inside width w. Returns the total height used. */
export function drawWrapped(ctx: Ctx2D, text: string, x: number, y: number, w: number, opts: TextOpts = {}): number {
  const font = opts.font ?? 'body';
  const s = opts.scale ?? 1;
  const lines = wrapText(text, w, font, s);
  const lh = (opts.lineHeight ?? FONTS[font].lineHeight) * s;
  let budget = opts.maxChars ?? Infinity;
  lines.forEach((l, i) => {
    if (budget <= 0) return;
    drawText(ctx, l, x, y + i * lh, { ...opts, maxChars: budget });
    budget -= stripTags(l).length;
  });
  return lines.length * lh;
}

/** Height that drawWrapped would use. */
export function wrappedHeight(text: string, w: number, font: FontId = 'body', scale = 1, lh?: number): number {
  return wrapText(text, w, font, scale).length * (lh ?? FONTS[font].lineHeight) * scale;
}
