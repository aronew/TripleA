/**
 * Widget kit: cut-corner panels, header bands, focusable rows/buttons, tabs, sliders, toggles, scroll lists,
 * clamped tooltips, rarity frames, item slots/cards, cost lines, modal frames. All drawing snaps to whole px.
 *
 * Focus language (never colour alone): focused rows get a ▶ marker + bracket ticks + brighter fill/text;
 * focused cards/slots get four corner brackets that "breathe" 1 px.
 */
import { RAMPS, SEMANTIC } from '@/art/core/palette';
import type { ItemSlot, Rarity } from '@/shared/types';
import { drawText, measureText, wrapText, stripTags, CUR, FONTS } from './font';
import { drawIcon, iconSize } from './icons';
import type { Cost, Ctx2D, IconId, ItemView, StatLine } from './types';

const R = RAMPS;
export const SCREEN_W = 640;
export const SCREEN_H = 360;

export const COL = {
  panel: R.ink[1],
  panel2: R.ink[2],
  raised: R.ink[3],
  edge: R.teal[3],
  edgeDim: R.teal[1],
  edgeHi: R.teal[5],
  header: R.teal[1],
  text: SEMANTIC.uiText,
  textMid: R.bone[4],
  dim: R.steel[3],
  dimmer: R.steel[1],
  focus: R.cyan[3],
  focusHi: R.cyan[4],
  good: R.teal[6],
  bad: R.crimson[5],
  gold: R.ember[5],
  shadow: R.ink[0],
};

// ---------------------------------------------------------------- easing / time

export const ease = {
  out: (t: number) => 1 - Math.pow(1 - clamp01(t), 3),
  inOut: (t: number) => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
  back: (t: number) => { t = clamp01(t); const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
};
export function clamp01(v: number) { return v < 0 ? 0 : v > 1 ? 1 : v; }
export function clamp(v: number, a: number, b: number) { return v < a ? a : v > b ? b : v; }
/** quantised alpha keeps fades "steppy" like the rest of the pixel image */
export function qa(a: number, steps = 6) { return Math.round(clamp01(a) * steps) / steps; }

export interface Rect { x: number; y: number; w: number; h: number }
export function hit(r: Rect, mx: number, my: number) { return mx >= r.x && my >= r.y && mx < r.x + r.w && my < r.y + r.h; }

// ---------------------------------------------------------------- primitives

export function fill(ctx: Ctx2D, x: number, y: number, w: number, h: number, col: string) {
  ctx.fillStyle = col;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function hline(ctx: Ctx2D, x: number, y: number, w: number, col: string) { fill(ctx, x, y, w, 1, col); }
export function vline(ctx: Ctx2D, x: number, y: number, h: number, col: string) { fill(ctx, x, y, 1, h, col); }

/** filled rectangle with 45° cut corners of size `cut` */
export function cutRect(ctx: Ctx2D, x: number, y: number, w: number, h: number, cut: number, col: string) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  ctx.fillStyle = col;
  for (let j = 0; j < cut; j++) {
    const i = cut - j;
    ctx.fillRect(x + i, y + j, w - 2 * i, 1);
    ctx.fillRect(x + i, y + h - 1 - j, w - 2 * i, 1);
  }
  ctx.fillRect(x, y + cut, w, h - 2 * cut);
}

/** 1 px outline of a cut-corner rectangle */
export function cutStroke(ctx: Ctx2D, x: number, y: number, w: number, h: number, cut: number, col: string) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  ctx.fillStyle = col;
  ctx.fillRect(x + cut, y, w - 2 * cut, 1);
  ctx.fillRect(x + cut, y + h - 1, w - 2 * cut, 1);
  ctx.fillRect(x, y + cut, 1, h - 2 * cut);
  ctx.fillRect(x + w - 1, y + cut, 1, h - 2 * cut);
  for (let j = 1; j < cut; j++) {
    const i = cut - j;
    ctx.fillRect(x + i, y + j, 1, 1); ctx.fillRect(x + w - 1 - i, y + j, 1, 1);
    ctx.fillRect(x + i, y + h - 1 - j, 1, 1); ctx.fillRect(x + w - 1 - i, y + h - 1 - j, 1, 1);
  }
  if (cut > 0) {
    ctx.fillRect(x + cut, y, 1, 1);
  }
}

/** 4×4 ordered-dither veil (pixel-true dimming) */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const veilCache = new Map<string, CanvasPattern>();
export function veil(ctx: Ctx2D, amount: number, col: string = R.ink[0], rect: Rect = { x: 0, y: 0, w: SCREEN_W, h: SCREEN_H }) {
  const lvl = Math.round(clamp01(amount) * 16);
  if (lvl <= 0) return;
  if (lvl >= 16) { fill(ctx, rect.x, rect.y, rect.w, rect.h, col); return; }
  const key = col + lvl;
  let pat = veilCache.get(key);
  if (!pat) {
    const c = document.createElement('canvas');
    c.width = 4; c.height = 4;
    const x = c.getContext('2d')!;
    x.fillStyle = col;
    for (let i = 0; i < 16; i++) if (BAYER[i] < lvl) x.fillRect(i % 4, (i / 4) | 0, 1, 1);
    pat = ctx.createPattern(c, 'repeat')!;
    veilCache.set(key, pat);
  }
  ctx.fillStyle = pat;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
}

