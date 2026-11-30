/**
 * Enemy & boss art toolkit (owner: enemy/boss art).
 *
 * Every enemy is authored as a pose-driven draw function that paints into a {@link Frame}
 * (albedo PixelCanvas + emissive PixelCanvas of the same size). Parts are drawn back-to-front
 * into their own layers and composited with a 1px "separation" line on the part behind, then the
 * whole silhouette gets the ink[0] outline required by ART_SPEC and a dithered ground shadow.
 *
 * Shading: light from the upper-left. `sEllipse`/`sPoly`/`sCapsule` quantise a pseudo-normal
 * against LIGHT into a short ramp (3–5 steps), giving flat pixel-art bands (no noise shading).
 *
 * Emissive convention: glowing pixels are written to BOTH layers — the albedo gets a darker
 * ramp step (so the sprite still reads if the emissive layer is ignored) and the emissive layer
 * gets the full-bright colour (composite = albedo*light + emissive).
 *
 * Deterministic: no Math.random; all variation comes from hash2.
 */
import { PixelCanvas, hash2 } from '@/art/core/pixel';
import { RAMPS, hexToRgba, type RampName } from '@/art/core/palette';
import type { BakedAnim, BakedSheet, Facing } from '@/shared/types';

export type Ramp = readonly string[];

/** Build a ramp from [ramp, index] pairs, e.g. R(['ink',2],['steel',0],['steel',1]). */
export function R(...specs: Array<[RampName, number]>): string[] {
  return specs.map(([n, i]) => (RAMPS[n] as readonly string[])[Math.max(0, Math.min(RAMPS[n].length - 1, i))]);
}
/** Slice of a single ramp, inclusive. */
export function rs(n: RampName, from: number, to: number): string[] {
  const out: string[] = [];
  for (let i = from; i <= to; i++) out.push((RAMPS[n] as readonly string[])[i]);
  return out;
}
export const K = (n: RampName, i: number): string => (RAMPS[n] as readonly string[])[Math.max(0, Math.min(RAMPS[n].length - 1, i))];

export const OUTLINE = RAMPS.ink[0];
export const SEP = RAMPS.ink[1];

