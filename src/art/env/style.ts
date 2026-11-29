/**
 * Biome style contract + shared material helpers (slab layouts, bevels, cracks).
 * Each biome (styles/*.ts) implements Style with its own palette emphasis and architectural vocabulary.
 */
import type { BiomeId, RoomInfo } from '@/shared/types';
import type { Col } from './pal';
import { pc, shade, dith, bayer } from './pal';
import { hash2, vnoise } from './noise';

/** Per-pixel edge distances for a wall-top pixel (capped at 4). n/w/s/e = px to the edge of the surface. */
export interface TopEdge { n: number; s: number; w: number; e: number; faceBelow: boolean; lip: boolean }

/** Architectural feature placed on a wall face, spanning [u0, u1) px along the face. */
export interface Feature { kind: string; x0: number; x1: number; seed: number }

export interface FaceInfo {
  x: number; // world px x
  v: number; // px from top of face
  h: number; // face height
  feat: Feature | null;
  segX0: number; segX1: number; // px extent of the whole face segment (inclusive start, exclusive end)
  y: number; // world px y
}

export interface Style {
  id: BiomeId;
  ambient: number; // 0xRRGGBB
  clear: number;
  /** soft per-room fill light so combat floors never go black */
  fill: { color: number; intensity: number };
  hazardFrameMs: number;
  hazardFrames: number;
  /** base floor albedo at world px */
  floor(x: number, y: number): Col;
  floorEm?(x: number, y: number): Col;
  /** optional room composition inlay (return 0 for no change). `base` is the floor colour beneath */
  motif?(room: RoomInfo, x: number, y: number, base: Col): Col;
  motifEm?(room: RoomInfo, x: number, y: number): Col;
  voidPx(x: number, y: number): Col;
  voidEm?(x: number, y: number): Col;
  /** floor cross-section seen at the north rim of pits / liquids / platform edges. v = px down from rim */
  bank(x: number, v: number, h: number): Col;
  /** pit interior. depth = px below the visible rim (after the bank) */
  pit(x: number, y: number, depth: number): [Col, Col];
  /** liquid surface. phase 0..1 loops. shore = px distance to nearest non-liquid (0..6) */
  hazard(x: number, y: number, phase: number, shore: number): [Col, Col];
  bankLiquidH: number; // px of bank shown above liquid
  bankPitH: number; // px of bank shown above pit darkness
  top(x: number, y: number, e: TopEdge): Col;
  topEm?(x: number, y: number, e: TopEdge): Col;
  face(f: FaceInfo): [Col, Col];
  /** exterior face hanging into the void (v px from its top) */
  outer(x: number, v: number, h: number): Col;
  lowTop(x: number, y: number, e: TopEdge): Col;
  lowFace(x: number, v: number, h: number): Col;
  /** choose architectural features along a face segment of tiles [tx0..tx1] */
  features(tx0: number, tx1: number, row: number, faceH: number): Feature[];
  /** sconce/landmark lights for a feature: positions relative to the feature (x centre, face bottom) */
  featureLight?(f: Feature, faceBot: number): { dx: number; dy: number; radius: number; color: number; intensity: number; flicker?: number } | null;
  /** decal kinds allowed + weights for this biome */
  decals: Array<{ kind: string; weight: number; where: 'any' | 'wall' | 'open' | 'liquid' }>;
  /** bridge deck */
  bridge(x: number, y: number, alongX: boolean, edge: number): Col;
  /** door threshold plate */
  threshold(x: number, y: number, alongX: boolean): Col;
  doorFrame: { a: Col; b: Col; c: Col; glow: Col };
  outline: Col;
}

// --------------------------------------------------------------------- slab layouts

export interface Slab { x: number; y: number; w: number; h: number; id: number }

/**
 * Irregular flagstones: 2u x 2u super cells, staggered by u per row, split into one of 6 patterns.
 * Returns the slab rectangle containing (x, y).
 */