// ---------------------------------------------------------------- panels

export interface PanelOpts {
  fill?: string;
  edge?: string;
  cut?: number;
  /** spaced-caps title in a header band */
  title?: string;
  titleColor?: string;
  /** right side of the header band */
  titleRight?: string;
  headerH?: number;
  /** 2 px hard drop shadow */
  shadow?: boolean;
  /** subtle inner top highlight */
  bevel?: boolean;
  /** decorative glyph ticks on the frame */
  ornament?: boolean;
}

/** Ink panel with teal edge and cut corners. Returns the content rect (inside padding). */
export function panel(ctx: Ctx2D, x: number, y: number, w: number, h: number, o: PanelOpts = {}): Rect {
  const cut = o.cut ?? 3;
  if (o.shadow !== false) cutRect(ctx, x + 2, y + 2, w, h, cut, COL.shadow);
  cutRect(ctx, x, y, w, h, cut, o.edge ?? COL.edge);
  cutRect(ctx, x + 1, y + 1, w - 2, h - 2, Math.max(0, cut - 1), o.fill ?? COL.panel);
  if (o.bevel !== false) hline(ctx, x + cut + 1, y + 1, w - 2 * cut - 2, R.ink[3]);
  let top = y + 4;
  if (o.title) {
    const hh = o.headerH ?? 15;
    fill(ctx, x + 1 + Math.max(0, cut - 1), y + 1, w - 2 - 2 * Math.max(0, cut - 1), 1, COL.header);
    fill(ctx, x + 1, y + 2, w - 2, hh - 2, COL.header);
    hline(ctx, x + 1, y + hh, w - 2, o.edge ?? COL.edge);
    hline(ctx, x + 1, y + hh - 1, w - 2, R.teal[2]);
    drawText(ctx, o.title.toUpperCase(), x + 8, y + 4, { color: o.titleColor ?? COL.text, tracking: 1, shadow: R.ink[0] });
    if (o.titleRight) drawText(ctx, o.titleRight, x + w - 8, y + 4, { color: COL.dim, align: 'right' });
    // header end-caps: small diamonds
    diamond(ctx, x + 3, y + Math.floor(hh / 2), COL.edgeHi);
    diamond(ctx, x + w - 4, y + Math.floor(hh / 2), COL.edgeHi);
    top = y + hh + 4;
  }
  if (o.ornament) {
    // glyph ticks on the bottom edge
    for (const fx of [0.25, 0.5, 0.75]) {
      const tx = Math.round(x + w * fx);
      fill(ctx, tx - 1, y + h - 1, 3, 1, COL.edgeHi);
      fill(ctx, tx, y + h, 1, 1, COL.edge);
    }
  }
  return { x: x + 6, y: top, w: w - 12, h: y + h - top - 4 };
}

export function diamond(ctx: Ctx2D, cx: number, cy: number, col: string, r = 1) {
  for (let j = -r; j <= r; j++) {
    const ww = r - Math.abs(j);
    fill(ctx, cx - ww, cy + j, ww * 2 + 1, 1, col);
  }
}

/** Ornamental divider: line with a centre diamond and fading dotted ends. */
export function divider(ctx: Ctx2D, x: number, y: number, w: number, col: string = COL.edge) {
  const cx = Math.round(x + w / 2);
  hline(ctx, x + 4, y, w - 8, col);
  for (let i = 0; i < 2; i++) { fill(ctx, x + i * 2, y, 1, 1, col); fill(ctx, x + w - 1 - i * 2, y, 1, 1, col); }
  fill(ctx, cx - 3, y, 7, 1, R.ink[1]);
  diamond(ctx, cx, y, COL.edgeHi);
}

/** Spaced-caps section label with a trailing rule. */
export function sectionLabel(ctx: Ctx2D, text: string, x: number, y: number, w: number, col: string = COL.dim) {
  const tw = drawText(ctx, text.toUpperCase(), x, y, { color: col, tracking: 1 });
  hline(ctx, x + tw + 4, y + 3, w - tw - 4, R.ink[4]);
}

// ---------------------------------------------------------------- focus

/** Corner brackets around a rect (focus marker for cards and slots). `t` animates a 1 px breathe. */
export function brackets(ctx: Ctx2D, r: Rect, col: string = COL.focus, t = 0, len = 4) {
  const o = Math.round((Math.sin(t * 6) + 1) * 0.5); // 0..1 px
  const x0 = r.x - 2 - o, y0 = r.y - 2 - o, x1 = r.x + r.w + 1 + o, y1 = r.y + r.h + 1 + o;
  for (const [cx, cy, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]] as const) {
    fill(ctx, dx > 0 ? cx : cx - len + 1, cy, len, 1, col);
    fill(ctx, cx, dy > 0 ? cy : cy - len + 1, 1, len, col);
  }
}

export interface RowOpts {
  focused: boolean;
  disabled?: boolean;
  /** text colour override when not disabled */
  color?: string;
  right?: string;
  rightColor?: string;
  icon?: IconId;
  /** seconds since gaining focus (marker slide-in) */
  ft?: number;
  /** 2 = larger text scale */
  scale?: 1 | 2;
}

