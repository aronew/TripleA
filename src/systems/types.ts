/**
 * Systems-internal contracts (items, augments, economy, quests, save).
 * Cross-module contracts (StatBlock, ItemInstance, ...) live in src/shared/types.ts.
 */
import type {
  ItemInstance, ItemSlot, Loadout, PlanetId, Rarity, RoomKind, StatBlock, StatusId, TriggerEffect,
  WeaponArchetype,
} from '../shared/types';

export type { RoomKind, ItemInstance, ItemSlot, Loadout, PlanetId, Rarity, StatBlock, StatusId, TriggerEffect, WeaponArchetype };

export const RARITIES: readonly Rarity[] = ['common', 'uncommon', 'rare', 'relic', 'ascendant'];
export const PLANETS: readonly PlanetId[] = ['ashkar', 'ulun', 'verge'];
export const STATUSES: readonly StatusId[] = ['burn', 'shock', 'rend', 'slow'];
export const ARCHETYPES: readonly WeaponArchetype[] = ['carbine', 'scatter', 'rail', 'launcher', 'arc', 'blade'];

export function rarityIndex(r: Rarity): number {
  return RARITIES.indexOf(r);
}
export function planetIndex(p: PlanetId): number {
  return PLANETS.indexOf(p);
}

// ---------------------------------------------------------------- stats

/** Every numeric StatBlock field, with statusChance flattened as `statusChance.<id>`. */
export type StatKey =
  | Exclude<keyof StatBlock, 'statusChance'>
  | `statusChance.${StatusId}`;

/**
 * flat: added to the base value.
 * inc:  "increased" %; summed WITHIN a source category, categories multiply.
 * more: independent multiplier (1 + value), always multiplies.
 */
export type StatOp = 'flat' | 'inc' | 'more';

export interface StatChange {
  stat: StatKey;
  op: StatOp;
  value: number;
}

/** Source categories for stacking: inc% are additive inside a category, multiplicative across. */
export type StatCategory = 'gear' | 'augment' | 'meta';

// ---------------------------------------------------------------- currencies

export type MaterialId = 'slag' | 'filament' | 'emberglass';
export const MATERIALS: readonly MaterialId[] = ['slag', 'filament', 'emberglass'];
export type Materials = Record<MaterialId, number>;

export interface Wallet {
  /** banked Scrap (from successful returns); spent at Maren & Cinder */
  scrap: number;
  ash: number;
  cores: number;
  /** machine fragments absorbed by the Ash Core (Medbay currency; kept always) */
  fragments: number;
  materials: Materials;
}

export interface Cost {
  scrap?: number;
  ash?: number;
  cores?: number;
  fragments?: number;
  materials?: Partial<Materials>;
}

// ---------------------------------------------------------------- augments

export type PathId = 'cinder' | 'arc' | 'rend' | 'gravity' | 'bulwark';
export const PATHS: readonly PathId[] = ['cinder', 'arc', 'rend', 'gravity', 'bulwark'];

export interface AugmentInstance {
  id: string;
  level: number; // 1..maxLevel
}

// ---------------------------------------------------------------- loot

export type BossId = 'crucible_saint' | 'choir_engine' | 'last_regent';
export const BOSS_OF: Record<PlanetId, BossId> = {
  ashkar: 'crucible_saint',
  ulun: 'choir_engine',
  verge: 'last_regent',
};

export interface LootState {
  /** item drops since the last rare-or-better (pity counter) */
  sinceRare: number;
  /** total item drops this run */
  drops: number;
}

// ---------------------------------------------------------------- events (quests, codex, lifetime)

export type GameEvent =
  | { type: 'enemyKilled'; id: string; planet: PlanetId; weapon: WeaponArchetype; elite?: boolean }
  | { type: 'roomCleared'; kind: RoomKind; noDamage: boolean; planet?: PlanetId }
  | { type: 'bossDefeated'; id: BossId; planet: PlanetId; noDamage?: boolean }
  | { type: 'floorReached'; planet: PlanetId; floor: number }
  | { type: 'itemFound'; rarity: Rarity; baseId?: string }
  | { type: 'loreFound'; id: string }
  | { type: 'secretFound'; planet: PlanetId }
  | { type: 'augmentChosen'; id: string }
  | { type: 'itemUpgraded'; level: number }
  | { type: 'runStarted'; planet: PlanetId }
  | { type: 'survivorRescued'; id: string; planet: PlanetId }
  | { type: 'gateActivated'; planet: PlanetId; floor: number }
  | { type: 'coreAbsorbed'; nodeId: string; level: number }
  | { type: 'deckRepaired'; deck: string }
  | { type: 'died'; planet: PlanetId; floor: number }
  | { type: 'returned'; planet: PlanetId; floor: number };

