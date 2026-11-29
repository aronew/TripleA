/** Boss registry + HUD data. registerBosses() is called by enemies/registry.ts. */
import type { World } from '../world';
import type { BossBarView } from '../../ui/types';
import { CrucibleSaint } from './crucible_saint';
export { CrucibleSaint, SAINT } from './crucible_saint';

/** Boss bar for the HUD (HudView.boss): the first living boss in the world, or null. */
export function getBossBar(w: World): BossBarView | null {
  const b = w.actors.find((a) => a instanceof CrucibleSaint && !a.remove) as CrucibleSaint | undefined;
  return b && !b.dead ? b.bossBar(w) : null;
}
/** Camera focus request during boss intro / phase transition: { x, y } while active, else null. */
export function getBossCinematic(w: World): { x: number; y: number } | null {
  for (const a of w.actors) if (a instanceof CrucibleSaint && a.cinematic && w.time < a.cinematic.until) return a.cinematic;
  return null;
}