/** A focusable list row. Height should be ≥ 13 (scale 1) / 22 (scale 2). */
export function listRow(ctx: Ctx2D, x: number, y: number, w: number, h: number, label: string, o: RowOpts) {
  const s = o.scale ?? 1;
  const ty = y + Math.floor((h - 7 * s) / 2);
  if (o.focused) {
    const slide = Math.round(ease.out((o.ft ?? 1) / 0.12) * 3);
    fill(ctx, x, y, w, h, R.ink[3]);
    hline(ctx, x, y, w, R.ink[4]);
    // left marker ▶ + right tick
    drawText(ctx, '▶', x + slide - 1, ty, { color: COL.focus, scale: s });
    vline(ctx, x + w - 1, y + 2, h - 4, COL.focus);
    vline(ctx, x, y + 2, h - 4, COL.focus);
  }
  let tx = x + 8 * s + (o.focused ? 2 : 0);
  if (o.icon) {
    const sz = iconSize(o.icon);
    drawIcon(ctx, o.icon, tx, y + Math.floor((h - sz.h) / 2));
    tx += sz.w + 3;
  }
  const col = o.disabled ? COL.dimmer : o.focused ? R.bone[5] : (o.color ?? R.bone[3]);
  drawText(ctx, label, tx, ty, { color: col, scale: s });
  if (o.right) drawText(ctx, o.right, x + w - 6 * s, ty, { color: o.disabled ? COL.dimmer : (o.rightColor ?? COL.dim), align: 'right', scale: s });
}

export interface ButtonOpts { focused: boolean; disabled?: boolean; primary?: boolean; t?: number; danger?: boolean }

/** A cut-corner button. Primary buttons use an ember edge. */
export function button(ctx: Ctx2D, x: number, y: number, w: number, h: number, label: string, o: ButtonOpts) {
  const edge = o.disabled ? R.ink[4] : o.danger ? R.crimson[3] : o.primary ? R.ember[3] : COL.edge;
  const fillC = o.focused && !o.disabled ? (o.danger ? R.crimson[1] : o.primary ? R.ember[1] : R.teal[1]) : R.ink[2];
  cutRect(ctx, x, y + 1, w, h, 2, COL.shadow);
  cutRect(ctx, x, y, w, h, 2, o.focused && !o.disabled ? (o.danger ? R.crimson[4] : o.primary ? R.ember[5] : COL.focus) : edge);
  cutRect(ctx, x + 1, y + 1, w - 2, h - 2, 1, fillC);
  hline(ctx, x + 2, y + 1, w - 4, o.focused ? R.ink[5] : R.ink[3]);
  const col = o.disabled ? COL.dimmer : o.focused ? R.bone[5] : R.bone[3];
  drawText(ctx, label.toUpperCase(), x + w / 2, y + Math.floor((h - 7) / 2), { color: col, align: 'center', tracking: 1 });
  if (o.focused && !o.disabled) brackets(ctx, { x, y, w, h }, o.danger ? R.crimson[4] : o.primary ? R.ember[5] : COL.focus, o.t ?? 0, 3);
}

// ---------------------------------------------------------------- tabs

export interface TabsResult { rects: Rect[] }

/** Tab strip; the active tab is a raised panel joined to the body below. Returns tab rects (for mouse). */
export function tabs(ctx: Ctx2D, x: number, y: number, labels: string[], active: number, o: { device?: 'kbm' | 'pad'; w?: number; drawHints?: (lx: number, rx: number, y: number) => void } = {}): TabsResult {
  const rects: Rect[] = [];
  let cx = x;
  const h = 15;
  for (let i = 0; i < labels.length; i++) {
    const lw = (o.w ?? measureText(labels[i].toUpperCase(), 'body', 1, 1) + 16);
    const r = { x: cx, y, w: lw, h };
    rects.push(r);
    const on = i === active;
    if (on) {
      cutRect(ctx, cx, y, lw, h + 1, 2, COL.edge);
      fill(ctx, cx + 1, y + 1, lw - 2, h, R.ink[2]);
      fill(ctx, cx + 2, y + 1, lw - 4, 1, COL.edgeHi);
    } else {
      cutRect(ctx, cx, y + 2, lw, h - 2, 2, R.ink[4]);
      fill(ctx, cx + 1, y + 3, lw - 2, h - 3, R.ink[1]);
    }
    drawText(ctx, labels[i].toUpperCase(), cx + lw / 2, y + (on ? 4 : 5), { color: on ? R.bone[5] : R.steel[3], align: 'center', tracking: 1 });
    if (on) { hline(ctx, cx + 6, y + h - 2, lw - 12, COL.focus); }
    cx += lw + 2;
  }
  o.drawHints?.(x, cx - 2, y);
  return { rects };
}

// ---------------------------------------------------------------- slider / toggle

