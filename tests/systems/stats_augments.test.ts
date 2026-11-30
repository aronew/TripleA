import { describe, expect, it } from 'vitest';
import { applyStatSources, baseStats, compareItems, compareVerdict, computeStats, collectTriggers, describeItem } from '../../src/systems/stats';
import { makeBasicItem } from '../../src/systems/items';
import { offerAugments, rerollAugments, chooseAugment, isEligible, availableDuos, presentOffer } from '../../src/systems/augments';
import { AUGMENTS, AUGMENT_DEFS, SLOT_CATEGORIES } from '../../src/data/augments';
import { createRng } from '../../src/systems/rng';
import type { ItemInstance } from '../../src/shared/types';
import { PATHS } from '../../src/systems/types';

const empty = { weapon: null, armor: null, charm: null };

describe('computeStats stacking', () => {
  it('base stats with empty loadout', () => {
    const s = computeStats(empty);
    expect(s).toEqual(baseStats());
  });
  it('inc additive within a category, multiplicative across; flat first; more multiplies', () => {
    const s = applyStatSources(baseStats(), [
      { category: 'gear', changes: [{ stat: 'heavyMult', op: 'inc', value: 0.1 }, { stat: 'heavyMult', op: 'inc', value: 0.2 }] },
      { category: 'augment', changes: [{ stat: 'heavyMult', op: 'inc', value: 0.5 }] },
      { category: 'meta', changes: [{ stat: 'maxHp', op: 'flat', value: 20 }, { stat: 'maxHp', op: 'inc', value: 0.1 }, { stat: 'heavyMult', op: 'more', value: 0.1 }] },
    ]);
    expect(s.heavyMult).toBeCloseTo(1.3 * 1.5 * 1.1, 4);
    expect(s.maxHp).toBe(132);
  });
  it('clamps armor, crit, dash charges, statusChance', () => {
    const s = applyStatSources(baseStats(), [{ category: 'gear', changes: [
      { stat: 'armor', op: 'flat', value: 2 }, { stat: 'critChance', op: 'flat', value: 5 },
      { stat: 'dashCharges', op: 'flat', value: 10 }, { stat: 'statusChance.burn', op: 'flat', value: 3 },
      { stat: 'dashCooldown', op: 'inc', value: -5 }, { stat: 'heatCapacity', op: 'flat', value: 0.4 },
    ] }]);
    expect(s.armor).toBe(0.6); expect(s.critChance).toBe(1); expect(s.dashCharges).toBe(4);
    expect(s.statusChance.burn).toBe(1); expect(s.dashCooldown).toBe(0.25); expect(Number.isInteger(s.heatCapacity)).toBe(true);
  });
  it('weapon base damage and implicits apply; heavy armor trades speed for armor', () => {
    const light = computeStats({ ...empty, armor: makeBasicItem('coat_drifter', 'a') });
    const heavy = computeStats({ ...empty, armor: makeBasicItem('plate_foundry', 'b') });
    expect(heavy.armor).toBeGreaterThan(light.armor);
    expect(heavy.moveSpeed).toBeLessThan(light.moveSpeed);
    expect(heavy.maxHp).toBeGreaterThan(light.maxHp);
    const rail = computeStats({ ...empty, weapon: makeBasicItem('rail_longspine', 'w') });
    expect(rail.damageMult).toBeCloseTo(1.15, 4);
    expect(rail.fireRate).toBeCloseTo(0.88, 4);
  });
  it('core / crew extra meta stats are added', () => {
    expect(computeStats(empty, [], {}, [{ stat: 'maxHp', op: 'flat', value: 15 }]).maxHp).toBe(115);
    expect(computeStats(empty, [], { vitality: 2 }).maxHp).toBe(120);
  });
});

describe('compareItems / describeItem', () => {
  const ctx = { loadout: { ...empty, armor: makeBasicItem('coat_drifter', 'cur') } };
  it('reports sign, better flag, and readable text', () => {
    const d = compareItems(ctx.loadout.armor, makeBasicItem('plate_foundry', 'new'), ctx);
    const hp = d.find((x) => x.stat === 'maxHp')!;
    expect(hp.delta).toBe(20); expect(hp.better).toBe(true); expect(hp.text).toBe('+20 Max HP');
    const ms = d.find((x) => x.stat === 'moveSpeed')!;
    expect(ms.better).toBe(false); expect(ms.text.startsWith('-')).toBe(true);
    expect(compareVerdict(d)).toBe('mixed');
  });
  it('dash cooldown reduction is better; triggers listed as gain/lose', () => {
    const relic: ItemInstance = { uid: 'r', baseId: 'charm_ashfeather', slot: 'charm', rarity: 'relic', level: 0, ilvl: 1,
      mods: [{ id: 'relic_cinderstep', value: 2, tier: 2 }] };
    const d = compareItems(null, relic, { loadout: empty });
    expect(d.find((x) => x.stat === 'dashCooldown')!.better).toBe(true);
    expect(d.some((x) => x.stat === 'trigger' && x.text === 'Gain: Dashing through enemies applies 2 Burn')).toBe(true);
    expect(compareItems(relic, null, { loadout: empty }).some((x) => x.text.startsWith('Lose:'))).toBe(true);
    expect(compareItems(relic, relic, { loadout: empty })).toEqual([]);
    expect(collectTriggers({ ...empty, charm: relic })[0]).toMatchObject({ on: 'dash', effect: 'applyStatus', params: { status: 'burn', stacks: 2 } });
  });
  it('describeItem lines', () => {
    const lines = describeItem({ ...makeBasicItem('carbine_ash', 'x'), level: 2 });
    expect(lines[0]).toEqual({ text: 'Ash Carbine +2', tone: 'title' });
    expect(lines.some((l) => l.tone === 'flavor')).toBe(true);
    expect(lines.some((l) => l.tone === 'implicit' && l.text.includes('Heat Capacity'))).toBe(true);
  });
});

