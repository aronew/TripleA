/**
 * Stat computation, comparison and tooltip text.
 *
 * STACKING RULES (per stat):
 *   value = (base + Σ flat) × Π_category (1 + Σ inc in that category) × Π (1 + more)
 *   - categories: gear (items), augment (run augments), meta (hearth upgrades)
 *   - 'inc' is additive within a category, multiplicative across categories
 *   - 'more' always multiplies independently (weapon base damage/speed, ascendant trade-offs)
 *   - then clamped (CLAMPS) and rounded where the stat is integral
 */
import { AUGMENT_DEFS } from '../data/augments';
import { getBase } from '../data/items';
import { META_DEFS } from '../data/meta';
import { MOD_DEFS } from '../data/modifiers';
import {
  itemName, itemStatChanges, itemTriggers, modLine, RARITY_LABEL, scaledImplicits, weaponInfo, type WeaponInfo,
} from './items';
import type {
  AugmentInstance, ItemInstance, Loadout, StatBlock, StatCategory, StatChange, StatKey, TriggerEffect,
} from './types';
import { STATUSES } from './types';

export function baseStats(): StatBlock {
  return {
    maxHp: 100,
    armor: 0,
    moveSpeed: 150,
    damageMult: 1,
    lightMult: 1,
    heavyMult: 1,
    specialMult: 1,
    attackSpeed: 1,
    critChance: 0.05,
    critMult: 1.75,
    dashCharges: 2,
    dashCooldown: 0.9,
    emberMax: 100,
    emberGain: 1,
    statusChance: { burn: 0, shock: 0, rend: 0, slow: 0 },
    statusPower: 1,
    lifeOnKill: 0,
    scrapFind: 1,
    bossDamage: 1,
    luck: 0,
    heatCapacity: 100,
    coolRate: 35,
    fireRate: 1,
    spread: 1,
    projectileSpeed: 1,
    pierce: 0,
    meleeMult: 1,
  };
}

export const STAT_KEYS: StatKey[] = [
  'maxHp', 'armor', 'moveSpeed', 'damageMult', 'lightMult', 'heavyMult', 'specialMult', 'attackSpeed',
  'critChance', 'critMult', 'dashCharges', 'dashCooldown', 'emberMax', 'emberGain',
  'statusChance.burn', 'statusChance.shock', 'statusChance.rend', 'statusChance.slow',
  'statusPower', 'lifeOnKill', 'scrapFind', 'bossDamage', 'luck',
  'heatCapacity', 'coolRate', 'fireRate', 'spread', 'projectileSpeed', 'pierce', 'meleeMult',
];

/** [min, max, integral?] */
export const CLAMPS: Record<StatKey, [number, number, boolean?]> = {
  maxHp: [1, 999, true],
  armor: [0, 0.6],
  moveSpeed: [80, 260],
  damageMult: [0.1, 10],
  lightMult: [0.1, 10],
  heavyMult: [0.1, 10],
  specialMult: [0.1, 10],
  attackSpeed: [0.5, 2],
  critChance: [0, 1],
  critMult: [1, 5],
  dashCharges: [1, 4, true],
  dashCooldown: [0.25, 3],
  emberMax: [20, 300, true],
  emberGain: [0.1, 5],
  'statusChance.burn': [0, 1],
  'statusChance.shock': [0, 1],
  'statusChance.rend': [0, 1],
  'statusChance.slow': [0, 1],
  statusPower: [0.1, 5],
  lifeOnKill: [0, 50],
  scrapFind: [0, 10],
  bossDamage: [0.1, 10],
  luck: [0, 3],
  heatCapacity: [40, 400, true],
  coolRate: [5, 200],
  fireRate: [0.4, 3],
  spread: [0.2, 3],
  projectileSpeed: [0.5, 3],
  pierce: [0, 5, true],
  meleeMult: [0.1, 10],
};

export function getStat(s: StatBlock, k: StatKey): number {
  if (k.startsWith('statusChance.')) return s.statusChance[k.slice(13) as keyof StatBlock['statusChance']];
  return (s[k as Exclude<StatKey, `statusChance.${string}`>] as number | undefined) ?? 0;
}

function setStat(s: StatBlock, k: StatKey, v: number): void {
  if (k.startsWith('statusChance.')) s.statusChance[k.slice(13) as keyof StatBlock['statusChance']] = v;
  else (s as unknown as Record<string, number>)[k] = v;
}

export interface StatSource {
  category: StatCategory;
  changes: StatChange[];
}

