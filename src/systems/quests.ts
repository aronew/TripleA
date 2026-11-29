/**
 * Event-driven quests, codex and lifetime stats. `applyEvent(progress, ev)` is the single entry point.
 */
import { LORE, LORE_BY_ID } from '../data/lore';
import { QUEST_DEFS, QUESTS, questGoal, type QuestDef, type QuestGiver } from '../data/quests';
import { pick, type Rng } from './rng';
import type { GameEvent, LifetimeStats, PlanetId, ProgressState, SaveData } from './types';
import { rarityIndex } from './types';
import { grant } from './wallet';

export function emptyLifetime(): LifetimeStats {
  return {
    runs: 0, deaths: 0, returns: 0, kills: 0, eliteKills: 0, killsByEnemy: {}, killsByWeapon: {}, bossKills: {},
    deepestFloor: { ashkar: -1, ulun: -1, verge: -1 }, roomsCleared: 0, flawlessRooms: 0, itemsFound: {},
    secretsFound: 0, highestUpgrade: 0, survivorsRescued: 0, gatesActivated: 0, coreLevels: 0, decksRepaired: 0, lastOutcome: 'none',
  };
}

export function emptyProgress(): ProgressState {
  return { quests: { active: {}, completed: [], claimed: [] }, codex: [], lifetime: emptyLifetime() };
}

/** How much a single event advances quest `q` (0 = not relevant). For binary objectives returns 1 when met. */
function questDelta(q: QuestDef, ev: GameEvent, prevCodex: readonly string[]): number {
  const o = q.objective;
  switch (o.type) {
    case 'kill':
      if (ev.type !== 'enemyKilled') return 0;
      if (o.enemyId && ev.id !== o.enemyId) return 0;
      if (o.planet && ev.planet !== o.planet) return 0;
      if (o.weapon && ev.weapon !== o.weapon) return 0;
      if (o.elite && !ev.elite) return 0;
      return 1;
    case 'lore': {
      if (ev.type !== 'loreFound' || prevCodex.includes(ev.id)) return 0;
      const l = LORE_BY_ID[ev.id];
      if (!l || l.where === 'hub') return 0;
      return !o.planet || l.where === o.planet ? 1 : 0;
    }
    case 'boss': return ev.type === 'bossDefeated' && ev.id === o.bossId ? 1 : 0;
    case 'floor': return ev.type === 'floorReached' && ev.planet === o.planet && ev.floor >= o.floor ? 1 : 0;
    case 'flawlessRooms': return ev.type === 'roomCleared' && ev.noDamage && ev.kind !== 'corridor' ? 1 : 0;
    case 'clearRooms': return ev.type === 'roomCleared' && (!o.kind || ev.kind === o.kind) ? 1 : 0;
    case 'itemFound': return ev.type === 'itemFound' && rarityIndex(ev.rarity) >= rarityIndex(o.minRarity) ? 1 : 0;
    case 'returns': return ev.type === 'returned' ? 1 : 0;
    case 'secrets': return ev.type === 'secretFound' ? 1 : 0;
    case 'upgrade': return ev.type === 'itemUpgraded' && ev.level >= o.level ? 1 : 0;
    case 'rescue': return ev.type === 'survivorRescued' && (!o.planet || ev.planet === o.planet) ? 1 : 0;
    case 'gates': return ev.type === 'gateActivated' && (!o.planet || ev.planet === o.planet) ? 1 : 0;
    case 'coreLevels': return ev.type === 'coreAbsorbed' ? 1 : 0;
    case 'repairs': return ev.type === 'deckRepaired' ? 1 : 0;
  }
}

function updateLifetime(l: LifetimeStats, ev: GameEvent): LifetimeStats {
  const n: LifetimeStats = {
    ...l, killsByEnemy: { ...l.killsByEnemy }, killsByWeapon: { ...l.killsByWeapon }, bossKills: { ...l.bossKills },
    deepestFloor: { ...l.deepestFloor }, itemsFound: { ...l.itemsFound },
  };
  switch (ev.type) {
    case 'enemyKilled':
      n.kills++;
      if (ev.elite) n.eliteKills++;
      n.killsByEnemy[ev.id] = (n.killsByEnemy[ev.id] ?? 0) + 1;
      n.killsByWeapon[ev.weapon] = (n.killsByWeapon[ev.weapon] ?? 0) + 1;
      break;
    case 'bossDefeated': n.bossKills[ev.id] = (n.bossKills[ev.id] ?? 0) + 1; break;
    case 'floorReached': n.deepestFloor[ev.planet] = Math.max(n.deepestFloor[ev.planet], ev.floor); break;
    case 'roomCleared': n.roomsCleared++; if (ev.noDamage) n.flawlessRooms++; break;
    case 'itemFound': n.itemsFound[ev.rarity] = (n.itemsFound[ev.rarity] ?? 0) + 1; break;
    case 'secretFound': n.secretsFound++; break;
    case 'itemUpgraded': n.highestUpgrade = Math.max(n.highestUpgrade, ev.level); break;
    case 'runStarted': n.runs++; break;
    case 'survivorRescued': n.survivorsRescued++; break;
    case 'gateActivated': n.gatesActivated++; break;
    case 'coreAbsorbed': n.coreLevels++; break;
    case 'deckRepaired': n.decksRepaired++; break;
    case 'died': n.deaths++; n.lastOutcome = 'died'; break;
    case 'returned': n.returns++; n.lastOutcome = 'returned'; break;
  }
  return n;
}