// Light direction (upper-left, toward camera).
const LX0 = -0.55, LY0 = -0.68, LZ0 = 0.5;
const LN = Math.hypot(LX0, LY0, LZ0);
export const LX = LX0 / LN, LY = LY0 / LN, LZ = LZ0 / LN;

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x: number, y: number) => (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t * t * (3 - 2 * t);
export const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
export const easeIn = (t: number) => t * t;

// ------------------------------------------------------------------ frame

export class Frame {
  readonly a: PixelCanvas;
  readonly e: PixelCanvas;
  /** per-pixel darkest tone of the material that painted it (inner contour colour) */
  readonly dark: Uint32Array;
  constructor(readonly w: number, readonly h: number) {
    this.a = new PixelCanvas(w, h);
    this.e = new PixelCanvas(w, h);
    this.dark = new Uint32Array(w * h);
  }
  clone(): Frame {
    const f = new Frame(this.w, this.h);
    f.a.data.set(this.a.data);
    f.e.data.set(this.e.data);
    f.dark.set(this.dark);
    return f;
  }
  /** New empty layer sized like this frame. */
  layer(): PixelCanvas { return new PixelCanvas(this.w, this.h); }
  /**
   * Draw a part into its own layer and composite it. Where it overlaps an earlier (farther) part,
   * that part's edge pixel drops to its own material's darkest tone (hunter style recipe).
   * Pass sep = null to skip the inner contour, or a hex to force one.
   */
  part(draw: (p: PixelCanvas) => void, sep: string | null | undefined = undefined): PixelCanvas {
    const L = this.layer();
    draw(L);
    putPart(this, L, sep);
    return L;
  }
  /** Glowing pixel: same colour in albedo and emissive (hunter recipe). `base` kept for API compat. */
  glow(x: number, y: number, bright: string, _base?: string) {
    this.e.px(x, y, bright);
    this.a.px(x, y, bright);
  }
  hasEmissive(): boolean {
    const d = this.e.data;
    for (let i = 0; i < d.length; i++) if (d[i] >>> 24) return true;
    return false;
  }
}

const lum = (v: number) => (v & 255) * 0.3 + ((v >>> 8) & 255) * 0.59 + ((v >>> 16) & 255) * 0.11;

function putPart(f: Frame, L: PixelCanvas, sep: string | null | undefined) {
  const w = f.w, h = f.h, S = L.data, D = f.a.data;
  // darkest tone in this layer = its material's shadow tone
  let dk = 0, dl = 1e9;
  for (let i = 0; i < S.length; i++) if (S[i] >>> 24) { const l = lum(S[i]); if (l < dl) { dl = l; dk = S[i]; } }
  if (sep !== null) {
    const forced = sep ? hexToRgba(sep) : 0;
    const marks: number[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (S[i] >>> 24 || !(D[i] >>> 24)) continue;
        if ((x > 0 && S[i - 1] >>> 24) || (x < w - 1 && S[i + 1] >>> 24) || (y > 0 && S[i - w] >>> 24) || (y < h - 1 && S[i + w] >>> 24)) marks.push(i);
      }
    for (const i of marks) D[i] = forced || f.dark[i] || hexToRgba(SEP);
  }
  for (let i = 0; i < S.length; i++) if (S[i] >>> 24) { D[i] = S[i]; f.dark[i] = dk; }
}

/** Composite src over dst. If sep is given, opaque dst pixels 4-adjacent to src get the sep colour. */
export function put(dst: PixelCanvas, src: PixelCanvas, sep: string | null = SEP) {
  const w = dst.w, h = dst.h, S = src.data, D = dst.data;
  if (sep) {
    const marks: number[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (S[i] >>> 24 || !(D[i] >>> 24)) continue;
        if ((x > 0 && S[i - 1] >>> 24) || (x < w - 1 && S[i + 1] >>> 24) || (y > 0 && S[i - w] >>> 24) || (y < h - 1 && S[i + w] >>> 24)) marks.push(i);
      }
    for (const i of marks) dst.px(i % w, (i / w) | 0, sep);
  }
  for (let i = 0; i < S.length; i++) if (S[i] >>> 24) D[i] = S[i];
}

/**
 * Orphan cleanup (hunter recipe: tone clusters >= 2 px). A fully-surrounded opaque pixel whose
 * colour matches none of its 4 neighbours takes the most common neighbour colour. Emissive pixels
 * (intentional glints) are kept.
 */
export function cleanup(f: Frame) {
  const w = f.w, h = f.h, D = f.a.data, E = f.e.data;
  const src = D.slice();
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = src[i];
      if (!(v >>> 24) || E[i] >>> 24) continue;
      const n = [src[i - 1], src[i + 1], src[i - w], src[i + w]];
      if (n.some((q) => !(q >>> 24))) continue;
      if (n.includes(v)) continue;
      // most common neighbour (ignore emissive neighbours)
      let best = n[0], bc = 0;
      for (const a of n) { let c = 0; for (const b of n) if (a === b) c++; if (c > bc) { bc = c; best = a; } }
      D[i] = best;
    }
}

// ------------------------------------------------------------------ shading primitives

export interface ShadeOpts {
  /** shifts the band selection (+ = lighter) */
  bias?: number;
  /** contrast multiplier on the light term */
  k?: number;
  /** ordered-dither the band edges (use sparingly) */
  dither?: number;
  /** optional facet normal blended in (0..1 weight in .w) */
  facet?: { x: number; y: number; z: number; w: number };
  /** only paint where this predicate is true */
  mask?: (x: number, y: number) => boolean;
}

