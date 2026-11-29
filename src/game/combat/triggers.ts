/**
 * TriggerEffect executor framework. Augments (systems agent) declare TriggerEffect[]; the combat layer fires
 * events ('hit','crit','kill','dash',...) and this runs the matching executors with chance + cooldown.
 * Add executors with registerExecutor(effect, fn).
 */
import type { TriggerEffect, TriggerOn } from '../../shared/types';
import type { Actor } from '../entity';
import type { World } from '../world';

export interface TriggerCtx { x: number; y: number; target?: Actor | null; source?: Actor | null; amount?: number }
export type Executor = (w: World, p: Record<string, number | string>, ctx: TriggerCtx) => void;

const num = (p: Record<string, number | string>, k: string, d: number) => (typeof p[k] === 'number' ? (p[k] as number) : p[k] !== undefined ? +p[k] || d : d);

export const EXECUTORS: Record<string, Executor> = {
  applyStatus: (w, p, c) => { if (c.target && !c.target.dead) w.applyStatus(c.target, String(p.status ?? 'burn') as any, num(p, 'stacks', 1)); },
  explode: (w, p, c) => w.explode(c.x, c.y, num(p, 'radius', 40), num(p, 'damage', 15), 0, p.status ? (String(p.status) as any) : undefined),
  chain: (w, p, c) => w.chain(c.target ?? null, c.x, c.y, num(p, 'count', 3), num(p, 'range', 80), num(p, 'damage', 8), p.status ? (String(p.status) as any) : 'shock'),
  heal: (w, p) => w.player?.heal(num(p, 'amount', 5)),
  gainEmber: (w, p) => w.player?.gainEmber(num(p, 'amount', 10), true),
  shockwave: (w, p, c) => w.explode(c.x, c.y, num(p, 'radius', 60), num(p, 'damage', 10), num(p, 'kb', 260)),
  projectileBurst: (w, p, c) => {
    const n = num(p, 'count', 6);
    for (let i = 0; i < n; i++) w.playerBolt(c.x, c.y, (i / n) * Math.PI * 2, num(p, 'speed', 260), num(p, 'damage', 6));
  },
  shield: (w, p) => w.player?.addBuff('shield', num(p, 'amount', 20), num(p, 'duration', 6)),
  haste: (w, p) => w.player?.addBuff('haste', num(p, 'mult', 1.25), num(p, 'duration', 3)),
  damageBuff: (w, p) => w.player?.addBuff('damage', num(p, 'mult', 1.25), num(p, 'duration', 4)),
  detonateStatus: (w, p, c) => {
    const id = String(p.status ?? 'burn') as any;
    const t = c.target;
    if (!t) return;
    const st = t.statuses.stacks(id);
    if (!st) return;
    t.statuses.clear(id);
    w.sfx('status_detonate', t.x, t.y);
    w.explode(t.x, t.y, num(p, 'radius', 36), num(p, 'damagePerStack', 8) * st, 120);
  },
};

export function registerExecutor(effect: string, fn: Executor) { EXECUTORS[effect] = fn; }

export class TriggerSystem {
  effects: TriggerEffect[] = [];
  private cd = new Map<TriggerEffect, number>();
  private depth = 0;
  fired = 0;
  constructor(private rand: () => number = Math.random) {}
  set(effects: TriggerEffect[]) { this.effects = effects; this.cd.clear(); }
  add(e: TriggerEffect) { this.effects.push(e); }
  fire(on: TriggerOn, w: World, ctx: TriggerCtx, nowS: number) {
    if (this.depth > 2) return; // no infinite recursion
    this.depth++;
    try {
      for (const e of this.effects) {
        if (e.on !== on) continue;
        if ((this.cd.get(e) ?? -1e9) > nowS) continue;
        if (this.rand() > (e.chance ?? 1)) continue;
        const ex = EXECUTORS[e.effect];
        if (!ex) continue;
        if (e.cooldown) this.cd.set(e, nowS + e.cooldown);
        ex(w, e.params, ctx);
        this.fired++;
      }
    } finally { this.depth--; }
  }
}
