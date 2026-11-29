/**
 * Rig3D — a tiny z-buffered "splat" rasteriser for pose-keyed character rigs at native pixel resolution.
 *
 * Parts are parametric surfaces/tubes posed in a local body space (f = forward, r = character's right, u = up, in px),
 * projected with the game's 3/4 oblique (screen y = -u + z*K), z-tested, shaded with a quantised 3-tone ramp per
 * material (light from upper-left-front), then cleaned up: inner contour lines at depth breaks, orphan pixel removal,
 * notch filling and a 1px ink[0] 4-neighbour outline. Hand-authored pixel maps (hood, lantern...) can be stamped in
 * at a projected anchor with a depth, so iconic parts stay hand-drawn while motion parts stay procedural.
 * Deterministic: no Math.random anywhere.
 */
import { PixelCanvas, hash2 } from '@/art/core/pixel';
import { c } from '@/art/core/palette';

export type V3 = [number, number, number]; // [f, r, u]

export interface Mat {
  /** shadow, mid, light[, spec] */
  tones: string[];
  /** intensity thresholds for tone 1, 2, 3 */
  th?: [number, number, number];
  /** tones when the back side of the surface is seen (cloak lining) */
  inner?: string[];
  /** inner contour colour (defaults to tones[0]) */
  line?: string;
  emissive?: boolean;
  /** cloth folds: normal perturbation frequency around a skirt */
  fold?: number;
}

export const K = 0.5; // ground-depth foreshortening

export const FACING_YAW: Record<string, number> = {
  down: 0, downSide: Math.PI / 4, side: Math.PI / 2, upSide: (3 * Math.PI) / 4, up: Math.PI,
};

// view-space basis (x right, y up-screen, z toward viewer) in world (x, u, z)
const YV_N = Math.hypot(1, K);
const LIGHT = norm3([-0.62, 0.62, 0.48]);