/** Light value -> ramp colour. v is N·L (-1..1). */
export function bandOf(ramp: Ramp, v: number, x: number, y: number, o?: ShadeOpts): string {
  const k = o?.k ?? 1;
  let t = (v * k + 0.3) / 1.3 + (o?.bias ?? 0);
  if (o?.dither) t += (bayer(x, y) - 0.5) * o.dither;
  const i = clamp(Math.floor(t * ramp.length), 0, ramp.length - 1);
  return ramp[i];
}

function nl(nx: number, ny: number, nz: number, o?: ShadeOpts): number {
  if (o?.facet) {
    const w = o.facet.w;
    nx = lerp(nx, o.facet.x, w); ny = lerp(ny, o.facet.y, w); nz = lerp(nz, o.facet.z, w);
    const n = Math.hypot(nx, ny, nz) || 1;
    nx /= n; ny /= n; nz /= n;
  }
  return nx * LX + ny * LY + nz * LZ;
}

/** Ellipsoid-shaded ellipse. */
export function sEllipse(p: PixelCanvas, cx: number, cy: number, rx: number, ry: number, ramp: Ramp, o?: ShadeOpts) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
      const d = nx * nx + ny * ny;
      if (d > 1) continue;
      if (o?.mask && !o.mask(x, y)) continue;
      const nz = Math.sqrt(1 - d);
      p.px(x, y, bandOf(ramp, nl(nx, ny, nz, o), x, y, o));
    }
}

function polyBounds(pts: Array<[number, number]>) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
}

/** Polygon scanline coverage test (same rule as PixelCanvas.poly). */
export function polyMask(pts: Array<[number, number]>): (x: number, y: number) => boolean {
  const rows = new Map<number, Array<[number, number]>>();
  const b = polyBounds(pts);
  for (let y = Math.floor(b.y0); y <= Math.ceil(b.y1); y++) {
    const xs: number[] = [];
    const sy = y + 0.5;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, c) => a - c);
    const spans: Array<[number, number]> = [];
    for (let k = 0; k + 1 < xs.length; k += 2) spans.push([Math.round(xs[k]), Math.round(xs[k + 1])]);
    rows.set(y, spans);
  }
  return (x, y) => {
    const s = rows.get(y);
    if (!s) return false;
    for (const [a, c] of s) if (x >= a && x < c) return true;
    return false;
  };
}

/** Pillow-shaded polygon: normals from the bbox ellipsoid, optionally blended with a facet normal. */
export function sPoly(p: PixelCanvas, pts: Array<[number, number]>, ramp: Ramp, o?: ShadeOpts & { round?: number }) {
  const b = polyBounds(pts);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const rx = Math.max(1, (b.x1 - b.x0) / 2), ry = Math.max(1, (b.y1 - b.y0) / 2);
  const m = polyMask(pts);
  const round = o?.round ?? 1;
  for (let y = Math.floor(b.y0); y <= Math.ceil(b.y1); y++)
    for (let x = Math.floor(b.x0); x <= Math.ceil(b.x1); x++) {
      if (!m(x, y)) continue;
      if (o?.mask && !o.mask(x, y)) continue;
      let nx = ((x + 0.5 - cx) / rx) * 0.85 * round, ny = ((y + 0.5 - cy) / ry) * 0.85 * round;
      const d = Math.min(0.98, nx * nx + ny * ny);
      const sc = d > 0.98 ? Math.sqrt(0.98 / (nx * nx + ny * ny)) : 1;
      nx *= sc; ny *= sc;
      const nz = Math.sqrt(1 - Math.min(0.98, nx * nx + ny * ny));
      p.px(x, y, bandOf(ramp, nl(nx, ny, nz, o), x, y, o));
    }
}

/** Flat polygon fill. */
export function fPoly(p: PixelCanvas, pts: Array<[number, number]>, hex: string) { p.poly(pts, hex); }