/** Segmented slider (10 notches). value 0..1. Returns the track rect. */
export function slider(ctx: Ctx2D, x: number, y: number, w: number, value: number, focused: boolean, t = 0): Rect {
  const h = 7;
  fill(ctx, x, y, w, h, R.ink[0]);
  fill(ctx, x + 1, y + 1, w - 2, h - 2, R.ink[2]);
  const inner = w - 2;
  const fw = Math.round(inner * clamp01(value));
  fill(ctx, x + 1, y + 1, fw, h - 2, focused ? R.teal[4] : R.teal[3]);
  hline(ctx, x + 1, y + 1, fw, focused ? R.teal[6] : R.teal[5]);
  for (let i = 1; i < 10; i++) {
    const nx = x + 1 + Math.round((inner * i) / 10);
    vline(ctx, nx, y + 1, h - 2, nx < x + 1 + fw ? R.teal[2] : R.ink[3]);
  }
  // knob
  const kx = x + 1 + fw - 2;
  fill(ctx, kx, y - 2, 4, h + 4, R.ink[0]);
  fill(ctx, kx + 1, y - 1, 2, h + 2, focused ? R.bone[5] : R.bone[3]);
  if (focused) {
    const pulse = Math.sin(t * 6) > 0 ? COL.focusHi : COL.focus;
    drawText(ctx, '◀', x - 7, y, { color: pulse });
    drawText(ctx, '▶', x + w + 3, y, { color: pulse });
  }
  return { x, y: y - 2, w, h: h + 4 };
}

/** ON/OFF switch — state is spelled out, not just coloured. */
export function toggle(ctx: Ctx2D, x: number, y: number, on: boolean, focused: boolean): Rect {
  const w = 30, h = 9;
  cutRect(ctx, x, y, w, h, 1, focused ? COL.focus : R.ink[4]);
  fill(ctx, x + 1, y + 1, w - 2, h - 2, R.ink[1]);
  const kx = on ? x + w - 13 : x + 1;
  fill(ctx, kx, y + 1, 12, h - 2, on ? R.teal[4] : R.ink[4]);
  hline(ctx, kx, y + 1, 12, on ? R.teal[6] : R.ink[5]);
  drawText(ctx, on ? 'ON' : 'OFF', on ? x + 3 : x + w - 3, y + 1, { color: on ? R.bone[5] : R.steel[2], align: on ? 'left' : 'right' });
  return { x, y, w, h };
}

/** Option picker "◀ 1× ▶" */
export function picker(ctx: Ctx2D, x: number, y: number, w: number, label: string, focused: boolean): Rect {
  drawText(ctx, '◀', x, y, { color: focused ? COL.focus : R.ink[5] });
  drawText(ctx, label, x + w / 2, y, { color: focused ? R.bone[5] : R.bone[3], align: 'center' });
  drawText(ctx, '▶', x + w - 4, y, { color: focused ? COL.focus : R.ink[5] });
  return { x, y, w, h: 7 };
}

// ---------------------------------------------------------------- scroll list

export class ScrollList {
  index = 0;
  scroll = 0;
  focusT = 0;
  constructor(public count: number, public visible: number) {}
  setCount(n: number) {
    this.count = n;
    this.index = clamp(this.index, 0, Math.max(0, n - 1));
    this.ensure();
  }
  move(d: number, wrap = true): boolean {
    if (this.count <= 0) return false;
    let n = this.index + d;
    if (wrap) n = (n + this.count) % this.count;
    else n = clamp(n, 0, this.count - 1);
    if (n === this.index) return false;
    this.index = n;
    this.focusT = 0;
    this.ensure();
    return true;
  }
  set(i: number) {
    if (i === this.index || i < 0 || i >= this.count) return false;
    this.index = i;
    this.focusT = 0;
    this.ensure();
    return true;
  }
  ensure() {
    if (this.index < this.scroll) this.scroll = this.index;
    if (this.index >= this.scroll + this.visible) this.scroll = this.index - this.visible + 1;
    this.scroll = clamp(this.scroll, 0, Math.max(0, this.count - this.visible));
  }
  /** visible index range [a, b) */
  range(): [number, number] { return [this.scroll, Math.min(this.count, this.scroll + this.visible)]; }
}

/** Thin scrollbar with a pip thumb. */
export function scrollbar(ctx: Ctx2D, x: number, y: number, h: number, scroll: number, visible: number, count: number) {
  if (count <= visible) return;
  vline(ctx, x + 1, y, h, R.ink[4]);
  const th = Math.max(6, Math.round((h * visible) / count));
  const ty = y + Math.round(((h - th) * scroll) / Math.max(1, count - visible));
  fill(ctx, x, ty, 3, th, COL.edgeHi);
  if (scroll > 0) drawText(ctx, '▲', x - 1, y - 8, { color: COL.dim });
  if (scroll + visible < count) drawText(ctx, '▼', x - 1, y + h + 1, { color: COL.dim });
}

// ---------------------------------------------------------------- tooltip placement

/** Place a w×h box next to an anchor rect, preferring right, then left, then below/above; always on-screen. */
export function placeTooltip(anchor: Rect, w: number, h: number, margin = 4, pref: 'right' | 'left' | 'below' | 'above' = 'right'): { x: number; y: number } {
  const fits = (x: number, y: number) => x >= margin && y >= margin && x + w <= SCREEN_W - margin && y + h <= SCREEN_H - margin;
  const cands: Record<string, { x: number; y: number }> = {
    right: { x: anchor.x + anchor.w + 6, y: anchor.y },
    left: { x: anchor.x - w - 6, y: anchor.y },
    below: { x: anchor.x, y: anchor.y + anchor.h + 6 },
    above: { x: anchor.x, y: anchor.y - h - 6 },
  };
  const order = [pref, 'right', 'left', 'below', 'above'];
  for (const k of order) {
    const c = { ...cands[k] };
    c.y = clamp(c.y, margin, SCREEN_H - margin - h);
    if (k === 'below' || k === 'above') c.x = clamp(c.x, margin, SCREEN_W - margin - w);
    if (fits(c.x, c.y)) return c;
  }
  return { x: clamp(anchor.x + anchor.w + 6, margin, SCREEN_W - margin - w), y: clamp(anchor.y, margin, SCREEN_H - margin - h) };
}

