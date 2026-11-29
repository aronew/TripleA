import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/systems/rng';
import { rollItem, effectiveModValue, weaponInfo } from '../../src/systems/items';
import { MOD_DEFS, RARITY_RULES, formatModText, itemLevelFor, modCountRange } from '../../src/data/modifiers';
import { ITEM_BASES, WEAPON_BASES, ARMOR_BASES, CHARM_BASES } from '../../src/data/items';
import { rollLoot, rollRarity, rarityWeights, emptyLootState, PITY_THRESHOLD, rollLootItem } from '../../src/systems/loot';
import { RARITIES, ARCHETYPES } from '../../src/systems/types';

describe('item data', () => {
  it('has 2-3 firearm bases per gun archetype and tiered armor', () => {
    for (const a of ARCHETYPES.filter((x) => x !== 'blade')) {
      const n = WEAPON_BASES.filter((b) => b.archetype === a).length;
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(3);
    }
    for (const b of WEAPON_BASES) if (b.archetype !== 'blade') expect(b.gun!.fireRate).toBeGreaterThan(0);
    expect(new Set(ARMOR_BASES.map((b) => b.visualTier))).toEqual(new Set([1, 2, 3]));
    expect(new Set(CHARM_BASES.map((b) => b.focus))).toEqual(new Set(['status', 'crit', 'dash', 'ember']));
    for (const b of Object.values(ITEM_BASES)) expect(b.flavor.length).toBeGreaterThan(10);
  });
  it('formats mods readably', () => {
    expect(formatModText('dmg_heavy', 0.12)).toBe('+12% Alt-Fire Damage');
    expect(formatModText('max_hp', 14)).toBe('+14 Max HP');
    expect(formatModText('dash_cd', 0.08)).toBe('-8% Dash Cooldown');
  });
  it('item level scales by planet/floor', () => {
    expect(itemLevelFor('ashkar', 0)).toBe(1);
    expect(itemLevelFor('ashkar', 2, 'boss')).toBe(4);
    expect(itemLevelFor('ulun', 0)).toBe(5);
    expect(itemLevelFor('verge', 2, 'boss')).toBe(12);
  });
});

describe('rollItem', () => {
  it('respects rarity mod counts, slots, groups and tier ranges (2000 rolls)', () => {
    const rng = createRng(7);
    for (let i = 0; i < 2000; i++) {
      const rarity = RARITIES[i % 5];
      const ilvl = 1 + (i % 12);
      const it = rollItem(rng, { ilvl, rarity, unlocks: ['weapon:scatter', 'weapon:rail', 'weapon:arc', 'weapon:launcher'] });
      const [lo, hi] = modCountRange(rarity);
      expect(it.mods.length).toBeGreaterThanOrEqual(lo);
      expect(it.mods.length).toBeLessThanOrEqual(hi);
      const groups = it.mods.map((m) => MOD_DEFS[m.id].group);
      expect(new Set(groups).size).toBe(groups.length);
      const rule = RARITY_RULES[rarity];
      expect(it.mods.filter((m) => MOD_DEFS[m.id].kind === 'relic').length).toBe(rule.relicMods);
      expect(it.mods.filter((m) => MOD_DEFS[m.id].kind === 'ascendant').length).toBe(rule.ascendantMods);
      for (const m of it.mods) {
        const def = MOD_DEFS[m.id];
        expect(def.slots).toContain(it.slot);
        const tier = def.tiers.find((t) => t.tier === m.tier)!;
        expect(m.value).toBeGreaterThanOrEqual(tier.min - 1e-9);
        expect(m.value).toBeLessThanOrEqual(tier.max + 1e-9);
        if (rule.tierBias === 0) expect(tier.minIlvl).toBeLessThanOrEqual(ilvl);
      }
      expect(ITEM_BASES[it.baseId].dropWeight).toBeGreaterThan(0); // never drops the Breaker
    }
  });
  it('locked weapon archetypes never drop', () => {
    const rng = createRng(3);
    for (let i = 0; i < 500; i++) {
      const it = rollItem(rng, { ilvl: 3, rarity: 'rare', slot: 'weapon', unlocks: [] });
      expect(ITEM_BASES[it.baseId].archetype).toBe('carbine');
    }
  });
  it('is deterministic per seed', () => {
    expect(rollItem(createRng(99), { ilvl: 5, rarity: 'relic' })).toEqual(rollItem(createRng(99), { ilvl: 5, rarity: 'relic' }));
  });
  it('upgrade levels grow mod values and weapon damage', () => {
    const it = rollItem(createRng(1), { ilvl: 1, rarity: 'rare', slot: 'weapon' });
    const m = it.mods[0];
    expect(effectiveModValue(m, 5)).toBeCloseTo(m.value * 1.5, 3);
    expect(weaponInfo({ ...it, level: 5 }).damage).toBeGreaterThan(weaponInfo(it).damage);
  });
});