export interface LifetimeStats {
  runs: number;
  deaths: number;
  returns: number;
  kills: number;
  eliteKills: number;
  killsByEnemy: Record<string, number>;
  killsByWeapon: Partial<Record<WeaponArchetype, number>>;
  bossKills: Partial<Record<BossId, number>>;
  /** deepest floor index reached per planet (-1 = never) */
  deepestFloor: Record<PlanetId, number>;
  roomsCleared: number;
  flawlessRooms: number;
  itemsFound: Partial<Record<Rarity, number>>;
  secretsFound: number;
  highestUpgrade: number;
  survivorsRescued: number;
  gatesActivated: number;
  coreLevels: number;
  decksRepaired: number;
  lastOutcome: 'none' | 'died' | 'returned';
}

export interface QuestProgress {
  /** accepted, not yet completed: questId -> progress count */
  active: Record<string, number>;
  /** objective done, reward not yet claimed */
  completed: string[];
  /** reward claimed */
  claimed: string[];
}

export interface ProgressState {
  quests: QuestProgress;
  /** codex: found lore fragment ids (kept always) */
  codex: string[];
  lifetime: LifetimeStats;
}

// ---------------------------------------------------------------- run & save

export interface RunState {
  seed: number;
  planet: PlanetId;
  /** 0, 1 = explore floors; 2 = boss floor */
  floor: number;
  augments: AugmentInstance[];
  /** run currency, lost on death */
  scrap: number;
  /** Ash picked up this run (kept always; credited on resolve) */
  ash: number;
  /** Cores picked up this run (kept always) */
  cores: number;
  /** machine fragments absorbed this run (kept always) */
  fragments: number;
  /** survivors rescued this run (they board the dropship: kept always) */
  rescued: string[];
  /** Materials from in-run salvage (carried: lost on death) */
  materials: Materials;
  /** blueprints found this run (kept always) */
  blueprints: string[];
  pack: ItemInstance[];
  loadout: Loadout;
  hp: number;
  flasks: number;
  rerolls: number;
  roomsCleared: number;
  kills: number;
  /** seconds */
  time: number;
  loot: LootState;
  bossesDefeated: BossId[];
  loreFound: string[];
  /** augment ids offered in the current offer (for reroll exclusion) */
  lastOffer?: string[];
  /** true until the meta "starting choice" offer is consumed */
  startingChoicePending?: boolean;
}

export interface SaveData {
  version: number;
  createdAt: number;
  updatedAt: number;
  wallet: Wallet;
  loadout: Loadout;
  /** hub pack (carried into runs; unequipped items are lost on death) */
  pack: ItemInstance[];
  stash: ItemInstance[];
  /** meta upgrade id -> purchased level */
  meta: Record<string, number>;
  /** generic unlock keys, e.g. 'weapon:glaive', 'planet:ulun' */
  unlocks: string[];
  blueprints: string[];
  progress: ProgressState;
  /** Ash Core node id -> level (Medbay) */
  core: Record<string, number>;
  /** rescued survivor ids (crew aboard The Last Ember) */
  crew: string[];
  /** monotonically increasing counter for deterministic seeds/uids */
  counter: number;
  /** optional in-progress run snapshot (engine may persist mid-run) */
  activeRun?: RunState | null;
}

export interface SummaryLine {
  kind: 'ash' | 'cores' | 'fragments' | 'crew' | 'scrap' | 'materials' | 'item' | 'equipped' | 'augment' | 'blueprint' | 'lore' | 'quest';
  label: string;
  amount?: number;
  item?: ItemInstance;
}

export interface RunSummary {
  outcome: 'died' | 'returned';
  kept: SummaryLine[];
  lost: SummaryLine[];
  /** run-scoped things that end either way (augments on return) */
  ended: SummaryLine[];
  stats: { kills: number; roomsCleared: number; time: number; floor: number; planet: PlanetId };
  questsCompleted: string[];
}

export type { TriggerEffect as Trigger };
