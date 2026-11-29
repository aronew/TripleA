/**
 * Engine-side procedural VFX bakes (native pixel raster, cached). Used when the VFX art sheet does not
 * provide an equivalent (see assets.ts for the lookup order). All colours from the master palette.
 *  - arc / thrust / ring smears pre-baked at 16 aim angles × 3 frames (no runtime rotation of large sprites)
 *  - projectile sprites (enemy glob with crimson/orange core + ink outline, ember wave, coil bolt, glaive, mine)
 *  - impact spark star
 */
import { PixelCanvas } from '../art/core/pixel';
import { c } from '../art/core/palette';
import { TAU, wrapAngle } from '../engine/math';

const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x: number, y: number) => (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

export interface SmearPal { core: string; mid: string; dim: string; edge: string }
export const SMEAR_PAL: Record<string, SmearPal> = {
  blade: { core: c('ember', 7), mid: c('ember', 5), dim: c('ember', 3), edge: c('ember', 6) },
  glaive: { core: c('cyan', 5), mid: c('cyan', 3), dim: c('teal', 4), edge: c('cyan', 4) },
  maul: { core: c('ember', 6), mid: c('bone', 4), dim: c('bone', 2), edge: c('bone', 5) },
  coil: { core: c('cyan', 5), mid: c('cyan', 3), dim: c('cyan', 1), edge: c('cyan', 4) },
  fangs: { core: c('bone', 5), mid: c('steel', 3), dim: c('steel', 1), edge: c('cyan', 4) },
  enemy: { core: c('ember', 6), mid: c('crimson', 4), dim: c('crimson', 2), edge: c('crimson', 5) },
};

export const ANGLES = 16;
export const angIndex = (a: number) => ((Math.round(a / (TAU / ANGLES)) % ANGLES) + ANGLES) % ANGLES;
const cache = new Map<string, { canvas: HTMLCanvasElement; ox: number; oy: number }>();

export interface Baked { canvas: HTMLCanvasElement; ox: number; oy: number }

/** Crescent arc smear. dir = +1 sweeps clockwise (increasing angle), -1 counter-clockwise. frame 0..2. */
export function arcSmear(r: number, r0: number, arcDeg: number, dir: number, ai: number, frame: number, pal: string): Baked {
  const key = `arc:${r}:${r0}:${arcDeg}:${dir}:${ai}:${frame}:${pal}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const P = SMEAR_PAL[pal] ?? SMEAR_PAL.blade;
  const S = Math.ceil(r) * 2 + 4, o = S / 2;
  const p = new PixelCanvas(S, S);
  const aim = (ai * TAU) / ANGLES;
  const full = arcDeg >= 359;
  const half = ((full ? 360 : arcDeg) * Math.PI) / 360;
  const win = [[0, 0.62], [0.18, 1], [0.62, 1]][frame];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - o, dy = y + 0.5 - o;
      const d = Math.hypot(dx, dy);
      if (d > r || d < r0 * 0.8) continue;
      const rel = wrapAngle(Math.atan2(dy, dx) - aim);
      let t: number;
      if (full) t = ((((dir > 0 ? rel : -rel) + TAU) % TAU) / TAU);
      else {
        if (Math.abs(rel) > half) continue;
        t = dir > 0 ? (rel + half) / (2 * half) : (half - rel) / (2 * half);
      }
      if (t < win[0] || t > win[1]) continue;
      const s = (t - win[0]) / Math.max(0.01, win[1] - win[0]); // 0 tail .. 1 head
      const thick = (r - r0) * (0.22 + 0.78 * s) * (frame === 2 ? 0.45 : 1);
      if (d < r - thick) continue;
      if (s < 0.22 && s / 0.22 < bayer(x, y)) continue; // dithered tail
      const outer = r - d;
      let col: string;
      if (frame === 2) col = outer < 1.5 ? P.mid : P.dim;
      else if (outer < 1.6 && s > 0.45) col = P.core;
      else if (outer < thick * 0.55 && s > 0.3) col = P.mid;
      else col = P.dim;
      if (frame === 1 && s > 0.9 && outer < 3) col = P.core;
      p.px(x, y, col);
    }
  const b = { canvas: p.toCanvas(), ox: o, oy: o };
  cache.set(key, b);
  return b;
}

/** Thrust streak from fwd0 to fwd1 along the aim. */
export function thrustSmear(fwd0: number, fwd1: number, w: number, ai: number, frame: number, pal: string): Baked {
  const key = `thr:${fwd0}:${fwd1}:${w}:${ai}:${frame}:${pal}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const P = SMEAR_PAL[pal] ?? SMEAR_PAL.blade;
  const R = Math.ceil(fwd1) + 3, S = R * 2, o = R;
  const p = new PixelCanvas(S, S);
  const aim = (ai * TAU) / ANGLES, ca = Math.cos(aim), sa = Math.sin(aim);
  const L = fwd1 - fwd0;
  const reach = [0.6, 1, 1][frame];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - o, dy = y + 0.5 - o;
      const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      const s = (u - fwd0) / L;
      if (s < 0 || s > reach) continue;
      const taper = frame === 2 ? 0.35 : s < 0.85 ? 0.35 + 0.65 * (s / 0.85) : 1 - (s - 0.85) / 0.15 * 0.7;
      const hw = w * taper;
      if (Math.abs(v) > hw) continue;
      if (s < 0.25 && s / 0.25 < bayer(x, y)) continue;
      let col = Math.abs(v) < hw * 0.4 ? P.core : Math.abs(v) < hw * 0.75 ? P.mid : P.dim;
      if (frame === 2) col = Math.abs(v) < hw * 0.5 ? P.mid : P.dim;
      p.px(x, y, col);
    }
  const b = { canvas: p.toCanvas(), ox: o, oy: o };
  cache.set(key, b);
  return b;
}

