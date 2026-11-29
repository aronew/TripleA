/**
 * Quests from Archivist Ilo, Maren Vey and Old Cinder. Progress is event-driven (systems/quests.ts applyEvent).
 * Quests are offered by their giver once `requires` is met; the player accepts, progresses, then claims.
 */
import type { BossId, Cost, PlanetId, Rarity, RoomKind, WeaponArchetype } from '../systems/types';

export type QuestGiver = 'ilo' | 'maren' | 'cinder';

export type QuestObjective =
  | { type: 'kill'; count: number; enemyId?: string; planet?: PlanetId; weapon?: WeaponArchetype; elite?: boolean }
  | { type: 'lore'; count: number; planet?: PlanetId }
  | { type: 'boss'; bossId: BossId }
  | { type: 'floor'; planet: PlanetId; floor: number }
  | { type: 'flawlessRooms'; count: number }
  | { type: 'clearRooms'; count: number; kind?: RoomKind }
  | { type: 'itemFound'; count: number; minRarity: Rarity }
  | { type: 'returns'; count: number }
  | { type: 'secrets'; count: number }
  | { type: 'upgrade'; level: number };

export interface QuestReward extends Cost {
  blueprint?: string;
  unlock?: string;
}

export interface QuestDef {
  id: string;
  giver: QuestGiver;
  title: string;
  desc: string;
  objective: QuestObjective;
  reward: QuestReward;
  requires?: { quests?: string[]; bosses?: BossId[]; unlocks?: string[]; minRuns?: number };
}

