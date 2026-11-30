/**
 * Progression queries derived purely from SaveData: planet unlocks, hub (ship) growth per deck,
 * NPC/crew presence, permanent stat changes and NPC greetings.
 */
import { SURVIVOR_DEFS, SURVIVORS } from '../data/crew';
import { DIALOGUE, type DialogueCond, type DialogueLine, type NpcId } from '../data/dialogue';
import { DAMAGED_AT_START, DECKS, META_UPGRADES, type DeckId } from '../data/meta';
import { QUESTS } from '../data/quests';
import { coreStatChanges } from './meta';
import { availableQuests, questState } from './quests';
import { pick, type Rng } from './rng';
import { computeStats } from './stats';
import type { AugmentInstance, Loadout, PlanetId, SaveData, StatBlock, StatChange } from './types';

/** Ashkar always; Ulun/Verge once their gate is calibrated in Engineering (which needs the previous warden). */
export function unlockedPlanets(save: SaveData): PlanetId[] {
  const out: PlanetId[] = ['ashkar'];
  if (save.unlocks.includes('planet:ulun')) out.push('ulun');
  if (save.unlocks.includes('planet:verge')) out.push('verge');
  return out;
}

export function isPlanetUnlocked(save: SaveData, p: PlanetId): boolean {
  return unlockedPlanets(save).includes(p);
}

/** Permanent non-gear stat changes: Ash Core nodes + crew perks. Pass as computeStats' 4th argument. */
export function permanentStatChanges(save: SaveData): StatChange[] {
  const crew = save.crew.flatMap((id) => SURVIVOR_DEFS[id]?.perk.stats ?? []);
  return [...coreStatChanges(save.core), ...crew];
}

/** Convenience: full player stats for the hub (no augments) or a run. */
export function playerStats(save: SaveData, loadout: Loadout = save.loadout, augments: readonly AugmentInstance[] = []): StatBlock {
  return computeStats(loadout, augments, save.meta, permanentStatChanges(save));
}

// ---------------------------------------------------------------- hub (ship) state

export type DeckCondition = 'damaged' | 'repaired' | 'upgraded';

export const DECK_NAMES: Record<DeckId, string> = {
  bridge: 'Bridge', hangar: 'Hangar', armory: 'Armory & Forge', engineering: 'Engineering',
  quarters: 'Crew Quarters & Mess', medbay: 'Medbay', training: 'Training Deck',
};

export interface DeckState {
  id: DeckId;
  name: string;
  condition: DeckCondition;
  /** 0..1 how many lights are restored (art can map to lamp count / flicker) */
  lights: number;
  npcs: NpcId[];
  /** rescued survivors visible on this deck */
  crew: string[];
  /** quests available to accept (exclamation markers) from NPCs/crew on this deck */
  questsAvailable: number;
  /** quests completed and ready to claim on this deck */
  questsToClaim: number;
  /** usable stations (UI hooks): e.g. 'starChart', 'dropship', 'shop', 'forge', 'reactor', 'coreScanner', 'combatLab' */
  stations: string[];
}

export interface HubState {
  decks: Record<DeckId, DeckState>;
  npcs: NpcId[];
  crew: string[];
  planets: PlanetId[];
  /** 0..5 overall ship warmth (lighting/music intensity) */
  warmth: number;
  /** planets with survivors still to rescue (Bridge distress signals) */
  distressSignals: PlanetId[];
  codexCount: number;
}

const NPC_DECK: Record<Exclude<NpcId, 'hearth'>, DeckId> = {
  maren: 'hangar', cinder: 'armory', ilo: 'bridge', okoro: 'medbay', juno: 'engineering',
};

export function npcsPresent(save: SaveData): NpcId[] {
  const lt = save.progress.lifetime;
  const out: NpcId[] = ['maren', 'ilo', 'juno', 'hearth'];
  if (lt.runs >= 1) out.push('cinder');
  if ((save.meta.repair_medbay ?? 0) > 0) out.push('okoro');
  return out;
}

function deckCondition(save: SaveData, d: DeckId): DeckCondition {
  const lt = save.progress.lifetime;
  const repairedVia = META_UPGRADES.find((m) => m.kind === 'repair' && m.repairs === d);
  if (DAMAGED_AT_START.includes(d) && repairedVia && (save.meta[repairedVia.id] ?? 0) < 1) return 'damaged';
  const reactorLevels = META_UPGRADES.filter((m) => m.kind === 'reactor').reduce((a, m) => a + (save.meta[m.id] ?? 0), 0);
  const up: Record<DeckId, boolean> = {
    bridge: save.unlocks.includes('planet:verge'),
    hangar: lt.returns >= 5,
    armory: lt.highestUpgrade >= 3,
    engineering: reactorLevels >= 6,
    quarters: save.crew.length >= 4,
    medbay: Object.values(save.core).reduce((a, b) => a + b, 0) >= 6,
    training: lt.runs >= 5,
  };
  return up[d] ? 'upgraded' : 'repaired';
}

/**
 * Lights grow without purchases: every warden kill and successful return brightens the ship.
 * The first warden kill fully restores the Bridge.
 */