/** Projectile sprites. Enemy ones: crimson/orange core + dark outline. Player ones: cyan/ember, no crimson. */
export function projSprite(kind: string, ai = 0, frame = 0): Baked {
  const key = `proj:${kind}:${ai}:${frame}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let p: PixelCanvas;
  let o: number;
  const aim = (ai * TAU) / ANGLES, ca = Math.cos(aim), sa = Math.sin(aim);
  switch (kind) {
    case 'enemy_glob': {
      p = new PixelCanvas(12, 12); o = 6;
      p.disc(6, 6, 4.2, c('crimson', 3));
      p.disc(6, 6, 3, c('ember', 4));
      p.disc(5.5, 5.5, 1.8, c('ember', 6));
      p.px(5, 4, c('ember', 7));
      p.outline(c('ink', 0));
      break;
    }
    case 'enemy_bolt': {
      p = new PixelCanvas(14, 14); o = 7;
      for (let i = -4; i <= 3; i++) {
        const x = 7 + ca * i, y = 7 + sa * i;
        p.disc(x, y, i > 1 ? 2.2 : 1.4, i > 1 ? c('ember', 5) : c('crimson', 4));
      }
      p.disc(7 + ca * 3, 7 + sa * 3, 1.2, c('ember', 7));
      p.outline(c('ink', 0));
      break;
    }
    case 'ember_wave': {
      // crescent, convex toward travel direction
      p = new PixelCanvas(30, 30); o = 15;
      for (let y = 0; y < 30; y++)
        for (let x = 0; x < 30; x++) {
          const dx = x + 0.5 - 15, dy = y + 0.5 - 15;
          const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
          const r = Math.hypot(u + 8, v);
          if (r > 15 || r < 10 || u < -2) continue;
          const edge = 15 - r;
          const vv = Math.abs(v) / 13;
          if (vv > 1) continue;
          if (vv > 0.75 && (vv - 0.75) / 0.25 > bayer(x, y)) continue;
          p.px(x, y, edge < 1.5 ? c('ember', 7) : edge < 3 ? c('ember', 5) : c('ember', 3));
        }
      break;
    }
    case 'coil_bolt': {
      p = new PixelCanvas(12, 12); o = 6;
      for (let i = -4; i <= 3; i++) p.px(6 + ca * i, 6 + sa * i, i >= 1 ? c('cyan', 5) : i >= -2 ? c('cyan', 3) : c('cyan', 1));
      p.px(6 + ca * 3 - sa, 6 + sa * 3 + ca, c('cyan', 3));
      break;
    }
    case 'glaive': {
      p = new PixelCanvas(20, 20); o = 10;
      const rot = (frame * Math.PI) / 4;
      for (let k = 0; k < 2; k++) {
        const a = rot + k * Math.PI;
        for (let i = 2; i <= 8; i++) {
          const bx = 10 + Math.cos(a) * i, by = 10 + Math.sin(a) * i;
          p.px(bx, by, i > 6 ? c('cyan', 5) : c('steel', 3));
          p.px(bx + Math.cos(a + 1.6) * (i > 5 ? 1.5 : 0.8), by + Math.sin(a + 1.6) * (i > 5 ? 1.5 : 0.8), c('cyan', 3));
        }
      }
      p.disc(10, 10, 1.8, c('steel', 2));
      p.outline(c('ink', 0));
      break;
    }
    case 'mine': {
      p = new PixelCanvas(10, 10); o = 5;
      p.poly([[5, 1], [9, 5], [5, 9], [1, 5]], c('steel', 1));
      p.disc(5, 5, 1.6, frame ? c('cyan', 5) : c('cyan', 2));
      p.outline(c('ink', 0));
      break;
    }
    case 'spark': {
      p = new PixelCanvas(15, 15); o = 7;
      const r = [6, 5, 3][frame] ?? 3;
      for (let i = -r; i <= r; i++) { p.px(7 + i, 7, c('bone', 5)); p.px(7, 7 + i, c('bone', 5)); }
      const d = Math.floor(r * 0.6);
      for (let i = -d; i <= d; i++) { p.px(7 + i, 7 + i, c('ember', 6)); p.px(7 + i, 7 - i, c('ember', 6)); }
      p.px(7, 7, c('ember', 7));
      break;
    }
    case 'pip': { p = new PixelCanvas(3, 3); o = 1; p.rect(0, 0, 3, 3, c('ember', 5)); p.px(1, 0, c('ember', 7)); break; }
    default: { p = new PixelCanvas(6, 6); o = 3; p.disc(3, 3, 2.5, c('ember', 5)); }
  }
  const b = { canvas: p.toCanvas(), ox: o, oy: o };
  cache.set(key, b);
  return b;
}

export function vfxCacheSize() { return cache.size; }

/**
 * TEMP procedural gun sprites (until hunter-vfx ships `getGunSprite`): pre-baked at 16 angles, pivot = grip.
 * Returns albedo + emissive (core glow) canvases. Shapes differ per archetype so silhouettes read at 1x.
 */
const GUN_SHAPE: Record<string, { len: number; w: number; stock: number; core: number; coreCol: string; extra?: 'tube' | 'coil' | 'pump' }> = {
  carbine: { len: 15, w: 2, stock: 4, core: 7, coreCol: c('cyan', 4) },
  scatter: { len: 13, w: 3, stock: 4, core: 5, coreCol: c('ember', 5), extra: 'pump' },
  rail: { len: 19, w: 2, stock: 3, core: 12, coreCol: c('cyan', 5) },
  launcher: { len: 13, w: 4, stock: 3, core: 6, coreCol: c('ember', 5), extra: 'tube' },
  arc: { len: 12, w: 3, stock: 3, core: 9, coreCol: c('cyan', 4), extra: 'coil' },
};
export function gunSprite(id: string, ai: number): { canvas: HTMLCanvasElement; emissive: HTMLCanvasElement; ox: number; oy: number } {
  const key = `gun:${id}:${ai}`;
  const hit = cache.get(key) as any;
  if (hit) return hit;
  const g = GUN_SHAPE[id] ?? GUN_SHAPE.carbine;
  const S = 48, o = 24;
  const p = new PixelCanvas(S, S), e = new PixelCanvas(S, S);
  const a = (ai * TAU) / ANGLES, ca = Math.cos(a), sa = Math.sin(a);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - o, dy = y + 0.5 - o;
      const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      if (u < -g.stock || u > g.len) continue;
      let hw = g.w / 2;
      if (u < 0) hw = 1; // stock
      if (g.extra === 'tube' && u > 3) hw = 2.2;
      if (g.extra === 'pump' && u > 4 && u < 8) hw = 2;
      if (Math.abs(v) > hw) continue;
      const top = v < -hw + 1; // upper-left light
      let col = top ? c('steel', 2) : c('ink', 4);
      if (u > g.len - 2) col = c('steel', 1);
      if (g.extra === 'coil' && u > 3 && Math.floor(u) % 2 === 0) col = c('steel', 3);
      p.px(x, y, col);
      if (Math.abs(u - g.core) < 1.2 && Math.abs(v) < 1) { p.px(x, y, g.coreCol); e.px(x, y, g.coreCol); }
    }
  p.outline(c('ink', 0));
  const b = { canvas: p.toCanvas(), emissive: e.toCanvas(), ox: o, oy: o };
  cache.set(key, b as any);
  return b;
}
