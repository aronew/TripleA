/**
 * Voice limiting (pure logic, unit-tested).
 * - per-id cap: when an id already has `maxPerId` live voices, the OLDEST of that id is stolen.
 * - global cap: when the pool is full, the oldest voice with priority <= the new one's is stolen;
 *   if every live voice outranks the newcomer, the newcomer is rejected.
 * - retrigger gate: the same id cannot start twice within `minInterval` seconds (prevents phasing
 *   "machine-gun" stacks when 6 enemies are hit on one frame).
 */
export interface Voice<T> {
  id: string;
  start: number;
  end: number;
  priority: number;
  handle: T;
}

export interface AdmitResult<T> {
  ok: boolean;
  steal: Voice<T>[];
}

export class VoiceLimiter<T> {
  readonly voices: Voice<T>[] = [];
  private lastStart = new Map<string, number>();

  constructor(public globalMax = 40) {}

  prune(now: number): void {
    for (let i = this.voices.length - 1; i >= 0; i--) if (this.voices[i].end <= now) this.voices.splice(i, 1);
  }

  count(id?: string): number {
    if (id === undefined) return this.voices.length;
    let n = 0;
    for (const v of this.voices) if (v.id === id) n++;
    return n;
  }

  /** Retrigger gate. Returns false when `id` started less than minInterval ago. Records the start when allowed. */
  gate(id: string, now: number, minInterval: number): boolean {
    const last = this.lastStart.get(id);
    if (last !== undefined && now - last < minInterval) return false;
    this.lastStart.set(id, now);
    return true;
  }

  /**
   * Decide whether a new voice may start. Stolen voices are removed from the pool and returned so the
   * caller can fade them out. Does NOT add the new voice (call add()).
   */
  admit(id: string, maxPerId: number, now: number, priority = 0): AdmitResult<T> {
    this.prune(now);
    const steal: Voice<T>[] = [];
    if (maxPerId <= 0) return { ok: false, steal };
    // per-id
    let same = this.voices.filter((v) => v.id === id);
    while (same.length >= maxPerId) {
      const oldest = same.reduce((a, b) => (b.start < a.start ? b : a));
      this.remove(oldest);
      steal.push(oldest);
      same = same.filter((v) => v !== oldest);
    }
    // global
    if (this.voices.length >= this.globalMax) {
      let victim: Voice<T> | null = null;
      for (const v of this.voices) {
        if (v.priority > priority) continue;
        if (!victim || v.priority < victim.priority || (v.priority === victim.priority && v.start < victim.start)) victim = v;
      }
      if (!victim) return { ok: false, steal };
      this.remove(victim);
      steal.push(victim);
    }
    return { ok: true, steal };
  }

  add(id: string, handle: T, start: number, end: number, priority = 0): Voice<T> {
    const v = { id, handle, start, end, priority };
    this.voices.push(v);
    return v;
  }

  remove(v: Voice<T>): void {
    const i = this.voices.indexOf(v);
    if (i >= 0) this.voices.splice(i, 1);
  }

  releaseHandle(handle: T): void {
    const i = this.voices.findIndex((v) => v.handle === handle);
    if (i >= 0) this.voices.splice(i, 1);
  }

  byId(id: string): Voice<T>[] {
    return this.voices.filter((v) => v.id === id);
  }
}
