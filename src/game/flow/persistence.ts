/**
 * Run lifecycle + persistence rules (VISION table). Pure; unit-tested in tests/integration.
 *   Kept always: Ash, Cores, unlocks, blueprints, quest progress, stash, EQUIPPED gear.
 *   Kept on return: everything carried (pack, Scrap, materials).
 *   Lost on death: run augments, Scrap, unequipped pack items, run materials.
 * If systems ships resolveDeath/resolveReturn they are preferred (see flow/run.ts).
 */
import type { PlanetId } from '../../shared/types';
import type { RunState, SaveData, RunSummary, SummaryLine } from '../../systems/types';
import { emptyLootState } from '../../systems/loot';
import { emptyMaterials, emptyWallet } from '../../systems/wallet';
import { emptyProgress } from '../../systems/quests';
import { applyEvent } from '../../systems/quests';
import { makeBasicItem, itemName } from '../../systems/items';
import { STARTER_KIT } from '../../data/items';

export const SAVE_VERSION = 1;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export function newSave(now = Date.now()): SaveData {
  return {
    version: SAVE_VERSION, createdAt: now, updatedAt: now,
    wallet: emptyWallet(),
    loadout: { weapon: makeBasicItem(STARTER_KIT.weapon, 'start_w'), armor: makeBasicItem(STARTER_KIT.armor, 'start_a'), charm: null },
    pack: [], stash: [], meta: {}, unlocks: ['planet:ashkar'], blueprints: [],
    progress: emptyProgress(), core: {}, crew: [], counter: 1, activeRun: null,
  };
}

export function startRun(save: SaveData, planet: PlanetId, seed?: number): { save: SaveData; run: RunState } {
  const s = clone(save);
  s.counter++;
  const run: RunState = {
    seed: seed ?? ((s.counter * 2654435761) >>> 0), planet, floor: 0, augments: [], scrap: 0, ash: 0, cores: 0,
    materials: emptyMaterials(), blueprints: [], pack: clone(s.pack), loadout: clone(s.loadout), hp: -1, flasks: 0, rerolls: 1,
    roomsCleared: 0, kills: 0, time: 0, fragments: 0, rescued: [], loot: emptyLootState(), bossesDefeated: [], loreFound: [],
  };
  s.pack = []; // the pack travels with Rook; it comes back only on return
  s.progress = applyEvent(s.progress, { type: 'runStarted', planet }).progress;
  s.activeRun = run;
  return { save: s, run };
}

const line = (kind: SummaryLine['kind'], label: string, amount?: number): SummaryLine => ({ kind, label, amount });

function always(s: SaveData, run: RunState, kept: SummaryLine[]) {
  s.wallet.ash += run.ash; s.wallet.cores += run.cores; s.wallet.fragments = (s.wallet.fragments ?? 0) + (run.fragments ?? 0);
  if (run.fragments) kept.push(line('cores', 'Machine fragments', run.fragments));
  s.crew = s.crew ?? [];
  for (const c of run.rescued ?? []) { if (!s.crew.includes(c)) s.crew.push(c); kept.push(line('quest', `Rescued: ${c}`)); }
  if (run.ash) kept.push(line('ash', 'Ash', run.ash));
  if (run.cores) kept.push(line('cores', 'Cores', run.cores));
  for (const b of run.blueprints) { if (!s.blueprints.includes(b)) s.blueprints.push(b); kept.push(line('blueprint', `Blueprint: ${b}`)); }
  for (const l of run.loreFound) kept.push(line('lore', `Memory: ${l}`));
  s.loadout = clone(run.loadout);
  for (const it of Object.values(run.loadout)) if (it) kept.push({ kind: 'equipped', label: `${itemName(it)} (equipped)`, item: it });
}

function finish(s: SaveData, run: RunState, outcome: 'died' | 'returned', kept: SummaryLine[], lost: SummaryLine[], ended: SummaryLine[]): { save: SaveData; summary: RunSummary } {
  const before = new Set(s.progress.quests.completed);
  const r = applyEvent(s.progress, outcome === 'died' ? { type: 'died', planet: run.planet, floor: run.floor } : { type: 'returned', planet: run.planet, floor: run.floor });
  s.progress = r.progress;
  for (const id of run.loreFound) if (!s.progress.codex.includes(id)) s.progress.codex.push(id);
  s.activeRun = null; s.updatedAt = Date.now();
  const questsCompleted = s.progress.quests.completed.filter((q) => !before.has(q));
  for (const q of questsCompleted) kept.push(line('quest', `Quest complete: ${q}`));
  return { save: s, summary: { outcome, kept, lost, ended, questsCompleted, stats: { kills: run.kills, roomsCleared: run.roomsCleared, time: run.time, floor: run.floor, planet: run.planet } } };
}

export function resolveDeath(save: SaveData, run: RunState): { save: SaveData; summary: RunSummary } {
  const s = clone(save), kept: SummaryLine[] = [], lost: SummaryLine[] = [], ended: SummaryLine[] = [];
  always(s, run, kept);
  if (run.scrap) lost.push(line('scrap', 'Scrap', run.scrap));
  const m = run.materials; const mt = m.slag + m.filament + m.emberglass;
  if (mt) lost.push(line('materials', 'Materials', mt));
  for (const it of run.pack) lost.push({ kind: 'item', label: itemName(it), item: it });
  for (const a of run.augments) lost.push(line('augment', `Augment: ${a.id}`));
  return finish(s, run, 'died', kept, lost, ended);
}

export function resolveReturn(save: SaveData, run: RunState): { save: SaveData; summary: RunSummary } {
  const s = clone(save), kept: SummaryLine[] = [], lost: SummaryLine[] = [], ended: SummaryLine[] = [];
  always(s, run, kept);
  s.wallet.scrap += run.scrap; if (run.scrap) kept.push(line('scrap', 'Scrap', run.scrap));
  for (const k of ['slag', 'filament', 'emberglass'] as const) s.wallet.materials[k] += run.materials[k];
  const mt = run.materials.slag + run.materials.filament + run.materials.emberglass;
  if (mt) kept.push(line('materials', 'Materials', mt));
  s.pack = [...s.pack, ...clone(run.pack)];
  for (const it of run.pack) kept.push({ kind: 'item', label: itemName(it), item: it });
  for (const a of run.augments) ended.push(line('augment', `Augment: ${a.id}`));
  return finish(s, run, 'returned', kept, lost, ended);
}