function deckLights(save: SaveData, d: DeckId, c: DeckCondition): number {
  const lt = save.progress.lifetime;
  const bosses = Object.keys(lt.bossKills).length;
  const bonus = 0.1 * bosses + 0.03 * Math.min(10, lt.returns);
  if (d === 'bridge' && bosses >= 1) return 1;
  if (c === 'damaged') return Math.min(0.35, 0.15 + bonus / 2);
  if (c === 'repaired') return Math.min(0.95, 0.65 + bonus);
  return 1;
}

const DECK_STATIONS: Record<DeckId, string[]> = {
  bridge: ['starChart', 'codex'], hangar: ['dropship', 'shop', 'stash'], armory: ['forge', 'schematics'],
  engineering: ['reactor', 'repairs', 'gateCalibration'], quarters: ['mess'], medbay: ['coreScanner', 'memories'],
  training: ['combatLab'],
};

export function hubState(save: SaveData): HubState {
  const npcs = npcsPresent(save);
  const quartersOpen = deckCondition(save, 'quarters') !== 'damaged';
  const crewVisible = save.crew;
  const decks = {} as Record<DeckId, DeckState>;
  for (const d of DECKS) {
    const condition = deckCondition(save, d);
    const deckNpcs = npcs.filter((n) => n !== 'hearth' && NPC_DECK[n as Exclude<NpcId, 'hearth'>] === d);
    if (d === 'engineering') deckNpcs.push('hearth');
    // until Quarters is repaired, crew who arrived wait in the Hangar
    const deckCrew = d === 'quarters' ? (quartersOpen ? crewVisible : []) : d === 'hangar' && !quartersOpen ? save.crew : [];
    const givers = new Set<string>([...deckNpcs, ...deckCrew]);
    const questsAvailable = availableQuests(save).filter((q) => givers.has(q.giver)).length;
    const questsToClaim = QUESTS.filter((q) => givers.has(q.giver) && questState(save, q.id) === 'completed').length;
    decks[d] = {
      id: d, name: DECK_NAMES[d], condition,
      lights: deckLights(save, d, condition),
      npcs: deckNpcs, crew: deckCrew, questsAvailable, questsToClaim,
      stations: condition === 'damaged' ? [] : DECK_STATIONS[d],
    };
  }
  const repaired = DECKS.filter((d) => decks[d].condition !== 'damaged').length;
  const upgraded = DECKS.filter((d) => decks[d].condition === 'upgraded').length;
  const bosses = Object.keys(save.progress.lifetime.bossKills).length;
  const returns = save.progress.lifetime.returns;
  const warmth = Math.min(5, Math.floor((repaired - 4) + upgraded / 2 + bosses * 0.67 + Math.min(1, returns / 3)));
  const distressSignals = (['ashkar', 'ulun', 'verge'] as PlanetId[]).filter((p) =>
    isPlanetUnlocked(save, p) && SURVIVORS.some((s) => s.planet === p && !save.crew.includes(s.id)));
  return {
    decks, npcs, crew: save.crew, planets: unlockedPlanets(save), warmth: Math.max(0, warmth),
    distressSignals, codexCount: save.progress.codex.length,
  };
}

/** Survivors still to rescue on a planet (engine/procgen can place one in an event room). */
export function survivorsAvailable(save: SaveData, planet: PlanetId, alreadyThisRun: readonly string[] = []): string[] {
  return SURVIVORS.filter((s) => s.planet === planet && !save.crew.includes(s.id) && !alreadyThisRun.includes(s.id)).map((s) => s.id);
}

// ---------------------------------------------------------------- dialogue

function condOk(c: DialogueCond | undefined, save: SaveData): boolean {
  if (!c) return true;
  const lt = save.progress.lifetime;
  const metaLevels = Object.values(save.meta).reduce((a, b) => a + b, 0);
  if (c.minRuns !== undefined && lt.runs < c.minRuns) return false;
  if (c.maxRuns !== undefined && lt.runs > c.maxRuns) return false;
  if (c.bossDefeated && !lt.bossKills[c.bossDefeated]) return false;
  if (c.bossNotDefeated && lt.bossKills[c.bossNotDefeated]) return false;
  if (c.minLore !== undefined && save.progress.codex.length < c.minLore) return false;
  if (c.maxLore !== undefined && save.progress.codex.length > c.maxLore) return false;
  if (c.minDeaths !== undefined && lt.deaths < c.minDeaths) return false;
  if (c.lastOutcome && lt.lastOutcome !== c.lastOutcome) return false;
  if (c.minMetaLevels !== undefined && metaLevels < c.minMetaLevels) return false;
  return true;
}

/** Eligible lines for an NPC, highest priority first. */
export function npcLines(npc: NpcId, save: SaveData): DialogueLine[] {
  return DIALOGUE.filter((l) => l.npc === npc && condOk(l.when, save)).sort((a, b) => b.priority - a.priority);
}

/** Greeting: random among the top-priority eligible lines. */
export function npcGreeting(npc: NpcId, save: SaveData, rng: Rng): DialogueLine | null {
  const lines = npcLines(npc, save);
  if (!lines.length) return null;
  const top = lines.filter((l) => l.priority === lines[0].priority);
  return pick(rng, top);
}

export function crewGreeting(id: string, rng: Rng): string | null {
  const s = SURVIVOR_DEFS[id];
  return s ? pick(rng, s.lines) : null;
}
