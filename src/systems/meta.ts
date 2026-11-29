/**
 * Permanent progression purchases: Engineering (reactor, repairs, gate calibration), Armory schematics,
 * and the Ash Core (Medbay). All pure: return a new SaveData or a typed failure.
 */
import { CORE_DEFS, CORE_NODES, type CoreMemory, type CoreNodeDef } from '../data/core';
import { META_DEFS, META_UPGRADES, type MetaUpgradeDef } from '../data/meta';
import type { Cost, SaveData, StatChange } from './types';
import { canAfford, pay } from './wallet';

export type BuyError = 'unknown' | 'maxed' | 'locked' | 'cantAfford' | 'deckDamaged';
export type BuyResult = { ok: true; save: SaveData } | { ok: false; error: BuyError };

export function metaLevel(save: SaveData, id: string): number {
  return save.meta[id] ?? 0;
}

export function metaCost(save: SaveData, id: string): Cost | null {
  const def = META_DEFS[id];
  if (!def) return null;
  const lvl = metaLevel(save, id);
  return lvl >= def.maxLevel ? null : def.costs[lvl];
}

export function metaLocked(save: SaveData, def: MetaUpgradeDef): boolean {
  const r = def.requires;
  if (!r) return false;
  if (r.bosses?.some((b) => !save.progress.lifetime.bossKills[b])) return true;
  if (r.meta && Object.entries(r.meta).some(([k, v]) => metaLevel(save, k) < v)) return true;
  if (r.minRuns !== undefined && save.progress.lifetime.runs < r.minRuns) return true;
  return false;
}

export type MetaStatus = 'available' | 'locked' | 'maxed' | 'cantAfford';

export function metaStatus(save: SaveData, id: string): MetaStatus {
  const def = META_DEFS[id];
  if (metaLevel(save, id) >= def.maxLevel) return 'maxed';
  if (metaLocked(save, def)) return 'locked';
  return canAfford(save.wallet, metaCost(save, id)!) ? 'available' : 'cantAfford';
}

/** Listing for a deck's terminal (UI). */
export function metaShopList(save: SaveData, deck?: MetaUpgradeDef['deck']) {
  return META_UPGRADES.filter((d) => !deck || d.deck === deck).map((d) => ({
    def: d, level: metaLevel(save, d.id), cost: metaCost(save, d.id), status: metaStatus(save, d.id),
  }));
}

export function buyMeta(save: SaveData, id: string): BuyResult {
  const def = META_DEFS[id];
  if (!def) return { ok: false, error: 'unknown' };
  const lvl = metaLevel(save, id);
  if (lvl >= def.maxLevel) return { ok: false, error: 'maxed' };
  if (metaLocked(save, def)) return { ok: false, error: 'locked' };
  const wallet = pay(save.wallet, def.costs[lvl]);
  if (!wallet) return { ok: false, error: 'cantAfford' };
  const unlocks = def.grantsUnlock && !save.unlocks.includes(def.grantsUnlock) ? [...save.unlocks, def.grantsUnlock] : save.unlocks;
  return { ok: true, save: { ...save, wallet, unlocks, meta: { ...save.meta, [id]: lvl + 1 } } };
}

// ---------------------------------------------------------------- run-start helpers

export const BASE_FLASKS = 1;
export const BASE_REROLLS = 0;
export const BASE_SHOP_SLOTS = 4;
export const BASE_MERCHANT_SLOTS = 3;

export const flasksFor = (meta: Record<string, number>) => BASE_FLASKS + (meta.flask ?? 0);
export const rerollsFor = (meta: Record<string, number>) => BASE_REROLLS + (meta.reroll ?? 0);
export const shopSlotsFor = (meta: Record<string, number>) => BASE_SHOP_SLOTS + (meta.shop_stock ?? 0);
export const merchantSlotsFor = (meta: Record<string, number>) => BASE_MERCHANT_SLOTS + (meta.shop_stock ?? 0);
export const hasStartingChoice = (meta: Record<string, number>) => (meta.starting_choice ?? 0) > 0;

// ---------------------------------------------------------------- Ash Core (Medbay)

export function coreLevel(save: SaveData, id: string): number {
  return save.core[id] ?? 0;
}

export type CoreStatus = 'available' | 'locked' | 'maxed' | 'cantAfford' | 'medbayDamaged';

export function coreStatus(save: SaveData, id: string): CoreStatus {
  const def = CORE_DEFS[id];
  const lvl = coreLevel(save, id);
  if (lvl >= def.costs.length) return 'maxed';
  if (metaLevel(save, 'repair_medbay') < 1) return 'medbayDamaged';
  if (def.requires && coreLevel(save, def.requires) < 1) return 'locked';
  return (save.wallet.fragments ?? 0) >= def.costs[lvl] ? 'available' : 'cantAfford';
}

export function coreList(save: SaveData) {
  return CORE_NODES.map((d) => ({
    def: d,
    level: coreLevel(save, d.id),
    cost: coreLevel(save, d.id) < d.costs.length ? d.costs[coreLevel(save, d.id)] : null,
    status: coreStatus(save, d.id),
    /** memories already absorbed for this node */
    memories: d.memories.slice(0, coreLevel(save, d.id)),
  }));
}

/**
 * Absorb fragments into a core node. Returns the memory unlocked by this level.
 * The caller should also fire `{type:'coreAbsorbed', nodeId, level}` through applyEvent for quests.
 */
export function absorbCore(save: SaveData, id: string):
  | { ok: true; save: SaveData; memory: CoreMemory; node: CoreNodeDef; level: number }
  | { ok: false; error: BuyError } {
  const def = CORE_DEFS[id];
  if (!def) return { ok: false, error: 'unknown' };
  const st = coreStatus(save, id);
  if (st === 'maxed') return { ok: false, error: 'maxed' };
  if (st === 'medbayDamaged') return { ok: false, error: 'deckDamaged' };
  if (st === 'locked') return { ok: false, error: 'locked' };
  const lvl = coreLevel(save, id);
  const wallet = pay(save.wallet, { fragments: def.costs[lvl] });
  if (!wallet) return { ok: false, error: 'cantAfford' };
  return {
    ok: true, save: { ...save, wallet, core: { ...save.core, [id]: lvl + 1 } },
    memory: def.memories[lvl], node: def, level: lvl + 1,
  };
}

export function coreStatChanges(core: Record<string, number>): StatChange[] {
  const out: StatChange[] = [];
  for (const [id, lvl] of Object.entries(core)) {
    const def = CORE_DEFS[id];
    if (!def || lvl <= 0) continue;
    const l = Math.min(lvl, def.costs.length);
    for (const c of def.perLevel) out.push({ ...c, value: c.value * l });
  }
  return out;
}

/** All absorbed memories in order (Medbay codex tab). */
export function absorbedMemories(save: SaveData): Array<CoreMemory & { nodeId: string; level: number }> {
  return CORE_NODES.flatMap((d) => d.memories.slice(0, coreLevel(save, d.id)).map((m, i) => ({ ...m, nodeId: d.id, level: i + 1 })));
}