/** Apply sources to a base block using the stacking rules above. Pure. */
export function applyStatSources(base: StatBlock, sources: StatSource[]): StatBlock {
  const out: StatBlock = { ...base, statusChance: { ...base.statusChance } };
  for (const k of STAT_KEYS) {
    let flat = 0;
    let more = 1;
    const inc: Record<StatCategory, number> = { gear: 0, augment: 0, meta: 0 };
    for (const src of sources) {
      for (const c of src.changes) {
        if (c.stat !== k) continue;
        if (c.op === 'flat') flat += c.value;
        else if (c.op === 'inc') inc[src.category] += c.value;
        else more *= 1 + c.value;
      }
    }
    let v = (getStat(base, k) + flat) * (1 + inc.gear) * (1 + inc.augment) * (1 + inc.meta) * more;
    const [lo, hi, integral] = CLAMPS[k];
    if (integral) v = Math.round(v);
    v = Math.min(hi, Math.max(lo, v));
    setStat(out, k, Number(v.toFixed(4)));
  }
  return out;
}

export function loadoutItems(loadout: Loadout): ItemInstance[] {
  return [loadout.weapon, loadout.armor, loadout.charm].filter((x): x is ItemInstance => !!x);
}

export function augmentLevelDef(a: AugmentInstance) {
  const def = AUGMENT_DEFS[a.id];
  if (!def) return null;
  return def.levels[Math.max(0, Math.min(def.levels.length, a.level) - 1)];
}

export function metaStatChanges(meta: Record<string, number>): StatChange[] {
  const out: StatChange[] = [];
  for (const [id, lvl] of Object.entries(meta)) {
    const def = META_DEFS[id];
    if (!def?.perLevel || lvl <= 0) continue;
    const l = Math.min(lvl, def.maxLevel);
    for (const c of def.perLevel) out.push({ ...c, value: c.value * l });
  }
  return out;
}

export function statSources(
  loadout: Loadout, augments: readonly AugmentInstance[] = [], meta: Record<string, number> = {},
  extraMeta: readonly StatChange[] = [],
): StatSource[] {
  return [
    { category: 'gear', changes: loadoutItems(loadout).flatMap(itemStatChanges) },
    { category: 'augment', changes: augments.flatMap((a) => augmentLevelDef(a)?.stats ?? []) },
    { category: 'meta', changes: [...metaStatChanges(meta), ...extraMeta] },
  ];
}

/**
 * Fully computed player stats.
 * `extraMeta` = permanent changes from the Ash Core and crew perks (use progression.permanentStatChanges(save)).
 */
export function computeStats(
  loadout: Loadout, augments: readonly AugmentInstance[] = [], metaUpgrades: Record<string, number> = {},
  extraMeta: readonly StatChange[] = [],
): StatBlock {
  return applyStatSources(baseStats(), statSources(loadout, augments, metaUpgrades, extraMeta));
}

export interface SourcedTrigger extends TriggerEffect {
  /** 'item:<uid>:<modId>' or 'augment:<id>' */
  source: string;
}

/** Every TriggerEffect the combat system must register (items + augments). */
export function collectTriggers(loadout: Loadout, augments: readonly AugmentInstance[] = []): SourcedTrigger[] {
  const out: SourcedTrigger[] = loadoutItems(loadout).flatMap(itemTriggers);
  for (const a of augments) {
    const lvl = augmentLevelDef(a);
    if (lvl) for (const t of lvl.triggers) {
      const params: Record<string, number | string> = {};
      for (const [k, v] of Object.entries(t.params)) if (v !== undefined) params[k] = v;
      out.push({ ...t, params, source: `augment:${a.id}` });
    }
  }
  return out;
}

export interface Build {
  stats: StatBlock;
  triggers: SourcedTrigger[];
  weapon: WeaponInfo;
}

/** One-call convenience for the combat engine. */
export function computeBuild(
  loadout: Loadout, augments: readonly AugmentInstance[] = [], meta: Record<string, number> = {},
  extraMeta: readonly StatChange[] = [],
): Build {
  return {
    stats: computeStats(loadout, augments, meta, extraMeta),
    triggers: collectTriggers(loadout, augments),
    weapon: weaponInfo(loadout.weapon),
  };
}

// ---------------------------------------------------------------- formatting

type Fmt = 'int' | 'mult' | 'pts' | 'rel' | 'sec';