/** Tapered capsule from (x0,y0,r0) to (x1,y1,r1), shaded as a cylinder. */
export function sCapsule(p: PixelCanvas, x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, ramp: Ramp, o?: ShadeOpts) {
  const minX = Math.floor(Math.min(x0 - r0, x1 - r1)), maxX = Math.ceil(Math.max(x0 + r0, x1 + r1));
  const minY = Math.floor(Math.min(y0 - r0, y1 - r1)), maxY = Math.ceil(Math.max(y0 + r0, y1 + r1));
  const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-6;
  const L = Math.sqrt(L2);
  const px_ = -dy / L, py_ = dx / L; // perpendicular
  for (let y = minY; y <= maxY; y++)
    for (let x = minX; x <= maxX; x++) {
      const qx = x + 0.5 - x0, qy = y + 0.5 - y0;
      const t = clamp((qx * dx + qy * dy) / L2, 0, 1);
      const r = lerp(r0, r1, t);
      const ex = qx - dx * t, ey = qy - dy * t;
      const dist = Math.hypot(ex, ey);
      if (dist > r) continue;
      if (o?.mask && !o.mask(x, y)) continue;
      // cylinder normal: across the axis; end caps round
      let nx: number, ny: number;
      const s = (ex * px_ + ey * py_) / Math.max(0.5, r);
      nx = px_ * s; ny = py_ * s;
      if (t <= 0 || t >= 1) { nx = ex / Math.max(0.5, r); ny = ey / Math.max(0.5, r); }
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      p.px(x, y, bandOf(ramp, nl(nx, ny, nz, o), x, y, o));
    }
}

/** Plain 1px line helper that accepts floats. */
export function ln(p: PixelCanvas, x0: number, y0: number, x1: number, y1: number, hex: string) {
  p.line(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1), hex);
}

/** Pixel only where something opaque already is (for surface details). */
export function onPx(p: PixelCanvas, x: number, y: number, hex: string) { if (p.isSet(x, y)) p.px(x, y, hex); }
/** Pixel only where empty (for drawing behind / shadows). */
export function underPx(p: PixelCanvas, x: number, y: number, hex: string, a = 255) { if (!p.isSet(x, y)) p.px(x, y, hex, a); }

/** Filled annulus sector (smears, shockwaves). Angles in radians, 0 = +x, PI/2 = down. */
export function arcBand(p: PixelCanvas, cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, hex: string, yScale = 1, taper = false) {
  const R1 = r1 + 1;
  for (let y = Math.floor(cy - R1 * yScale); y <= Math.ceil(cy + R1 * yScale); y++)
    for (let x = Math.floor(cx - R1); x <= Math.ceil(cx + R1); x++) {
      const dx = x + 0.5 - cx, dy = (y + 0.5 - cy) / yScale;
      const d = Math.hypot(dx, dy);
      let a = Math.atan2(dy, dx);
      let lo = a0, hi = a1;
      if (hi < lo) [lo, hi] = [hi, lo];
      while (a < lo) a += Math.PI * 2;
      while (a > lo + Math.PI * 2) a -= Math.PI * 2;
      if (a > hi) continue;
      let inner = r0;
      if (taper) {
        const u = (a - lo) / (hi - lo || 1); // thin at the trailing end
        inner = lerp(r1 - 0.6, r0, Math.min(1, u * 1.6));
      }
      if (d >= inner && d <= r1) p.px(x, y, hex);
    }
}

// ------------------------------------------------------------------ intent glow

/** Crimson intent colour for a 0..1 charge level: [albedo base, emissive]. */
export function intent(level: number): [string, string] {
  const l = clamp(level, 0, 1);
  if (l < 0.2) return [K('crimson', 1), K('crimson', 2)];
  if (l < 0.45) return [K('crimson', 2), K('crimson', 3)];
  if (l < 0.75) return [K('crimson', 3), K('crimson', 4)];
  if (l < 0.95) return [K('crimson', 3), K('crimson', 5)];
  return [K('crimson', 4), K('ember', 7)];
}
/** Molten heat colour for 0..1: [albedo base, emissive]. */
export function heat(level: number): [string, string] {
  const l = clamp(level, 0, 1);
  const i = Math.round(lerp(2, 7, l));
  return [K('ember', Math.max(1, i - 2)), K('ember', i)];
}

