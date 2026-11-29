/**
 * Device glyphs: keyboard key caps, mouse buttons and gamepad buttons as small pixel icons (original).
 * All glyphs are 11 px tall so they sit on a 9 px text line with a 1 px overhang top and bottom.
 * Light caps (bone) with ink legends = maximum legibility on dark panels; shape (cap vs circle vs bumper)
 * tells the device apart, not colour.
 */
import { RAMPS } from '@/art/core/palette';
import { drawText, measureText } from './font';
import { keyLabel, padLabel } from './keymap';
import { settings } from './settings';
import type { BindAction, Ctx2D, Device } from './types';

const R = RAMPS;
export const GLYPH_H = 11;
const FACE = R.bone[4];
const FACE_HI = R.bone[5];
const LIP = R.bone[2];
const LEGEND = R.ink[1];
const EDGE = R.ink[0];
const ACCENT = R.cyan[3];

type AnyCtx = CanvasRenderingContext2D;
const cache = new Map<string, HTMLCanvasElement>();

function canvas(w: number, h: number): [HTMLCanvasElement, AnyCtx] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  return [c, x];
}

function rect(x: AnyCtx, l: number, t: number, w: number, h: number, col: string) {
  x.fillStyle = col;
  x.fillRect(l, t, w, h);
}

/** cut-corner keycap with a 1 px lip */
function keycap(label: string): HTMLCanvasElement {
  const tw = measureText(label);
  const w = Math.max(11, tw + 6);
  const [c, x] = canvas(w, GLYPH_H);
  // edge
  rect(x, 1, 0, w - 2, GLYPH_H, EDGE);
  rect(x, 0, 1, w, GLYPH_H - 2, EDGE);
  // lip
  rect(x, 1, 1, w - 2, GLYPH_H - 2, LIP);
  // face
  rect(x, 1, 1, w - 2, GLYPH_H - 3, FACE);
  rect(x, 2, 1, w - 4, 1, FACE_HI);
  drawText(x, label, Math.floor(w / 2) - Math.floor(tw / 2) + (tw % 2 === 0 && w % 2 === 1 ? 0 : 0), 2, { color: LEGEND });
  return c;
}

function mouse(button: 'Mouse0' | 'Mouse1' | 'Mouse2'): HTMLCanvasElement {
  const w = 9;
  const [c, x] = canvas(w, GLYPH_H);
  rect(x, 2, 0, 5, GLYPH_H, EDGE);
  rect(x, 1, 1, 7, GLYPH_H - 2, EDGE);
  rect(x, 0, 2, 9, GLYPH_H - 4, EDGE);
  rect(x, 2, 1, 5, GLYPH_H - 2, FACE);
  rect(x, 1, 2, 7, GLYPH_H - 4, FACE);
  // seam
  rect(x, 1, 5, 7, 1, LIP);
  rect(x, 4, 1, 1, 4, LIP);
  const fill = ACCENT;
  if (button === 'Mouse0') { rect(x, 2, 1, 2, 4, fill); rect(x, 1, 2, 1, 3, fill); }
  else if (button === 'Mouse2') { rect(x, 5, 1, 2, 4, fill); rect(x, 7, 2, 1, 3, fill); }
  else rect(x, 4, 1, 1, 4, fill);
  rect(x, 2, GLYPH_H - 2, 5, 1, LIP);
  return c;
}

/** round face button with a legend */
function faceButton(label: string): HTMLCanvasElement {
  const n = GLYPH_H;
  const [c, x] = canvas(n, n);
  const disc = (r: number, col: string, dy = 0) => {
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const d = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2 - dy);
        if (d <= r) rect(x, i, j, 1, 1, col);
      }
  };
  disc(5.6, EDGE);
  disc(4.6, LIP);
  disc(4.6, FACE, -0.6);
  const tw = measureText(label);
  drawText(x, label, Math.floor((n - tw) / 2), 2, { color: LEGEND });
  return c;
}

/** bumper (LB/RB): slanted tab */
function bumper(label: string): HTMLCanvasElement {
  const tw = measureText(label);
  const w = tw + 8;
  const [c, x] = canvas(w, GLYPH_H);
  const right = label.startsWith('R');
  for (let j = 0; j < GLYPH_H; j++) {
    const slant = j < 3 ? 3 - j : 0;
    const l = right ? 0 : slant;
    const r = right ? w - slant : w;
    rect(x, l, j, r - l, 1, EDGE);
    if (j > 0 && j < GLYPH_H - 1) rect(x, l + 1, j, r - l - 2, 1, j === GLYPH_H - 2 ? LIP : FACE);
  }
  drawText(x, label, Math.floor((w - tw) / 2), 2, { color: LEGEND });
  return c;
}

/** trigger (LT/RT): tall rounded-top shape */
function trigger(label: string): HTMLCanvasElement {
  const tw = measureText(label);
  const w = tw + 6;
  const [c, x] = canvas(w, GLYPH_H);
  rect(x, 2, 0, w - 4, GLYPH_H, EDGE);
  rect(x, 1, 1, w - 2, GLYPH_H - 1, EDGE);
  rect(x, 0, 3, w, GLYPH_H - 3, EDGE);
  rect(x, 2, 1, w - 4, GLYPH_H - 2, FACE);
  rect(x, 1, 3, w - 2, GLYPH_H - 4, FACE);
  rect(x, 1, GLYPH_H - 2, w - 2, 1, LIP);
  drawText(x, label, Math.floor((w - tw) / 2), 2, { color: LEGEND });
  return c;
}

