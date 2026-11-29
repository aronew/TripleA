/**
 * Item generation and per-item helpers (names, stat changes, triggers, weapon info).
 */
import { BASES_BY_SLOT, getBase, ITEM_BASES, type GunProfile, type ItemBase } from '../data/items';
import {
  ALL_MODS, getModDef, MAX_ILVL, MOD_DEFS, RARITY_RULES, formatModText, type ModDef, type ModKind, type ModTier,
} from '../data/modifiers';
import { makeUid, randInt, weightedPick, type Rng } from './rng';
import type {
  ItemInstance, ItemSlot, Rarity, StatChange, TriggerEffect, WeaponArchetype,
} from './types';
import type { Modifier } from '../shared/types';

export const MAX_UPGRADE_LEVEL = 5;

/** Upgrade growth: mod values +10% per level, positive implicits +10% per level, weapon damage +6% per level. */
export const UPGRADE_MOD_GROWTH = 0.1;
export const UPGRADE_WEAPON_GROWTH = 0.06;
/** Item level growth: positive implicits +5% per ilvl above 1, weapon damage +5% per ilvl above 1. */
export const ILVL_IMPLICIT_GROWTH = 0.05;
export const ILVL_WEAPON_GROWTH = 0.05;

export interface RollItemOptions {
  ilvl: number;
  rarity: Rarity;
  slot?: ItemSlot;
  baseId?: string;
  /** unlock keys available (e.g. 'weapon:glaive'); bases with an unmet `unlock` are skipped */
  unlocks?: readonly string[];
}

export function isBaseUnlocked(base: ItemBase, unlocks: readonly string[] | undefined): boolean {
  return !base.unlock || (unlocks ?? []).includes(base.unlock);
}

export function pickBase(rng: Rng, slot: ItemSlot | undefined, unlocks?: readonly string[]): ItemBase {
  const s: ItemSlot = slot ?? (weightedPick(rng, ['weapon', 'armor', 'charm'] as ItemSlot[],
    (x) => (x === 'weapon' ? 4 : x === 'armor' ? 3 : 3)) as ItemSlot);
  const pool = BASES_BY_SLOT[s].filter((b) => isBaseUnlocked(b, unlocks));
  const base = weightedPick(rng, pool, (b) => b.dropWeight);
  if (!base) throw new Error(`no unlocked bases for slot ${s}`);
  return base;
}

/** Highest tier available at ilvl (+bias), and the eligible tiers. */
function eligibleTiers(def: ModDef, ilvl: number, bias: number): ModTier[] {
  const n = Math.max(1, def.tiers.filter((t) => t.minIlvl <= ilvl).length);
  if (bias <= 0) return def.tiers.slice(0, n);
  // biased rarities (ascendant) roll only at `bias` tiers above the ilvl gate, capped at the top tier
  return [def.tiers[Math.min(def.tiers.length, n + bias) - 1]];
}

function roundStep(v: number, step: number): number {
  const r = Math.round(v / step) * step;
  return Number(r.toFixed(4));
}

export function rollModValue(rng: Rng, def: ModDef, tier: ModTier, quality = 0): number {
  const lo = tier.min + (tier.max - tier.min) * quality;
  const v = lo + rng.next() * (tier.max - lo);
  return Math.min(tier.max, Math.max(tier.min, roundStep(v, def.step)));
}

export function rollMod(
  rng: Rng, slot: ItemSlot, kind: ModKind, ilvl: number, exclude: ReadonlySet<string>, rarity: Rarity = 'rare',
): Modifier | null {
  const rule = RARITY_RULES[rarity];
  const pool = ALL_MODS.filter((m) => m.kind === kind && m.slots.includes(slot) && !exclude.has(m.group) && !exclude.has(m.id));
  const def = weightedPick(rng, pool, (m) => m.weight);
  if (!def) return null;
  const tiers = eligibleTiers(def, ilvl, rule.tierBias);
  const tier = weightedPick(rng, tiers, (t) => t.weight) ?? tiers[0];
  return { id: def.id, value: rollModValue(rng, def, tier, rule.quality), tier: tier.tier };
}