/** Glowing disc on both layers (core/eye). */
export function glowDisc(f: Frame, cx: number, cy: number, r: number, col: [string, string]) {
  f.e.disc(cx, cy, r, col[1]);
  f.a.disc(cx, cy, r, col[1]);
}

// ------------------------------------------------------------------ finishing

export interface FinishOpts {
  outline?: string | null;
  /** ground shadow ellipse at the feet */
  shadow?: { cx: number; cy: number; rx: number; ry: number } | null;
}

/** Ground shadow: ink[0] ~45% with a dithered soft edge, drawn only under empty pixels. */
export function groundShadow(p: PixelCanvas, cx: number, cy: number, rx: number, ry: number) {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++)
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
      const d = Math.sqrt(nx * nx + ny * ny);
      if (d > 1.12) continue;
      if (d > 0.82 && bayer(x, y) < (d - 0.82) / 0.3) continue;
      underPx(p, x, y, OUTLINE, 115);
    }
}

/** Top-plane rim: opaque pixels with empty space above get a light tone, so stacked sprites keep a readable edge. */
export function topRim(f: Frame, hex: string, minY = 0, glow = false) {
  const D = f.a.data, w = f.w, src = D.slice();
  for (let y = Math.max(1, minY); y < f.h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if ((src[i] >>> 24) === 255 && !(src[i - w] >>> 24) && !(f.e.data[i] >>> 24)) { f.a.px(x, y, hex); if (glow) f.e.px(x, y, hex); }
  }
}

const LIGHTER = new Map<number, string>();
for (const ramp of Object.values(RAMPS) as ReadonlyArray<readonly string[]>) ramp.forEach((h, i) => { if (i + 1 < ramp.length) LIGHTER.set(hexToRgba(h), ramp[i + 1]); });
/** Second highlight tone: pixels on the upper-left silhouette edge step one ramp tone lighter. */
export function edgeLight(f: Frame) {
  const D = f.a.data, w = f.w, src = D.slice();
  const empty = (i: number) => !(src[i] >>> 24) || (src[i] >>> 24) < 255;
  for (let y = 1; y < f.h; y++) for (let x = 1; x < w; x++) {
    const i = y * w + x;
    if ((src[i] >>> 24) !== 255 || f.e.data[i] >>> 24) continue;
    if (!(empty(i - 1) || empty(i - w))) continue;
    const l = LIGHTER.get(src[i]);
    if (l) f.a.px(x, y, l);
  }
}

export function finish(f: Frame, o: FinishOpts & { clean?: boolean; rim?: string; rimGlow?: boolean; edge?: boolean } = {}) {
  if (o.clean !== false) cleanup(f);
  if (o.edge !== false) edgeLight(f);
  if (o.rim) topRim(f, o.rim, 0, o.rimGlow);
  if (o.outline !== null) f.a.outline(o.outline ?? OUTLINE);
  if (o.shadow) groundShadow(f.a, o.shadow.cx, o.shadow.cy, o.shadow.rx, o.shadow.ry);
}

// ------------------------------------------------------------------ frame transforms

export function shiftFrame(src: Frame, dx: number, dy: number): Frame {
  const f = new Frame(src.w, src.h);
  f.a.blit(src.a, dx | 0, dy | 0);
  f.e.blit(src.e, dx | 0, dy | 0);
  return f;
}

/** Is this an alpha<255 pixel (shadow)? */
const isSoft = (v: number) => (v >>> 24) !== 0 && (v >>> 24) < 255;

export interface ShatterOpts {
  seed: number;
  /** voronoi cell size in px */
  cell?: number;
  /** explosion centre (frame px) */
  cx: number; cy: number;
  /** ground line (frame px); chunks settle here */
  groundY: number;
  /** outward speed in px over the whole anim */
  power?: number;
  /** upward pop in px */
  lift?: number;
  /** 0..1 time when pixels start dissolving to ash */
  dissolveFrom?: number;
  /** colours used for the burning dissolve edge (dim -> bright) */
  edge?: Ramp;
  /** keep the ground shadow (fading) */
  keepShadow?: boolean;
}

