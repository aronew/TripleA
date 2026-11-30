/**
 * Loot: drop tables per planet/floor/source, rarity weighting with luck and pity, currencies.
 *
 * Currencies: Scrap (run currency; banked on return, lost on death), Ash (meta, always kept),
 * Cores (boss drops, always kept), Materials (from salvage; see inventory.ts).
 */
import { itemLevelFor, type LootSourceKind } from '../data/modifiers';
import { rollItem } from './items';
import { chance, randInt, weightedPick, type Rng } from './rng';
import type { BossId, ItemInstance, LootState, PlanetId, Rarity } from './types';
import { planetIndex, RARITIES, rarityIndex } from './types';

export type ChestTier = 'common' | 'rare' | 'relic';

export type LootSource =
  | { kind: 'enemy'; enemyId?: string }
  | { kind: 'elite'; enemyId?: string }
  | { kind: 'chest'; tier: ChestTier }
  | { kind: 'boss'; bossId: BossId; firstKill?: boolean }
  | { kind: 'secret' };

export interface LootContext {
  planet: PlanetId;
  floor: number;
  /** StatBlock.scrapFind (default 1) */
  scrapFind?: number;
  /** StatBlock.luck (default 0) */
  luck?: number;
  /** save unlock keys, gates weapon bases */
  unlocks?: readonly string[];
  /** blueprint ids already owned (boss blueprint drops prefer new ones) */
  ownedBlueprints?: readonly string[];
}

export interface LootDrop {
  scrap: number;
  ash: number;
  cores: number;
  /** machine fragments for the Ash Core */
  fragments: number;
  items: ItemInstance[];
  blueprints: string[];
}

export const BASE_RARITY_WEIGHTS: Record<Rarity, number> = {
  common: 60,
  uncommon: 27,
  rare: 10,
  relic: 2.7,
  ascendant: 0.3,
};

/** After this many consecutive item drops below rare, the next is forced to rare+. */
export const PITY_THRESHOLD = 10;
/** Soft pity: rare+ weights grow by this per miss. */
export const SOFT_PITY_STEP = 0.08;
/** Ascendant cannot roll below this ilvl (except from bosses). */
export const ASCENDANT_MIN_ILVL = 3;

export const PLANET_LOOT_MULT: Record<PlanetId, number> = { ashkar: 1, ulun: 1.6, verge: 2.4 };

export const ITEM_DROP_CHANCE: Record<'enemy' | 'elite', number> = { enemy: 0.05, elite: 0.6 };

export const BOSS_BLUEPRINTS: Record<BossId, string[]> = {
  crucible_saint: ['bp_foundry_plating', 'bp_heartcoal', 'bp_anvil_kesh'],
  choir_engine: ['bp_undertow', 'bp_choirwire', 'bp_pilgrim_edge'],
  last_regent: ['bp_reliquary', 'bp_gravetooth'],
};

export const BOSS_CORE_NAME: Record<BossId, string> = {
  crucible_saint: 'Crucible Core',
  choir_engine: 'Choir Core',
  last_regent: 'Regent Core',
};

export function emptyLootState(): LootState {
  return { sinceRare: 0, drops: 0 };
}

function sourceKind(s: LootSource): LootSourceKind {
  return s.kind === 'chest' ? 'chest' : s.kind;
}

function minRarityFor(s: LootSource): Rarity {
  switch (s.kind) {
    case 'elite': return 'uncommon';
    case 'chest': return s.tier;
    case 'boss': return 'relic';
    case 'secret': return 'uncommon';
    default: return 'common';
  }
}

/**
 * Rarity weights after planet/floor shift, luck and soft pity.
 * Each tier step up multiplies by (planetShift × floorShift × (1 + luck)).
 */
export function rarityWeights(
  ctx: LootContext, opts: { minRarity?: Rarity; sinceRare?: number; source?: LootSourceKind } = {},
): Record<Rarity, number> {
  const shift = (1 + 0.2 * planetIndex(ctx.planet)) * (1 + 0.05 * Math.max(0, ctx.floor)) * (1 + Math.max(0, ctx.luck ?? 0));
  const min = rarityIndex(opts.minRarity ?? 'common');
  const soft = 1 + SOFT_PITY_STEP * Math.max(0, opts.sinceRare ?? 0);
  const ilvl = itemLevelFor(ctx.planet, ctx.floor, opts.source ?? 'enemy');
  const out = {} as Record<Rarity, number>;
  for (const r of RARITIES) {
    const i = rarityIndex(r);
    let w = BASE_RARITY_WEIGHTS[r] * Math.pow(shift, i);
    if (i >= 2) w *= soft;
    if (i < min) w = 0;
    if (r === 'ascendant' && ilvl < ASCENDANT_MIN_ILVL && opts.source !== 'boss') w = 0;
    out[r] = w;
  }
  return out;
}

export function rollRarity(
  rng: Rng, ctx: LootContext, opts: { minRarity?: Rarity; sinceRare?: number; source?: LootSourceKind } = {},
): Rarity {
  const w = rarityWeights(ctx, opts);
  return weightedPick(rng, RARITIES, (r) => w[r]) ?? 'common';
}

