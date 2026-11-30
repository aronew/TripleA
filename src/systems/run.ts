/**
 * Run lifecycle and the persistence rules (VISION.md table, binding):
 *   Kept always:                Ash, Cores, Fragments, unlocks, blueprints, quest progress, codex, stash,
 *                               rescued crew, and EQUIPPED gear (weapon/armor/charm)
 *   Kept on successful return:  everything carried (Scrap banked, Materials banked, pack items)
 *   Lost on death:              run augments, Scrap, Materials carried, UNEQUIPPED pack items
 * Run augments always end with the run (listed under `ended` on return).
 */
import { FLASK_HEAL } from '../data/meta';
import { itemName } from './items';
import { addItem, equip, PACK_CAPACITY, type Inventory, type InvResult } from './inventory';
import type { LootDrop } from './loot';
import { emptyLootState } from './loot';
import { flasksFor, hasStartingChoice, rerollsFor } from './meta';
import { isPlanetUnlocked, playerStats } from './progression';
import { applyEvent } from './quests';
import type { ItemInstance, PlanetId, RunState, RunSummary, SaveData, SummaryLine } from './types';
import { emptyMaterials } from './wallet';
import { AUGMENT_DEFS } from '../data/augments';
import { SURVIVOR_DEFS, SURVIVORS } from '../data/crew';
import { BOSS_OF } from './types';
import { LORE_BY_ID } from '../data/lore';

export const BOSS_FLOOR = 2;

export function startRun(save: SaveData, opts: { planet: PlanetId; seed?: number }): { save: SaveData; run: RunState } {
  if (!isPlanetUnlocked(save, opts.planet)) throw new Error(`planet locked: ${opts.planet}`);
  const seed = (opts.seed ?? (save.counter * 2654435761) >>> 0) >>> 0;
  const stats = playerStats(save);
  const run: RunState = {
    seed, planet: opts.planet, floor: 0, augments: [], scrap: 0, ash: 0, cores: 0, fragments: 0, rescued: [],
    materials: emptyMaterials(), blueprints: [],
    pack: save.pack.map((i) => ({ ...i, mods: i.mods.map((m) => ({ ...m })) })),
    loadout: { ...save.loadout },
    hp: stats.maxHp, flasks: flasksFor(save.meta), rerolls: rerollsFor(save.meta),
    roomsCleared: 0, kills: 0, time: 0, loot: emptyLootState(), bossesDefeated: [], loreFound: [],
    startingChoicePending: hasStartingChoice(save.meta),
  };
  const ev = applyEvent(save.progress, { type: 'runStarted', planet: opts.planet });
  return { save: { ...save, counter: save.counter + 1, progress: ev.progress, activeRun: run }, run };
}

/** Credit a loot drop to the run. Items that do not fit the pack are returned as `overflow` (leave on floor). */
export function gainLoot(run: RunState, drop: LootDrop): { run: RunState; overflow: ItemInstance[] } {
  const pack = run.pack.slice();
  const overflow: ItemInstance[] = [];
  for (const it of drop.items) (pack.length < PACK_CAPACITY ? pack : overflow).push(it);
  return {
    run: {
      ...run, scrap: run.scrap + drop.scrap, ash: run.ash + drop.ash, cores: run.cores + drop.cores,
      fragments: run.fragments + drop.fragments, pack,
      blueprints: [...run.blueprints, ...drop.blueprints.filter((b) => !run.blueprints.includes(b))],
    },
    overflow,
  };
}

/** Inventory ops during a run (no stash access). */
export function runInventory(run: RunState): Inventory {
  return { loadout: run.loadout, pack: run.pack, stash: [] };
}
export function withInventory(run: RunState, r: InvResult): RunState {
  return r.ok ? { ...run, loadout: r.inv.loadout, pack: r.inv.pack } : run;
}
export const runEquip = (run: RunState, uid: string) => withInventory(run, equip(runInventory(run), uid));
export const runPickup = (run: RunState, item: ItemInstance) => withInventory(run, addItem(runInventory(run), item));

export function advanceFloor(run: RunState): RunState {
  return { ...run, floor: Math.min(BOSS_FLOOR, run.floor + 1) };
}

export function useFlask(run: RunState, maxHp: number): RunState | null {
  if (run.flasks <= 0 || run.hp >= maxHp) return null;
  return { ...run, flasks: run.flasks - 1, hp: Math.min(maxHp, run.hp + Math.round(maxHp * FLASK_HEAL)) };
}

export function rescueSurvivor(run: RunState, id: string): RunState {
  return run.rescued.includes(id) ? run : { ...run, rescued: [...run.rescued, id] };
}

// ---------------------------------------------------------------- resolution

function itemLine(kind: SummaryLine['kind'], item: ItemInstance): SummaryLine {
  return { kind, label: itemName(item), item };
}