/**
 * Break a frame into voronoi chunks that fly outward, fall to the ground line and dissolve to
 * ash with an ember edge. t = 0 returns the intact frame (minus nothing); t = 1 is empty.
 */
export function shatter(src: Frame, t: number, o: ShatterOpts): Frame {
  const f = new Frame(src.w, src.h);
  const cell = o.cell ?? 4;
  const power = o.power ?? 10, lift = o.lift ?? 8;
  const dissolveFrom = o.dissolveFrom ?? 0.45;
  const edge = o.edge ?? [K('ember', 2), K('ember', 4), K('ember', 6)];
  // chunk id per pixel via jittered grid voronoi
  const gw = Math.ceil(src.w / cell) + 1, gh = Math.ceil(src.h / cell) + 1;
  const seedPt = (gx: number, gy: number): [number, number] => [
    (gx + hash2(gx, gy, o.seed) * 0.9) * cell,
    (gy + hash2(gx, gy, o.seed + 7) * 0.9) * cell,
  ];
  const chunkOf = (x: number, y: number) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    let best = 1e9, id = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const [sx, sy] = seedPt(gx + i, gy + j);
        const d = (sx - x) ** 2 + (sy - y) ** 2;
        if (d < best) { best = d; id = (gy + j) * gw + (gx + i); }
      }
    return id;
  };
  void gh;
  const tt = clamp(t, 0, 1);
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const i = y * src.w + x;
      const va = src.a.data[i], ve = src.e.data[i];
      if (!(va >>> 24) && !(ve >>> 24)) continue;
      if (isSoft(va)) {
        // shadow: shrink and fade
        if (o.keepShadow && hash2(x, y, o.seed + 3) > tt * 1.2) f.a.data[i] = va;
        continue;
      }
      const id = chunkOf(x, y);
      const hx = hash2(id, 1, o.seed), hy = hash2(id, 2, o.seed), hz = hash2(id, 3, o.seed);
      const gcx = (id % gw) * cell + cell / 2, gcy = Math.floor(id / gw) * cell + cell / 2;
      let dx = gcx - o.cx, dy = gcy - o.cy;
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl; dy /= dl;
      const sp = power * (0.45 + hx * 0.75);
      const ox = (dx + (hy - 0.5) * 0.6) * sp * easeOut(tt);
      // vertical: pop up then fall to ground line
      const height = o.groundY - y; // how high this pixel is above the ground
      const up = lift * (0.4 + hz) * Math.sin(Math.PI * Math.min(1, tt * 1.6));
      const fall = height * easeIn(clamp(tt * 1.5, 0, 1));
      const oy = -up + fall * 0.92 + dy * sp * 0.2 * tt;
      const nx = Math.round(x + ox), ny = Math.round(Math.min(o.groundY + (hy * 3) | 0, y + oy));
      if (nx < 0 || ny < 0 || nx >= f.w || ny >= f.h) continue;
      // dissolve
      const dt = (tt - dissolveFrom) / (1 - dissolveFrom);
      const r = hash2(x * 3 + 1, y * 5 + 2, o.seed + 11);
      if (dt > 0 && r < dt) continue;
      const j = ny * f.w + nx;
      if (dt > 0 && r < dt + 0.18) {
        const col = edge[Math.min(edge.length - 1, Math.floor(((r - dt) / 0.18) * edge.length))];
        f.a.px(nx, ny, col);
        f.e.px(nx, ny, col);
        continue;
      }
      f.a.data[j] = va >>> 24 ? va : f.a.data[j];
      if (ve >>> 24) f.e.data[j] = ve;
    }
  return f;
}