// ---------------------------------------------------------------- rarity

export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'relic', 'ascendant'];
export const RARITY_LABEL: Record<Rarity, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', relic: 'Relic', ascendant: 'Ascendant' };
export const RARITY_DARK: Record<Rarity, string> = {
  common: R.steel[0], uncommon: R.teal[2], rare: R.cyan[1], relic: R.ember[2], ascendant: R.crimson[2],
};
export function rarityTier(r: Rarity) { return RARITY_ORDER.indexOf(r) + 1; }

/** Rarity pips: filled diamonds = tier (1..5). Shape count encodes rarity independent of colour. */
export function rarityPips(ctx: Ctx2D, x: number, y: number, r: Rarity, max = 5) {
  const n = rarityTier(r);
  const col = SEMANTIC.rarity[r];
  for (let i = 0; i < max; i++) {
    const cx = x + 1 + i * 4;
    if (i < n) diamond(ctx, cx, y + 1, col);
    else fill(ctx, cx, y + 1, 1, 1, R.ink[4]);
  }
  return max * 4;
}

/**
 * Rarity frame around a rect. Ornament per tier (shape cue, not just colour):
 * common = plain · uncommon = corner ticks · rare = corner studs · relic = double frame + crown notch ·
 * ascendant = double frame + corner thorns + travelling glint.
 */
export function rarityFrame(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: Rarity, t = 0) {
  const col = SEMANTIC.rarity[r];
  const dark = RARITY_DARK[r];
  const tier = rarityTier(r);
  cutStroke(ctx, x, y, w, h, 2, tier >= 2 ? col : R.steel[1]);
  if (tier >= 4) cutStroke(ctx, x + 2, y + 2, w - 4, h - 4, 1, dark);
  if (tier === 2) {
    for (const [cx, cy] of [[x + 1, y + 1], [x + w - 2, y + 1], [x + 1, y + h - 2], [x + w - 2, y + h - 2]]) fill(ctx, cx, cy, 1, 1, col);
  }
  if (tier >= 3) {
    for (const [cx, cy] of [[x, y], [x + w - 1, y], [x, y + h - 1], [x + w - 1, y + h - 1]]) diamond(ctx, cx, cy, col);
  }
  if (tier >= 4) {
    // crown notch top-centre
    const cx = Math.round(x + w / 2);
    fill(ctx, cx - 2, y - 1, 5, 1, col);
    fill(ctx, cx - 1, y - 2, 3, 1, col);
    fill(ctx, cx, y - 3, 1, 1, R.bone[5]);
  }
  if (tier >= 5) {
    // thorns
    for (const [cx, cy, dx, dy] of [[x, y, -1, -1], [x + w - 1, y, 1, -1], [x, y + h - 1, -1, 1], [x + w - 1, y + h - 1, 1, 1]]) {
      fill(ctx, cx + dx * 2, cy + dy * 2, 1, 1, col);
      fill(ctx, cx + dx * 3, cy + dy * 3, 1, 1, dark);
    }
    // glint travelling around the top edge
    const per = (w - 6) * 2;
    const p = Math.floor((t * 40) % (per + 40));
    if (p < w - 6) fill(ctx, x + 3 + p, y, 2, 1, R.bone[5]);
  }
}

// ---------------------------------------------------------------- items

export const SLOT_ICON: Record<ItemSlot, IconId> = { weapon: 'slot.weapon', armor: 'slot.armor', charm: 'slot.charm' };
export function itemIcon(it: ItemView): IconId {
  if (it.slot === 'weapon' && it.archetype) return `weapon.${it.archetype}`;
  return SLOT_ICON[it.slot];
}

export interface SlotOpts { focused?: boolean; t?: number; slotHint?: ItemSlot; equipped?: boolean; dim?: boolean; label?: string }

/** Inventory slot (default 24×24): rarity frame, icon, upgrade pips, NEW marker, empty-slot silhouette. */
export function itemSlot(ctx: Ctx2D, x: number, y: number, item: ItemView | null, o: SlotOpts = {}, size = 24) {
  fill(ctx, x + 1, y + 2, size, size, R.ink[0]);
  cutRect(ctx, x, y, size, size, 2, item ? RARITY_DARK[item.rarity] : R.ink[3]);
  cutRect(ctx, x + 1, y + 1, size - 2, size - 2, 1, o.focused ? R.ink[3] : R.ink[1]);
  if (item) {
    // floor glow in rarity colour (bottom 1/3) for tier ≥ 3
    if (rarityTier(item.rarity) >= 3) fill(ctx, x + 2, y + size - 4, size - 4, 1, RARITY_DARK[item.rarity]);
    const id = itemIcon(item);
    const sz = iconSize(id);
    drawIcon(ctx, id, x + Math.floor((size - sz.w) / 2), y + Math.floor((size - sz.h) / 2) - 1, { dim: o.dim });
    rarityFrame(ctx, x, y, size, size, item.rarity, o.t ?? 0);
    // upgrade level pips along the bottom
    for (let i = 0; i < item.level; i++) fill(ctx, x + 3 + i * 2, y + size - 3, 1, 1, R.ember[5]);
    if (item.isNew) { fill(ctx, x + size - 5, y + 2, 3, 3, R.ink[0]); fill(ctx, x + size - 4, y + 3, 1, 1, R.ember[6]); }
    if (o.equipped) { fill(ctx, x + 2, y + 2, 4, 5, R.ink[0]); drawText(ctx, 'E', x + 2, y + 1, { color: COL.focus }); }
  } else if (o.slotHint) {
    const id = SLOT_ICON[o.slotHint];
    const sz = iconSize(id);
    drawIcon(ctx, id, x + Math.floor((size - sz.w) / 2), y + Math.floor((size - sz.h) / 2), { dim: true });
  }
  if (o.focused) brackets(ctx, { x, y, w: size, h: size }, COL.focus, o.t ?? 0);
}

