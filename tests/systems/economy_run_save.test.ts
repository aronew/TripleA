import { describe, expect, it } from 'vitest';
import { addItem, equip, unequip, moveItem, salvage, salvageYield, sortItems, filterItems, swapPositions, PACK_CAPACITY, type Inventory } from '../../src/systems/inventory';
import { makeBasicItem, rollItem } from '../../src/systems/items';
import { createRng } from '../../src/systems/rng';
import { upgradeCost, upgradeItem, reforgeMod, craftItem } from '../../src/systems/smith';
import { buyMeta, absorbCore, coreStatus, absorbedMemories } from '../../src/systems/meta';
import { rollShopStock, rollMerchantStock, purchase, itemPrice } from '../../src/systems/shop';
import { hubState, unlockedPlanets, npcGreeting, playerStats } from '../../src/systems/progression';
import { applyEvent, acceptQuest, claimQuest, availableQuests, questProgress, emptyProgress, nextLoreFragment } from '../../src/systems/quests';
import { startRun, resolveDeath, resolveReturn, gainLoot, rescueSurvivor, recordLore } from '../../src/systems/run';
import { newSave, writeSave, loadSave, MemoryStorage, saveKey, backupKey, exportSave, importSave, migrate, encode } from '../../src/systems/save';
import { CORE_NODES } from '../../src/data/core';
import { LORE } from '../../src/data/lore';
import { DIALOGUE } from '../../src/data/dialogue';
import { QUESTS } from '../../src/data/quests';
import type { SaveData } from '../../src/systems/types';

const it_ = (id: string, base = 'charm_hawkeye') => makeBasicItem(base, id);
const inv0 = (): Inventory => ({ loadout: { weapon: makeBasicItem('carbine_ash', 'w0'), armor: null, charm: null }, pack: [], stash: [] });
const rich = (s: SaveData): SaveData => ({ ...s, wallet: { scrap: 9999, ash: 9999, cores: 99, fragments: 999, materials: { slag: 999, filament: 999, emberglass: 999 } } });

describe('inventory', () => {
  it('full pack rejects adds and unequips', () => {
    let inv = inv0();
    for (let i = 0; i < PACK_CAPACITY; i++) { const r = addItem(inv, it_(`p${i}`)); expect(r.ok).toBe(true); inv = r.inv; }
    const r = addItem(inv, it_('x'));
    expect(r.ok).toBe(false); if (!r.ok) expect(r.error).toBe('packFull');
    expect(unequip(inv, 'weapon').ok).toBe(false);
  });
  it('equip swaps in place even when pack is full', () => {
    let inv = inv0();
    for (let i = 0; i < PACK_CAPACITY; i++) inv = addItem(inv, i === 3 ? makeBasicItem('rail_lance', 'rail') : it_(`p${i}`)).inv;
    const r = equip(inv, 'rail');
    expect(r.ok).toBe(true);
    expect(r.inv.loadout.weapon!.uid).toBe('rail');
    expect(r.inv.pack[3].uid).toBe('w0');
    expect(r.inv.pack.length).toBe(PACK_CAPACITY);
  });
  it('equip into empty slot removes from pack; unequip returns; stash moves; swapPositions', () => {
    let inv = addItem(inv0(), it_('c')).inv;
    inv = equip(inv, 'c').inv;
    expect(inv.pack.length).toBe(0); expect(inv.loadout.charm!.uid).toBe('c');
    inv = unequip(inv, 'charm').inv; expect(inv.pack[0].uid).toBe('c');
    inv = moveItem(inv, 'c', 'stash').inv; expect(inv.stash[0].uid).toBe('c');
    expect(equip(inv, 'nope').ok).toBe(false);
    inv = addItem(inv, it_('d')).inv;
    const s = swapPositions(inv, 'c', 'd');
    expect(s.inv.pack[0].uid).toBe('c'); expect(s.inv.stash[0].uid).toBe('d');
  });
  it('salvage yields by rarity and refuses equipped', () => {
    const rare = { ...it_('r'), rarity: 'rare' as const, level: 2 };
    expect(salvageYield(rare)).toEqual({ scrap: 12, materials: { slag: 7, filament: 4, emberglass: 0 } });
    const inv = addItem(inv0(), rare).inv;
    const r = salvage(inv, 'r');
    expect(r.ok && r.inv.pack.length === 0 && r.yield!.scrap === 12).toBe(true);
    expect(salvage(inv, 'w0').ok).toBe(false);
  });
  it('sort and filter', () => {
    const items = [it_('a'), { ...it_('b'), rarity: 'relic' as const }, makeBasicItem('rail_lance', 'c')];
    expect(sortItems(items, 'rarity')[0].uid).toBe('b');
    expect(sortItems(items, 'slot')[0].uid).toBe('c');
    expect(filterItems(items, { slot: 'charm', minRarity: 'rare' }).map((x) => x.uid)).toEqual(['b']);
  });
});

