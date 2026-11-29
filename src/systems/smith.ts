/**
 * Old Cinder's forge (Armory & Forge): upgrade item level 0→5, reforge one mod, craft from blueprints.
 * Costs are paid from the save wallet (Ash + banked Scrap + materials).
 */
import { BLUEPRINTS } from '../data/items';
import { getModDef, type ModKind } from '../data/modifiers';
import { MAX_UPGRADE_LEVEL, rollItem, rollMod } from './items';
import { unlockedPlanets } from './progression';
import { itemLevelFor } from '../data/modifiers';
import type { Rng } from './rng';
import type { Cost, ItemInstance, Rarity, SaveData } from './types';
import { pay } from './wallet';

export const RARITY_COST_MULT: Record<Rarity, number> = { common: 1, uncommon: 1.2, rare: 1.5, relic: 2, ascendant: 2.5 };

/** Cost to go from item.level to item.level+1, or null if maxed. */
export function upgradeCost(item: ItemInstance): Cost | null {
  const n = item.level;
  if (n >= MAX_UPGRADE_LEVEL) return null;
  const k = RARITY_COST_MULT[item.rarity];
  return {
    ash: Math.round(12 * Math.pow(n + 1, 1.6) * k),
    materials: {
      slag: 4 + 2 * n,
      filament: n >= 2 ? n - 1 : 0,
      emberglass: (n >= 4 ? 1 : 0) + (n >= 3 && (item.rarity === 'relic' || item.rarity === 'ascendant') ? 1 : 0),
    },
  };
}

export type SmithError = 'notFound' | 'maxed' | 'cantAfford' | 'noMod' | 'unknownBlueprint' | 'notOwned' | 'stashFull';

type Where = 'loadout' | 'pack' | 'stash';

function locate(save: SaveData, uid: string): { where: Where; item: ItemInstance } | null {
  for (const s of ['weapon', 'armor', 'charm'] as const) if (save.loadout[s]?.uid === uid) return { where: 'loadout', item: save.loadout[s]! };
  for (const w of ['pack', 'stash'] as const) {
    const it = save[w].find((x) => x.uid === uid);
    if (it) return { where: w, item: it };
  }
  return null;
}

function replace(save: SaveData, where: Where, item: ItemInstance): SaveData {
  if (where === 'loadout') return { ...save, loadout: { ...save.loadout, [item.slot]: item } };
  return { ...save, [where]: save[where].map((x) => (x.uid === item.uid ? item : x)) };
}

/** Upgrade an item anywhere in the save (equipped, pack or stash). Fire `itemUpgraded` afterwards. */
export function upgradeItem(save: SaveData, uid: string):
  | { ok: true; save: SaveData; item: ItemInstance } | { ok: false; error: SmithError } {
  const f = locate(save, uid);
  if (!f) return { ok: false, error: 'notFound' };
  const cost = upgradeCost(f.item);
  if (!cost) return { ok: false, error: 'maxed' };
  const wallet = pay(save.wallet, cost);
  if (!wallet) return { ok: false, error: 'cantAfford' };
  const item = { ...f.item, level: f.item.level + 1 };
  return { ok: true, save: replace({ ...save, wallet }, f.where, item), item };
}

/** Reforge cost: special (relic/ascendant) mods cost more and reroll within their own kind. */
export function reforgeCost(item: ItemInstance, modIndex: number): Cost | null {
  const m = item.mods[modIndex];
  if (!m) return null;
  const kind = getModDef(m.id).kind;
  const k = RARITY_COST_MULT[item.rarity];
  return kind === 'stat'
    ? { ash: Math.round(20 * k), materials: { filament: 2 } }
    : { ash: Math.round(60 * k), materials: { filament: 2, emberglass: 2 } };
}

/** Reroll one mod into a different mod of the same kind (never duplicating a group on the item). */
export function reforgeMod(save: SaveData, uid: string, modIndex: number, rng: Rng):
  | { ok: true; save: SaveData; item: ItemInstance } | { ok: false; error: SmithError } {
  const f = locate(save, uid);
  if (!f) return { ok: false, error: 'notFound' };
  const cost = reforgeCost(f.item, modIndex);
  if (!cost) return { ok: false, error: 'noMod' };
  const old = f.item.mods[modIndex];
  const kind: ModKind = getModDef(old.id).kind;
  const exclude = new Set<string>(f.item.mods.map((m) => getModDef(m.id).group));
  exclude.add(old.id);
  if (kind !== 'stat') exclude.delete(getModDef(old.id).group); // relic/asc share one group; just avoid same id
  const fresh = rollMod(rng, f.item.slot, kind, f.item.ilvl ?? 1, exclude, f.item.rarity);
  if (!fresh) return { ok: false, error: 'noMod' };
  const wallet = pay(save.wallet, cost);
  if (!wallet) return { ok: false, error: 'cantAfford' };
  const item = { ...f.item, mods: f.item.mods.map((m, i) => (i === modIndex ? fresh : m)) };
  return { ok: true, save: replace({ ...save, wallet }, f.where, item), item };
}

/** Craft a blueprint into the stash at the deepest unlocked planet's floor-1 item level. */
export function craftItem(save: SaveData, blueprintId: string, rng: Rng):
  | { ok: true; save: SaveData; item: ItemInstance } | { ok: false; error: SmithError } {
  const bp = BLUEPRINTS[blueprintId];
  if (!bp) return { ok: false, error: 'unknownBlueprint' };
  if (!save.blueprints.includes(blueprintId)) return { ok: false, error: 'notOwned' };
  if (save.stash.length >= 40) return { ok: false, error: 'stashFull' };
  const wallet = pay(save.wallet, bp.cost);
  if (!wallet) return { ok: false, error: 'cantAfford' };
  const planets = unlockedPlanets(save);
  const ilvl = itemLevelFor(planets[planets.length - 1], 1, 'craft');
  const item = rollItem(rng, { ilvl, rarity: bp.rarity, baseId: bp.baseId });
  return { ok: true, save: { ...save, wallet, stash: [...save.stash, item] }, item };
}
