/**
 * Item modifier pool, rarity rules and item-level scaling.
 *
 * A rolled modifier is stored as `{ id, value, tier }` (shared Modifier). `value` is the raw rolled magnitude
 * BEFORE the item's upgrade-level growth (see systems/items.ts effectiveModValue).
 * `display` decides how `value` reads: 'pct' → ×100 with %, 'flat' → integer, 'sec' → seconds.
 */
import type { ItemSlot, PlanetId, Rarity, StatChange, TriggerEffect } from '../systems/types';
import { planetIndex } from '../systems/types';

export type ModKind = 'stat' | 'relic' | 'ascendant';

export interface ModTier {
  tier: 1 | 2 | 3;
  /** minimum item level for this tier to roll */
  minIlvl: number;
  min: number;
  max: number;
  weight: number;
}

export interface ModDef {
  id: string;
  kind: ModKind;
  slots: ItemSlot[];
  /** no two mods of the same group on one item */
  group: string;
  weight: number;
  /** "{v}" is replaced by the formatted value */
  text: string;
  display: 'pct' | 'flat' | 'sec';
  /** rounding step for rolled values */
  step: number;
  tiers: ModTier[];
  stats?: (v: number) => StatChange[];
  trigger?: (v: number) => TriggerEffect;
  /** false = value does not grow with upgrade level (e.g. a cooldown) */
  scales?: boolean;
}

/** Tier gates: T1 everywhere, T2 from late Ashkar boss / Ulun, T3 from Verge. */
export const TIER_MIN_ILVL = { 1: 1, 2: 4, 3: 8 } as const;
const TIER_WEIGHT = { 1: 3, 2: 4, 3: 4 } as const;

function tiers(t1: [number, number], t2: [number, number], t3: [number, number]): ModTier[] {
  return ([t1, t2, t3] as const).map((r, i) => {
    const tier = (i + 1) as 1 | 2 | 3;
    return { tier, minIlvl: TIER_MIN_ILVL[tier], min: r[0], max: r[1], weight: TIER_WEIGHT[tier] };
  });
}

const stat = (
  id: string, slots: ItemSlot[], text: string, display: ModDef['display'], step: number, weight: number,
  t: ModTier[], stats: (v: number) => StatChange[], group = id,
): ModDef => ({ id, kind: 'stat', slots, group, weight, text, display, step, tiers: t, stats });

const one = (s: StatChange['stat'], op: StatChange['op'], sign = 1) => (v: number): StatChange[] =>
  [{ stat: s, op, value: v * sign }];