function norm3(v: number[]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export interface SkirtOpts {
  top: V3; topR: number;           // ring centre + radius at the top (shoulders)
  hemU: (phi: number) => number;    // hem height (u) for an angle around the ring (0 = forward, +PI/2 = right)
  hemR: number;
  trail: [number, number];          // hem centre offset in (f, r) — lower = more lag
  lift?: (phi: number) => number;   // additional hem lift per angle (billowing back)
  open?: number;                    // half-angle (rad) of the front opening, 0 = closed
  openDir?: number;                 // angle of the opening centre (default 0 = forward)
  bulge?: number;                   // radius bulge in the middle
  mat: number; part: number;
  curve?: number;                   // trail falloff exponent
  trimMat?: number; trimH?: number;  // hem trim band material + height (px)
}

export class Rig3D {
  readonly W: number; readonly H: number;
  ox: number; oy: number;
  yaw = 0;
  private Fx = 0; private Fz = 1; private Rx = -1; private Rz = 0;
  readonly depth: Float32Array;
  readonly col: Int16Array;   // colour index, -1 empty
  readonly mat: Int16Array;
  readonly part: Int16Array;
  readonly flags: Uint8Array; // 1 = emissive, 2 = locked (cleanup-proof)
  readonly colors: string[] = [];
  private colorIdx = new Map<string, number>();
  mats: Mat[] = [];
  /** body offset applied to everything (f, r) in local space */
  root: [number, number] = [0, 0];

  constructor(w: number, h: number, ox: number, oy: number) {
    this.W = w; this.H = h; this.ox = ox; this.oy = oy;
    const n = w * h;
    this.depth = new Float32Array(n).fill(-1e9);
    this.col = new Int16Array(n).fill(-1);
    this.mat = new Int16Array(n).fill(-1);
    this.part = new Int16Array(n).fill(-1);
    this.flags = new Uint8Array(n);
  }

  setYaw(yaw: number) {
    this.yaw = yaw;
    this.Fx = Math.sin(yaw); this.Fz = Math.cos(yaw);
    this.Rx = -Math.cos(yaw); this.Rz = Math.sin(yaw);
  }

  addMat(m: Mat): number { this.mats.push(m); return this.mats.length - 1; }

  ci(hex: string): number {
    let i = this.colorIdx.get(hex);
    if (i === undefined) { i = this.colors.length; this.colors.push(hex); this.colorIdx.set(hex, i); }
    return i;
  }

  /** local -> world (x right, z toward camera, u up) */
  world(p: V3): [number, number, number] {
    const f = p[0] + this.root[0], r = p[1] + this.root[1];
    return [f * this.Fx + r * this.Rx, p[2], f * this.Fz + r * this.Rz];
  }

  /** local direction -> world direction (no root offset) */
  wdir(v: V3): [number, number, number] {
    return [v[0] * this.Fx + v[1] * this.Rx, v[2], v[0] * this.Fz + v[1] * this.Rz];
  }

  project(p: V3): [number, number, number] {
    const [x, u, z] = this.world(p);
    return [this.ox + x, this.oy - u + z * K, z + u * K];
  }

  /** world normal (x,u,z) -> view-space normal */
  private viewN(nx: number, nu: number, nz: number): [number, number, number] {
    return [nx, (nu - nz * K) / YV_N, (nz + nu * K) / YV_N];
  }

  shadeTone(m: Mat, I: number): number {
    const th = m.th ?? [0.08, 0.55, 2];
    let t = 0;
    if (I > th[0]) t = 1;
    if (I > th[1]) t = 2;
    if (I > th[2] && m.tones.length > 3) t = 3;
    return Math.min(t, m.tones.length - 1);
  }

  splat(sx: number, sy: number, d: number, hex: string, matId: number, part: number, flags = 0) {
    const x = Math.floor(sx), y = Math.floor(sy);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return;
    const i = y * this.W + x;
    if (d <= this.depth[i]) return;
    this.depth[i] = d; this.col[i] = this.ci(hex); this.mat[i] = matId; this.part[i] = part; this.flags[i] = flags;
  }

  /** shade + splat a surface point with a local-space normal */
  surf(p: V3, nLocal: V3, matId: number, part: number, toneBias = 0) {
    const m = this.mats[matId];
    const [sx, sy, d] = this.project(p);
    const wn = this.wdir(nLocal);
    const vn = this.viewN(wn[0], wn[1], wn[2]);
    const l = Math.hypot(vn[0], vn[1], vn[2]) || 1;
    let nx = vn[0] / l, ny = vn[1] / l, nz = vn[2] / l;
    let tones = m.tones;
    if (nz < 0) {
      if (m.inner) { tones = m.inner; nx = -nx; ny = -ny; nz = -nz; }
    }
    const I = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2] + toneBias;
    const t = Math.min(this.shadeTone(m, I), tones.length - 1);
    this.splat(sx, sy, d, tones[t], matId, part, m.emissive ? 1 : 0);
  }

  ellipsoid(cn: V3, rf: number, rr: number, ru: number, matId: number, part: number, skip?: (n: V3) => boolean) {
    const rmax = Math.max(rf, rr, ru);
    const nv = Math.max(8, Math.ceil(Math.PI * rmax / 0.3));
    for (let i = 0; i <= nv; i++) {
      const th = (i / nv) * Math.PI - Math.PI / 2; // elevation
      const ce = Math.cos(th), se = Math.sin(th);
      const ring = Math.max(6, Math.ceil(2 * Math.PI * rmax * ce / 0.3));
      for (let j = 0; j < ring; j++) {
        const ph = (j / ring) * Math.PI * 2;
        const n: V3 = [Math.cos(ph) * ce, Math.sin(ph) * ce, se];
        if (skip && skip(n)) continue;
        const p: V3 = [cn[0] + n[0] * rf, cn[1] + n[1] * rr, cn[2] + n[2] * ru];
        this.surf(p, [n[0] / rf, n[1] / rr, n[2] / ru], matId, part);
      }
    }
  }

  /** tapered tube a->b, screen-space disc splats with view normals. */
  tube(a: V3, b: V3, ra: number, rb: number, matId: number, part: number, flags = 0) {
    const m = this.mats[matId];
    const pa = this.project(a), pb = this.project(b);
    const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const steps = Math.max(1, Math.ceil(len / 0.35));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = pa[0] + (pb[0] - pa[0]) * t, cy = pa[1] + (pb[1] - pa[1]) * t, cd = pa[2] + (pb[2] - pa[2]) * t;
      const r = ra + (rb - ra) * t;
      const R = Math.ceil(r);
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const px = Math.floor(cx) + dx, py = Math.floor(cy) + dy;
          const ox = px + 0.5 - cx, oy = py + 0.5 - cy;
          const q = (ox * ox + oy * oy) / (r * r + 0.0001);
          if (q > 1) continue;
          const nz = Math.sqrt(1 - q);
          const nx = ox / (r + 0.0001), ny = -oy / (r + 0.0001);
          const I = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
          const tn = this.shadeTone(m, I);
          this.splat(px, py, cd + nz * r, m.tones[tn], matId, part, flags | (m.emissive ? 1 : 0));
        }
    }
  }

  /** 1px 3D line (blades, chains). tone index fixed. */
  line3(a: V3, b: V3, hex: string, matId: number, part: number, flags = 0, depthBias = 0) {
    const pa = this.project(a), pb = this.project(b);
    const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const steps = Math.max(1, Math.ceil(len / 0.4));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      this.splat(pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t + depthBias, hex, matId, part, flags);
    }
  }

  /** a single detail pixel at a projected point; drawn if not occluded by more than `tol`. */
  mark(p: V3, hex: string, part: number, flags = 0, tol = 1.5, matId = -1) {
    const [sx, sy, d] = this.project(p);
    const x = Math.floor(sx), y = Math.floor(sy);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return false;
    const i = y * this.W + x;
    if (this.depth[i] > d + tol) return false;
    this.depth[i] = Math.max(this.depth[i], d); this.col[i] = this.ci(hex); this.part[i] = part; this.flags[i] = flags;
    if (matId >= 0) this.mat[i] = matId;
    return true;
  }

  /** stamp a hand-authored pixel map; `legend` maps chars to hex (or null = skip). (sx,sy) = top-left. */
  stamp(map: string[], legend: Record<string, string | [string, number]>, sx: number, sy: number, d: number, matId: number, part: number) {
    for (let j = 0; j < map.length; j++)
      for (let i = 0; i < map[j].length; i++) {
        const ch = map[j][i];
        const e = legend[ch];
        if (!e) continue;
        const hex = typeof e === 'string' ? e : e[0];
        const fl = typeof e === 'string' ? 0 : e[1];
        this.splat(sx + i, sy + j, d, hex, matId, part, fl);
      }
  }

  /** cone/frustum skirt (cloak, capelet, coat) with ragged hem, trail lag, front opening and lining. */
  skirt(o: SkirtOpts) {
    const m = this.mats[o.mat];
    const curve = o.curve ?? 1.6;
    const nphi = 120;
    for (let j = 0; j < nphi; j++) {
      const phi = (j / nphi) * Math.PI * 2 - Math.PI;
      if (o.open) {
        let dphi = phi - (o.openDir ?? 0);
        while (dphi > Math.PI) dphi -= 2 * Math.PI;
        while (dphi < -Math.PI) dphi += 2 * Math.PI;
        if (Math.abs(dphi) < o.open) continue;
      }
      const hu = o.hemU(phi) + (o.lift ? o.lift(phi) : 0);
      const height = o.top[2] - hu;
      const steps = Math.max(2, Math.ceil(height / 0.3));
      const cph = Math.cos(phi), sph = Math.sin(phi);
      const fold = m.fold ? Math.sin(phi * m.fold) * 0.35 : 0;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps; // 0 = hem, 1 = top
        const lag = Math.pow(1 - t, curve);
        const cf = o.top[0] + o.trail[0] * lag, cr = o.top[1] + o.trail[1] * lag;
        const rad = o.hemR + (o.topR - o.hemR) * t + (o.bulge ?? 0) * Math.sin(t * Math.PI);
        const u = hu + height * t;
        const p: V3 = [cf + cph * rad, cr + sph * rad, u];
        const slope = (o.hemR - o.topR) / Math.max(1, height);
        // fold perturbation rotates the normal around the ring
        const fc = Math.cos(phi + fold), fs = Math.sin(phi + fold);
        const inTrim = o.trimMat !== undefined && (u - hu) < (o.trimH ?? 1);
        this.surf(p, [fc, fs, slope], inTrim ? o.trimMat! : o.mat, o.part, 0);
      }
    }
  }

  // ------------------------------------------------------------------ resolve passes

  /** darker contour where a nearer, different part overlaps */
  innerLines(threshold = 2.2, skipParts: number[] = []) {
    const W = this.W, H = this.H;
    const out = this.col.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (this.col[i] < 0 || (this.flags[i] & 3)) continue;
        const p = this.part[i];
        if (skipParts.includes(p)) continue;
        const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
        for (const k of nb) {
          if (k < 0 || this.col[k] < 0) continue;
          if (this.part[k] !== p && this.depth[k] > this.depth[i] + threshold && !skipParts.includes(this.part[k])) {
            const m = this.mats[this.mat[i]];
            if (m) out[i] = this.ci(m.line ?? m.tones[0]);
            break;
          }
        }
      }
    this.col.set(out);
  }

  /** remove isolated pixels (no same-colour 4-neighbour), fill 1px notches, drop 1px spurs. */
  cleanup(passes = 2) {
    const W = this.W, H = this.H;
    for (let pass = 0; pass < passes; pass++) {
      const out = this.col.slice();
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
          const set = nb.filter((k) => k >= 0 && this.col[k] >= 0);
          if (this.col[i] < 0) {
            // notch fill: empty pixel enclosed on 3+ sides
            if (set.length >= 3) out[i] = majority(set.map((k) => this.col[k]));
            continue;
          }
          if (this.flags[i] & 3) continue;
          if (set.length <= 1) { out[i] = -1; continue; } // spur
          const same = set.some((k) => this.col[k] === this.col[i]);
          if (!same) {
            // also accept diagonal same-colour neighbour as a valid 2px diagonal cluster on edges
            out[i] = majority(set.map((k) => this.col[k]));
          }
        }
      // copy back; keep depth/part for filled pixels from a neighbour
      for (let i = 0; i < out.length; i++) {
        if (out[i] !== this.col[i]) {
          if (out[i] < 0) { this.depth[i] = -1e9; this.part[i] = -1; this.mat[i] = -1; this.flags[i] = 0; }
          else if (this.col[i] < 0) {
            const x = i % W, y = (i / W) | 0;
            const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
            const src = nb.find((k) => k >= 0 && this.col[k] === out[i]) ?? nb.find((k) => k >= 0 && this.col[k] >= 0)!;
            this.depth[i] = this.depth[src]; this.part[i] = this.part[src]; this.mat[i] = this.mat[src]; this.flags[i] = this.flags[src] & 1;
          }
          this.col[i] = out[i];
        }
      }
    }
  }

  /** erase pixels (death dissolve / spawn materialise). fn returns 0 keep, 1 erase, 2 turn into ember edge. */
  dissolve(fn: (x: number, y: number) => number, edge: string[]) {
    for (let y = 0; y < this.H; y++)
      for (let x = 0; x < this.W; x++) {
        const i = y * this.W + x;
        if (this.col[i] < 0) continue;
        const v = fn(x, y);
        if (v === 1) { this.col[i] = -1; this.depth[i] = -1e9; this.flags[i] = 0; }
        else if (v >= 2) { this.col[i] = this.ci(edge[Math.min(edge.length - 1, v - 2)]); this.flags[i] = 3; }
      }
  }

  /** Bake to canvases: albedo (shadow + outline + body) and emissive. */
  toPixelCanvases(opts: { shadow?: { cx: number; cy: number; rx: number; ry: number } | null; outline?: string; outlineSkipEmissiveTips?: boolean } = {}) {
    const W = this.W, H = this.H;
    const body = new PixelCanvas(W, H);
    const emi = new PixelCanvas(W, H);
    let anyEmi = false;
    if (opts.shadow) drawShadow(body, opts.shadow.cx, opts.shadow.cy, opts.shadow.rx, opts.shadow.ry);
    const outline = opts.outline ?? c('ink', 0);
    // outline
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (this.col[i] >= 0) continue;
        const on = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < W && yy < H && this.col[yy * W + xx] >= 0;
        if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) body.px(x, y, outline);
      }
    for (let i = 0; i < W * H; i++) {
      if (this.col[i] < 0) continue;
      const x = i % W, y = (i / W) | 0;
      const hex = this.colors[this.col[i]];
      body.px(x, y, hex);
      if (this.flags[i] & 1) { emi.px(x, y, hex); anyEmi = true; }
    }
    return { body, emissive: anyEmi ? emi : null };
  }
}

function majority(v: number[]): number {
  const cnt = new Map<number, number>();
  let best = v[0], bc = 0;
  for (const x of v) { const n = (cnt.get(x) ?? 0) + 1; cnt.set(x, n); if (n > bc) { bc = n; best = x; } }
  return best;
}

/** Soft ellipse ground shadow: ink[0] @ alpha 115, outer ring 50% Bayer dither. */
export function drawShadow(p: PixelCanvas, cx: number, cy: number, rx: number, ry: number) {
  const ink = c('ink', 0);
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++)
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
      const q = nx * nx + ny * ny;
      if (q <= 0.62) p.px(x, y, ink, 115);
      else if (q <= 1.05 && ((x + y) & 1) === 0) p.px(x, y, ink, 115);
    }
}

export { hash2 };