export const STAT_META: Record<StatKey, { label: string; fmt: Fmt; lowerIsBetter?: boolean }> = {
  maxHp: { label: 'Max HP', fmt: 'int' },
  armor: { label: 'Armor', fmt: 'pts' },
  moveSpeed: { label: 'Move Speed', fmt: 'rel' },
  damageMult: { label: 'Damage', fmt: 'mult' },
  lightMult: { label: 'Primary Damage', fmt: 'mult' },
  heavyMult: { label: 'Alt-Fire Damage', fmt: 'mult' },
  specialMult: { label: 'Core Ability Damage', fmt: 'mult' },
  attackSpeed: { label: 'Handling', fmt: 'mult' },
  critChance: { label: 'Crit Chance', fmt: 'pts' },
  critMult: { label: 'Crit Damage', fmt: 'pts' },
  dashCharges: { label: 'Dash Charges', fmt: 'int' },
  dashCooldown: { label: 'Dash Cooldown', fmt: 'sec', lowerIsBetter: true },
  emberMax: { label: 'Max Ember', fmt: 'int' },
  emberGain: { label: 'Ember Gain', fmt: 'mult' },
  'statusChance.burn': { label: 'Burn Chance', fmt: 'pts' },
  'statusChance.shock': { label: 'Shock Chance', fmt: 'pts' },
  'statusChance.rend': { label: 'Rend Chance', fmt: 'pts' },
  'statusChance.slow': { label: 'Slow Chance', fmt: 'pts' },
  statusPower: { label: 'Status Potency', fmt: 'mult' },
  lifeOnKill: { label: 'HP on Kill', fmt: 'int' },
  scrapFind: { label: 'Scrap Find', fmt: 'mult' },
  bossDamage: { label: 'Damage to Wardens', fmt: 'mult' },
  luck: { label: 'Fortune', fmt: 'pts' },
  heatCapacity: { label: 'Heat Capacity', fmt: 'int' },
  coolRate: { label: 'Cooling', fmt: 'rel' },
  fireRate: { label: 'Fire Rate', fmt: 'mult' },
  spread: { label: 'Spread', fmt: 'mult', lowerIsBetter: true },
  projectileSpeed: { label: 'Projectile Speed', fmt: 'mult' },
  pierce: { label: 'Pierce', fmt: 'int' },
  meleeMult: { label: 'Breaker Damage', fmt: 'mult' },
};

function fmtNum(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? r.toFixed(0) : r.toFixed(1);
}

/** Absolute stat display, e.g. formatStat('critChance', 0.12) → "12%". */
export function formatStat(k: StatKey, v: number): string {
  const m = STAT_META[k];
  switch (m.fmt) {
    case 'int': return fmtNum(v);
    case 'sec': return `${v.toFixed(2)}s`;
    case 'rel': return fmtNum(v);
    case 'mult': return `${fmtNum(v * 100)}%`;
    default: return `${fmtNum(v * 100)}%`;
  }
}

/** Signed delta display, e.g. "+12% Heavy Damage", "-0.10s Dash Cooldown". */
export function formatDelta(k: StatKey, before: number, after: number): string {
  const m = STAT_META[k];
  const d = after - before;
  const sign = d >= 0 ? '+' : '-';
  const a = Math.abs(d);
  let num: string;
  switch (m.fmt) {
    case 'int': num = fmtNum(a); break;
    case 'sec': num = `${a.toFixed(2)}s`; break;
    case 'rel': num = `${fmtNum(before > 0 ? (a / before) * 100 : 0)}%`; break;
    default: num = `${fmtNum(a * 100)}%`;
  }
  return `${sign}${num} ${m.label}`;
}

export interface StatDelta {
  stat: StatKey | 'trigger' | 'weapon';
  label: string;
  before: number;
  after: number;
  delta: number;
  /** true = improvement, false = downgrade, null = neutral/sidegrade (weapon type, trigger swaps) */
  better: boolean | null;
  text: string;
}

export interface CompareContext {
  loadout: Loadout;
  augments?: readonly AugmentInstance[];
  meta?: Record<string, number>;
  extraMeta?: readonly StatChange[];
}

const EPS = 1e-4;

/**
 * Deltas for switching the slot FROM item `a` TO item `b` (either may be null = empty slot),
 * computed on the full build (so clamps and cross-category stacking are honoured).
 * Order: stat improvements/downgrades in STAT_KEYS order, then weapon type, then trigger lines.
 */
export function compareItems(a: ItemInstance | null, b: ItemInstance | null, ctx: CompareContext): StatDelta[] {
  const slot = b?.slot ?? a?.slot;
  if (!slot) return [];
  const la: Loadout = { ...ctx.loadout, [slot]: a };
  const lb: Loadout = { ...ctx.loadout, [slot]: b };
  const sa = computeStats(la, ctx.augments, ctx.meta, ctx.extraMeta);
  const sb = computeStats(lb, ctx.augments, ctx.meta, ctx.extraMeta);
  const out: StatDelta[] = [];
  for (const k of STAT_KEYS) {
    const before = getStat(sa, k);
    const after = getStat(sb, k);
    const d = after - before;
    if (Math.abs(d) < EPS) continue;
    const up = d > 0;
    out.push({
      stat: k, label: STAT_META[k].label, before, after, delta: d,
      better: STAT_META[k].lowerIsBetter ? !up : up,
      text: formatDelta(k, before, after),
    });
  }
  if (slot === 'weapon') {
    const wa = a ? weaponInfo(a).archetype : null;
    const wb = b ? weaponInfo(b).archetype : null;
    if (wa !== wb) {
      out.push({ stat: 'weapon', label: 'Weapon Type', before: 0, after: 0, delta: 0, better: null,
        text: `Moveset: ${wa ?? 'none'} → ${wb ?? 'none'}` });
    }
  }
  const ta = a ? itemTriggerLines(a) : [];
  const tb = b ? itemTriggerLines(b) : [];
  for (const t of tb) if (!ta.includes(t)) out.push({ stat: 'trigger', label: 'Effect', before: 0, after: 1, delta: 1, better: true, text: `Gain: ${t}` });
  for (const t of ta) if (!tb.includes(t)) out.push({ stat: 'trigger', label: 'Effect', before: 1, after: 0, delta: -1, better: false, text: `Lose: ${t}` });
  return out;
}

