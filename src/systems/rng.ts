/**
 * Tiny deterministic seeded RNG for systems (loot, mods, offers, shop rolls).
 * sfc32 core seeded via splitmix32. Never uses Math.random.
 * Interface-compatible subset: anything with `next(): number` in [0,1) can be passed where `Rng` is expected.
 */

export interface Rng {
  /** uniform float in [0, 1) */
  next(): number;
}

/** FNV-1a 32-bit string hash. Also used for save checksums. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function splitmix32(a: number): () => number {
  return () => {
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t = t ^ (t >>> 15);
    t = Math.imul(t, 0x735a2d97);
    return (t ^ (t >>> 15)) >>> 0;
  };
}

export class SeededRng implements Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: number | string = 1) {
    const s = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
    const sm = splitmix32(s);
    this.a = sm();
    this.b = sm();
    this.c = sm();
    this.d = sm();
    for (let i = 0; i < 12; i++) this.nextU32();
  }

  nextU32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  next(): number {
    return this.nextU32() / 4294967296;
  }

  /** Derive an independent stream (e.g. rng.fork('loot')). Does not advance this stream. */
  fork(label: string | number): SeededRng {
    return new SeededRng((hashString(String(label)) ^ this.a ^ Math.imul(this.d, 0x9e3779b1)) >>> 0);
  }

  /** Serializable state (store in RunState to resume a stream). */
  getState(): [number, number, number, number] {
    return [this.a, this.b, this.c, this.d];
  }
  setState(s: [number, number, number, number]): this {
    [this.a, this.b, this.c, this.d] = s;
    return this;
  }
}

export function createRng(seed: number | string): SeededRng {
  return new SeededRng(seed);
}

// ---------------------------------------------------------------- helpers (work with any Rng)

/** integer in [lo, hi] inclusive */
export function randInt(rng: Rng, lo: number, hi: number): number {
  return lo + Math.floor(rng.next() * (hi - lo + 1));
}

/** float in [lo, hi) */
export function randRange(rng: Rng, lo: number, hi: number): number {
  return lo + rng.next() * (hi - lo);
}

export function chance(rng: Rng, p: number): boolean {
  return rng.next() < p;
}

export function pick<T>(rng: Rng, arr: readonly T[]): T {
  if (arr.length === 0) throw new Error('pick from empty array');
  return arr[Math.floor(rng.next() * arr.length)];
}

/** Weighted pick; entries with weight <= 0 are never chosen. Returns undefined if total weight is 0. */
export function weightedPick<T>(rng: Rng, items: readonly T[], weight: (t: T) => number): T | undefined {
  let total = 0;
  for (const it of items) total += Math.max(0, weight(it));
  if (total <= 0) return undefined;
  let r = rng.next() * total;
  for (const it of items) {
    const w = Math.max(0, weight(it));
    if (w <= 0) continue;
    if (r < w) return it;
    r -= w;
  }
  // float fallback: last positive entry
  for (let i = items.length - 1; i >= 0; i--) if (weight(items[i]) > 0) return items[i];
  return undefined;
}

export function shuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Deterministic unique-ish id from the RNG stream, e.g. "i3f9a0c12d4". */
export function makeUid(rng: Rng, prefix = 'i'): string {
  const hi = Math.floor(rng.next() * 0xffffffff).toString(16).padStart(8, '0');
  const lo = Math.floor(rng.next() * 0xfffff).toString(16).padStart(5, '0');
  return `${prefix}${hi}${lo}`;
}