/** Pixel dissolve upward into rising embers/ash. t 0..1. */
export function dissolve(src: Frame, t: number, seed: number, edge?: Ramp, rise = 6): Frame {
  const f = new Frame(src.w, src.h);
  const ed = edge ?? [K('ember', 3), K('ember', 5), K('ember', 6)];
  let minY = src.h, maxY = 0;
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (src.a.data[y * src.w + x] >>> 24 === 255) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const span = Math.max(1, maxY - minY);
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const i = y * src.w + x;
      const va = src.a.data[i], ve = src.e.data[i];
      if (!(va >>> 24) && !(ve >>> 24)) continue;
      if (isSoft(va)) { if (hash2(x, y, seed) > t * 1.3) f.a.data[i] = va; continue; }
      // top dissolves first
      const h = (y - minY) / span;
      const thr = t * 1.35 - (1 - h) * 0.35;
      const r = hash2(x, y, seed) * 0.6 + (1 - h) * 0.4;
      if (r < thr - 0.12) {
        // flake rising
        if (hash2(x, y, seed + 5) < 0.12) {
          const ny = Math.round(y - rise * (thr - r) * 3 - hash2(x, y, seed + 9) * 2), nx = x + Math.round((hash2(x, y, seed + 6) - 0.5) * 4);
          if (ny >= 0) f.e.px(nx, ny, ed[(hash2(x, y, seed + 8) * ed.length) | 0]);
        }
        continue;
      }
      if (r < thr) { const col = ed[Math.min(ed.length - 1, Math.floor(((thr - r) / 0.12) * ed.length))]; f.a.px(x, y, col); f.e.px(x, y, col); continue; }
      f.a.data[i] = va;
      if (ve >>> 24) f.e.data[i] = ve;
    }
  return f;
}

/** Silhouette of a frame (all opaque albedo + emissive) in one colour. */
export function silhouette(src: Frame, hex: string): PixelCanvas {
  const p = new PixelCanvas(src.w, src.h);
  for (let i = 0; i < src.a.data.length; i++) {
    const v = src.a.data[i];
    if ((v >>> 24) === 255 || src.e.data[i] >>> 24) p.data[i] = 1;
  }
  const out = new PixelCanvas(src.w, src.h);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (p.data[y * src.w + x]) out.px(x, y, hex);
  return out;
}

// ------------------------------------------------------------------ baking

export interface AnimDef {
  frames: Frame[];
  dur: number | number[];
  loop: boolean;
  events?: Record<number, string>;
}

export function bake(def: AnimDef, ox: number, oy: number): BakedAnim {
  const frames = def.frames.map((f) => f.a.toCanvas());
  const anyE = def.frames.some((f) => f.hasEmissive());
  const durations = typeof def.dur === 'number' ? def.frames.map(() => def.dur as number) : def.dur.slice();
  while (durations.length < frames.length) durations.push(durations[durations.length - 1] ?? 100);
  const a: BakedAnim = { frames, durations, ox, oy, loop: def.loop };
  if (anyE) a.emissive = def.frames.map((f) => (f.hasEmissive() ? f.e.toCanvas() : null));
  if (def.events && Object.keys(def.events).length) a.events = { ...def.events };
  return a;
}

/** Build a side-only sheet (engine mirrors for left). */
export function sideSheet(name: string, ox: number, oy: number, defs: Record<string, AnimDef>): BakedSheet {
  const anims: BakedSheet['anims'] = {};
  for (const [k, d] of Object.entries(defs)) {
    const b = bake(d, ox, oy);
    const f: Partial<Record<Facing, BakedAnim>> = { side: b };
    anims[k] = f;
  }
  return { name, anims };
}

/** Sample n poses from a keyframe function over t in [0,1). */
export function seq<T>(n: number, fn: (t: number, i: number) => T, inclusive = false): T[] {
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(fn(inclusive ? (n === 1 ? 0 : i / (n - 1)) : i / n, i));
  return out;
}

// ------------------------------------------------------------------ TEMP

