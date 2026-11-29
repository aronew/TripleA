/**
 * Seeded, splittable PRNG for all procedural generation (never Math.random in src/gen).
 *
 *  - Core generator: sfc32 (fast, 128-bit state, passes PractRand to large sizes).
 *  - Seeds may be numbers or strings; strings are hashed with a 32-bit murmur-style mix.
 *  - `fork(label)` derives an independent child stream from (this rng's ROOT seed, label) only.
 *    It does NOT depend on how many numbers were drawn from the parent, so adding draws in one
 *    subsystem never perturbs another subsystem's stream. Forking the same label twice yields the
 *    same stream (use distinct labels, e.g. `room/${id}`).
 */
export type SeedLike = number | string;

/** 32-bit string hash (murmur3 finaliser over an FNV-1a accumulation). Stable across platforms. */
export function hashString(s: string): number {
  let h = 0x811c9dc5 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return fmix32(h);
}

export function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Normalise any seed to an unsigned 32-bit integer. Integers in u32 range map to themselves. */
export function seedToU32(seed: SeedLike): number {
  if (typeof seed === 'number') {
    if (Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff) return seed >>> 0;
    return hashString(String(seed));
  }
  const t = seed.trim();
  if (/^\d+$/.test(t) && t.length <= 10) {
    const n = Number(t);
    if (n <= 0xffffffff) return n >>> 0;
  }
  return hashString(seed);
}

/** Combine a seed with a label into a new u32 seed. */
export function deriveSeed(seed: SeedLike, label: string | number): number {
  const a = seedToU32(seed);
  return fmix32((a ^ hashString(String(label))) + 0x9e3779b9 * 1) >>> 0;
}

export class Rng {
  readonly seed: number;
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: SeedLike) {
    this.seed = seedToU32(seed);
    // splitmix32 expansion of the seed into 128 bits of state
    let s = this.seed;
    const sm = () => {
      s = (s + 0x9e3779b9) | 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      return (z ^ (z >>> 16)) >>> 0;
    };
    this.a = sm();
    this.b = sm();
    this.c = sm();
    this.d = sm() | 1;
    for (let i = 0; i < 12; i++) this.u32();
  }

  /** Raw unsigned 32-bit output (sfc32). */
  u32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** Float in [0, 1). */
  next(): number {
    return this.u32() / 4294967296;
  }

  /** Integer in [lo, hi] (inclusive both ends). */
  int(lo: number, hi: number): number {
    if (hi < lo) [lo, hi] = [hi, lo];
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /** Float in [lo, hi). */
  range(lo: number, hi: number): number {
    return lo + this.next() * (hi - lo);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  /** -1 or +1 */
  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }

  pick<T>(arr: readonly T[]): T {
    if (arr.length === 0) throw new Error('Rng.pick on empty array');
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Index chosen proportionally to weights (non-positive weights are never chosen unless all are). */
  weightedIndex(weights: readonly number[]): number {
    let total = 0;
    for (const w of weights) if (w > 0) total += w;
    if (total <= 0) return Math.floor(this.next() * weights.length);
    let r = this.next() * total;
    for (let i = 0; i < weights.length; i++) {
      const w = weights[i];
      if (w <= 0) continue;
      r -= w;
      if (r < 0) return i;
    }
    for (let i = weights.length - 1; i >= 0; i--) if (weights[i] > 0) return i;
    return 0;
  }

  weighted<T>(items: readonly T[], weight: (t: T, i: number) => number): T {
    return items[this.weightedIndex(items.map(weight))];
  }

  /** Fisher-Yates in place; returns the same array. */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  /** Independent child stream derived from (root seed, label). See file header. */
  fork(label: string | number): Rng {
    return new Rng(deriveSeed(this.seed, label));
  }
}
