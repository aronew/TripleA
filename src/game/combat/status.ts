/**
 * Status effects per ROSTER:
 *  burn  — DoT, stacks up to 5 (refresh 3 s), ticks every 0.5 s for 2/stack
 *  shock — buildup; at 3 builds → 0.7 s stun and chains (6 dmg + 1 build) to 2 enemies within 70 px
 *  rend  — 4 s: +20% damage taken, +15% crit chance against; heavy hits on a rended target bleed (+8)
 *  slow  — 2.5 s: movement and attack speed ×0.6
 * Pure-ish: the owner calls update(); damage callbacks route through World.damage.
 */
import type { StatusId } from '../../shared/types';

export const BURN_MAX = 5;
export const BURN_DUR = 3;
export const BURN_TICK = 0.5;
export const BURN_DMG = 2;
export const SHOCK_THRESHOLD = 3;
export const SHOCK_STUN = 0.7;
export const REND_DUR = 4;
export const SLOW_DUR = 2.5;
export const SLOW_MULT = 0.6;

export interface StatusHost {
  statusTick(id: StatusId, dmg: number): void;
  statusProc(id: StatusId): void;
}

export class Statuses {
  burnStacks = 0; burnT = 0; burnTick = 0;
  shockBuild = 0; shockStun = 0; shockDecay = 0;
  rendT = 0;
  slowT = 0;
  power = 1;

  apply(id: StatusId, stacks = 1, power = 1): boolean {
    this.power = power;
    switch (id) {
      case 'burn': {
        const was = this.burnStacks;
        this.burnStacks = Math.min(BURN_MAX, this.burnStacks + stacks);
        this.burnT = BURN_DUR * power;
        if (was === 0) this.burnTick = BURN_TICK;
        return true;
      }
      case 'shock':
        if (this.shockStun > 0) return false;
        this.shockBuild += stacks;
        this.shockDecay = 2.5;
        return true;
      case 'rend': this.rendT = REND_DUR * power; return true;
      case 'slow': this.slowT = SLOW_DUR * power; return true;
    }
  }

  /** Returns true if shock threshold reached this call (caller performs chain). */
  update(dt: number, host: StatusHost) {
    if (this.burnStacks > 0) {
      this.burnT -= dt; this.burnTick -= dt;
      if (this.burnTick <= 0) { this.burnTick += BURN_TICK; host.statusTick('burn', BURN_DMG * this.burnStacks * this.power); }
      if (this.burnT <= 0) this.burnStacks = 0;
    }
    if (this.shockStun > 0) this.shockStun -= dt;
    if (this.shockBuild > 0) {
      if (this.shockBuild >= SHOCK_THRESHOLD) { this.shockBuild = 0; this.shockStun = SHOCK_STUN; host.statusProc('shock'); }
      else { this.shockDecay -= dt; if (this.shockDecay <= 0) this.shockBuild = 0; }
    }
    if (this.rendT > 0) this.rendT -= dt;
    if (this.slowT > 0) this.slowT -= dt;
  }

  get rend() { return this.rendT > 0; }
  get stunned() { return this.shockStun > 0; }
  get speedMult() { return this.slowT > 0 ? SLOW_MULT : 1; }
  has(id: StatusId): boolean {
    return id === 'burn' ? this.burnStacks > 0 : id === 'shock' ? this.shockBuild > 0 || this.shockStun > 0 : id === 'rend' ? this.rendT > 0 : this.slowT > 0;
  }
  stacks(id: StatusId): number {
    return id === 'burn' ? this.burnStacks : id === 'shock' ? this.shockBuild : this.has(id) ? 1 : 0;
  }
  clear(id: StatusId) {
    if (id === 'burn') this.burnStacks = 0; else if (id === 'shock') { this.shockBuild = 0; this.shockStun = 0; } else if (id === 'rend') this.rendT = 0; else this.slowT = 0;
  }
  list(): Array<{ id: StatusId; stacks: number; remaining: number; duration: number }> {
    const o: Array<{ id: StatusId; stacks: number; remaining: number; duration: number }> = [];
    if (this.burnStacks) o.push({ id: 'burn', stacks: this.burnStacks, remaining: this.burnT, duration: BURN_DUR });
    if (this.shockBuild || this.shockStun > 0) o.push({ id: 'shock', stacks: this.shockBuild, remaining: this.shockStun, duration: SHOCK_STUN });
    if (this.rendT > 0) o.push({ id: 'rend', stacks: 1, remaining: this.rendT, duration: REND_DUR });
    if (this.slowT > 0) o.push({ id: 'slow', stacks: 1, remaining: this.slowT, duration: SLOW_DUR });
    return o;
  }
}
