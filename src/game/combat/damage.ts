/**
 * Pure combat rules (unit tested in tests/engine/combat.test.ts).
 *  - damage: base * mults * crit * rend * stagger bonus * (1 - armor), min 1
 *  - poise: light enemies flinch on any hit; heavies only on poise break; a break = stagger
 *  - hit-stop frames: light 3, heavy 6, finisher 8, crit +2, capped at 12
 */
export type HitWeight = 'light' | 'heavy' | 'finisher' | 'special' | 'tick';

export const ARMOR_CAP = 0.6;
export const REND_DAMAGE = 1.2;
export const REND_CRIT = 0.15;
export const STAGGER_BONUS = 1.3;
export const HITSTOP: Record<HitWeight, number> = { light: 3, heavy: 6, finisher: 8, special: 5, tick: 0 };
export const HITSTOP_CRIT = 2;
export const HITSTOP_MAX = 12;

export interface DamageCalcIn {
  base: number;
  mult?: number;
  critChance?: number;
  critMult?: number;
  /** target armor fraction 0..0.6 */
  armor?: number;
  rend?: boolean;
  staggered?: boolean;
  /** uniform random 0..1 for the crit roll */
  roll: number;
  forceCrit?: boolean;
  canCrit?: boolean;
}

export function computeDamage(i: DamageCalcIn): { amount: number; crit: boolean } {
  const canCrit = i.canCrit ?? true;
  const cc = (i.critChance ?? 0) + (i.rend ? REND_CRIT : 0);
  const crit = canCrit && (!!i.forceCrit || i.roll < cc);
  let d = i.base * (i.mult ?? 1);
  if (crit) d *= i.critMult ?? 1.5;
  if (i.rend) d *= REND_DAMAGE;
  if (i.staggered) d *= STAGGER_BONUS;
  const armor = Math.max(0, Math.min(ARMOR_CAP, i.armor ?? 0));
  d *= 1 - armor;
  return { amount: Math.max(1, Math.round(d)), crit };
}

export interface PoiseState { poise: number; maxPoise: number; heavy: boolean }
export interface PoiseResult { flinch: boolean; stagger: boolean }

/** Apply poise damage in place. Returns whether the target flinches and/or is staggered (poise break). */
export function applyPoise(t: PoiseState, poiseDmg: number): PoiseResult {
  t.poise -= poiseDmg;
  if (t.poise <= 0) {
    t.poise = t.maxPoise;
    return { flinch: true, stagger: true };
  }
  return { flinch: !t.heavy && poiseDmg > 0, stagger: false };
}

export function hitstopFrames(w: HitWeight, crit: boolean, extra = 0): number {
  return Math.min(HITSTOP_MAX, HITSTOP[w] + (crit ? HITSTOP_CRIT : 0) + extra);
}

/** Knockback distance from an impulse v0 (px/s) under exponential friction k (1/s): d = v0/k. */
export const KB_FRICTION = 11;
export function knockbackDistance(v0: number, k = KB_FRICTION) { return v0 / k; }
