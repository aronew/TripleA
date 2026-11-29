/**
 * Animation helpers: facing resolution (with mirroring + fallbacks), frame lookup, and the attack time-warp
 * that lines the sheet's 'active' frame up with the move's active window.
 */
import type { BakedAnim, BakedSheet, Facing } from '../shared/types';

const OCT: Array<{ f: Facing; flip: boolean }> = [
  { f: 'side', flip: false }, { f: 'downSide', flip: false }, { f: 'down', flip: false }, { f: 'downSide', flip: true },
  { f: 'side', flip: true }, { f: 'upSide', flip: true }, { f: 'up', flip: false }, { f: 'upSide', flip: false },
];
const FALLBACK: Record<Facing, Facing[]> = {
  side: ['side', 'downSide', 'down'],
  downSide: ['downSide', 'side', 'down'],
  upSide: ['upSide', 'side', 'up', 'down'],
  down: ['down', 'downSide', 'side'],
  up: ['up', 'upSide', 'side', 'down'],
};

export interface Resolved { anim: BakedAnim; flip: boolean; key: string; facing: Facing }

/** Pick the facing for an aim angle (0 = right, +y down). */
export function facingFor(angle: number): { f: Facing; flip: boolean } {
  let o = Math.round(angle / (Math.PI / 4)) % 8;
  if (o < 0) o += 8;
  return OCT[o];
}

/** First key that exists wins; facings fall back sensibly; a mirrored facing keeps the flip. */
export function resolveAnim(sheet: BakedSheet, keys: string[], angle: number): Resolved | null {
  const want = facingFor(angle);
  for (const key of keys) {
    const set = sheet.anims[key];
    if (!set) continue;
    for (const f of FALLBACK[want.f]) {
      const a = set[f];
      if (a && a.frames.length) {
        // side-type facings flip when aiming left; pure up/down never flip
        const flip = f === 'down' || f === 'up' ? false : Math.cos(angle) < -0.01;
        return { anim: a, flip, key, facing: f };
      }
    }
    const any = Object.values(set).find((a) => a && a.frames.length);
    if (any) return { anim: any, flip: false, key, facing: 'down' };
  }
  return null;
}

export function animLength(a: BakedAnim): number { let s = 0; for (const d of a.durations) s += d; return s; }

/** Frame index at time t (ms). Loops or clamps on the last frame. */
export function frameAt(a: BakedAnim, t: number): number {
  const n = a.frames.length;
  if (n <= 1) return 0;
  const L = animLength(a);
  if (L <= 0) return 0;
  let tt = a.loop ? ((t % L) + L) % L : Math.min(t, L - 0.001);
  for (let i = 0; i < n; i++) { tt -= a.durations[i]; if (tt < 0) return i; }
  return n - 1;
}

export function activeFrame(a: BakedAnim): number {
  if (a.events) for (const [k, v] of Object.entries(a.events)) if (v === 'active') return +k;
  return Math.min(a.frames.length - 1, Math.floor(a.frames.length / 3));
}

/**
 * Time-warp: map move time (startup/active/recovery ms) onto the anim so the 'active' frame starts exactly at
 * the active window. Frames before 'active' are stretched over startup, the active frame over active, the rest
 * over recovery.
 */
export function warpFrame(a: BakedAnim, t: number, startup: number, active: number, recovery: number): number {
  const n = a.frames.length;
  if (n <= 1) return 0;
  const k = activeFrame(a);
  const pre = a.durations.slice(0, k).reduce((s, d) => s + d, 0);
  const act = a.durations[k] ?? 1;
  const post = a.durations.slice(k + 1).reduce((s, d) => s + d, 0);
  let at: number;
  if (t < startup) at = startup > 0 ? (t / startup) * pre : pre;
  else if (t < startup + active) at = pre + ((t - startup) / Math.max(1, active)) * act;
  else at = pre + act + Math.min(1, (t - startup - active) / Math.max(1, recovery)) * post;
  return frameAt({ ...a, loop: false }, at);
}