describe('smith, shop, meta, core', () => {
  it('upgrade costs grow and cap at 5', () => {
    const c0 = upgradeCost(it_('a'))!; const c4 = upgradeCost({ ...it_('a'), level: 4 })!;
    expect(c0).toEqual({ ash: 12, materials: { slag: 4, filament: 0, emberglass: 0 } });
    expect(c4.ash!).toBeGreaterThan(c0.ash! * 8);
    expect(upgradeCost({ ...it_('a'), level: 5 })).toBeNull();
    let s = rich(newSave());
    for (let i = 0; i < 5; i++) { const r = upgradeItem(s, 'starter_weapon'); expect(r.ok).toBe(true); if (r.ok) s = r.save; }
    expect(s.loadout.weapon!.level).toBe(5);
    expect(upgradeItem(s, 'starter_weapon')).toEqual({ ok: false, error: 'maxed' });
    expect(upgradeItem(newSave(), 'starter_weapon')).toEqual({ ok: false, error: 'cantAfford' });
  });
  it('reforge replaces one mod with a different one of the same kind', () => {
    const item = rollItem(createRng(8), { ilvl: 5, rarity: 'relic', slot: 'weapon' });
    const s = { ...rich(newSave()), stash: [item] };
    const r = reforgeMod(s, item.uid, 0, createRng(9));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.item.mods[0].id).not.toBe(item.mods[0].id); expect(r.item.mods.slice(1)).toEqual(item.mods.slice(1)); }
  });
  it('craft needs owned blueprint', () => {
    const s = rich(newSave());
    expect(craftItem(s, 'bp_heartcoal', createRng(1))).toEqual({ ok: false, error: 'notOwned' });
    const r = craftItem({ ...s, blueprints: ['bp_heartcoal'] }, 'bp_heartcoal', createRng(1));
    expect(r.ok && r.item.baseId === 'charm_heartcoal' && r.item.rarity === 'rare').toBe(true);
  });
  it('shop stock, prices, purchase', () => {
    const save = newSave();
    const st = rollShopStock(save, createRng(3));
    expect(st.offers.length).toBe(4);
    expect(st.offers[0].item!.slot).toBe('weapon');
    for (const o of st.offers) expect(o.item!.rarity).not.toBe('ascendant');
    const p = purchase(st, 's0', 10000);
    expect(p.ok && p.stock.offers[0].sold).toBe(true);
    expect(purchase(st, 's0', 0)).toEqual({ ok: false, error: 'cantAfford' });
    expect(itemPrice({ ...it_('a'), rarity: 'rare' })).toBe(160);
    const { run } = startRun(save, { planet: 'ashkar', seed: 1 });
    const m = rollMerchantStock(run, {}, [], createRng(1));
    expect(m.offers.some((o) => o.kind === 'flask')).toBe(true);
  });
  it('meta: gate calibration needs the warden; unlocks the planet', () => {
    let s = rich(newSave());
    expect(buyMeta(s, 'gate_ulun')).toEqual({ ok: false, error: 'locked' });
    s = applySave(s, { type: 'bossDefeated', id: 'crucible_saint', planet: 'ashkar' });
    const r = buyMeta(s, 'gate_ulun');
    expect(r.ok).toBe(true);
    if (r.ok) expect(unlockedPlanets(r.save)).toEqual(['ashkar', 'ulun']);
    expect(buyMeta(newSave(), 'vitality')).toEqual({ ok: false, error: 'cantAfford' });
    const v = buyMeta(rich(newSave()), 'vitality');
    expect(v.ok && playerStats(v.save).maxHp === 110).toBe(true);
  });
  it('ash core: medbay repair required, prerequisites, memory per level, stats', () => {
    let s = rich(newSave());
    expect(coreStatus(s, 'core_heatsink')).toBe('medbayDamaged');
    s = (buyMeta(s, 'repair_medbay') as any).save;
    expect(coreStatus(s, 'core_coolant')).toBe('locked');
    const r = absorbCore(s, 'core_heatsink');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.memory.text.length).toBeGreaterThan(20);
      expect(r.save.wallet.fragments).toBe(999 - 3);
      expect(playerStats(r.save).heatCapacity).toBe(Math.round(playerStats(s).heatCapacity! * 1.1));
      expect(absorbedMemories(r.save).length).toBe(1);
      expect(coreStatus(r.save, 'core_coolant')).toBe('available');
    }
    for (const n of CORE_NODES) expect(n.memories.length).toBe(n.costs.length);
  });
});

