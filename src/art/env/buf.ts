/**
 * Buf — DOM-free packed raster (Uint32 ABGR). Conversion to canvas happens only in index.ts,
 * so the whole bake runs under node for tests.
 */
import type { Col } from './pal';
import { darken } from './pal';

export class Buf {
  readonly data: Uint32Array;
  constructor(readonly w: number, readonly h: number, data?: Uint32Array) {
    this.data = data ?? new Uint32Array(w * h);
  }
  inside(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  get(x: number, y: number): Col { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.data[y * this.w + x] : 0; }
  set(x: number, y: number, c: Col) {
    x |= 0; y |= 0;
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.data[y * this.w + x] = c;
  }
  /** set only where already opaque */
  over(x: number, y: number, c: Col) { if (this.get(x, y) !== 0) this.set(x, y, c); }
  rect(x: number, y: number, w: number, h: number, c: Col) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  hline(x0: number, x1: number, y: number, c: Col) { for (let x = x0; x <= x1; x++) this.set(x, y, c); }
  vline(x: number, y0: number, y1: number, c: Col) { for (let y = y0; y <= y1; y++) this.set(x, y, c); }
  line(x0: number, y0: number, x1: number, y1: number, c: Col) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Col | ((x: number, y: number, nx: number, ny: number) => Col)) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
        if (nx * nx + ny * ny <= 1) this.set(x, y, typeof c === 'number' ? c : c(x, y, nx, ny));
      }
  }
  poly(pts: Array<[number, number]>, c: Col) {
    let minY = Infinity, maxY = -Infinity;
    for (const [, y] of pts) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const xs: number[] = [];
      const sy = y + 0.5;
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
        if ((y0 <= sy && y1 > sy) || (y1 <= sy && y0 > sy)) xs.push(x0 + ((sy - y0) / (y1 - y0)) * (x1 - x0));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this.set(x, y, c);
    }
  }
  /** 1px outline around opaque pixels, written only into transparent pixels */
  outline(c: Col, diagonals = false) {
    const src = this.data.slice();
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < this.w && y < this.h && src[y * this.w + x] !== 0;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (on(x, y)) continue;
        let n = on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1);
        if (!n && diagonals) n = on(x - 1, y - 1) || on(x + 1, y - 1) || on(x - 1, y + 1) || on(x + 1, y + 1);
        if (n) this.data[y * this.w + x] = c;
      }
  }
  /** blit opaque pixels of src */
  blit(src: Buf, dx: number, dy: number, flipX = false) {
    for (let y = 0; y < src.h; y++) {
      const ty = dy + y;
      if (ty < 0 || ty >= this.h) continue;
      for (let x = 0; x < src.w; x++) {
        const v = src.data[y * src.w + (flipX ? src.w - 1 - x : x)];
        if (v === 0) continue;
        const tx = dx + x;
        if (tx >= 0 && tx < this.w) this.data[ty * this.w + tx] = v;
      }
    }
  }
  /** darken pixels (palette-safe) where mask fn returns steps > 0 */
  darkenAt(x: number, y: number, steps: number) {
    if (steps <= 0 || !this.inside(x, y)) return;
    const i = y * this.w + x;
    if (this.data[i] !== 0) this.data[i] = darken(this.data[i], steps);
  }
  crop(x: number, y: number, w: number, h: number): Buf {
    const b = new Buf(w, h);
    for (let j = 0; j < h; j++) {
      const sy = y + j;
      if (sy < 0 || sy >= this.h) continue;
      for (let i = 0; i < w; i++) {
        const sx = x + i;
        if (sx >= 0 && sx < this.w) b.data[j * w + i] = this.data[sy * this.w + sx];
      }
    }
    return b;
  }
  isEmpty(): boolean { for (let i = 0; i < this.data.length; i++) if (this.data[i] !== 0) return false; return true; }
  /** tight bounds of opaque pixels or null */
  bounds(): { x: number; y: number; w: number; h: number } | null {
    let x0 = this.w, y0 = this.h, x1 = -1, y1 = -1;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.data[y * this.w + x] !== 0) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
}

/** FNV-1a over the pixels (determinism tests) */
export function hashBuf(b: Buf, h = 2166136261): number {
  const d = b.data;
  h = Math.imul(h ^ b.w, 16777619); h = Math.imul(h ^ b.h, 16777619);
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
  return h >>> 0;
}