export const STAT_MODS: ModDef[] = [
  stat('dmg_all', ['weapon', 'charm'], '+{v} Damage', 'pct', 0.01, 7,
    tiers([0.04, 0.07], [0.08, 0.11], [0.12, 0.16]), one('damageMult', 'inc')),
  stat('dmg_light', ['weapon'], '+{v} Primary Damage', 'pct', 0.01, 10,
    tiers([0.06, 0.1], [0.11, 0.16], [0.17, 0.24]), one('lightMult', 'inc')),
  stat('dmg_heavy', ['weapon'], '+{v} Alt-Fire Damage', 'pct', 0.01, 10,
    tiers([0.06, 0.1], [0.11, 0.16], [0.17, 0.24]), one('heavyMult', 'inc')),
  stat('dmg_special', ['weapon', 'charm'], '+{v} Core Ability Damage', 'pct', 0.01, 9,
    tiers([0.08, 0.12], [0.13, 0.19], [0.2, 0.28]), one('specialMult', 'inc')),
  stat('atk_speed', ['weapon'], '+{v} Handling', 'pct', 0.01, 7,
    tiers([0.03, 0.05], [0.06, 0.08], [0.09, 0.12]), one('attackSpeed', 'inc')),
  stat('crit_chance', ['weapon', 'charm'], '+{v} Crit Chance', 'pct', 0.01, 8,
    tiers([0.02, 0.03], [0.04, 0.05], [0.06, 0.08]), one('critChance', 'flat')),
  stat('crit_mult', ['weapon', 'charm'], '+{v} Crit Damage', 'pct', 0.01, 7,
    tiers([0.1, 0.18], [0.2, 0.3], [0.32, 0.45]), one('critMult', 'flat')),
  stat('burn_chance', ['weapon', 'charm'], '+{v} Burn Chance', 'pct', 0.01, 6,
    tiers([0.04, 0.07], [0.08, 0.11], [0.12, 0.16]), one('statusChance.burn', 'flat')),
  stat('shock_chance', ['weapon', 'charm'], '+{v} Shock Chance', 'pct', 0.01, 6,
    tiers([0.04, 0.07], [0.08, 0.11], [0.12, 0.16]), one('statusChance.shock', 'flat')),
  stat('rend_chance', ['weapon', 'charm'], '+{v} Rend Chance', 'pct', 0.01, 6,
    tiers([0.04, 0.07], [0.08, 0.11], [0.12, 0.16]), one('statusChance.rend', 'flat')),
  stat('slow_chance', ['weapon', 'charm'], '+{v} Slow Chance', 'pct', 0.01, 6,
    tiers([0.04, 0.07], [0.08, 0.11], [0.12, 0.16]), one('statusChance.slow', 'flat')),
  stat('status_power', ['armor', 'charm'], '+{v} Status Potency', 'pct', 0.01, 6,
    tiers([0.06, 0.1], [0.11, 0.16], [0.17, 0.24]), one('statusPower', 'inc')),
  stat('boss_dmg', ['weapon', 'charm'], '+{v} Damage to Wardens', 'pct', 0.01, 5,
    tiers([0.06, 0.1], [0.11, 0.16], [0.17, 0.24]), one('bossDamage', 'inc')),
  stat('life_on_kill', ['weapon', 'armor'], '+{v} HP on Kill', 'flat', 1, 5,
    tiers([1, 2], [2, 3], [3, 5]), one('lifeOnKill', 'flat')),
  stat('ember_gain', ['weapon', 'charm'], '+{v} Ember Gain', 'pct', 0.01, 6,
    tiers([0.06, 0.1], [0.11, 0.16], [0.17, 0.24]), one('emberGain', 'inc')),
  stat('ember_max', ['armor', 'charm'], '+{v} Max Ember', 'flat', 1, 4,
    tiers([8, 12], [13, 20], [21, 30]), one('emberMax', 'flat')),
  stat('max_hp', ['armor', 'charm'], '+{v} Max HP', 'flat', 1, 10,
    tiers([8, 14], [15, 24], [25, 38]), one('maxHp', 'flat')),
  stat('max_hp_pct', ['armor'], '+{v} Max HP', 'pct', 0.01, 5,
    tiers([0.04, 0.06], [0.07, 0.09], [0.1, 0.13]), one('maxHp', 'inc')),
  stat('armor_flat', ['armor'], '+{v} Armor', 'pct', 0.01, 9,
    tiers([0.02, 0.03], [0.04, 0.05], [0.06, 0.08]), one('armor', 'flat')),
  stat('move_speed', ['armor', 'charm'], '+{v} Move Speed', 'pct', 0.01, 7,
    tiers([0.03, 0.05], [0.06, 0.08], [0.09, 0.11]), one('moveSpeed', 'inc')),
  stat('dash_cd', ['armor', 'charm'], '-{v} Dash Cooldown', 'pct', 0.01, 6,
    tiers([0.05, 0.08], [0.09, 0.12], [0.13, 0.17]), one('dashCooldown', 'inc', -1)),
  stat('scrap_find', ['armor', 'charm'], '+{v} Scrap Find', 'pct', 0.01, 5,
    tiers([0.08, 0.12], [0.13, 0.2], [0.21, 0.3]), one('scrapFind', 'inc')),
  stat('heat_cap', ['weapon', 'charm'], '+{v} Heat Capacity', 'pct', 0.01, 8,
    tiers([0.08, 0.12], [0.13, 0.19], [0.2, 0.28]), one('heatCapacity', 'inc')),
  stat('cooling', ['weapon', 'armor', 'charm'], '+{v} Cooling', 'pct', 0.01, 7,
    tiers([0.08, 0.12], [0.13, 0.19], [0.2, 0.28]), one('coolRate', 'inc')),
  stat('fire_rate', ['weapon'], '+{v} Fire Rate', 'pct', 0.01, 7,
    tiers([0.04, 0.06], [0.07, 0.1], [0.11, 0.15]), one('fireRate', 'inc')),
  stat('accuracy', ['weapon'], '-{v} Spread', 'pct', 0.01, 5,
    tiers([0.08, 0.12], [0.13, 0.18], [0.19, 0.25]), one('spread', 'inc', -1)),
  stat('velocity', ['weapon'], '+{v} Projectile Speed', 'pct', 0.01, 4,
    tiers([0.08, 0.12], [0.13, 0.2], [0.21, 0.3]), one('projectileSpeed', 'inc')),
  stat('pierce', ['weapon'], '+{v} Pierce', 'flat', 1, 2,
    tiers([1, 1], [1, 1], [1, 2]), one('pierce', 'flat')),
  stat('melee_dmg', ['armor', 'charm'], '+{v} Breaker Damage', 'pct', 0.01, 5,
    tiers([0.1, 0.15], [0.16, 0.24], [0.25, 0.35]), one('meleeMult', 'inc')),
  stat('luck', ['charm'], '+{v} Fortune', 'pct', 0.01, 3,
    tiers([0.04, 0.06], [0.07, 0.1], [0.11, 0.15]), one('luck', 'flat')),
];