/** Roll a complete item. Deterministic for a given rng state. */
export function rollItem(rng: Rng, opts: RollItemOptions): ItemInstance {
  const base = opts.baseId ? getBase(opts.baseId) : pickBase(rng, opts.slot, opts.unlocks);
  const ilvl = Math.max(1, Math.min(MAX_ILVL, Math.round(opts.ilvl)));
  const rule = RARITY_RULES[opts.rarity];
  const mods: Modifier[] = [];
  const used = new Set<string>();
  const add = (kind: ModKind) => {
    const m = rollMod(rng, base.slot, kind, ilvl, used, opts.rarity);
    if (m) {
      mods.push(m);
      used.add(getModDef(m.id).group);
    }
  };
  for (let i = 0; i < rule.relicMods; i++) add('relic');
  for (let i = 0; i < rule.ascendantMods; i++) add('ascendant');
  const n = randInt(rng, rule.minMods, rule.maxMods);
  for (let i = 0; i < n; i++) add('stat');
  return { uid: makeUid(rng), baseId: base.id, slot: base.slot, rarity: opts.rarity, level: 0, mods, ilvl };
}

/** A plain common item with no mods (starter kit, tests). */
export function makeBasicItem(baseId: string, uid: string, ilvl = 1): ItemInstance {
  const base = getBase(baseId);
  return { uid, baseId, slot: base.slot, rarity: 'common', level: 0, mods: [], ilvl };
}

// ---------------------------------------------------------------- per-item values

export function effectiveModValue(mod: Modifier, level: number): number {
  const def = MOD_DEFS[mod.id];
  if (!def || def.scales === false) return mod.value;
  return Number((mod.value * (1 + UPGRADE_MOD_GROWTH * level)).toFixed(4));
}

function implicitScale(item: ItemInstance): number {
  return 1 + ILVL_IMPLICIT_GROWTH * ((item.ilvl ?? 1) - 1) + UPGRADE_MOD_GROWTH * item.level;
}

export function scaledImplicits(item: ItemInstance): StatChange[] {
  const base = getBase(item.baseId);
  const k = implicitScale(item);
  return base.implicits.map((c) => ({
    ...c,
    // penalties do not grow; bonuses do
    value: c.value > 0 ? Number((c.value * k).toFixed(4)) : c.value,
  }));
}

export interface WeaponInfo {
  archetype: WeaponArchetype;
  /** gun base profile (fire rate, heat per shot, spread, projectile speed, pellets, pierce) */
  gun: GunProfile;
  /** final weapon damage multiplier (base × ilvl × upgrade) */
  damage: number;
  speed: number;
}

export function weaponInfo(item: ItemInstance | null): WeaponInfo {
  if (!item) return { archetype: 'carbine', damage: 0.8, speed: 1, gun: getBase('carbine_ash').gun! }; // fallback
  const base = getBase(item.baseId);
  const damage = (base.damage ?? 1) * (1 + ILVL_WEAPON_GROWTH * ((item.ilvl ?? 1) - 1)) * (1 + UPGRADE_WEAPON_GROWTH * item.level);
  return { archetype: base.archetype ?? 'carbine', damage: Number(damage.toFixed(4)), speed: base.speed ?? 1, gun: base.gun ?? getBase('carbine_ash').gun! };
}

/** All stat changes an item contributes (implicits, weapon base, mods). */
export function itemStatChanges(item: ItemInstance): StatChange[] {
  const out = scaledImplicits(item);
  if (item.slot === 'weapon') {
    const w = weaponInfo(item);
    out.push({ stat: 'damageMult', op: 'more', value: w.damage - 1 });
    out.push({ stat: 'fireRate', op: 'more', value: w.speed - 1 });
  }
  for (const m of item.mods) {
    const def = MOD_DEFS[m.id];
    if (def?.stats) out.push(...def.stats(effectiveModValue(m, item.level)));
  }
  return out;
}

export interface ItemTrigger extends TriggerEffect {
  /** where the trigger came from: `item:<uid>:<modId>` */
  source: string;
}

export function itemTriggers(item: ItemInstance): ItemTrigger[] {
  const out: ItemTrigger[] = [];
  for (const m of item.mods) {
    const def = MOD_DEFS[m.id];
    if (def?.trigger) out.push({ ...def.trigger(effectiveModValue(m, item.level)), source: `item:${item.uid}:${m.id}` });
  }
  return out;
}

export function itemName(item: ItemInstance): string {
  const base = ITEM_BASES[item.baseId];
  const name = base ? base.name : item.baseId;
  return item.level > 0 ? `${name} +${item.level}` : name;
}

export function modLine(mod: Modifier, level: number): string {
  return formatModText(mod.id, effectiveModValue(mod, level));
}

export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  relic: 'Relic',
  ascendant: 'Ascendant',
};