export function fmtStat(s: StatLine, v = s.value): string {
  switch (s.fmt) {
    case 'pct': return `${Math.round(v * 100)}%`;
    case 'x': return `×${v.toFixed(2)}`;
    case 's': return `${v.toFixed(1)}s`;
    case 'f1': return v.toFixed(1);
    default: return `${Math.round(v)}`;
  }
}

export function fmtDelta(s: StatLine, d: number): string {
  const sign = d > 0 ? '+' : '-';
  const a = Math.abs(d);
  switch (s.fmt) {
    case 'pct': return `${sign}${Math.round(a * 100)}%`;
    case 'x': return `${sign}${a.toFixed(2)}`;
    case 's': return `${sign}${a.toFixed(1)}s`;
    case 'f1': return `${sign}${a.toFixed(1)}`;
    default: return `${sign}${Math.round(a)}`;
  }
}

export interface StatDelta { line: StatLine; delta: number; good: boolean | null; isNew: boolean; lost: boolean }

/** Per-stat comparison of `item` against `other` (equipped). Lines missing on `item` are reported as lost. */
export function compareStats(item: ItemView, other: ItemView | null | undefined): StatDelta[] {
  const out: StatDelta[] = [];
  const ob = new Map((other?.stats ?? []).map((s) => [s.key, s]));
  for (const s of item.stats) {
    const o = ob.get(s.key);
    const d = o ? s.value - o.value : other ? s.value : 0;
    const eps = s.fmt === 'pct' ? 0.005 : s.fmt === 'x' ? 0.005 : 0.05;
    const better = s.better ?? 'higher';
    const good = Math.abs(d) < eps || !other ? null : (d > 0) === (better === 'higher');
    out.push({ line: s, delta: Math.abs(d) < eps ? 0 : d, good, isNew: !!other && !o, lost: false });
  }
  if (other) for (const s of other.stats) if (!item.stats.some((q) => q.key === s.key)) out.push({ line: s, delta: -s.value, good: (s.better ?? 'higher') !== 'higher', isNew: false, lost: true });
  return out;
}

const SLOT_LABEL: Record<ItemSlot, string> = { weapon: 'Weapon', armor: 'Armor', charm: 'Charm' };
const ARCH_LABEL: Record<string, string> = { carbine: 'Carbine', scatter: 'Scattergun', rail: 'Rail', launcher: 'Launcher', arc: 'Projector', blade: 'Breaker' };

export interface CardOpts {
  compare?: ItemView | null;
  /** header line override, e.g. 'EQUIPPED' */
  badge?: string;
  t?: number;
  /** price footer */
  price?: { amount: number; currency: 'scrap' | 'ash' | 'core'; affordable: boolean; label?: string };
  scale?: 1 | 2;
  footer?: string;
}

