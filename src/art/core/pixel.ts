/**
 * PixelCanvas — tiny CPU raster for authoring pixel art in code at native resolution.
 * Everything is drawn 1:1 in logical pixels, then exported to a canvas for the renderer.
 * Shared by character, VFX, environment and UI art. Owned by the lead; agents may add
 * helpers in their own folders (src/art/characters/..., src/art/env/...).
 */
import { hexToRgba } from './palette';

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return cv;
}

export class PixelCanvas {
  readonly data: Uint32Array;
  private cache = new Map<string, number>();
  constructor(readonly w: number, readonly h: number) {
    this.data = new Uint32Array(w * h);
  }

  private col(hex: string, a = 255): number {
    const k = hex + a;
    let v = this.cache.get(k);
    if (v === undefined) { v = hexToRgba(hex, a); this.cache.set(k, v); }
    return v;
  }

  inside(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  get(x: number, y: number): number { return this.inside(x, y) ? this.data[y * this.w + x] : 0; }
  isSet(x: number, y: number) { return (this.get(x, y) >>> 24) !== 0; }

  px(x: number, y: number, hex: string, a = 255) {
    x |= 0; y |= 0;
    if (!this.inside(x, y)) return;
    this.data[y * this.w + x] = this.col(hex, a);
  }

  /** Ordered-dither between two colours. t in 0..1 = fraction of colour b. */
  dpx(x: number, y: number, a: string, b: string, t: number) {
    const th = (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
    this.px(x, y, t > th ? b : a);
  }

  clear(x: number, y: number) { if (this.inside(x, y)) this.data[(y | 0) * this.w + (x | 0)] = 0; }

  rect(x: number, y: number, w: number, h: number, hex: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, hex);
  }

  strokeRect(x: number, y: number, w: number, h: number, hex: string) {
    for (let i = 0; i < w; i++) { this.px(x + i, y, hex); this.px(x + i, y + h - 1, hex); }
    for (let j = 0; j < h; j++) { this.px(x, y + j, hex); this.px(x + w - 1, y + j, hex); }
  }

  line(x0: number, y0: number, x1: number, y1: number, hex: string) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.px(x0, y0, hex);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, hex: string) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
        if (nx * nx + ny * ny <= 1) this.px(x, y, hex);
      }
  }

  disc(cx: number, cy: number, r: number, hex: string) { this.ellipse(cx, cy, r, r, hex); }

  /** Scanline polygon fill, points in pixel space. */
  poly(pts: Array<[number, number]>, hex: string) {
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
        for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this.px(x, y, hex);
    }
  }

  /** Adds a 1px outline around all opaque pixels (4-neighbour by default). */
  outline(hex: string, diagonals = false) {
    const src = this.data.slice();
    const on = (x: number, y: number) => this.inside(x, y) && (src[y * this.w + x] >>> 24) !== 0;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (on(x, y)) continue;
        let n = on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1);
        if (!n && diagonals) n = on(x - 1, y - 1) || on(x + 1, y - 1) || on(x - 1, y + 1) || on(x + 1, y + 1);
        if (n) this.px(x, y, hex);
      }
  }

  /** Replace every opaque pixel's colour (used for hit-flash / silhouette frames). */
  tint(hex: string) {
    const v = this.col(hex);
    for (let i = 0; i < this.data.length; i++) if ((this.data[i] >>> 24) !== 0) this.data[i] = v;
  }

  /** Blit another PixelCanvas (opaque pixels only). */
  blit(src: PixelCanvas, dx: number, dy: number, flipX = false) {
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const v = src.data[y * src.w + (flipX ? src.w - 1 - x : x)];
        if ((v >>> 24) === 0) continue;
        const tx = dx + x, ty = dy + y;
        if (this.inside(tx, ty)) this.data[ty * this.w + tx] = v;
      }
  }

  clone(): PixelCanvas {
    const p = new PixelCanvas(this.w, this.h);
    p.data.set(this.data);
    return p;
  }

  toCanvas(): HTMLCanvasElement {
    const cv = makeCanvas(this.w, this.h);
    const ctx = cv.getContext('2d')!;
    const img = ctx.createImageData(this.w, this.h);
    new Uint32Array(img.data.buffer).set(this.data);
    ctx.putImageData(img, 0, 0);
    return cv;
  }
}

/** Deterministic hash noise for texture variation (no Math.random in art code). */
export function hash2(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