/** stick (LS/RS): ring + nub, legend beside */
function stick(label: string): HTMLCanvasElement {
  const n = GLYPH_H;
  const tw = measureText(label);
  const w = n + 2 + tw;
  const [c, x] = canvas(w, n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2);
      if (d <= 5.6) rect(x, i, j, 1, 1, EDGE);
      if (d <= 4.6) rect(x, i, j, 1, 1, LIP);
      if (d <= 2.6) rect(x, i, j, 1, 1, FACE);
      if (d <= 1.2) rect(x, i, j, 1, 1, FACE_HI);
    }
  drawText(x, label, n + 2, 2, { color: R.bone[5], shadow: true });
  return c;
}

/** start / view: pill with a symbol */
function pill(kind: 'start' | 'back'): HTMLCanvasElement {
  const w = 13;
  const [c, x] = canvas(w, GLYPH_H);
  rect(x, 2, 1, w - 4, GLYPH_H - 2, EDGE);
  rect(x, 1, 2, w - 2, GLYPH_H - 4, EDGE);
  rect(x, 0, 3, w, GLYPH_H - 6, EDGE);
  rect(x, 2, 2, w - 4, GLYPH_H - 4, FACE);
  rect(x, 1, 3, w - 2, GLYPH_H - 6, FACE);
  if (kind === 'start') { for (let k = 0; k < 3; k++) rect(x, 4, 3 + k * 2, 5, 1, LEGEND); }
  else { rect(x, 3, 3, 4, 3, LEGEND); rect(x, 6, 5, 4, 3, LEGEND); rect(x, 7, 6, 2, 1, FACE); }
  return c;
}

function dpad(dir: 'Up' | 'Down' | 'Left' | 'Right'): HTMLCanvasElement {
  const n = GLYPH_H;
  const [c, x] = canvas(n, n);
  rect(x, 3, 0, 5, n, EDGE);
  rect(x, 0, 3, n, 5, EDGE);
  rect(x, 4, 1, 3, n - 2, FACE);
  rect(x, 1, 4, n - 2, 3, FACE);
  rect(x, 5, 5, 1, 1, LIP);
  if (dir === 'Up') rect(x, 4, 1, 3, 3, ACCENT);
  if (dir === 'Down') rect(x, 4, 7, 3, 3, ACCENT);
  if (dir === 'Left') rect(x, 1, 4, 3, 3, ACCENT);
  if (dir === 'Right') rect(x, 7, 4, 3, 3, ACCENT);
  return c;
}

/** Glyph canvas for a binding string on a device. */
export function bindingGlyph(binding: string, device: Device): HTMLCanvasElement {
  const key = device + ':' + binding;
  let cv = cache.get(key);
  if (cv) return cv;
  if (device === 'pad') {
    if (['A', 'B', 'X', 'Y'].includes(binding)) cv = faceButton(binding);
    else if (binding === 'LB' || binding === 'RB') cv = bumper(binding);
    else if (binding === 'LT' || binding === 'RT') cv = trigger(binding);
    else if (binding === 'LS' || binding === 'RS') cv = stick(binding);
    else if (binding === 'Start') cv = pill('start');
    else if (binding === 'Back') cv = pill('back');
    else if (binding.startsWith('D')) cv = dpad(binding.slice(1) as 'Up');
    else cv = keycap(padLabel(binding));
  } else {
    if (binding === 'Mouse0' || binding === 'Mouse1' || binding === 'Mouse2') cv = mouse(binding);
    else cv = keycap(keyLabel(binding));
  }
  cache.set(key, cv);
  return cv;
}

/** Draw a binding glyph with top-left at x,y. Returns its width. */
export function drawBinding(ctx: Ctx2D, binding: string, x: number, y: number, device: Device): number {
  const cv = bindingGlyph(binding, device);
  ctx.drawImage(cv, Math.round(x), Math.round(y));
  return cv.width;
}

export function bindingWidth(binding: string, device: Device): number {
  if (typeof document === 'undefined') return 11;
  return bindingGlyph(binding, device).width;
}

/** Primary binding for an action on a device, from the live settings. */
export function bindingFor(action: BindAction, device: Device): string {
  const s = settings.get();
  const list = device === 'pad' ? s.padmap[action] : s.keymap[action];
  return list?.[0] ?? '?';
}

/** UI-fixed (non-rebindable) glyphs for menu hints. */
export const MENU_GLYPH: Record<'confirm' | 'back' | 'tabL' | 'tabR' | 'alt', Record<Device, string>> = {
  confirm: { kbm: 'Enter', pad: 'A' },
  back: { kbm: 'Escape', pad: 'B' },
  tabL: { kbm: 'KeyQ', pad: 'LB' },
  tabR: { kbm: 'KeyE', pad: 'RB' },
  alt: { kbm: 'KeyX', pad: 'X' },
};

/** Draw "[glyph] Label" and return total width. y = top of the 11 px glyph row. */
export function drawHint(ctx: Ctx2D, binding: string, label: string, x: number, y: number, device: Device, color: string = R.bone[5], align: 'left' | 'right' = 'left'): number {
  const gw = bindingWidth(binding, device);
  const tw = measureText(label);
  const w = gw + 3 + tw;
  const x0 = align === 'right' ? x - w : x;
  drawBinding(ctx, binding, x0, y, device);
  drawText(ctx, label, x0 + gw + 3, y + 2, { color, shadow: true });
  return w;
}

/** Draw a right-aligned row of menu hints (e.g. footer "[A] Select  [B] Back"). Returns left x. */
export function drawHintRow(ctx: Ctx2D, hints: Array<[string, string]>, right: number, y: number, device: Device, color?: string): number {
  let x = right;
  for (let i = hints.length - 1; i >= 0; i--) {
    const [b, l] = hints[i];
    const w = drawHint(ctx, b, l, x, y, device, color, 'right');
    x -= w + 10;
  }
  return x + 10;
}