describe('augments', () => {
  it('5 paths x 8 + 8 duos, each path has one per slot (incl. vent) + 2 passives + capstone', () => {
    for (const p of PATHS) {
      const a = AUGMENTS.filter((x) => x.path === p && x.category !== 'duo');
      expect(a.length).toBe(8);
      for (const c of SLOT_CATEGORIES) expect(a.filter((x) => x.category === c).length).toBe(1);
      expect(a.filter((x) => x.category === 'capstone').length).toBe(1);
    }
    expect(AUGMENTS.filter((x) => x.category === 'duo').length).toBe(8);
  });
  it('offers: 3 unique, no duplicates, respects prerequisites (2000 offers)', () => {
    const rng = createRng(5);
    let run = { augments: [] as { id: string; level: number }[], rerolls: 0 };
    for (let i = 0; i < 2000; i++) {
      if (i % 12 === 0) run = { augments: [], rerolls: 0 };
      const offers = offerAugments(run, rng, i % 7 === 0 ? 'boss' : 'room');
      expect(offers.length).toBe(3);
      expect(new Set(offers.map((o) => o.augmentId)).size).toBe(3);
      for (const o of offers) {
        const def = AUGMENT_DEFS[o.augmentId];
        if (o.kind === 'new') expect(isEligible(def, run.augments)).toBe(true);
        else expect(run.augments.find((a) => a.id === o.augmentId)!.level).toBe(o.fromLevel);
      }
      run = chooseAugment(run, offers[i % 3]);
      // slot exclusivity holds
      const slots = run.augments.map((a) => AUGMENT_DEFS[a.id].category).filter((c) => SLOT_CATEGORIES.includes(c));
      expect(new Set(slots).size).toBe(slots.length);
    }
  });
  it('capstone needs 3 in path; duo needs one in each path', () => {
    const cap = AUGMENT_DEFS.cinder_capstone;
    expect(isEligible(cap, [{ id: 'cinder_light', level: 1 }, { id: 'cinder_heavy', level: 1 }])).toBe(false);
    expect(isEligible(cap, [{ id: 'cinder_light', level: 1 }, { id: 'cinder_heavy', level: 1 }, { id: 'cinder_banked', level: 1 }])).toBe(true);
    expect(availableDuos([{ id: 'cinder_light', level: 1 }]).length).toBe(0);
    const duos = availableDuos([{ id: 'cinder_light', level: 1 }, { id: 'arc_heavy', level: 1 }]).map((d) => d.id);
    expect(duos).toContain('duo_overload');
  });
  it('path weighting favours owned paths', () => {
    const rng = createRng(11);
    const owned = [{ id: 'gravity_light', level: 1 }, { id: 'gravity_dense', level: 1 }];
    let g = 0; let n = 0;
    for (let i = 0; i < 1000; i++) for (const o of offerAugments({ augments: owned }, rng)) { n++; if (o.paths.includes('gravity')) g++; }
    expect(g / n).toBeGreaterThan(0.3); // vs 0.2 uniform
  });
  it('start offers are 3 slot augments from 3 paths', () => {
    const o = offerAugments({ augments: [] }, createRng(1), 'start');
    expect(new Set(o.map((x) => x.path)).size).toBe(3);
    for (const x of o) expect(SLOT_CATEGORIES).toContain(x.category);
  });
  it('reroll consumes a charge and avoids the previous offer', () => {
    const rng = createRng(4);
    const p = presentOffer({ augments: [], rerolls: 1 } as { augments: { id: string; level: number }[]; rerolls: number; lastOffer?: string[] }, rng);
    const r = rerollAugments(p.run, rng)!;
    expect(r.run.rerolls).toBe(0);
    for (const o of r.offers) expect(p.run.lastOffer).not.toContain(o.augmentId);
    expect(rerollAugments(r.run, rng)).toBeNull();
  });
  it('vent augments use perfectVent/overheat and occupy the vent slot', () => {
    const vents = AUGMENTS.filter((a) => a.category === 'vent');
    expect(vents.length).toBe(5);
    for (const v of vents) for (const t of collectTriggers(empty, [{ id: v.id, level: 3 }])) expect(['perfectVent', 'overheat']).toContain(t.on);
    expect(isEligible(AUGMENT_DEFS.arc_vent, [{ id: 'cinder_vent', level: 1 }])).toBe(false);
  });
  it('trigger params never contain undefined', () => {
    for (const a of AUGMENTS) for (let l = 1; l <= a.levels.length; l++)
      for (const t of collectTriggers(empty, [{ id: a.id, level: l }])) for (const v of Object.values(t.params)) expect(v).not.toBeUndefined();
  });
});