function applySave(s: SaveData, ev: Parameters<typeof applyEvent>[1]): SaveData {
  return { ...s, progress: applyEvent(s.progress, ev).progress };
}

describe('quests & codex', () => {
  it('kill quest progresses only on matching events, then claims reward', () => {
    let s = acceptQuest(newSave(), 'maren_husks')!;
    s = applySave(s, { type: 'enemyKilled', id: 'ember_mite', planet: 'ashkar', weapon: 'carbine' });
    expect(questProgress(s, 'maren_husks').current).toBe(0);
    for (let i = 0; i < 30; i++) s = applySave(s, { type: 'enemyKilled', id: 'cinder_husk', planet: 'ashkar', weapon: 'carbine' });
    expect(s.progress.quests.completed).toContain('maren_husks');
    const c = claimQuest(s, 'maren_husks')!;
    expect(c.wallet.scrap).toBe(80); expect(c.wallet.ash).toBe(15);
    expect(claimQuest(c, 'maren_husks')).toBeNull();
  });
  it('lore quest counts unique planet fragments; codex dedupes', () => {
    let p = emptyProgress();
    p.quests.active.ilo_whispers = 0;
    let r = applyEvent(p, { type: 'loreFound', id: 'ulun_01' });
    expect(r.completed).toEqual([]);
    r = applyEvent(r.progress, { type: 'loreFound', id: 'ashkar_01' });
    expect(r.completed).toEqual(['ilo_whispers']);
    const again = applyEvent(r.progress, { type: 'loreFound', id: 'ashkar_01' });
    expect(again.codexAdded).toEqual([]); expect(again.progress.codex.length).toBe(2);
  });
  it('flawless rooms, prerequisites, crew-gated quests, accept auto-completes satisfied boss quests', () => {
    let s = acceptQuest(newSave(), 'cinder_steady')!;
    for (let i = 0; i < 5; i++) s = applySave(s, { type: 'roomCleared', kind: 'combat', noDamage: i !== 2 });
    expect(questProgress(s, 'cinder_steady').current).toBe(4);
    expect(availableQuests(s).some((q) => q.id === 'ilo_testament')).toBe(false);
    expect(availableQuests(s).some((q) => q.id === 'crew_tamsin_gate')).toBe(false);
    expect(availableQuests({ ...s, crew: ['crew_tamsin'] }).some((q) => q.id === 'crew_tamsin_gate')).toBe(true);
    s = applySave(s, { type: 'bossDefeated', id: 'crucible_saint', planet: 'ashkar' });
    s = applySave(s, { type: 'loreFound', id: 'ashkar_02' });
    const acc = acceptQuest(s, 'ilo_whispers')!;
    expect(acc.progress.quests.completed).toContain('ilo_whispers'); // codex fragment found earlier counts
    s = claimQuest(acc, 'ilo_whispers')!;
    const a = acceptQuest(s, 'ilo_saint')!;
    expect(a.progress.quests.completed).toContain('ilo_saint');
  });
  it('content counts and quest references are valid', () => {
    for (const p of ['ashkar', 'ulun', 'verge']) expect(LORE.filter((l) => l.where === p).length).toBe(8);
    expect(LORE.filter((l) => l.where === 'hub').length).toBe(6);
    for (const n of ['maren', 'cinder', 'ilo', 'okoro', 'juno']) expect(DIALOGUE.filter((d) => d.npc === n).length).toBeGreaterThanOrEqual(8);
    expect(QUESTS.length).toBeGreaterThanOrEqual(24);
    expect(nextLoreFragment(['ashkar_01'], 'ashkar', createRng(1))).toMatch(/^ashkar_0[2-8]$/);
  });
  it('greetings change with progression', () => {
    const s = newSave();
    expect(npcGreeting('maren', s, createRng(1))!.id).toBe('maren_first');
    const after = applySave(applySave(s, { type: 'runStarted', planet: 'ashkar' }), { type: 'bossDefeated', id: 'crucible_saint', planet: 'ashkar' });
    expect(npcGreeting('maren', after, createRng(1))!.id).toBe('maren_saint');
  });
});