export interface ApplyEventResult {
  progress: ProgressState;
  /** quest ids whose objective completed on this event */
  completed: string[];
  /** lore ids newly added to the codex */
  codexAdded: string[];
}

/** Pure: advance lifetime stats, codex and active quests. */
export function applyEvent(progress: ProgressState, ev: GameEvent): ApplyEventResult {
  const prevCodex = progress.codex;
  const codexAdded = ev.type === 'loreFound' && LORE_BY_ID[ev.id] && !prevCodex.includes(ev.id) ? [ev.id] : [];
  const active = { ...progress.quests.active };
  const completed = [...progress.quests.completed];
  const done: string[] = [];
  for (const [id, cur] of Object.entries(active)) {
    const q = QUEST_DEFS[id];
    if (!q) continue;
    const d = questDelta(q, ev, prevCodex);
    if (!d) continue;
    const next = Math.min(questGoal(q), cur + d);
    if (next >= questGoal(q)) {
      delete active[id];
      completed.push(id);
      done.push(id);
    } else active[id] = next;
  }
  return {
    progress: {
      quests: { ...progress.quests, active, completed },
      codex: [...prevCodex, ...codexAdded],
      lifetime: updateLifetime(progress.lifetime, ev),
    },
    completed: done,
    codexAdded,
  };
}

/** Convenience: apply an event to a whole save. */
export function applySaveEvent(save: SaveData, ev: GameEvent): { save: SaveData } & Omit<ApplyEventResult, 'progress'> {
  const r = applyEvent(save.progress, ev);
  return { save: { ...save, progress: r.progress }, completed: r.completed, codexAdded: r.codexAdded };
}

function questState(save: SaveData, id: string): 'available' | 'locked' | 'active' | 'completed' | 'claimed' {
  const qp = save.progress.quests;
  if (qp.claimed.includes(id)) return 'claimed';
  if (qp.completed.includes(id)) return 'completed';
  if (id in qp.active) return 'active';
  const q = QUEST_DEFS[id];
  const r = q.requires;
  if (r) {
    if (r.quests?.some((x) => !qp.claimed.includes(x) && !qp.completed.includes(x))) return 'locked';
    if (r.bosses?.some((b) => !save.progress.lifetime.bossKills[b])) return 'locked';
    if (r.unlocks?.some((u) => !save.unlocks.includes(u))) return 'locked';
    if (r.minRuns !== undefined && save.progress.lifetime.runs < r.minRuns) return 'locked';
    if (r.crew?.some((c) => !save.crew.includes(c))) return 'locked';
    if (r.meta && Object.entries(r.meta).some(([k, v]) => (save.meta[k] ?? 0) < v)) return 'locked';
  }
  return 'available';
}

export { questState };

export function availableQuests(save: SaveData, giver?: QuestGiver): QuestDef[] {
  return QUESTS.filter((q) => (!giver || q.giver === giver) && questState(save, q.id) === 'available');
}

/** Accept; progress starts at 0, except boss/floor/upgrade already satisfied (completes) and lore (codex counted). */
export function acceptQuest(save: SaveData, id: string): SaveData | null {
  if (!QUEST_DEFS[id] || questState(save, id) !== 'available') return null;
  const q = QUEST_DEFS[id];
  const lt = save.progress.lifetime;
  const o = q.objective;
  const already = (o.type === 'boss' && !!lt.bossKills[o.bossId])
    || (o.type === 'floor' && lt.deepestFloor[o.planet] >= o.floor)
    || (o.type === 'upgrade' && lt.highestUpgrade >= o.level);
  // lore objectives credit fragments already in the codex (finding lore before meeting Ilo still counts)
  const start = o.type === 'lore'
    ? save.progress.codex.filter((c) => { const l = LORE_BY_ID[c]; return l && l.where !== 'hub' && (!o.planet || l.where === o.planet); }).length
    : 0;
  const qp = save.progress.quests;
  const quests = already || start >= questGoal(q)
    ? { ...qp, completed: [...qp.completed, id] }
    : { ...qp, active: { ...qp.active, [id]: start } };
  return { ...save, progress: { ...save.progress, quests } };
}

/** Claim a completed quest's reward. */
export function claimQuest(save: SaveData, id: string): SaveData | null {
  if (questState(save, id) !== 'completed') return null;
  const r = QUEST_DEFS[id].reward;
  const qp = save.progress.quests;
  return {
    ...save,
    wallet: grant(save.wallet, r),
    blueprints: r.blueprint && !save.blueprints.includes(r.blueprint) ? [...save.blueprints, r.blueprint] : save.blueprints,
    unlocks: r.unlock && !save.unlocks.includes(r.unlock) ? [...save.unlocks, r.unlock] : save.unlocks,
    progress: { ...save.progress, quests: { ...qp, completed: qp.completed.filter((x) => x !== id), claimed: [...qp.claimed, id] } },
  };
}

export function questProgress(save: SaveData, id: string): { current: number; goal: number } {
  const q = QUEST_DEFS[id];
  const goal = questGoal(q);
  const st = questState(save, id);
  if (st === 'completed' || st === 'claimed') return { current: goal, goal };
  return { current: save.progress.quests.active[id] ?? 0, goal };
}

/** Pick an unfound lore fragment for a marker (excluding ids already placed this run). null if all found. */
export function nextLoreFragment(
  codex: readonly string[], planet: PlanetId, rng: Rng, exclude: readonly string[] = [],
): string | null {
  const pool = LORE.filter((l) => l.where === planet && !codex.includes(l.id) && !exclude.includes(l.id));
  return pool.length ? pick(rng, pool).id : null;
}