// ---------------------------------------------------------------- relic mods (build-defining triggers)

const relic = (
  id: string, slots: ItemSlot[], text: string, display: ModDef['display'], step: number,
  t: ModTier[], trigger: (v: number) => TriggerEffect, stats?: (v: number) => StatChange[],
): ModDef => ({ id, kind: 'relic', slots, group: 'relic', weight: 10, text, display, step, tiers: t, trigger, stats });

export const RELIC_MODS: ModDef[] = [
  relic('relic_cinderstep', ['armor', 'charm'], 'Dashing through enemies applies {v} Burn', 'flat', 1,
    tiers([1, 1], [2, 2], [2, 3]),
    (v) => ({ on: 'dash', effect: 'applyStatus', params: { status: 'burn', stacks: v, target: 'path' } })),
  relic('relic_stormcrown', ['weapon', 'charm'], 'Critical hits arc lightning to {v} enemies', 'flat', 1,
    tiers([2, 2], [2, 3], [3, 4]),
    (v) => ({ on: 'crit', effect: 'chain', cooldown: 0.3,
      params: { jumps: v, damage: 0.4, range: 72, damageType: 'arc', status: 'shock' } })),
  relic('relic_emberheart', ['weapon'], 'Alt-fire hits release {v} burning embers', 'flat', 1,
    tiers([3, 3], [3, 4], [4, 5]),
    (v) => ({ on: 'heavy', effect: 'projectileBurst', cooldown: 0.5,
      params: { count: v, damage: 0.3, speed: 180, damageType: 'fire', status: 'burn', stacks: 1 } })),
  relic('relic_bloodprice', ['weapon', 'charm'], 'Crits on Rended enemies burst for {v} damage', 'pct', 0.05,
    tiers([0.4, 0.5], [0.5, 0.7], [0.7, 0.9]),
    (v) => ({ on: 'crit', effect: 'explode', params: { damage: v, radius: 36, damageType: 'physical', requireStatus: 'rend' } })),
  relic('relic_bastion', ['armor', 'charm'], 'Perfect dodges grant a {v} HP shield', 'flat', 1,
    tiers([10, 14], [15, 20], [21, 28]),
    (v) => ({ on: 'perfectDodge', effect: 'shield', params: { amount: v, duration: 5, max: v * 2 } })),
  relic('relic_zealot', ['weapon', 'charm'], 'Core abilities grant {v} Damage for 4s', 'pct', 0.01,
    tiers([0.12, 0.16], [0.17, 0.22], [0.23, 0.3]),
    (v) => ({ on: 'special', effect: 'damageBuff', params: { stat: 'all', mult: v, duration: 4 } })),
  relic('relic_rimefall', ['armor'], 'Taking damage releases a Slowing shockwave ({v}s cooldown)', 'flat', 1,
    tiers([8, 8], [6, 7], [5, 5]),
    (v) => ({ on: 'damaged', effect: 'shockwave', cooldown: v,
      params: { damage: 0.3, radius: 64, knockback: 160, status: 'slow', stacks: 2 } })),
  // (rimefall's value is a cooldown: see scales=false below)
  relic('relic_tinderbox', ['charm', 'weapon'], 'Applying a status grants {v} Ember', 'flat', 1,
    tiers([2, 3], [3, 4], [4, 6]),
    (v) => ({ on: 'statusApplied', effect: 'gainEmber', cooldown: 0.25, params: { amount: v } })),
  relic('relic_huntersmark', ['armor', 'charm'], 'Kills grant {v} Move Speed for 3s', 'pct', 0.01,
    tiers([0.12, 0.16], [0.17, 0.22], [0.23, 0.3]),
    (v) => ({ on: 'kill', effect: 'haste', params: { moveSpeed: v, attackSpeed: 0, duration: 3 } })),
  relic('relic_gravesong', ['weapon'], 'Killing a Slowed enemy collapses nearby foes inward ({v} damage)', 'pct', 0.05,
    tiers([0.3, 0.4], [0.4, 0.55], [0.55, 0.75]),
    (v) => ({ on: 'kill', effect: 'shockwave',
      params: { damage: v, radius: 72, knockback: -180, status: 'slow', stacks: 1, requireStatus: 'slow' } })),
  relic('relic_ventcrown', ['weapon', 'charm'], 'Perfect vents grant {v} Damage for 4s', 'pct', 0.01,
    tiers([0.15, 0.2], [0.2, 0.26], [0.26, 0.34]),
    (v) => ({ on: 'perfectVent', effect: 'damageBuff', params: { stat: 'all', mult: v, duration: 4 } })),
];

