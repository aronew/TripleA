/**
 * Inventory: pack (12, carried), stash (40, hub only), loadout (equipped), salvage, sort, filter.
 * All functions are pure: they return a new Inventory plus a list of events for UI/audio.
 */
import { getBase } from '../data/items';
import type { ItemInstance, ItemSlot, Loadout, Materials, Rarity } from './types';
import { rarityIndex } from './types';
import { itemName } from './items';

export const PACK_CAPACITY = 12;
export const STASH_CAPACITY = 40;

export interface Inventory {
  loadout: Loadout;
  pack: ItemInstance[];
  stash: ItemInstance[];
}

export type Container = 'pack' | 'stash';
export type ItemLocation = Container | 'equipped';

export type InvEvent =
  | { type: 'equipped'; item: ItemInstance; replaced: ItemInstance | null }
  | { type: 'unequipped'; item: ItemInstance }
  | { type: 'added'; item: ItemInstance; to: Container }
  | { type: 'moved'; item: ItemInstance; from: ItemLocation; to: ItemLocation }
  | { type: 'removed'; item: ItemInstance; from: ItemLocation }
  | { type: 'salvaged'; item: ItemInstance; yield: SalvageYield };

export type InvError = 'packFull' | 'stashFull' | 'notFound' | 'slotEmpty' | 'wrongSlot';

export type InvResult =
  | { ok: true; inv: Inventory; events: InvEvent[] }
  | { ok: false; inv: Inventory; error: InvError; events: [] };

const fail = (inv: Inventory, error: InvError): InvResult => ({ ok: false, inv, error, events: [] });
const okr = (inv: Inventory, events: InvEvent[]): InvResult => ({ ok: true, inv, events });

export function emptyLoadout(): Loadout {
  return { weapon: null, armor: null, charm: null };
}

export function capacityOf(c: Container): number {
  return c === 'pack' ? PACK_CAPACITY : STASH_CAPACITY;
}

export function isFull(inv: Inventory, c: Container): boolean {
  return inv[c].length >= capacityOf(c);
}

export function findItem(inv: Inventory, uid: string): { item: ItemInstance; where: ItemLocation; index: number } | null {
  for (const c of ['pack', 'stash'] as const) {
    const i = inv[c].findIndex((x) => x.uid === uid);
    if (i >= 0) return { item: inv[c][i], where: c, index: i };
  }
  for (const s of ['weapon', 'armor', 'charm'] as const) {
    const it = inv.loadout[s];
    if (it && it.uid === uid) return { item: it, where: 'equipped', index: -1 };
  }
  return null;
}

export function addItem(inv: Inventory, item: ItemInstance, to: Container = 'pack'): InvResult {
  if (isFull(inv, to)) return fail(inv, to === 'pack' ? 'packFull' : 'stashFull');
  return okr({ ...inv, [to]: [...inv[to], item] }, [{ type: 'added', item, to }]);
}

export function removeItem(inv: Inventory, uid: string): InvResult {
  const f = findItem(inv, uid);
  if (!f) return fail(inv, 'notFound');
  if (f.where === 'equipped') {
    return okr({ ...inv, loadout: { ...inv.loadout, [f.item.slot]: null } }, [{ type: 'removed', item: f.item, from: 'equipped' }]);
  }
  const c = f.where;
  return okr({ ...inv, [c]: inv[c].filter((x) => x.uid !== uid) }, [{ type: 'removed', item: f.item, from: c }]);
}

/**
 * Equip an item from pack or stash. If the slot is occupied the old item takes the new item's
 * place in the same container and index (a swap), so equipping never fails for capacity.
 */
export function equip(inv: Inventory, uid: string): InvResult {
  const f = findItem(inv, uid);
  if (!f) return fail(inv, 'notFound');
  if (f.where === 'equipped') return okr(inv, []);
  const slot: ItemSlot = f.item.slot;
  const old = inv.loadout[slot];
  const c = f.where;
  const list = inv[c].slice();
  if (old) list[f.index] = old;
  else list.splice(f.index, 1);
  return okr(
    { ...inv, [c]: list, loadout: { ...inv.loadout, [slot]: f.item } },
    [{ type: 'equipped', item: f.item, replaced: old }],
  );
}

export function unequip(inv: Inventory, slot: ItemSlot, to: Container = 'pack'): InvResult {
  const it = inv.loadout[slot];
  if (!it) return fail(inv, 'slotEmpty');
  if (isFull(inv, to)) return fail(inv, to === 'pack' ? 'packFull' : 'stashFull');
  return okr(
    { ...inv, [to]: [...inv[to], it], loadout: { ...inv.loadout, [slot]: null } },
    [{ type: 'unequipped', item: it }, { type: 'moved', item: it, from: 'equipped', to }],
  );
}

/** Move between pack and stash (hub only — the caller enforces location). */
export function moveItem(inv: Inventory, uid: string, to: Container): InvResult {
  const f = findItem(inv, uid);
  if (!f) return fail(inv, 'notFound');
  if (f.where === to) return okr(inv, []);
  if (f.where === 'equipped') return unequip(inv, f.item.slot, to);
  if (isFull(inv, to)) return fail(inv, to === 'pack' ? 'packFull' : 'stashFull');
  const from = f.where;
  return okr(
    { ...inv, [from]: inv[from].filter((x) => x.uid !== uid), [to]: [...inv[to], f.item] },
    [{ type: 'moved', item: f.item, from, to }],
  );
}