describe('hubState', () => {
  it('fresh ship: damaged decks, core NPCs, Ashkar only', () => {
    const h = hubState(newSave());
    expect(h.decks.medbay.condition).toBe('damaged');
    expect(h.decks.medbay.stations).toEqual([]);
    expect(h.decks.bridge.npcs).toContain('ilo');
    expect(h.decks.hangar.npcs).toContain('maren');
    expect(h.npcs).not.toContain('cinder');
    expect(h.planets).toEqual(['ashkar']);
    expect(h.distressSignals).toEqual(['ashkar']);
  });
  it('repairs and crew grow the ship', () => {
    let s = rich(applySave(newSave(), { type: 'runStarted', planet: 'ashkar' }));
    s = (buyMeta(s, 'repair_medbay') as any).save;
    s = (buyMeta(s, 'repair_quarters') as any).save;
    s = { ...s, crew: ['crew_tamsin', 'crew_bram'] };
    const h = hubState(s);
    expect(h.decks.medbay.condition).toBe('repaired');
    expect(h.decks.medbay.npcs).toContain('okoro');
    expect(h.decks.quarters.crew).toEqual(['crew_tamsin', 'crew_bram']);
    expect(h.decks.quarters.questsAvailable).toBeGreaterThan(0);
    expect(h.npcs).toContain('cinder');
    expect(h.distressSignals).toEqual([]);
  });
});

describe('ship grows without purchases', () => {
  it('first warden kill + return lights the bridge and brings a crew member; returns warm the ship', () => {
    const before = hubState(newSave());
    let { save, run } = startRun(newSave(), { planet: 'ashkar', seed: 1 });
    save = applySave(save, { type: 'bossDefeated', id: 'crucible_saint', planet: 'ashkar' });
    const r = resolveReturn(save, run);
    const h = hubState(r.save);
    expect(r.save.crew.length).toBe(1);
    expect(r.summary.kept.some((l) => l.kind === 'crew')).toBe(true);
    expect(h.decks.bridge.lights).toBe(1);
    expect(h.decks.hangar.crew).toEqual(r.save.crew); // waits in the Hangar until Quarters is repaired
    expect(h.decks.hangar.lights).toBeGreaterThan(before.decks.hangar.lights);
    expect(h.decks.medbay.lights).toBeGreaterThan(before.decks.medbay.lights);
    expect(h.warmth).toBeGreaterThan(before.warmth);
    // second return does not grant another story arrival
    const again = resolveReturn(r.save, startRun(r.save, { planet: 'ashkar', seed: 2 }).run);
    expect(again.save.crew.length).toBe(1);
  });
});