// ---------------------------------------------------------------- ascendant-only mods (stronger, often with a price)

const asc = (
  id: string, slots: ItemSlot[], text: string, display: ModDef['display'], step: number,
  t: ModTier[], trigger?: (v: number) => TriggerEffect, stats?: (v: number) => StatChange[],
): ModDef => ({ id, kind: 'ascendant', slots, group: 'ascendant', weight: 10, text, display, step, tiers: t, trigger, stats });

export const ASCENDANT_MODS: ModDef[] = [
  asc('asc_suneater', ['weapon', 'charm'], 'Burning enemies erupt on death, spreading {v} Burn', 'flat', 1,
    tiers([2, 2], [3, 3], [3, 4]),
    (v) => ({ on: 'kill', effect: 'explode',
      params: { damage: 0.5, radius: 56, damageType: 'fire', status: 'burn', stacks: v, requireStatus: 'burn' } })),
  asc('asc_thunderthrone', ['weapon', 'charm'], 'Shocking an enemy discharges {v} damage around it', 'pct', 0.05,
    tiers([0.5, 0.6], [0.6, 0.8], [0.8, 1.0]),
    (v) => ({ on: 'statusApplied', effect: 'detonateStatus', cooldown: 0.4,
      params: { status: 'shock', ifApplied: 'shock', damagePerStack: v, radius: 48, consume: 0, damageType: 'arc' } })),
  asc('asc_redeclipse', ['weapon', 'charm'], '+{v} Crit Damage, but -20% Max HP', 'pct', 0.01,
    tiers([0.6, 0.7], [0.7, 0.85], [0.85, 1.0]), undefined,
    (v) => [{ stat: 'critMult', op: 'flat', value: v }, { stat: 'maxHp', op: 'more', value: -0.2 }]),
  asc('asc_eventhorizon', ['weapon'], 'Core abilities open a gravity well that pulls and Slows ({v} damage)', 'pct', 0.05,
    tiers([0.4, 0.5], [0.5, 0.7], [0.7, 0.9]),
    (v) => ({ on: 'special', effect: 'shockwave',
      params: { damage: v, radius: 96, knockback: -240, status: 'slow', stacks: 3 } })),
  asc('asc_unbroken', ['armor'], 'Taking damage grants a {v} HP shield (6s cooldown), but -12% Move Speed', 'flat', 1,
    tiers([15, 18], [19, 24], [25, 32]),
    (v) => ({ on: 'damaged', effect: 'shield', cooldown: 6, params: { amount: v, duration: 6, max: v } }),
    () => [{ stat: 'moveSpeed', op: 'more', value: -0.12 }]),
  asc('asc_glasschoir', ['charm', 'armor'], '+{v} Damage, but -30% Max HP', 'pct', 0.01,
    tiers([0.25, 0.3], [0.3, 0.36], [0.36, 0.45]), undefined,
    (v) => [{ stat: 'damageMult', op: 'more', value: v }, { stat: 'maxHp', op: 'more', value: -0.3 }]),
  asc('asc_phoenixwake', ['armor', 'charm'], 'Dashes leave a fire trail and refund {v} Ember', 'flat', 1,
    tiers([6, 8], [8, 10], [10, 14]),
    (v) => ({ on: 'dashEnd', effect: 'gainEmber', params: { amount: v, trail: 'fire' } })),
];

