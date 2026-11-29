/**
 * Permanent ship upgrades (Engineering: reactor + repairs + gate calibration, Juno) and Armory schematics.
 * Bought with Ash (and Cores / banked Scrap for the big ones).
 * `costs[i]` is the price of level i+1. Stat-bearing upgrades list StatChanges PER LEVEL (multiplied by level).
 */
import type { BossId, Cost, StatChange } from '../systems/types';

export type DeckId = 'bridge' | 'hangar' | 'armory' | 'engineering' | 'quarters' | 'medbay' | 'training';

export interface MetaUpgradeDef {
  id: string;
  /** which deck sells it; 'engineering' covers reactor upgrades, repairs and gate calibration */
  deck: DeckId;
  /** 'reactor' stat/utility upgrade, 'repair' restores a deck, 'gate' unlocks a region, 'schematic' unlocks a weapon */
  kind: 'reactor' | 'repair' | 'gate' | 'schematic';
  /** for kind 'repair': deck restored */
  repairs?: DeckId;
  name: string;
  desc: string;
  flavor: string;
  maxLevel: number;
  costs: Cost[];
  /** stat changes per purchased level */
  perLevel?: StatChange[];
  /** unlock key granted at level 1 (e.g. 'weapon:scatter') */
  grantsUnlock?: string;
  requires?: { bosses?: BossId[]; meta?: Record<string, number>; minRuns?: number };
}

