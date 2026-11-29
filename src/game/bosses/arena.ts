/** Boss-arena test mode for the combat lab: window.__enemyAI.bossArena() (also used by tools/enemy-ai-*.mjs). */
import type { World } from '../world';
import { createEnemy } from '../enemies/registry';
import { EncounterDirector } from '../enemies/director';
import type { EncounterPlan } from '../../shared/types';
import { getBossBar, getBossCinematic } from './index';
import { TILE } from '../../shared/types';

export function bossArena(w: World, opts: { x?: number; y?: number } = {}) {
  w.clearEnemies();
  const x = opts.x ?? 20 * TILE, y = opts.y ?? 9 * TILE;
  const p = w.player!;
  p.x = p.px = x; p.y = p.py = y + 110; p.hp = p.maxHp;
  const b = createEnemy('crucible_saint', x, y)!;
  w.add(b);
  return b;
}

/** Run a procgen-style plan in the lab through the director (testing only). */
export function runPlan(w: World, plan: EncounterPlan, floor = 0, intensity = 0) {
  const d = new EncounterDirector(w, plan, { floor, intensity, tile: TILE });
  const events: string[] = [];
  d.onEvent = (e) => events.push(e.type === 'wave' ? `wave${e.index}@${w.time.toFixed(2)}` : e.type === 'clear' ? `clear@${w.time.toFixed(2)}` : `spawn:${e.enemy.def.id}`);
  d.start();
  (d as any).events = events;
  const tick = () => { if (d.state === 'running') { d.update(1 / 60); setTimeout(tick, 1000 / 60); } };
  tick();
  return d;
}

export function installEnemyAIDebug(getWorld: () => World | null) {
  if (typeof window === 'undefined') return;
  (window as any).__enemyAI = {
    bossArena: () => { const w = getWorld(); return w ? !!bossArena(w) : false; },
    bossBar: () => { const w = getWorld(); return w ? getBossBar(w) : null; },
    cinematic: () => { const w = getWorld(); return w ? getBossCinematic(w) : null; },
    boss: () => getWorld()?.actors.find((a: any) => a.def?.id === 'crucible_saint') ?? null,
    runPlan: (plan: EncounterPlan, floor?: number, intensity?: number) => { const w = getWorld(); return w ? runPlan(w, plan, floor, intensity) : null; },
  };
}