RELIC_MODS.find((m) => m.id === 'relic_rimefall')!.scales = false;

export const ALL_MODS: ModDef[] = [...STAT_MODS, ...RELIC_MODS, ...ASCENDANT_MODS];
export const MOD_DEFS: Record<string, ModDef> = Object.fromEntries(ALL_MODS.map((m) => [m.id, m]));

export function getModDef(id: string): ModDef {
  const m = MOD_DEFS[id];
  if (!m) throw new Error(`unknown modifier: ${id}`);
  return m;
}

// ---------------------------------------------------------------- rarity rules

export interface RarityRule {
  /** regular stat mods */
  minMods: number;
  maxMods: number;
  relicMods: number;
  ascendantMods: number;
  /** added to the max tier allowed by ilvl (ascendant rolls at the top) */
  tierBias: number;
  /** min fraction of the tier range for rolled values (0 = full range) */
  quality: number;
}

export const RARITY_RULES: Record<Rarity, RarityRule> = {
  common: { minMods: 0, maxMods: 1, relicMods: 0, ascendantMods: 0, tierBias: 0, quality: 0 },
  uncommon: { minMods: 1, maxMods: 2, relicMods: 0, ascendantMods: 0, tierBias: 0, quality: 0 },
  rare: { minMods: 2, maxMods: 3, relicMods: 0, ascendantMods: 0, tierBias: 0, quality: 0.15 },
  relic: { minMods: 3, maxMods: 3, relicMods: 1, ascendantMods: 0, tierBias: 0, quality: 0.3 },
  ascendant: { minMods: 3, maxMods: 3, relicMods: 0, ascendantMods: 1, tierBias: 1, quality: 0.5 },
};

/** Total mods on an item of this rarity (min, max). */
export function modCountRange(r: Rarity): [number, number] {
  const rule = RARITY_RULES[r];
  const extra = rule.relicMods + rule.ascendantMods;
  return [rule.minMods + extra, rule.maxMods + extra];
}

// ---------------------------------------------------------------- item level

export type LootSourceKind = 'enemy' | 'elite' | 'chest' | 'boss' | 'secret' | 'shop' | 'craft';

/**
 * Item level by planet and floor: Ashkar 1–4, Ulun 5–8, Verge 9–12.
 * floor 0/1 = explore floors, floor 2 = boss floor; bosses and secrets add +1.
 */
export function itemLevelFor(planet: PlanetId, floor: number, source: LootSourceKind = 'enemy'): number {
  const base = planetIndex(planet) * 4 + 1 + Math.max(0, Math.min(2, floor));
  const bonus = source === 'boss' || source === 'secret' ? 1 : 0;
  return Math.min(12, base + bonus);
}

export const MAX_ILVL = 12;

// ---------------------------------------------------------------- formatting

export function formatModNumber(def: ModDef, v: number): string {
  switch (def.display) {
    case 'pct': {
      const p = Math.round(v * 1000) / 10;
      return `${Number.isInteger(p) ? p.toFixed(0) : p.toFixed(1)}%`;
    }
    case 'sec':
      return `${v.toFixed(1)}s`;
    default:
      return `${Math.round(v)}`;
  }
}

/** e.g. formatModText('dmg_heavy', 0.12) → "+12% Heavy Damage" */
export function formatModText(id: string, value: number): string {
  const def = getModDef(id);
  return def.text.replace('{v}', formatModNumber(def, value));
}