export const META_UPGRADES: MetaUpgradeDef[] = [
  {
    id: 'vitality', deck: 'engineering', kind: 'reactor', name: 'Reactor-Warmed Blood', desc: '+10 Max HP per level.',
    flavor: 'Juno reroutes reactor heat through your bunk. Wake a little harder to kill.', maxLevel: 5,
    costs: [{ ash: 40 }, { ash: 70 }, { ash: 110 }, { ash: 160 }, { ash: 220 }],
    perLevel: [{ stat: 'maxHp', op: 'flat', value: 10 }],
  },
  {
    id: 'flask', deck: 'engineering', kind: 'reactor', name: 'Ember Flask', desc: '+1 healing flask per expedition (heals 35% Max HP).',
    flavor: 'Distilled Hearth-light. Tastes like a summer nobody remembers.', maxLevel: 3,
    costs: [{ ash: 60 }, { ash: 120 }, { ash: 200, cores: 1 }],
  },
  {
    id: 'plating', deck: 'engineering', kind: 'reactor', name: 'Reactor Plating', desc: '+2% Armor per level.',
    flavor: 'Cinder hammers shielding offcuts into your coat lining.', maxLevel: 3,
    costs: [{ ash: 55 }, { ash: 110 }, { ash: 190 }],
    perLevel: [{ stat: 'armor', op: 'flat', value: 0.02 }],
  },
  {
    id: 'ember_well', deck: 'engineering', kind: 'reactor', name: 'Ember Well', desc: '+10 Max Ember and +5% Ember Gain per level.',
    flavor: 'A deeper reservoir for a hotter heart.', maxLevel: 3,
    costs: [{ ash: 50 }, { ash: 100 }, { ash: 170 }],
    perLevel: [{ stat: 'emberMax', op: 'flat', value: 10 }, { stat: 'emberGain', op: 'inc', value: 0.05 }],
  },
  {
    id: 'scrap_magnet', deck: 'engineering', kind: 'reactor', name: 'Salvage Magnet', desc: '+10% Scrap Find per level.',
    flavor: 'Scrap was always drawn to the Ember. Now it comes when called.', maxLevel: 3,
    costs: [{ ash: 45 }, { ash: 90 }, { ash: 150 }],
    perLevel: [{ stat: 'scrapFind', op: 'inc', value: 0.1 }],
  },
  {
    id: 'fortune', deck: 'engineering', kind: 'reactor', name: "Prospector's Lamp", desc: '+10% Fortune per level (rarer drops).',
    flavor: 'It burns brighter near things worth finding.', maxLevel: 3,
    costs: [{ ash: 70 }, { ash: 140 }, { ash: 230, cores: 1 }],
    perLevel: [{ stat: 'luck', op: 'flat', value: 0.1 }],
  },
  {
    id: 'reroll', deck: 'engineering', kind: 'reactor', name: 'Fate Lever', desc: '+1 augment reroll per expedition.',
    flavor: 'Pull it. The station will think of something else.', maxLevel: 3,
    costs: [{ ash: 80 }, { ash: 150 }, { ash: 240 }],
  },
  {
    id: 'starting_choice', deck: 'engineering', kind: 'reactor', name: 'Kindled Memory', desc: 'Begin each expedition by choosing one of 3 augments.',
    flavor: 'Remember how you won last time. The Hearth will remember with you.', maxLevel: 1,
    costs: [{ ash: 90 }],
  },
  {
    id: 'shop_stock', deck: 'engineering', kind: 'reactor', name: "Maren's Ledger", desc: '+1 item in Maren\'s stock (and the wandering merchant\'s) per level.',
    flavor: 'Fund her contacts. She has contacts on worlds that no longer exist.', maxLevel: 2,
    costs: [{ ash: 50 }, { ash: 120 }],
  },
  {
    id: 'dash_charge', deck: 'engineering', kind: 'reactor', name: 'Second Wind Coil', desc: '+1 Dash charge.',
    flavor: 'A Warden\'s Core, wound into your boots. It does not like standing still.', maxLevel: 1,
    costs: [{ ash: 150, cores: 1 }],
    perLevel: [{ stat: 'dashCharges', op: 'flat', value: 1 }],
    requires: { bosses: ['crucible_saint'] },
  },
  {
    id: 'unlock_scatter', deck: 'armory', kind: 'schematic', name: 'Breach Scattergun Schematic', desc: 'Scatterguns can drop, be sold and crafted.',
    flavor: 'Ilo translated the hilt-script. It is a lullaby.', maxLevel: 1,
    costs: [{ ash: 60 }], grantsUnlock: 'weapon:scatter',
  },
  {
    id: 'unlock_launcher', deck: 'armory', kind: 'schematic', name: 'Cinder Launcher Schematic', desc: 'Launchers can drop, be sold and crafted.',
    flavor: 'Cinder needs a Core to temper the head. And a bigger anvil.', maxLevel: 1,
    costs: [{ ash: 80, cores: 1 }], grantsUnlock: 'weapon:launcher', requires: { bosses: ['crucible_saint'] },
  },
  {
    id: 'unlock_arc', deck: 'armory', kind: 'schematic', name: 'Arc Projector Schematic', desc: 'Arc Projectors can drop, be sold and crafted.',
    flavor: 'Maren traded three crates of rations for the wiring diagram.', maxLevel: 1,
    costs: [{ ash: 100 }], grantsUnlock: 'weapon:arc',
  },
  {
    id: 'unlock_rail', deck: 'armory', kind: 'schematic', name: 'Lance Rail Schematic', desc: 'Lance Rails can drop, be sold and crafted.',
    flavor: 'They came from Verge. Nobody asked how Maren got them.', maxLevel: 1,
    costs: [{ ash: 120, cores: 1 }], grantsUnlock: 'weapon:rail', requires: { bosses: ['choir_engine'] },
  },
  // ---------------------------------------------------------------- deck repairs (Engineering)
  {
    id: 'repair_medbay', deck: 'engineering', kind: 'repair', repairs: 'medbay', name: 'Restore the Medbay',
    desc: 'Repairs the Medbay. Dr. Okoro can study and grow your Ash Core.',
    flavor: 'Half the scanners still work. Okoro says that is half more than she is used to.', maxLevel: 1,
    costs: [{ ash: 30 }],
  },
  {
    id: 'repair_training', deck: 'engineering', kind: 'repair', repairs: 'training', name: 'Restore the Training Deck',
    desc: 'Repairs the Training Deck: weapon testing and combat simulations.',
    flavor: 'The holo-emitters flicker, but the targets still flinch.', maxLevel: 1,
    costs: [{ ash: 25, scrap: 40 }], requires: { minRuns: 1 },
  },
  {
    id: 'repair_quarters', deck: 'engineering', kind: 'repair', repairs: 'quarters', name: 'Restore Crew Quarters & Mess',
    desc: 'Repairs the Quarters and Mess. Rescued survivors can live aboard and offer quests and perks.',
    flavor: 'Bunks, a galley, and air that does not taste of solder.', maxLevel: 1,
    costs: [{ ash: 45, scrap: 60 }], requires: { minRuns: 1 },
  },
  // ---------------------------------------------------------------- gate calibration = region unlocks (Engineering)
  {
    id: 'gate_ulun', deck: 'engineering', kind: 'gate', name: 'Calibrate the Ulun Gate',
    desc: 'Unlocks Ulun on the Bridge star chart.',
    flavor: 'The Crucible Core gives the drive enough heat to punch through to Ulun orbit.', maxLevel: 1,
    costs: [{ ash: 40, cores: 1 }], grantsUnlock: 'planet:ulun', requires: { bosses: ['crucible_saint'] },
  },
  {
    id: 'gate_verge', deck: 'engineering', kind: 'gate', name: 'Calibrate the Verge Gate',
    desc: 'Unlocks Verge on the Bridge star chart.',
    flavor: 'The Choir Core hums the Verge coordinates on its own. Juno finds that very upsetting.', maxLevel: 1,
    costs: [{ ash: 90, cores: 1 }], grantsUnlock: 'planet:verge', requires: { bosses: ['choir_engine'] },
  },
];

export const META_DEFS: Record<string, MetaUpgradeDef> = Object.fromEntries(META_UPGRADES.map((m) => [m.id, m]));

export const DECKS: DeckId[] = ['bridge', 'hangar', 'armory', 'engineering', 'quarters', 'medbay', 'training'];
/** decks that start damaged and need a repair upgrade */
export const DAMAGED_AT_START: DeckId[] = ['medbay', 'training', 'quarters'];

/** Healing per flask as a fraction of max HP. */
export const FLASK_HEAL = 0.35;
