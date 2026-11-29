/**
 * Hitbox geometry. World-space shapes (Shape) and facing-relative definitions (ShapeDef) used by move data.
 * Hurtboxes are circles. All functions are pure (unit tested in tests/engine/shapes.test.ts).
 */
import { TAU, wrapAngle } from './math';

export type Shape =
  | { k: 'circle'; x: number; y: number; r: number }
  /** arc sector: centre angle a, half-angle half (radians), outer r, optional inner r0 */
  | { k: 'sector'; x: number; y: number; r: number; r0?: number; a: number; half: number }
  | { k: 'capsule'; x1: number; y1: number; x2: number; y2: number; r: number }
  /** oriented rect: starts at (x,y), extends `len` along angle a, half-width hw */
  | { k: 'rect'; x: number; y: number; a: number; len: number; hw: number }
  | { k: 'ring'; x: number; y: number; r0: number; r1: number };

/** Facing-relative shape used in move/attack data. Distances in px, angles in DEGREES. */
export type ShapeDef =
  | { k: 'circle'; fwd?: number; side?: number; r: number }
  | { k: 'sector'; r: number; r0?: number; arc: number; rot?: number; fwd?: number }
  | { k: 'capsule'; from: number; to: number; r: number }
  | { k: 'rect'; fwd0?: number; len: number; hw: number }
  | { k: 'ring'; r0: number; r1: number };

const DEG = Math.PI / 180;

export function placeShape(d: ShapeDef, x: number, y: number, ang: number): Shape {
  const cx = Math.cos(ang), cy = Math.sin(ang);
  switch (d.k) {
    case 'circle': {
      const f = d.fwd ?? 0, s = d.side ?? 0;
      return { k: 'circle', x: x + cx * f - cy * s, y: y + cy * f + cx * s, r: d.r };
    }
    case 'sector': {
      const f = d.fwd ?? 0;
      return { k: 'sector', x: x + cx * f, y: y + cy * f, r: d.r, r0: d.r0, a: ang + (d.rot ?? 0) * DEG, half: (d.arc * DEG) / 2 };
    }
    case 'capsule':
      return { k: 'capsule', x1: x + cx * d.from, y1: y + cy * d.from, x2: x + cx * d.to, y2: y + cy * d.to, r: d.r };
    case 'rect': {
      const f = d.fwd0 ?? 0;
      return { k: 'rect', x: x + cx * f, y: y + cy * f, a: ang, len: d.len, hw: d.hw };
    }
    case 'ring':
      return { k: 'ring', x, y, r0: d.r0, r1: d.r1 };
  }
}

/** Squared distance from point to segment. */
export function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + dx * t - px, qy = ay + dy * t - py;
  return qx * qx + qy * qy;
}

/** Does shape s overlap the circle (cx, cy, cr)? */
export function shapeHitsCircle(s: Shape, cx: number, cy: number, cr: number): boolean {
  switch (s.k) {
    case 'circle': {
      const rr = s.r + cr;
      return (cx - s.x) ** 2 + (cy - s.y) ** 2 <= rr * rr;
    }
    case 'ring': {
      const d = Math.hypot(cx - s.x, cy - s.y);
      return d <= s.r1 + cr && d >= s.r0 - cr;
    }
    case 'capsule': {
      const rr = s.r + cr;
      return segDist2(cx, cy, s.x1, s.y1, s.x2, s.y2) <= rr * rr;
    }
    case 'rect': {
      // transform circle centre into rect-local space (u along a, v across)
      const ca = Math.cos(s.a), sa = Math.sin(s.a);
      const dx = cx - s.x, dy = cy - s.y;
      const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      const qu = u < 0 ? 0 : u > s.len ? s.len : u;
      const qv = v < -s.hw ? -s.hw : v > s.hw ? s.hw : v;
      return (u - qu) ** 2 + (v - qv) ** 2 <= cr * cr;
    }
    case 'sector': {
      const dx = cx - s.x, dy = cy - s.y;
      const d = Math.hypot(dx, dy);
      if (d > s.r + cr) return false;
      if (s.r0 && d < s.r0 - cr) return false;
      if (s.half >= Math.PI - 1e-6) return true;
      if (!s.r0 && d <= cr) return true;
      const da = Math.abs(wrapAngle(Math.atan2(dy, dx) - s.a));
      if (da <= s.half) return true;
      // test the two boundary edges
      const r0 = s.r0 ?? 0;
      for (const sgn of [-1, 1]) {
        const e = s.a + sgn * s.half;
        const ex = Math.cos(e), ey = Math.sin(e);
        if (segDist2(cx, cy, s.x + ex * r0, s.y + ey * r0, s.x + ex * s.r, s.y + ey * s.r) <= cr * cr) return true;
      }
      return false;
    }
  }
}

/** Point containment (cr = 0). */
export const shapeHasPoint = (s: Shape, x: number, y: number) => shapeHitsCircle(s, x, y, 0.0001);

/** Rough bounding radius of a shape around its anchor (for broadphase/culling). */
export function shapeBounds(s: Shape): { x: number; y: number; r: number } {
  switch (s.k) {
    case 'circle': return { x: s.x, y: s.y, r: s.r };
    case 'ring': return { x: s.x, y: s.y, r: s.r1 };
    case 'sector': return { x: s.x, y: s.y, r: s.r };
    case 'capsule': {
      const mx = (s.x1 + s.x2) / 2, my = (s.y1 + s.y2) / 2;
      return { x: mx, y: my, r: Math.hypot(s.x2 - s.x1, s.y2 - s.y1) / 2 + s.r };
    }
    case 'rect': {
      const mx = s.x + (Math.cos(s.a) * s.len) / 2, my = s.y + (Math.sin(s.a) * s.len) / 2;
      return { x: mx, y: my, r: Math.hypot(s.len / 2, s.hw) };
    }
  }
}

export { TAU };