let fsLast: Slab | null = null, fsU = 0, fsSeed = 0;
export function flagstone(x: number, y: number, u: number, seed: number): Slab {
  const L = fsLast;
  if (L && fsU === u && fsSeed === seed && x >= L.x && y >= L.y && x < L.x + L.w && y < L.y + L.h) return L;
  const r0 = flagstone0(x, y, u, seed);
  fsLast = r0; fsU = u; fsSeed = seed;
  return r0;
}
function flagstone0(x: number, y: number, u: number, seed: number): Slab {
  const S = u * 2;
  const row = Math.floor(y / S);
  const off = (((row * 7) % 3 + 3) % 3) * (u / 2);
  const col = Math.floor((x + off) / S);
  const ox = col * S - off, oy = row * S;
  const lx = x - ox, ly = y - oy;
  const pat = Math.floor(hash2(col, row, seed) * 7);
  const h = u, f = S;
  let r: [number, number, number, number];
  switch (pat) {
    case 0: case 6: r = [0, 0, f, f]; break;
    case 1: r = ly < h ? [0, 0, f, h] : [0, h, f, h]; break;
    case 2: r = lx < h ? [0, 0, h, f] : [h, 0, h, f]; break;
    case 3: r = [lx < h ? 0 : h, ly < h ? 0 : h, h, h]; break;
    case 4: r = ly < h ? [0, 0, f, h] : [lx < h ? 0 : h, h, h, h]; break;
    default: r = lx < h ? [0, 0, h, f] : [h, ly < h ? 0 : h, h, h]; break;
  }
  const sx = ox + r[0], sy = oy + r[1];
  return { x: sx, y: sy, w: r[2], h: r[3], id: hash2(sx, sy, seed + 5) };
}

/** Regular plates of w x h with optional row stagger. */
export function plates(x: number, y: number, w: number, h: number, stagger: number, seed: number): Slab {
  const row = Math.floor(y / h);
  const off = (row & 1) * stagger;
  const col = Math.floor((x + off) / w);
  const sx = col * w - off, sy = row * h;
  return { x: sx, y: sy, w, h, id: hash2(sx, sy, seed) };
}

/** edge distances inside a slab */
export function slabEdges(s: Slab, x: number, y: number) {
  return { l: x - s.x, r: s.x + s.w - 1 - x, t: y - s.y, b: s.y + s.h - 1 - y };
}

/**
 * Standard bevelled slab shading (upper-left light): returns -1 grout, 1 = highlight edge, -0.5 shadow edge, 0 interior.
 */
export function bevel(s: Slab, x: number, y: number): number {
  const e = slabEdges(s, x, y);
  if (e.r === 0 || e.b === 0) return -1;
  // chipped corners
  if ((e.l + e.t < 2 && s.id > 0.3) || (e.r + e.b < 3 && s.id < 0.6) || (e.r + e.t < 2 && s.id > 0.7)) return -1;
  if (e.t === 0 || e.l === 0) return 1;
  if (e.b === 1 || e.r === 1) return -0.5;
  return 0;
}

/** ridged noise crack mask: true on a thin wandering line */
export function crackAt(x: number, y: number, scale: number, seed: number, width = 0.035): boolean {
  const n = vnoise(x, y, scale, seed);
  return Math.abs(n - 0.5) < width;
}

/** ordered-dither texture between colours a (dark) and b (light) by noise */
export function grain(x: number, y: number, a: Col, b: Col, seed: number, amt = 0.5, s = 3): Col {
  const n = hash2(x >> 1, y >> 1, seed) * 0.5 + hash2(x, y, seed + 9) * 0.5;
  return dith(x, y, a, b, n * amt);
}

export { pc, shade, dith, bayer };

/** simple sparse starfield for void cells */
export function stars(x: number, y: number, seed: number, density = 0.012): Col {
  const h = hash2(x, y, seed);
  if (h < density * 0.12) return pc('steel', 4);
  if (h < density * 0.4) return pc('steel', 2);
  if (h < density) return pc('ink', 5);
  return 0;
}