/** Layout + draw an item card (tooltip). Pass ctx=null to only measure. Returns height. */
export function itemCard(ctx: Ctx2D | null, item: ItemView, x: number, y: number, w: number, o: CardOpts = {}): number {
  const s = o.scale ?? 1;
  const lh = 9 * s;
  const pad = 6;
  const col = SEMANTIC.rarity[item.rarity];
  const inner = w - pad * 2;
  let cy = y + 5;
  const ops: Array<(c: Ctx2D) => void> = [];
  // header: icon + name + rarity line
  const icon = itemIcon(item);
  const nameLines = wrapText(item.name, inner - 18, 'body', s);
  const headTop = cy;
  ops.push((c) => {
    fill(c, x + 1, y + 1, w - 2, Math.max(22, nameLines.length * lh + 13 * s) + 4, RARITY_DARK[item.rarity]);
    fill(c, x + 1, y + 2, w - 2, Math.max(22, nameLines.length * lh + 13 * s) + 2, R.ink[2]);
    hline(c, x + 2, y + 2, w - 4, RARITY_DARK[item.rarity]);
    drawIcon(c, icon, x + pad - 1, headTop + 1);
    nameLines.forEach((l, i) => drawText(c, l, x + pad + 16, headTop + i * lh, { color: col, scale: s, shadow: true }));
  });
  cy += nameLines.length * lh + 1;
  const sub = `${RARITY_LABEL[item.rarity]} ${item.slot === 'weapon' && item.archetype ? ARCH_LABEL[item.archetype] : SLOT_LABEL[item.slot]}`;
  const subY = cy;
  ops.push((c) => {
    const sw = drawText(c, sub, x + pad + 16, subY, { color: R.steel[3], scale: s });
    rarityPips(c, x + pad + 16 + sw + 4, subY + 2 * s, item.rarity);
  });
  cy += lh + 2;
  cy = Math.max(cy, headTop + 22);
  if (item.render) {
    const rnd = item.render, ry = cy + 2, bh = rnd.height + 8;
    ops.push((c) => {
      fill(c, x + 4, ry, w - 8, bh, R.ink[2]);
      for (let i = 0; i < w - 8; i += 4) fill(c, x + 4 + i, ry + bh - 1, 2, 1, RARITY_DARK[item.rarity]);
      c.drawImage(rnd, Math.round(x + w / 2 - rnd.width / 2), ry + 4);
    });
    cy += bh + 4;
  }
  if (o.badge) {
    const by = cy;
    ops.push((c) => {
      const bw = measureText(o.badge!, 'body', 1, 1) + 6;
      fill(c, x + w - pad - bw, y + 4, bw, 9, R.teal[1]);
      drawText(c, o.badge!, x + w - pad - bw + 3, y + 5, { color: COL.good, tracking: 1 });
      void by;
    });
  }
  // level
  const maxL = item.maxLevel ?? 5;
  const lvY = cy;
  ops.push((c) => {
    drawText(c, `+${item.level}`, x + pad, lvY, { color: R.ember[5], scale: s });
    for (let i = 0; i < maxL; i++) {
      const px = x + pad + 14 * s + i * 5;
      fill(c, px, lvY + 2 * s, 4, 3, i < item.level ? R.ember[4] : R.ink[4]);
      if (i < item.level) hline(c, px, lvY + 2 * s, 4, R.ember[6]);
    }
  });
  cy += lh + 2;
  // stats with comparison
  const deltas = compareStats(item, o.compare);
  const statY = cy;
  ops.push((c) => {
    hline(c, x + pad, statY - 1, inner, R.ink[4]);
  });
  cy += 2;
  for (const d of deltas) {
    const ly = cy;
    ops.push((c) => {
      const lc = d.lost ? R.steel[1] : R.bone[3];
      drawText(c, d.line.label, x + pad, ly, { color: lc, scale: s });
      const val = d.lost ? '—' : fmtStat(d.line);
      let rx = x + w - pad;
      if (o.compare !== undefined && o.compare !== null && (d.delta !== 0 || d.lost)) {
        const arrow = d.good ? '▲' : '▼';
        const dc = d.good ? COL.good : COL.bad;
        const txt = `${fmtDelta(d.line, d.delta)}${arrow}`;
        const dw = drawText(c, txt, rx, ly, { color: dc, align: 'right', scale: s });
        rx -= dw + 5 * s;
      } else if (o.compare && d.delta === 0) {
        const dw = drawText(c, '=', rx, ly, { color: R.steel[2], align: 'right', scale: s });
        rx -= dw + 5 * s;
      }
      drawText(c, val, rx, ly, { color: d.lost ? R.steel[1] : R.bone[5], align: 'right', scale: s });
    });
    cy += lh;
  }
  // mods
  if (item.mods.length) {
    cy += 2;
    const my = cy;
    ops.push((c) => divider(c, x + pad, my, inner, R.ink[5]));
    cy += 4;
    for (const m of item.mods) {
      const lines = wrapText(m.text, inner - (m.tier ? 22 : 10), 'body', s);
      const ly = cy;
      ops.push((c) => {
        if (m.path) drawIcon(c, (`status.${m.path === 'cinder' ? 'burn' : m.path === 'arc' ? 'shock' : m.path === 'rend' ? 'rend' : m.path === 'gravity' ? 'slow' : 'burn'}`) as IconId, x + pad - 1, ly - 1, m.path === 'bulwark' ? { mono: R.steel[4] } : {});
        else diamond(c, x + pad + 2, ly + 3, R.teal[5]);
        lines.forEach((l, i) => drawText(c, l, x + pad + 10, ly + i * lh, { color: R.bone[4], scale: s }));
        if (m.tier) for (let i = 0; i < 3; i++) fill(c, x + w - pad - 9 + i * 3, ly + 3, 2, 2, i < m.tier ? R.teal[5] : R.ink[4]);
      });
      cy += lines.length * lh + 1;
    }
  }
  if (item.flavor) {
    cy += 3;
    const lines = wrapText(item.flavor, inner, 'body', s);
    const fy = cy;
    ops.push((c) => lines.forEach((l, i) => drawText(c, l, x + pad, fy + i * lh, { color: R.steel[2], scale: s })));
    cy += lines.length * lh;
  }
  if (o.price) {
    cy += 4;
    const py = cy;
    const p = o.price;
    ops.push((c) => {
      fill(c, x + 1, py - 2, w - 2, 13, R.ink[2]);
      hline(c, x + 1, py - 2, w - 2, R.ink[4]);
      drawText(c, p.label ?? 'PRICE', x + pad, py + 1, { color: R.steel[3], tracking: 1 });
      costTag(c, x + w - pad, py + 1, p.currency, p.amount, p.affordable, 'right');
    });
    cy += 11;
  }
  if (o.footer) {
    cy += 3;
    const fy = cy;
    ops.push((c) => drawText(c, o.footer!, x + pad, fy, { color: R.steel[2] }));
    cy += 9;
  }
  const h = cy - y + 5;
  if (ctx) {
    cutRect(ctx, x + 2, y + 2, w, h, 3, COL.shadow);
    cutRect(ctx, x, y, w, h, 3, col);
    cutRect(ctx, x + 1, y + 1, w - 2, h - 2, 2, R.ink[1]);
    for (const op of ops) op(ctx);
    rarityFrame(ctx, x, y, w, h, item.rarity, o.t ?? 0);
  }
  return h;
}

