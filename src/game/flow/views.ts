/** View-model builders (systems state → UI-agent screen views). Pure apart from art renders. */
import type { ItemInstance, PlanetId } from '../../shared/types';
import type { SaveData } from '../../systems/types';
import type { ItemView, HearthNode, StarChartView, PlanetView, UpgradeTreeView, MedbayView, MinimapView } from '../../ui/types';
import { itemName, weaponInfo, MAX_UPGRADE_LEVEL } from '../../systems/items';
import { describeItem, describeStats } from '../../systems/stats';
import { itemPrice } from '../../systems/shop';
import { metaShopList } from '../../systems/meta';
import { coreList, absorbedMemories } from '../../systems/meta';
import { unlockedPlanets } from '../../systems/progression';
import { BOSS_OF } from '../../systems/types';
import { CORE_BRANCH_INFO } from '../../data/core';
import { withRender } from '../../ui/artBridge';

export function itemView(it: ItemInstance | null, isNew = false): ItemView | null {
  if (!it) return null;
  let lines: Array<{ text: string; tone: string }> = [];
  try { lines = describeItem(it) as any; } catch { /* */ }
  const v: ItemView = {
    uid: it.uid, name: itemName(it), slot: it.slot, rarity: it.rarity, level: it.level, maxLevel: MAX_UPGRADE_LEVEL,
    archetype: it.slot === 'weapon' ? weaponInfo(it).archetype : undefined,
    stats: [],
    mods: lines.filter((l) => l.tone === 'implicit' || l.tone === 'mod' || l.tone === 'relic' || l.tone === 'ascendant').map((l) => ({ text: l.text })),
    flavor: lines.find((l) => l.tone === 'flavor')?.text,
    sellPrice: Math.round(safePrice(it) * 0.3), isNew,
  };
  return withRender(v);
}
function safePrice(it: ItemInstance) { try { return itemPrice(it); } catch { return 20; } }

export function statLines(stats: any) {
  try { return describeStats(stats).slice(0, 10).map((s) => ({ label: s.label, value: s.text, key: s.stat })); } catch { return []; }
}

const PLANETS: Record<PlanetId, { name: string; sub: string; boss: string; threat: number; hint: string }> = {
  ashkar: { name: 'Ashkar', sub: 'The Pyre Foundry', boss: 'The Crucible Saint', threat: 1, hint: '' },
  ulun: { name: 'Ulun', sub: 'The Drowned Archive', boss: 'The Choir Engine', threat: 3, hint: 'Defeat the Crucible Saint, then calibrate the gate' },
  verge: { name: 'Verge', sub: 'The Crimson Necropolis', boss: 'The Last Regent', threat: 5, hint: 'Defeat the Choir Engine, then calibrate the gate' },
};
export function starChartView(save: SaveData, selected?: PlanetId | null): StarChartView {
  const un = (() => { try { return unlockedPlanets(save); } catch { return ['ashkar'] as PlanetId[]; } })();
  const planets: PlanetView[] = (['ashkar', 'ulun', 'verge'] as PlanetId[]).map((p) => ({
    id: p, name: PLANETS[p].name, subtitle: PLANETS[p].sub, unlocked: un.includes(p), lockHint: PLANETS[p].hint || undefined,
    threat: PLANETS[p].threat, boss: PLANETS[p].boss, bossDefeated: !!save.progress.lifetime.bossKills[BOSS_OF[p]],
    rewards: [{ icon: 'ash' as any, label: 'Ash' }, { icon: 'core' as any, label: 'Gate core' }],
    expeditions: save.progress.lifetime.deepestFloor[p] >= 0 ? save.progress.lifetime.deepestFloor[p] + 1 : 0,
  }));
  const bosses = Object.keys(save.progress.lifetime.bossKills).length;
  return { planets, selected: selected ?? 'ashkar', status: `Circuit gates restored ${bosses}/3` };
}

export function engineeringView(save: SaveData): { view: UpgradeTreeView; ids: string[] } {
  const list = metaShopList(save, 'engineering' as any);
  const kinds = ['reactor', 'repair', 'gate', 'schematic'];
  const perCol: Record<number, number> = {};
  const nodes: HearthNode[] = list.map((m: any) => {
    const col = Math.max(0, kinds.indexOf(m.def.kind)); const tier = perCol[col] = (perCol[col] ?? -1) + 1;
    return { id: m.def.id, name: m.def.name, desc: m.def.desc, col, tier, cost: m.cost ?? {}, rank: m.level, maxRank: m.def.maxLevel,
      state: m.status === 'maxed' ? 'owned' : m.status === 'locked' ? 'locked' : 'available' };
  });
  return { view: { title: 'ENGINEERING', keeper: 'Juno', columns: ['Reactor', 'Repairs', 'Gates', 'Schematics'], nodes, ash: save.wallet.ash, cores: save.wallet.cores }, ids: nodes.map((n) => n.id) };
}

export function medbayView(save: SaveData): MedbayView {
  const list = coreList(save);
  const branches = Object.keys(CORE_BRANCH_INFO);
  const perCol: Record<number, number> = {};
  const nodes: HearthNode[] = list.map((c: any) => {
    const col = Math.max(0, branches.indexOf(c.def.branch)); const tier = perCol[col] = (perCol[col] ?? -1) + 1;
    return { id: c.def.id, name: c.def.name, desc: c.status === 'medbayDamaged' ? 'Medbay damaged: Juno can repair it in Engineering.' : c.def.desc, col, tier,
      cost: c.cost != null ? { fragments: c.cost } as any : {}, rank: c.level, maxRank: c.def.costs.length, requires: c.def.requires ? [c.def.requires] : undefined,
      state: c.status === 'maxed' ? 'owned' : c.status === 'locked' || c.status === 'medbayDamaged' ? 'locked' : 'available' };
  });
  const mems = (() => { try { return absorbedMemories(save); } catch { return []; } })();
  return {
    core: { title: 'THE ASH CORE', keeper: 'Dr. Okoro', columns: branches.map((b) => (CORE_BRANCH_INFO as any)[b].name), nodes, ash: save.wallet.fragments ?? 0, cores: save.wallet.cores },
    memories: mems.map((m, i) => ({ id: `${m.nodeId}_${m.level}`, title: `Memory ${i + 1}`, source: m.owner, body: m.text })),
    sync: Math.min(1, nodes.reduce((a, n) => a + (n.rank ?? 0), 0) / Math.max(1, nodes.reduce((a, n) => a + (n.maxRank ?? 1), 0))),
  };
}

export function minimapView(rooms: Array<{ x: number; y: number; w: number; h: number; kind: any; id: number }>, seen: (id: number) => 'visited' | 'revealed' | null, cur: number, cleared: (id: number) => boolean, p: { x: number; y: number }, links: Array<[number, number]>): MinimapView {
  const vis = rooms.filter((r) => seen(r.id));
  const idx = new Map(vis.map((r, i) => [r.id, i]));
  return {
    rooms: vis.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h, kind: r.kind, visited: seen(r.id) === 'visited', revealed: seen(r.id) === 'revealed', current: r.id === cur, cleared: cleared(r.id) })),
    links: links.filter(([a, b]) => idx.has(a) && idx.has(b)).map(([a, b]) => [idx.get(a)!, idx.get(b)!] as [number, number]),
    player: p,
  };
}