/** Swap two items' positions within/between containers (drag & drop). */
export function swapPositions(inv: Inventory, uidA: string, uidB: string): InvResult {
  const a = findItem(inv, uidA);
  const b = findItem(inv, uidB);
  if (!a || !b) return fail(inv, 'notFound');
  if (a.where === 'equipped' || b.where === 'equipped') {
    const other = a.where === 'equipped' ? b : a;
    const eq = a.where === 'equipped' ? a : b;
    if (other.item.slot !== eq.item.slot) return fail(inv, 'wrongSlot');
    return equip(inv, other.item.uid);
  }
  const next: Inventory = { ...inv, pack: inv.pack.slice(), stash: inv.stash.slice() };
  next[a.where as Container][a.index] = b.item;
  next[b.where as Container][b.index] = a.item;
  return okr(next, [{ type: 'moved', item: a.item, from: a.where, to: b.where }, { type: 'moved', item: b.item, from: b.where, to: a.where }]);
}

// ---------------------------------------------------------------- salvage

export interface SalvageYield {
  scrap: number;
  materials: Materials;
}

const SALVAGE_TABLE: Record<Rarity, { scrap: number; slag: number; filament: number; emberglass: number }> = {
  common: { scrap: 3, slag: 2, filament: 0, emberglass: 0 },
  uncommon: { scrap: 6, slag: 3, filament: 1, emberglass: 0 },
  rare: { scrap: 12, slag: 3, filament: 3, emberglass: 0 },
  relic: { scrap: 25, slag: 0, filament: 3, emberglass: 2 },
  ascendant: { scrap: 50, slag: 0, filament: 4, emberglass: 5 },
};

/** Materials + Scrap from salvaging. Upgraded items refund part of their upgrade materials. */
export function salvageYield(item: ItemInstance): SalvageYield {
  const t = SALVAGE_TABLE[item.rarity];
  const lvl = item.level;
  const ilvlMult = 1 + 0.1 * ((item.ilvl ?? 1) - 1);
  return {
    scrap: Math.round(t.scrap * ilvlMult),
    materials: {
      slag: t.slag + 2 * lvl,
      filament: t.filament + Math.floor(lvl / 2),
      emberglass: t.emberglass + (lvl >= 4 ? 1 : 0),
    },
  };
}

/** Salvage an item from pack or stash (equipped items must be unequipped first). */
export function salvage(inv: Inventory, uid: string): InvResult & { yield?: SalvageYield } {
  const f = findItem(inv, uid);
  if (!f) return fail(inv, 'notFound');
  if (f.where === 'equipped') return fail(inv, 'wrongSlot');
  const y = salvageYield(f.item);
  const c = f.where;
  return {
    ok: true,
    inv: { ...inv, [c]: inv[c].filter((x) => x.uid !== uid) },
    events: [{ type: 'salvaged', item: f.item, yield: y }],
    yield: y,
  };
}

export function addMaterials(a: Materials, b: Partial<Materials>): Materials {
  return { slag: a.slag + (b.slag ?? 0), filament: a.filament + (b.filament ?? 0), emberglass: a.emberglass + (b.emberglass ?? 0) };
}

// ---------------------------------------------------------------- sort & filter

export type SortKey = 'rarity' | 'slot' | 'level' | 'name' | 'ilvl';
const SLOT_ORDER: Record<ItemSlot, number> = { weapon: 0, armor: 1, charm: 2 };

/** Stable sort; ties fall back to rarity desc, then name. Returns a new array. */
export function sortItems(items: readonly ItemInstance[], by: SortKey = 'rarity'): ItemInstance[] {
  const key = (it: ItemInstance): Array<number | string> => {
    const r = -rarityIndex(it.rarity);
    switch (by) {
      case 'slot': return [SLOT_ORDER[it.slot], r, itemName(it)];
      case 'level': return [-it.level, r, itemName(it)];
      case 'ilvl': return [-(it.ilvl ?? 1), r, itemName(it)];
      case 'name': return [itemName(it), r];
      default: return [r, SLOT_ORDER[it.slot], itemName(it)];
    }
  };
  return items
    .map((it, i) => ({ it, i, k: key(it) }))
    .sort((a, b) => {
      for (let j = 0; j < a.k.length; j++) {
        if (a.k[j] < b.k[j]) return -1;
        if (a.k[j] > b.k[j]) return 1;
      }
      return a.i - b.i;
    })
    .map((x) => x.it);
}

export interface ItemFilter {
  slot?: ItemSlot;
  minRarity?: Rarity;
  archetype?: string;
  hasRelicMod?: boolean;
}

export function filterItems(items: readonly ItemInstance[], f: ItemFilter): ItemInstance[] {
  return items.filter((it) => {
    if (f.slot && it.slot !== f.slot) return false;
    if (f.minRarity && rarityIndex(it.rarity) < rarityIndex(f.minRarity)) return false;
    if (f.archetype && getBase(it.baseId).archetype !== f.archetype) return false;
    if (f.hasRelicMod && !it.mods.some((m) => m.id.startsWith('relic_') || m.id.startsWith('asc_'))) return false;
    return true;
  });
}