describe('loot', () => {
  it('rarity distribution over 10k rolls matches weights', () => {
    const rng = createRng(1234);
    const ctx = { planet: 'ashkar' as const, floor: 0 };
    const w = rarityWeights(ctx);
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 10000; i++) { const r = rollRarity(rng, ctx); counts[r] = (counts[r] ?? 0) + 1; }
    for (const r of RARITIES) {
      const expected = (w[r] / total) * 10000;
      expect(Math.abs((counts[r] ?? 0) - expected)).toBeLessThan(Math.max(60, expected * 0.12));
    }
    expect(counts.ascendant ?? 0).toBe(0); // ilvl 1 cannot roll ascendant
    expect(counts.common).toBeGreaterThan(counts.uncommon);
  });
  it('luck and deeper planets shift toward rarer tiers', () => {
    const a = rarityWeights({ planet: 'ashkar', floor: 0 });
    const b = rarityWeights({ planet: 'verge', floor: 1, luck: 0.3 });
    const share = (w: Record<string, number>) => (w.rare + w.relic + w.ascendant) / Object.values(w).reduce((x, y) => x + y, 0);
    expect(share(b)).toBeGreaterThan(share(a) * 1.5);
  });
  it('pity guarantees a rare+ within PITY_THRESHOLD drops (10k items)', () => {
    const rng = createRng(55);
    let st = emptyLootState();
    let streak = 0; let maxStreak = 0;
    for (let i = 0; i < 10000; i++) {
      const r = rollLootItem(rng, { planet: 'ashkar', floor: 0 }, st);
      st = r.state;
      streak = ['common', 'uncommon'].includes(r.item.rarity) ? streak + 1 : 0;
      maxStreak = Math.max(maxStreak, streak);
    }
    expect(maxStreak).toBeLessThan(PITY_THRESHOLD);
  });
  it('boss drops: cores, fragments, relic+ item, first-kill blueprint', () => {
    for (let s = 0; s < 200; s++) {
      const { drop } = rollLoot(createRng(s), { kind: 'boss', bossId: 'crucible_saint', firstKill: true }, { planet: 'ashkar', floor: 2 });
      expect(drop.cores).toBe(2);
      expect(drop.fragments).toBeGreaterThan(0);
      expect(['relic', 'ascendant']).toContain(drop.items[0].rarity);
      expect(drop.blueprints.length).toBe(1);
    }
  });
  it('chest tiers set a rarity floor; scrapFind scales scrap', () => {
    const { drop } = rollLoot(createRng(2), { kind: 'chest', tier: 'rare' }, { planet: 'ashkar', floor: 0 });
    expect(['rare', 'relic', 'ascendant']).toContain(drop.items[0].rarity);
    let a = 0; let b = 0;
    for (let s = 0; s < 300; s++) {
      a += rollLoot(createRng(s), { kind: 'enemy' }, { planet: 'ashkar', floor: 0 }).drop.scrap;
      b += rollLoot(createRng(s), { kind: 'enemy' }, { planet: 'ashkar', floor: 0, scrapFind: 2 }).drop.scrap;
    }
    expect(b / a).toBeGreaterThan(1.8);
  });
});