describe('run persistence (VISION table)', () => {
  function playedRun() {
    const base: SaveData = { ...newSave(), pack: [it_('carried')], stash: [it_('stashed')], wallet: { ...newSave().wallet, ash: 10 } };
    let { save, run } = startRun(base, { planet: 'ashkar', seed: 42 });
    run = gainLoot(run, { scrap: 77, ash: 33, cores: 1, fragments: 4, items: [it_('found')], blueprints: ['bp_heartcoal'] }).run;
    run = { ...run, augments: [{ id: 'cinder_light', level: 1 }], materials: { slag: 5, filament: 0, emberglass: 0 } };
    run = { ...run, loadout: { ...run.loadout, charm: it_('newcharm') } };
    run = recordLore(rescueSurvivor(run, 'crew_tamsin'), 'ashkar_01');
    return { save, run };
  }
  it('death keeps Ash/Cores/Fragments/blueprints/crew/stash/equipped; loses scrap, pack, materials, augments', () => {
    const { save, run } = playedRun();
    const { save: s, summary } = resolveDeath(save, run);
    expect(s.wallet.ash).toBe(43); expect(s.wallet.cores).toBe(1); expect(s.wallet.fragments).toBe(4);
    expect(s.wallet.scrap).toBe(0); expect(s.wallet.materials.slag).toBe(0);
    expect(s.blueprints).toContain('bp_heartcoal'); expect(s.crew).toContain('crew_tamsin');
    expect(s.pack).toEqual([]); expect(s.stash.map((x) => x.uid)).toEqual(['stashed']);
    expect(s.loadout.charm!.uid).toBe('newcharm'); expect(s.loadout.weapon!.uid).toBe('starter_weapon');
    expect(s.progress.lifetime.deaths).toBe(1); expect(s.progress.lifetime.lastOutcome).toBe('died');
    expect(s.activeRun).toBeNull();
    expect(summary.outcome).toBe('died');
    const lostLabels = summary.lost.map((l) => l.kind);
    expect(lostLabels).toEqual(expect.arrayContaining(['scrap', 'materials', 'item', 'augment']));
    expect(summary.lost.filter((l) => l.kind === 'item').map((l) => l.item!.uid).sort()).toEqual(['carried', 'found']);
    expect(summary.kept.map((l) => l.kind)).toEqual(expect.arrayContaining(['ash', 'cores', 'fragments', 'blueprint', 'crew', 'lore', 'equipped']));
  });
  it('return keeps everything carried; augments end', () => {
    const { save, run } = playedRun();
    const { save: s, summary } = resolveReturn(save, run);
    expect(s.wallet.scrap).toBe(77); expect(s.wallet.materials.slag).toBe(5); expect(s.wallet.ash).toBe(43);
    expect(s.pack.map((x) => x.uid).sort()).toEqual(['carried', 'found']);
    expect(summary.lost).toEqual([]);
    expect(summary.ended.map((l) => l.kind)).toEqual(['augment']);
    expect(s.progress.lifetime.returns).toBe(1);
  });
  it('locked planet cannot start', () => {
    expect(() => startRun(newSave(), { planet: 'verge' })).toThrow();
  });
});

describe('save', () => {
  it('round-trips through storage and export strings', () => {
    const st = new MemoryStorage();
    const s = { ...newSave(5), crew: ['crew_bram'], core: { core_hum: 2 } };
    writeSave(s, st, 10);
    const l = loadSave(st);
    expect(l.status).toBe('loaded');
    expect(l.save).toEqual({ ...s, updatedAt: 10 });
    const ex = exportSave(l.save);
    expect(ex.startsWith('ASHC1:')).toBe(true);
    const im = importSave(ex);
    expect(im.ok && im.save).toEqual(l.save);
    expect(importSave('garbage').ok).toBe(false);
    expect(importSave('ASHC1:' + btoa('{"v":1,"sum":"0","data":"{}"}')).ok).toBe(false);
  });
  it('corrupted primary falls back to backup; total corruption resets', () => {
    const st = new MemoryStorage();
    writeSave({ ...newSave(), wallet: { ...newSave().wallet, ash: 1 } }, st);
    writeSave({ ...newSave(), wallet: { ...newSave().wallet, ash: 2 } }, st);
    expect(JSON.parse(JSON.parse(st.getItem(backupKey())!).data).wallet.ash).toBe(1);
    const raw = st.getItem(saveKey())!;
    st.setItem(saveKey(), raw.replace('"ash\\":2', '"ash\\":999'));
    const l = loadSave(st);
    expect(l.status).toBe('recoveredBackup'); expect(l.save.wallet.ash).toBe(1);
    st.setItem(saveKey(), '{oops'); st.setItem(backupKey(), 'also bad');
    const z = loadSave(st);
    expect(z.status).toBe('corruptReset'); expect(st.getItem(saveKey() + '.corrupt')).toBe('{oops');
    expect(loadSave(new MemoryStorage()).status).toBe('fresh');
  });
  it('migrates a fake v0 save', () => {
    const v0 = { version: 0, ash: 50, cores: 2, scrap: 9, bossKills: ['crucible_saint'], codex: ['ashkar_01'],
      equipped: [{ uid: 'old', baseId: 'rail_lance', slot: 'weapon', rarity: 'rare', level: 1, mods: [] }], stash: [] };
    const m = migrate(v0);
    expect(m.version).toBe(1); expect(m.wallet.ash).toBe(50); expect(m.loadout.weapon!.uid).toBe('old');
    expect(m.progress.lifetime.bossKills.crucible_saint).toBe(1); expect(m.unlocks).toContain('planet:ulun');
    const st = new MemoryStorage(); st.setItem(saveKey(0), JSON.stringify(v0));
    const l = loadSave(st);
    expect(l.status).toBe('migrated'); expect(st.getItem(saveKey())).not.toBeNull();
    expect(() => migrate({ version: 99 })).toThrow();
    expect(encode(m).length).toBeGreaterThan(10);
  });
});