/** Simple palette-only placeholder (used until a real sheet lands). */
export function tempSheet(name: string, size: number, body: RampName, keys: string[]): BakedSheet {
  const ox = size / 2, oy = size - 4;
  const mk = (phase: number, glowL: number): Frame => {
    const f = new Frame(size, size);
    const bw = size * 0.4, bh = size * 0.55;
    f.part((p) => sEllipse(p, ox, oy - bh / 2 - phase, bw / 2, bh / 2, rs(body, 1, 4)));
    glowDisc(f, ox + bw * 0.2, oy - bh * 0.7 - phase, Math.max(1, size / 24), intent(glowL));
    finish(f, { shadow: { cx: ox, cy: oy, rx: bw / 2, ry: 2 } });
    return f;
  };
  const defs: Record<string, AnimDef> = {};
  for (const k of keys) {
    const atk = k.startsWith('attack');
    const wind = k.startsWith('windup');
    defs[k] = {
      frames: [mk(0, wind ? 0.6 : 0), mk(1, wind ? 1 : 0)],
      dur: 200,
      loop: !(k === 'death' || k === 'hit' || atk || wind || k === 'recover'),
      events: atk ? { 1: 'active' } : undefined,
    };
  }
  return sideSheet('TEMP:' + name, ox, oy, defs);
}

export const ENEMY_KEYS = ['idle', 'move', 'windup', 'attack', 'recover', 'hit', 'death'];

// ------------------------------------------------------------------ machine FX (wave 2: waking colony machines)

/** Spark spray + tumbling bolts/plates over a frame (death breakups, heavy hit reactions). t 0..1. */
export function machineBurst(src: Frame, cx: number, cy: number, t: number, seed: number, n = 10, reach = 14, groundY = src.h - 4): Frame {
  const f = src.clone();
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * (0.1 + 0.8 * hash2(i, 1, seed)) - (hash2(i, 2, seed) < 0.3 ? Math.PI * 0.15 : 0);
    const sp = reach * (0.5 + hash2(i, 3, seed) * 0.7);
    const x = cx + Math.cos(a) * sp * t * (hash2(i, 5, seed) < 0.5 ? 1 : -1);
    const y = Math.min(groundY, cy + Math.sin(a) * sp * t + 22 * t * t);
    if (i % 3 === 0) {
      // part: 2x2 bolt / 3x2 plate, outlined, persists until late
      if (t > 0.92) continue;
      const w = 2 + (i % 2);
      f.a.rect(Math.round(x) - 1, Math.round(y) - 1, w + 2, 4, OUTLINE);
      f.a.rect(Math.round(x), Math.round(y), w, 2, i % 2 ? K('bone', 2) : K('steel', 1));
    } else if (t < 0.75) {
      // spark streak along its velocity
      const len = 2 + (1 - t) * 3;
      const col = t < 0.35 ? K('ember', 7) : t < 0.55 ? K('ember', 6) : K('ember', 4);
      const ex = x - Math.cos(a) * len * 0.6, ey = y - Math.sin(a) * len * 0.6;
      f.e.line(Math.round(x), Math.round(y), Math.round(ex), Math.round(ey), col);
      f.a.line(Math.round(x), Math.round(y), Math.round(ex), Math.round(ey), col);
    }
  }
  return f;
}

/** Bright impact sparks for hit frames that must read under bullet spam. */
export function hitSparks(src: Frame, cx: number, cy: number, seed: number, big = false): Frame {
  const f = src.clone();
  const n = big ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.65 + 0.7 * hash2(i, 9, seed));
    const d = (big ? 6 : 4) + hash2(i, 4, seed) * 4;
    const x1 = cx + Math.cos(a) * d, y1 = cy + Math.sin(a) * d;
    f.e.line(Math.round(cx + Math.cos(a) * 2), Math.round(cy + Math.sin(a) * 2), Math.round(x1), Math.round(y1), i % 2 ? K('ember', 6) : K('ember', 7));
  }
  f.e.px(Math.round(cx), Math.round(cy), K('ember', 7));
  return f;
}
