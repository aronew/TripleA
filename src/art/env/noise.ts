/** Deterministic noise helpers (hash-based; never Math.random). */
import { hash2 } from '@/art/core/pixel';
export { hash2 };

/** integer hash in [0, n) */
export function hi(x: number, y: number, seed: number, n: number): number { return Math.floor(hash2(x, y, seed) * n); }

function smooth(t: number) { return t * t * (3 - 2 * t); }

/** bilinear value noise in 0..1 with cell size `s` px */
export function vnoise(x: number, y: number, s: number, seed: number): number {
  const fx = x / s, fy = y / s;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = smooth(fx - ix), ty = smooth(fy - iy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/** 3-octave fbm 0..1 */
export function fbm(x: number, y: number, s: number, seed: number): number {
  return vnoise(x, y, s, seed) * 0.55 + vnoise(x, y, s / 2, seed + 17) * 0.3 + vnoise(x, y, s / 4, seed + 31) * 0.15;
}

/** jittered-grid voronoi: returns nearest-cell id hash, distance to nearest (d1) and second (d2) in px */
export function voronoi(x: number, y: number, s: number, seed: number): { id: number; d1: number; d2: number; cx: number; cy: number } {
  const gx = Math.floor(x / s), gy = Math.floor(y / s);
  let d1 = 1e9, d2 = 1e9, id = 0, bx = 0, by = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = gx + i, cy = gy + j;
    const px = (cx + 0.15 + hash2(cx, cy, seed) * 0.7) * s;
    const py = (cy + 0.15 + hash2(cx, cy, seed + 1) * 0.7) * s;
    const d = Math.hypot(x - px, y - py);
    if (d < d1) { d2 = d1; d1 = d; id = hash2(cx, cy, seed + 2); bx = px; by = py; }
    else if (d < d2) d2 = d;
  }
  return { id, d1, d2, cx: bx, cy: by };
}
