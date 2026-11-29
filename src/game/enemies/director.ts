/**
 * ENCOUNTER DIRECTOR — turns a procgen EncounterPlan into a paced fight.
 *
 *   const d = new EncounterDirector(world, room.encounter!, { floor, intensity: room.intensity, tile: TILE });
 *   d.onEvent = (ev) => { ... 'wave' | 'spawn' | 'clear' };   // 'clear' → unseal doors, rewards
 *   d.start();                                               // when the plan's trigger fires
 *   d.update(dt);                                            // every sim step (after world.step)
 *   d.state  // 'idle' | 'running' | 'cleared'
 *
 * Spawns appear through portals (telegraph + ring, ≥ 600 ms warning, never on top of the player). A 'remaining' wave
 * starts when the alive count of earlier waves is ≤ its `remaining` OR the remaining *threat* (weighted by role) is
 * low, after its delayMs. Difficulty scales aggression and damage, never HP (see scaleFor()).
 */
import type { World } from '../world';
import type { EncounterPlan } from '../../shared/types';
import type { Enemy } from './base';
import { createEnemy } from './registry';

export const PORTAL_MS = 700;
/** threat weight per enemy id (pacing: a brute alive counts like 3 husks) */
export const THREAT: Record<string, number> = { cinder_husk: 1, slag_spitter: 1.2, ember_mite: 0.5, forge_brute: 3, censer_knight: 4, crucible_saint: 20 };
export const threatOf = (id: string) => THREAT[id] ?? 1;
export const LOW_THREAT = 1.5;

export interface Difficulty { dmgMult: number; aggro: number; tokenCap: number }
/** floor 0.. / intensity 0..1 → multipliers. No HP bloat: harder = more frequent attacks, slightly more damage, +1 token. */
export function scaleFor(floor: number, intensity: number): Difficulty {
  const k = Math.min(1, Math.max(0, floor * 0.25 + intensity * 0.5));
  return { dmgMult: 1 + 0.25 * k, aggro: 1 + 0.35 * k, tokenCap: k >= 0.6 ? 4 : 3 };
}

interface Portal { id: string; x: number; y: number; t: number; dur: number; done?: boolean; cb?: (e: Enemy) => void }

/** Portal spawner shared by the director and bosses (summons). update() must be called each step. */
export class PortalQueue {
  list: Portal[] = [];
  constructor(public w: World) {}
  open(id: string, x: number, y: number, dur = PORTAL_MS, cb?: (e: Enemy) => void) {
    const w = this.w, f = w.grid.nearestFree(x, y, 12, 'walk');
    let px = f.x, py = f.y;
    const p = w.player;
    if (p && Math.hypot(px - p.x, py - p.y) < 36) { const a = Math.atan2(py - p.y, px - p.x) || 0; const g = w.grid.nearestFree(p.x + Math.cos(a) * 48, p.y + Math.sin(a) * 48, 12, 'walk'); px = g.x; py = g.y; }
    w.telegraph({ kind: 'circle', x: px, y: py, r: 12, dur: dur / 1000, scheme: 'hazard' } as any);
    w.ring(px, py, 16, 'enemy');
    w.sfx('enemy_spawn', px, py, { volume: 0.6 });
    this.list.push({ id, x: px, y: py, t: 0, dur, cb });
  }
  update(dt: number) {
    for (const p of this.list) {
      p.t += dt * 1000;
      if (Math.random() < dt * 30) this.w.particle(p.x + (Math.random() - 0.5) * 14, p.y, 0, -30, 0.4, 0xe5484d, 1, { glow: true });
      if (p.t >= p.dur) {
        p.done = true;
        const e = createEnemy(p.id, p.x, p.y);
        if (e) { this.w.add(e); this.w.burst(p.x, p.y - 6, 12, 0xe5484d, 90); p.cb?.(e); }
      }
    }
    this.list = this.list.filter((p) => !p.done);
  }
  get pending() { return this.list.length; }
}

export type DirectorEvent = { type: 'wave'; index: number } | { type: 'spawn'; enemy: Enemy } | { type: 'clear' };

export class EncounterDirector {
  state: 'idle' | 'running' | 'cleared' = 'idle';
  wave = -1;
  waitMs = 0; armed = false;
  alive: Enemy[] = [];
  portals: PortalQueue;
  diff: Difficulty;
  onEvent: ((e: DirectorEvent) => void) | null = null;
  readonly tile: number;
  constructor(public w: World, public plan: EncounterPlan, opts: { floor?: number; intensity?: number; tile?: number } = {}) {
    this.portals = new PortalQueue(w);
    this.diff = scaleFor(opts.floor ?? 0, opts.intensity ?? 0);
    this.tile = opts.tile ?? 16;
  }
  start() {
    if (this.state !== 'idle') return;
    this.state = 'running'; this.w.tokens.cap = this.diff.tokenCap;
    this.queue(0);
  }
  private queue(i: number) { this.wave = i; this.armed = true; this.waitMs = this.plan.waves[i]?.delayMs ?? 0; }
  private launch(i: number) {
    const wv = this.plan.waves[i];
    this.armed = false;
    this.onEvent?.({ type: 'wave', index: i });
    wv.spawns.forEach((s, k) => this.portals.open(s.enemy, s.x * this.tile, s.y * this.tile, PORTAL_MS + k * 90, (e) => {
      e.dmgMult = this.diff.dmgMult; e.aggro = this.diff.aggro;
      this.alive.push(e); this.onEvent?.({ type: 'spawn', enemy: e });
    }));
  }
  threat() { return this.alive.reduce((s, e) => s + threatOf(e.def.id), 0); }
  update(dt: number) {
    if (this.state !== 'running') return;
    this.portals.update(dt);
    this.alive = this.alive.filter((e) => !e.dead && !e.remove);
    const next = this.plan.waves[this.wave];
    if (this.armed && next) {
      const ready = this.wave === 0 || next.trigger === 'enter' || (this.portals.pending === 0 && (this.alive.length <= (next.remaining ?? 0) || this.threat() <= LOW_THREAT));
      if (ready) { this.waitMs -= dt * 1000; if (this.waitMs <= 0) this.launch(this.wave); }
      return;
    }
    if (this.wave + 1 < this.plan.waves.length) { this.queue(this.wave + 1); return; }
    if (this.portals.pending === 0 && this.alive.length === 0) { this.state = 'cleared'; this.w.tokens.cap = 3; this.onEvent?.({ type: 'clear' }); }
  }
}
