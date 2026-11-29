/**
 * Enemy bullet patterns (bullet-hell-lite). Rules (DIRECTION v2):
 *  - enemy bullets are slow (60–120 px/s; player shots are ≥ 3× faster) with crimson/orange cores ('enemy_bolt' sprite)
 *  - every pattern has gaps a 14 px hunter fits through at the range it is meant to be read at
 *  - every pattern is pre-shown during the windup by short lanes along each bullet path (gaps read as missing lanes)
 *  - dash i-frames pass through bullets: a dodged bullet adds the player to its hit set and never re-hits
 */
import type { World, DamageInfo } from '../world';
import type { DecalOpts } from '../../engine/render/renderer';
import type { Actor } from '../entity';

export const BULLET_SPEED = { slow: 66, mid: 88, fast: 112 } as const;
export const BULLET_R = 3;

export function bulletInfo(amount: number, src: Actor | null): DamageInfo {
  return { amount, team: 1, weight: 'light', kb: 90, poise: 100, kick: 1.2, kind: 'enemy', source: src };
}

/** One enemy bullet. Bullets fly over pits/low cover ('shot' collision) and die on walls. */
export function bullet(w: World, src: Actor | null, x: number, y: number, a: number, speed: number, amount: number, life = 3.2) {
  return w.spawnProjectile({ team: 1, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: BULLET_R, life, kind: 'enemy_bolt', info: bulletInfo(amount, src), pierce: 0, light: [18, 0xf5822a, 0.55], source: src });
}

/** Angles of an n-bullet fan centred on `a` with `step` radians between bullets. */
export function fanAngles(a: number, n: number, step: number): number[] {
  return Array.from({ length: n }, (_, i) => a + (i - (n - 1) / 2) * step);
}

/** Angles of an n-slot ring starting at a0 with `gap` consecutive slots removed, centred on gapAt. */
export function ringAngles(n: number, gapAt: number, gap: number): number[] {
  const step = (Math.PI * 2) / n, out: number[] = [];
  for (let i = gap; i < n; i++) out.push(gapAt + step * (i - (gap - 1) / 2));
  return out;
}

/** Width (px) of the free lane between two adjacent bullets `step` radians apart at distance d (minus bullet radii). */
export function gapWidth(step: number, d: number) { return 2 * d * Math.sin(step / 2) - BULLET_R * 2; }

/** Windup telegraph: one short lane along each bullet direction (DecalOpts for EnemyAttack.tele). */
export function laneTeles(x: number, y: number, angles: number[], len = 34, r0 = 1.5): DecalOpts[] {
  return angles.map((a) => ({ kind: 'lane' as const, x, y, angle: a, r: len, r0 }));
}

/** Fire bullets along angles. */
export function volley(w: World, src: Actor | null, x: number, y: number, angles: number[], speed: number, amount: number, life = 3.2) {
  for (const a of angles) bullet(w, src, x, y, a, speed, amount, life);
  w.sfx('enemy_shoot', x, y);
}

export const angDiff = (a: number, b: number) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