/** Roll one item, applying and updating pity. */
export function rollLootItem(
  rng: Rng, ctx: LootContext, state: LootState, minRarity: Rarity = 'common', source: LootSourceKind = 'enemy',
): { item: ItemInstance; state: LootState } {
  let min = minRarity;
  if (state.sinceRare >= PITY_THRESHOLD - 1 && rarityIndex(min) < rarityIndex('rare')) min = 'rare';
  const rarity = rollRarity(rng, ctx, { minRarity: min, sinceRare: state.sinceRare, source });
  const item = rollItem(rng, { ilvl: itemLevelFor(ctx.planet, ctx.floor, source), rarity, unlocks: ctx.unlocks });
  const isRarePlus = rarityIndex(rarity) >= rarityIndex('rare');
  return { item, state: { drops: state.drops + 1, sinceRare: isRarePlus ? 0 : state.sinceRare + 1 } };
}

function scrapAmount(rng: Rng, lo: number, hi: number, ctx: LootContext): number {
  const base = randInt(rng, lo, hi) * PLANET_LOOT_MULT[ctx.planet];
  return Math.max(0, Math.round(base * (ctx.scrapFind ?? 1)));
}

function ashAmount(rng: Rng, lo: number, hi: number, ctx: LootContext): number {
  return Math.round(randInt(rng, lo, hi) * PLANET_LOOT_MULT[ctx.planet]);
}

/** Roll everything a source drops. Pure: returns the new pity state. */
export function rollLoot(
  rng: Rng, source: LootSource, ctx: LootContext, state: LootState = emptyLootState(),
): { drop: LootDrop; state: LootState } {
  const drop: LootDrop = { scrap: 0, ash: 0, cores: 0, fragments: 0, items: [], blueprints: [] };
  let st = state;
  const kind = sourceKind(source);
  const addItem = (min: Rarity) => {
    const r = rollLootItem(rng, ctx, st, min, kind);
    drop.items.push(r.item);
    st = r.state;
  };

  switch (source.kind) {
    case 'enemy': {
      drop.scrap = scrapAmount(rng, 0, 2, ctx); // avg 1 (halved after the economy sim)
      if (chance(rng, 0.12)) drop.ash = ashAmount(rng, 1, 2, ctx);
      if (chance(rng, ITEM_DROP_CHANCE.enemy + 0.01 * planetIndex(ctx.planet))) addItem('common');
      break;
    }
    case 'elite': {
      drop.scrap = scrapAmount(rng, 8, 14, ctx);
      drop.ash = ashAmount(rng, 3, 5, ctx);
      drop.fragments = 1;
      if (chance(rng, ITEM_DROP_CHANCE.elite)) addItem(minRarityFor(source));
      break;
    }
    case 'chest': {
      const t = source.tier;
      drop.scrap = scrapAmount(rng, t === 'common' ? 10 : t === 'rare' ? 20 : 35, t === 'common' ? 18 : t === 'rare' ? 32 : 50, ctx);
      drop.ash = ashAmount(rng, t === 'common' ? 2 : t === 'rare' ? 5 : 10, t === 'common' ? 4 : t === 'rare' ? 8 : 15, ctx);
      addItem(t);
      if (t === 'relic') { addItem('uncommon'); drop.fragments = 1; }
      break;
    }
    case 'secret': {
      drop.scrap = scrapAmount(rng, 15, 25, ctx);
      drop.ash = ashAmount(rng, 5, 10, ctx);
      addItem('uncommon');
      break;
    }
    case 'boss': {
      drop.scrap = scrapAmount(rng, 40, 60, ctx);
      drop.ash = Math.round(50 * PLANET_LOOT_MULT[ctx.planet]) + (source.firstKill ? 40 : 0);
      drop.cores = 1 + (source.firstKill ? 1 : 0);
      drop.fragments = 4 + (source.firstKill ? 2 : 0);
      // guaranteed relic+; boss source lets ascendant roll even on low ilvl
      addItem('relic');
      if (chance(rng, 0.5)) addItem('rare');
      const owned = new Set(ctx.ownedBlueprints ?? []);
      const fresh = BOSS_BLUEPRINTS[source.bossId].filter((b) => !owned.has(b));
      if (fresh.length && (source.firstKill || chance(rng, 0.35))) {
        drop.blueprints.push(fresh[Math.floor(rng.next() * fresh.length)]);
      }
      break;
    }
  }
  return { drop, state: st };
}

/** Bonus for activating a floor's Circuit gate (taking the exit). */
export function floorClearReward(planet: PlanetId, floor: number): { ash: number; scrap: number; fragments: number } {
  const m = PLANET_LOOT_MULT[planet];
  return { ash: Math.round((10 + 5 * floor) * m), scrap: Math.round((15 + 10 * floor) * m), fragments: 1 };
}

export function mergeDrops(a: LootDrop, b: LootDrop): LootDrop {
  return {
    scrap: a.scrap + b.scrap,
    ash: a.ash + b.ash,
    cores: a.cores + b.cores,
    fragments: a.fragments + b.fragments,
    items: [...a.items, ...b.items],
    blueprints: [...a.blueprints, ...b.blueprints],
  };
}
