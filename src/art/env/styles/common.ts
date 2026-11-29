/** Shared building blocks for biome styles. */
import type { Col } from '../pal';
import { pc, shade, darken, dith, bayer } from '../pal';
import { hash2, vnoise, fbm, voronoi } from '../noise';
import type { Feature, TopEdge } from '../style';
import { TILE, type RoomInfo } from '@/shared/types';

export { pc, shade, darken, dith, bayer, hash2, vnoise, fbm, voronoi };

/** Upper-left lit rim treatment for a wall-top surface: bright north/west rims, front edge over a face. */
export function topRim(c: Col, e: TopEdge, hi: Col, frontHi: Col, lo: Col): Col {
  if (e.n === 1 || e.w === 1) return hi;
  if (e.s === 0) return e.faceBelow ? frontHi : lo;
  if (e.e === 1) return lo;
  if (e.s === 1 && e.faceBelow) return shade(c, 1);
  return c;
}

/**
 * Lay out features along a face segment of tiles [tx0..tx1]: pilasters ('buttress') roughly every `every`
 * tiles; the bays between get one feature chosen from `bays` (weighted).
 */
export function layFeatures(tx0: number, tx1: number, row: number, seed: number, every: number,
  bays: Array<{ kind: string; w: number; weight: number }>, pilasterW = 12): Feature[] {
  const out: Feature[] = [];
  const len = tx1 - tx0 + 1;
  if (len < 3) return out;
  const n = Math.max(1, Math.round(len / every));
  const step = (len * TILE) / n;
  const x0 = tx0 * TILE;
  // pilasters at bay boundaries (not at the segment ends)
  for (let i = 1; i < n; i++) {
    const cx = Math.round(x0 + i * step);
    out.push({ kind: 'buttress', x0: cx - (pilasterW >> 1), x1: cx + (pilasterW >> 1), seed: hash2(cx, row, seed) });
  }
  const total = bays.reduce((a, b) => a + b.weight, 0);
  for (let i = 0; i < n; i++) {
    const bx0 = x0 + i * step, bx1 = x0 + (i + 1) * step;
    const h = hash2(Math.round(bx0), row, seed + 3);
    let r = h * total, pick = bays[0];
    for (const b of bays) { r -= b.weight; if (r <= 0) { pick = b; break; } }
    if (pick.kind === 'none' || bx1 - bx0 < pick.w + 16) continue;
    const cx = Math.round((bx0 + bx1) / 2 + (hash2(row, Math.round(bx0), seed + 4) - 0.5) * Math.max(0, bx1 - bx0 - pick.w - 20));
    const fx = Math.round(cx / 2) * 2;
    out.push({ kind: pick.kind, x0: fx - (pick.w >> 1), x1: fx + (pick.w >> 1), seed: h });
  }
  return out;
}

/** distance from the centre of a room in px (for motifs) */
export function roomPolar(room: RoomInfo, x: number, y: number) {
  const cx = (room.x + room.w / 2) * TILE, cy = (room.y + room.h / 2) * TILE;
  const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
  return { dx, dy, r: Math.hypot(dx, dy), a: Math.atan2(dy, dx), R: Math.min(room.w, room.h) * TILE * 0.5 };
}

export const combatRoom = (r: RoomInfo) => r.kind === 'combat' || r.kind === 'elite' || r.kind === 'boss' || r.kind === 'arena' || r.kind === 'start';

/** circular-loop offset for seamless N-frame animation */
export function loop(phase: number, r: number): [number, number] {
  const t = phase * Math.PI * 2;
  return [Math.cos(t) * r, Math.sin(t) * r];
}

/** pointed (gothic) arch test: inside the arch of width w and height h whose bottom is at v=h, u from left */
export function inArch(u: number, v: number, w: number, h: number): boolean {
  if (u < 0 || u >= w || v < 0 || v >= h) return false;
  const springV = w * 0.9; // arch spring line from the top
  if (v >= springV) return true;
  const r = w * 0.8;
  const du = u + 0.5, dv = springV - v;
  // two circles centred on opposite sides
  const left = Math.hypot(du - (w - r), dv) <= r;
  const right = Math.hypot(du - r, dv) <= r;
  return left && right;
}

/** round-top arch */
export function inRoundArch(u: number, v: number, w: number, h: number): boolean {
  if (u < 0 || u >= w || v < 0 || v >= h) return false;
  const r = w / 2;
  if (v >= r) return true;
  return Math.hypot(u + 0.5 - r, v + 0.5 - r) <= r;
}
