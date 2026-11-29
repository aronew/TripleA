/**
 * Packed master-palette colours for fast raster work (Uint32 ABGR, same packing as PixelCanvas).
 * Every colour here comes from RAMPS; shading moves along a ramp so output never leaves the palette.
 */
import { RAMPS, hexToRgba, hexToNum, type RampName } from '@/art/core/palette';

export type Col = number; // packed ABGR, 0 = transparent

type PackedRamps = { [K in RampName]: number[] };
export const P: PackedRamps = Object.fromEntries(
  Object.entries(RAMPS).map(([k, v]) => [k, (v as readonly string[]).map((h) => hexToRgba(h) >>> 0)]),
) as PackedRamps;

/** P helper with clamping: pc('ember', 9) -> brightest ember */
export function pc(ramp: RampName, i: number): Col {
  const r = P[ramp];
  return r[i < 0 ? 0 : i >= r.length ? r.length - 1 : i | 0];
}

// reverse lookup: packed -> [ramp, index]
const RAMP_NAMES = Object.keys(RAMPS) as RampName[];
const rev = new Map<number, { ramp: RampName; i: number }>();
for (const name of RAMP_NAMES) P[name].forEach((v, i) => { if (!rev.has(v)) rev.set(v, { ramp: name, i }); });

const shadeCache = new Map<number, number>();
/** Move `d` steps along the colour's own ramp (negative = darker). Unknown colours are returned as-is. */
export function shade(c: Col, d: number): Col {
  if (d === 0 || c === 0) return c;
  const key = (c >>> 0) * 16 + (d + 8);
  const hit = shadeCache.get(key);
  if (hit !== undefined) return hit;
  const e = rev.get(c >>> 0);
  const out = e ? pc(e.ramp, e.i + d) : c;
  shadeCache.set(key, out);
  return out;
}

/** Ramp + index of a packed colour (or null when not a palette colour). */
export function lookup(c: Col): { ramp: RampName; i: number } | null {
  return rev.get(c >>> 0) ?? null;
}

/** "Darkness" step used for shadows on any material: one/two ramp steps toward ink. */
export function darken(c: Col, steps = 1): Col {
  if (c === 0) return 0;
  const e = rev.get(c >>> 0);
  if (!e) return c;
  if (e.i - steps >= 0) return pc(e.ramp, e.i - steps);
  // fall off the bottom of a ramp into ink
  return pc('ink', Math.max(0, 1 + e.i - steps));
}

export function isPalette(c: Col): boolean { return c === 0 || rev.has(c >>> 0); }

export function rgbNum(ramp: RampName, i: number): number {
  const r = RAMPS[ramp] as readonly string[];
  return hexToNum(r[Math.max(0, Math.min(r.length - 1, i))]);
}

export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** ordered-dither threshold 0..1 at pixel */
export function bayer(x: number, y: number): number { return (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16; }
/** pick a or b by ordered dither, t = fraction of b */
export function dith(x: number, y: number, a: Col, b: Col, t: number): Col { return t > bayer(x, y) ? b : a; }
