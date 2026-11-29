import type { SfxDef, SfxTable } from './types';
import { PLAYER_SFX } from './player';
import { WEAPON_SFX } from './weapons';
import { COMBAT_SFX } from './combat';
import { WORLD_SFX, BOSS_SFX, UI_SFX } from './world';
import { GUN_SFX } from './guns';

export const SFX_DEFS: SfxTable = { ...PLAYER_SFX, ...WEAPON_SFX, ...COMBAT_SFX, ...WORLD_SFX, ...BOSS_SFX, ...UI_SFX, ...GUN_SFX };

/** Optional alias ids → [base id, explicit variant]. */
export const SFX_ALIASES: Record<string, [string, number]> = {
  pickup_item_common: ['pickup_item', 0],
  pickup_item_uncommon: ['pickup_item', 1],
  pickup_item_rare: ['pickup_item', 2],
  pickup_item_epic: ['pickup_item', 3],
  pickup_item_legendary: ['pickup_item', 4],
};

export function resolveSfx(id: string): { def: SfxDef; base: string; variant?: number } | null {
  const al = SFX_ALIASES[id];
  if (al) {
    const def = SFX_DEFS[al[0]];
    return def ? { def, base: al[0], variant: al[1] } : null;
  }
  const def = SFX_DEFS[id];
  return def ? { def, base: id } : null;
}

export type { SfxDef };