function itemTriggerLines(item: ItemInstance): string[] {
  return item.mods.filter((m) => MOD_DEFS[m.id]?.kind !== 'stat').map((m) => modLine(m, item.level));
}

/** Summary verdict for a compare list: 'upgrade' | 'downgrade' | 'mixed' | 'same'. */
export function compareVerdict(deltas: StatDelta[]): 'upgrade' | 'downgrade' | 'mixed' | 'same' {
  const good = deltas.some((d) => d.better === true);
  const bad = deltas.some((d) => d.better === false);
  if (good && bad) return 'mixed';
  if (good) return 'upgrade';
  if (bad) return 'downgrade';
  return deltas.length ? 'mixed' : 'same';
}

// ---------------------------------------------------------------- tooltips

export interface DescribeLine {
  text: string;
  tone: 'title' | 'rarity' | 'base' | 'implicit' | 'mod' | 'relic' | 'ascendant' | 'flavor' | 'level';
}

const IMPLICIT_FMT = (c: StatChange): string => {
  const m = STAT_META[c.stat];
  const v = c.value;
  const sign = v >= 0 ? '+' : '-';
  const a = Math.abs(v);
  if (c.op === 'flat') {
    if (m.fmt === 'int') return `${sign}${fmtNum(a)} ${m.label}`;
    if (m.fmt === 'sec') return `${sign}${a.toFixed(2)}s ${m.label}`;
    return `${sign}${fmtNum(a * 100)}% ${m.label}`;
  }
  return `${sign}${fmtNum(a * 100)}% ${m.label}`;
};

/** Tooltip lines for an item, top to bottom. */
export function describeItem(item: ItemInstance): DescribeLine[] {
  const base = getBase(item.baseId);
  const lines: DescribeLine[] = [
    { text: itemName(item), tone: 'title' },
    { text: `${RARITY_LABEL[item.rarity]} ${slotLabel(item)} · iLvl ${item.ilvl ?? 1}`, tone: 'rarity' },
  ];
  if (item.slot === 'weapon') {
    const w = weaponInfo(item);
    lines.push({ text: `${fmtNum(w.damage * 100)}% Damage · ${fmtNum(w.speed * 100)}% Speed`, tone: 'base' });
  }
  for (const c of scaledImplicits(item)) lines.push({ text: IMPLICIT_FMT(c), tone: 'implicit' });
  for (const m of item.mods) {
    const kind = MOD_DEFS[m.id]?.kind ?? 'stat';
    lines.push({ text: modLine(m, item.level), tone: kind === 'stat' ? 'mod' : kind });
  }
  if (item.level > 0) lines.push({ text: `Upgraded ${item.level}/5`, tone: 'level' });
  lines.push({ text: base.flavor, tone: 'flavor' });
  return lines;
}

function slotLabel(item: ItemInstance): string {
  const base = getBase(item.baseId);
  if (item.slot === 'weapon') {
    const names: Record<string, string> = { carbine: 'Carbine', scatter: 'Scattergun', rail: 'Rail', launcher: 'Launcher', arc: 'Arc Projector', blade: 'Breaker' };
    return names[base.archetype ?? 'blade'];
  }
  if (item.slot === 'armor') return `${base.weight === 'light' ? 'Light' : base.weight === 'heavy' ? 'Heavy' : 'Medium'} Armor`;
  return 'Charm';
}

/** Character-sheet lines: every non-default stat. */
export function describeStats(s: StatBlock): Array<{ stat: StatKey; label: string; text: string }> {
  const b = baseStats();
  return STAT_KEYS.filter((k) => k === 'maxHp' || Math.abs(getStat(s, k) - getStat(b, k)) > EPS || k === 'critChance')
    .map((k) => ({ stat: k, label: STAT_META[k].label, text: formatStat(k, getStat(s, k)) }));
}

export { STATUSES };