export const QUESTS: QuestDef[] = [
  // ---------------------------------------------------------------- Archivist Ilo — lore & wardens
  { id: 'ilo_whispers', giver: 'ilo', title: 'Whispers in the Slag',
    desc: 'Recover a single written fragment from Ashkar. Anything. A name will do.',
    objective: { type: 'lore', count: 1, planet: 'ashkar' }, reward: { ash: 20 } },
  { id: 'ilo_testament', giver: 'ilo', title: 'The Foundry\'s Testament',
    desc: 'Recover five fragments from Ashkar so I can piece together what the Kesh were building.',
    objective: { type: 'lore', count: 5, planet: 'ashkar' }, reward: { ash: 40, blueprint: 'bp_pilgrim_edge' },
    requires: { quests: ['ilo_whispers'] } },
  { id: 'ilo_saint', giver: 'ilo', title: 'Unmake the Saint',
    desc: 'The Crucible Saint guards the heart of the foundry. Lay it to rest.',
    objective: { type: 'boss', bossId: 'crucible_saint' }, reward: { ash: 50, cores: 1 },
    requires: { quests: ['ilo_whispers'] } },
  { id: 'ilo_choir_pages', giver: 'ilo', title: 'Pages Under Water',
    desc: 'Ulun\'s archive is drowned but not lost. Bring me five of its pages.',
    objective: { type: 'lore', count: 5, planet: 'ulun' }, reward: { ash: 70, materials: { filament: 4 } },
    requires: { bosses: ['crucible_saint'] } },
  { id: 'ilo_choir', giver: 'ilo', title: 'Silence the Choir',
    desc: 'Four million voices, one song, no ending. Give it one.',
    objective: { type: 'boss', bossId: 'choir_engine' }, reward: { ash: 90, cores: 1 },
    requires: { bosses: ['crucible_saint'] } },
  { id: 'ilo_regent_rolls', giver: 'ilo', title: 'Rolls of the Interred',
    desc: 'Verge kept records of every death it refused. Find five.',
    objective: { type: 'lore', count: 5, planet: 'verge' }, reward: { ash: 110, materials: { emberglass: 3 } },
    requires: { bosses: ['choir_engine'] } },
  { id: 'ilo_regent', giver: 'ilo', title: 'The Last Decree',
    desc: 'The Last Regent still rules a court of the dead. End the reign.',
    objective: { type: 'boss', bossId: 'last_regent' }, reward: { ash: 150, cores: 2 },
    requires: { bosses: ['choir_engine'] } },
  { id: 'ilo_complete', giver: 'ilo', title: 'The Whole Codex',
    desc: 'Every world wrote its own ending. Bring me all twenty-four fragments.',
    objective: { type: 'lore', count: 24 }, reward: { ash: 200, cores: 1 },
    requires: { quests: ['ilo_testament'] } },

  // ---------------------------------------------------------------- Maren Vey — culls & hauls
  { id: 'maren_husks', giver: 'maren', title: 'Thin the Husks',
    desc: 'Cinder husks keep wandering toward the old trade lifts. Put thirty of them down.',
    objective: { type: 'kill', count: 30, enemyId: 'cinder_husk' }, reward: { scrap: 80, ash: 15 } },
  { id: 'maren_mites', giver: 'maren', title: 'Mite Season',
    desc: 'Ember mites chewed through my last supply crate. Twenty-five of them, please. From a distance.',
    objective: { type: 'kill', count: 25, enemyId: 'ember_mite' }, reward: { scrap: 60, ash: 20 },
    requires: { minRuns: 1 } },
  { id: 'maren_haul', giver: 'maren', title: 'Salvage Rights',
    desc: 'Find three pieces of rare-or-better gear. I want to know what is still out there.',
    objective: { type: 'itemFound', count: 3, minRarity: 'rare' }, reward: { ash: 30, materials: { filament: 2 } } },
  { id: 'maren_homecoming', giver: 'maren', title: 'Bring It Home',
    desc: 'Come back alive with your pockets full. Once. Prove it can be done.',
    objective: { type: 'returns', count: 1 }, reward: { ash: 25, scrap: 50 } },
  { id: 'maren_eels', giver: 'maren', title: 'Lights Out',
    desc: 'Lantern eels are worth a fortune in filament. Twenty, and I will cut you in.',
    objective: { type: 'kill', count: 20, enemyId: 'lantern_eel' }, reward: { scrap: 150, materials: { filament: 5 } },
    requires: { bosses: ['crucible_saint'] } },
  { id: 'maren_secrets', giver: 'maren', title: 'Hidden Shelves',
    desc: 'Every ruin has a room nobody was meant to find. Find three.',
    objective: { type: 'secrets', count: 3 }, reward: { ash: 40, materials: { emberglass: 1 } },
    requires: { minRuns: 2 } },

  // ---------------------------------------------------------------- Old Cinder — craft & discipline
  { id: 'cinder_steady', giver: 'cinder', title: 'Steady Hands',
    desc: 'Clear five rooms without taking a single hit. A smith who flinches loses fingers.',
    objective: { type: 'flawlessRooms', count: 5 }, reward: { ash: 30, blueprint: 'bp_heartcoal' } },
  { id: 'cinder_temper', giver: 'cinder', title: 'First Temper',
    desc: 'Bring any piece of gear to upgrade level 2. Learn what the steel costs.',
    objective: { type: 'upgrade', level: 2 }, reward: { materials: { slag: 10, filament: 2 } } },
  { id: 'cinder_blade', giver: 'cinder', title: 'Edge Discipline',
    desc: 'Forty kills with a blade. Learn its rhythm before you learn another.',
    objective: { type: 'kill', count: 40, weapon: 'blade' }, reward: { ash: 25, materials: { slag: 8 } } },
  { id: 'cinder_glaive', giver: 'cinder', title: 'Reach and Return',
    desc: 'Fifty kills with a glaive. Keep them at the end of the haft.',
    objective: { type: 'kill', count: 50, weapon: 'glaive' }, reward: { ash: 40, blueprint: 'bp_undertow' },
    requires: { unlocks: ['weapon:glaive'] } },
  { id: 'cinder_maul', giver: 'cinder', title: 'Weight of Stars',
    desc: 'Fifty kills with a maul. Let gravity do half the work.',
    objective: { type: 'kill', count: 50, weapon: 'maul' }, reward: { ash: 50, blueprint: 'bp_anvil_kesh' },
    requires: { unlocks: ['weapon:maul'] } },
  { id: 'cinder_coil', giver: 'cinder', title: 'Line of Fire',
    desc: 'Fifty kills with a coil repeater. Distance is a kind of armour.',
    objective: { type: 'kill', count: 50, weapon: 'coil' }, reward: { ash: 50, blueprint: 'bp_choirwire' },
    requires: { unlocks: ['weapon:coil'] } },
  { id: 'cinder_fangs', giver: 'cinder', title: 'Twin Teeth',
    desc: 'Fifty kills with the fangs. Never stop moving.',
    objective: { type: 'kill', count: 50, weapon: 'fangs' }, reward: { ash: 60, blueprint: 'bp_gravetooth' },
    requires: { unlocks: ['weapon:fangs'] } },
  { id: 'cinder_elites', giver: 'cinder', title: 'Proof of Mettle',
    desc: 'Defeat ten elites. Bring me the dents in your armour as proof.',
    objective: { type: 'kill', count: 10, elite: true }, reward: { ash: 45, materials: { emberglass: 2 } },
    requires: { minRuns: 2 } },
  { id: 'cinder_deep', giver: 'cinder', title: 'Into the Boss Floor',
    desc: 'Reach the Crucible floor of Ashkar. I need a reading of the heat down there.',
    objective: { type: 'floor', planet: 'ashkar', floor: 2 }, reward: { ash: 20, materials: { slag: 6 } } },
];

export const QUEST_DEFS: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

/** Number the progress counter must reach. Boss/floor/upgrade objectives are binary (1). */
export function questGoal(q: QuestDef): number {
  const o = q.objective;
  return 'count' in o ? o.count : 1;
}