function alwaysKept(save: SaveData, run: RunState): { save: SaveData; lines: SummaryLine[] } {
  const lines: SummaryLine[] = [];
  if (run.ash) lines.push({ kind: 'ash', label: `${run.ash} Ash`, amount: run.ash });
  if (run.cores) lines.push({ kind: 'cores', label: `${run.cores} Core${run.cores > 1 ? 's' : ''}`, amount: run.cores });
  if (run.fragments) lines.push({ kind: 'fragments', label: `${run.fragments} Machine Fragments`, amount: run.fragments });
  const newBps = run.blueprints.filter((b) => !save.blueprints.includes(b));
  for (const b of newBps) lines.push({ kind: 'blueprint', label: `Blueprint: ${b}` });
  const newCrew = run.rescued.filter((c) => !save.crew.includes(c));
  for (const c of newCrew) lines.push({ kind: 'crew', label: `${SURVIVOR_DEFS[c]?.name ?? c} joined the crew` });
  for (const l of run.loreFound) lines.push({ kind: 'lore', label: `Codex: ${LORE_BY_ID[l]?.title ?? l}` });
  for (const s of ['weapon', 'armor', 'charm'] as const) {
    const it = run.loadout[s];
    if (it) lines.push(itemLine('equipped', it));
  }
  return {
    save: {
      ...save,
      wallet: {
        ...save.wallet, ash: save.wallet.ash + run.ash, cores: save.wallet.cores + run.cores,
        fragments: (save.wallet.fragments ?? 0) + run.fragments,
      },
      blueprints: [...save.blueprints, ...newBps],
      crew: [...save.crew, ...newCrew],
      loadout: { ...run.loadout },
      activeRun: null,
    },
    lines,
  };
}

function augmentLines(run: RunState): SummaryLine[] {
  return run.augments.map((a) => ({ kind: 'augment' as const, label: `${AUGMENT_DEFS[a.id]?.name ?? a.id} ${'I'.repeat(a.level)}` }));
}

function stats(run: RunState) {
  return { kills: run.kills, roomsCleared: run.roomsCleared, time: run.time, floor: run.floor, planet: run.planet };
}

export function resolveDeath(save: SaveData, run: RunState): { save: SaveData; summary: RunSummary } {
  const k = alwaysKept(save, run);
  const lost: SummaryLine[] = [];
  if (run.scrap) lost.push({ kind: 'scrap', label: `${run.scrap} Scrap`, amount: run.scrap });
  const mat = run.materials.slag + run.materials.filament + run.materials.emberglass;
  if (mat) lost.push({ kind: 'materials', label: `${mat} Materials`, amount: mat });
  for (const it of run.pack) lost.push(itemLine('item', it));
  lost.push(...augmentLines(run));
  const ev = applyEvent(k.save.progress, { type: 'died', planet: run.planet, floor: run.floor });
  return {
    save: { ...k.save, pack: [], progress: ev.progress },
    summary: { outcome: 'died', kept: k.lines, lost, ended: [], stats: stats(run), questsCompleted: ev.completed },
  };
}

export function resolveReturn(save: SaveData, run: RunState): { save: SaveData; summary: RunSummary } {
  const k = alwaysKept(save, run);
  const kept = [...k.lines];
  if (run.scrap) kept.push({ kind: 'scrap', label: `${run.scrap} Scrap`, amount: run.scrap });
  const mat = run.materials.slag + run.materials.filament + run.materials.emberglass;
  if (mat) kept.push({ kind: 'materials', label: `${mat} Materials`, amount: mat });
  for (const it of run.pack) kept.push(itemLine('item', it));
  const w = k.save.wallet;
  const ev = applyEvent(k.save.progress, { type: 'returned', planet: run.planet, floor: run.floor });
  // story arrival: the first return after a warden kill brings a survivor freed from that gate core
  const boss = BOSS_OF[run.planet];
  const storyKey = `story:warden:${boss}`;
  let crew = k.save.crew;
  let unlocks = k.save.unlocks;
  if (ev.progress.lifetime.bossKills[boss] && !unlocks.includes(storyKey)) {
    unlocks = [...unlocks, storyKey];
    const freed = SURVIVORS.find((x) => x.planet === run.planet && !crew.includes(x.id));
    if (freed) {
      crew = [...crew, freed.id];
      kept.push({ kind: 'crew', label: `${freed.name} was freed from the gate core and joined the crew` });
    }
  }
  return {
    save: {
      ...k.save,
      wallet: {
        ...w, scrap: w.scrap + run.scrap,
        materials: {
          slag: w.materials.slag + run.materials.slag, filament: w.materials.filament + run.materials.filament,
          emberglass: w.materials.emberglass + run.materials.emberglass,
        },
      },
      pack: run.pack.slice(),
      progress: ev.progress,
      crew, unlocks,
    },
    summary: { outcome: 'returned', kept, lost: [], ended: augmentLines(run), stats: stats(run), questsCompleted: ev.completed },
  };
}

/** Record a lore pickup on the run (for the summary). Also fire `loreFound` through applyEvent for the codex. */
export function recordLore(run: RunState, id: string): RunState {
  return run.loreFound.includes(id) ? run : { ...run, loreFound: [...run.loreFound, id] };
}