// ---------------------------------------------------------------- currency

export const CUR_ICON: Record<'scrap' | 'ash' | 'core', IconId> = { scrap: 'cur.scrap', ash: 'cur.ash', core: 'cur.core' };
export const CUR_COLOR: Record<'scrap' | 'ash' | 'core', string> = { scrap: R.bone[5], ash: R.ember[5], core: R.cyan[4] };

/** Icon + amount; unaffordable amounts turn crimson AND get a ✗-free "need" strike bar (shape cue). */
export function costTag(ctx: Ctx2D, x: number, y: number, cur: 'scrap' | 'ash' | 'core', amount: number, affordable = true, align: 'left' | 'right' = 'left'): number {
  const txt = `${amount}`;
  const tw = measureText(txt);
  const iw = iconSize(CUR_ICON[cur]).w;
  const w = iw + 2 + tw;
  const x0 = align === 'right' ? x - w : x;
  drawIcon(ctx, CUR_ICON[cur], x0, y - 1);
  drawText(ctx, txt, x0 + iw + 2, y, { color: affordable ? CUR_COLOR[cur] : COL.bad });
  if (!affordable) hline(ctx, x0 + iw + 1, y + 3, tw + 2, R.crimson[3]);
  return w;
}

/** Draw a multi-currency cost. Returns width. */
export function costLine(ctx: Ctx2D, x: number, y: number, cost: Cost, have: Cost, align: 'left' | 'right' | 'center' = 'left'): number {
  const parts = (['scrap', 'ash', 'core'] as const).filter((k) => cost[k]);
  const widths = parts.map((k) => measureText(`${cost[k]}`) + iconSize(CUR_ICON[k]).w + 2);
  const total = widths.reduce((a, b) => a + b, 0) + Math.max(0, parts.length - 1) * 6;
  let cx = align === 'right' ? x - total : align === 'center' ? Math.round(x - total / 2) : x;
  parts.forEach((k, i) => {
    costTag(ctx, cx, y, k, cost[k]!, (have[k] ?? 0) >= cost[k]!);
    cx += widths[i] + 6;
  });
  return total;
}

export function canAfford(cost: Cost, have: Cost) {
  return (['scrap', 'ash', 'core'] as const).every((k) => (have[k] ?? 0) >= (cost[k] ?? 0));
}

/** Currency readout block "⬡ 1240  ◆ 85" (right-aligned at x). */
export function walletRow(ctx: Ctx2D, right: number, y: number, w: Cost) {
  let x = right;
  for (const k of ['core', 'ash', 'scrap'] as const) {
    if (w[k] === undefined) continue;
    const tw = measureText(`${w[k]}`);
    drawText(ctx, `${w[k]}`, x, y, { color: CUR_COLOR[k], align: 'right', shadow: true });
    const iw = iconSize(CUR_ICON[k]).w;
    drawIcon(ctx, CUR_ICON[k], x - tw - iw - 2, y - 1);
    x -= tw + iw + 12;
  }
}

// ---------------------------------------------------------------- screen chrome

/** Full-screen backdrop for menus: dithered veil + top/bottom ink bars with ornament rules. */
export function screenChrome(ctx: Ctx2D, title: string, k: number, o: { subtitle?: string; veilAmt?: number } = {}) {
  // deck screens fully cover what is behind them (no ghosting through a dither): solid ink + faint tech grid
  if (o.veilAmt === undefined) {
    veil(ctx, Math.min(1, k * 1.4));
    if (k >= 0.7) { fill(ctx, 0, 0, SCREEN_W, SCREEN_H, R.ink[0]); for (let y = 36; y < SCREEN_H - 20; y += 8) for (let x = (y / 8) % 2 * 4; x < SCREEN_W; x += 8) fill(ctx, x, y, 1, 1, R.ink[2]); }
  } else veil(ctx, o.veilAmt * k);
  const barY = Math.round(-30 * (1 - k));
  fill(ctx, 0, barY, SCREEN_W, 28, R.ink[1]);
  hline(ctx, 0, barY + 28, SCREEN_W, COL.edge);
  hline(ctx, 0, barY + 29, SCREEN_W, R.ink[0]);
  for (let i = 0; i < SCREEN_W; i += 8) fill(ctx, i + 3, barY + 26, 2, 1, R.ink[3]);
  drawText(ctx, title, 16, barY + 8, { font: 'head', color: R.bone[5], shadow: true });
  if (o.subtitle) drawText(ctx, o.subtitle, 16 + measureText(title, 'head') + 10, barY + 12, { color: R.steel[3] });
  const fy = SCREEN_H - 20 + Math.round(22 * (1 - k));
  fill(ctx, 0, fy, SCREEN_W, 20, R.ink[1]);
  hline(ctx, 0, fy, SCREEN_W, COL.edge);
}

/** footer hint baseline y (glyph top) inside the chrome */
export const FOOTER_Y = SCREEN_H - 15;

export { stripTags, FONTS, CUR };
