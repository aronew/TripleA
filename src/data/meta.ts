/**
 * The Hearth: permanent meta-upgrades bought with Ash (and Cores for the big ones).
 * `costs[i]` is the price of level i+1. Stat-bearing upgrades list StatChanges PER LEVEL (multiplied by level).
 */
import type { BossId, Cost, StatChange } from '../systems/types';

export interface MetaUpgradeDef {
  id: string;
  name: string;
  desc: string;
  flavor: string;
  maxLevel: number;
  costs: Cost[];
  /** stat changes per purchased level */
  perLevel?: StatChange[];
  /** unlock key granted at level 1 (e.g. 'weapon:scatter') */
  grantsUnlock?: string;
  requires?: { bosses?: BossId[]; meta?: Record<string, number> };
}

export const META_UPGRADES: MetaUpgradeDef[] = [
  {
    id: 'vitality', name: 'Hearth-Warmed Blood', desc: '+10 Max HP per level.',
    flavor: 'Sleep by the reactor. Wake a little harder to kill.', maxLevel: 5,
    costs: [{ ash: 40 }, { ash: 70 }, { ash: 110 }, { ash: 160 }, { ash: 220 }],
    perLevel: [{ stat: 'maxHp', op: 'flat', value: 10 }],
  },
  {
    id: 'flask', name: 'Ember Flask', desc: '+1 healing flask per expedition (heals 35% Max HP).',
    flavor: 'Distilled Hearth-light. Tastes like a summer nobody remembers.', maxLevel: 3,
    costs: [{ ash: 60 }, { ash: 120 }, { ash: 200, cores: 1 }],
  },
  {
    id: 'plating', name: 'Reactor Plating', desc: '+2% Armor per level.',
    flavor: 'Cinder hammers shielding offcuts into your coat lining.', maxLevel: 3,
    costs: [{ ash: 55 }, { ash: 110 }, { ash: 190 }],
    perLevel: [{ stat: 'armor', op: 'flat', value: 0.02 }],
  },
  {
    id: 'ember_well', name: 'Ember Well', desc: '+10 Max Ember and +5% Ember Gain per level.',
    flavor: 'A deeper reservoir for a hotter heart.', maxLevel: 3,
    costs: [{ ash: 50 }, { ash: 100 }, { ash: 170 }],
    perLevel: [{ stat: 'emberMax', op: 'flat', value: 10 }, { stat: 'emberGain', op: 'inc', value: 0.05 }],
  },
  {
    id: 'scrap_magnet', name: 'Lodestone Shrine', desc: '+10% Scrap Find per level.',
    flavor: 'Scrap was always drawn to the Ember. Now it comes when called.', maxLevel: 3,
    costs: [{ ash: 45 }, { ash: 90 }, { ash: 150 }],
    perLevel: [{ stat: 'scrapFind', op: 'inc', value: 0.1 }],
  },
  {
    id: 'fortune', name: "Prospector's Lamp", desc: '+10% Fortune per level (rarer drops).',
    flavor: 'It burns brighter near things worth finding.', maxLevel: 3,
    costs: [{ ash: 70 }, { ash: 140 }, { ash: 230, cores: 1 }],
    perLevel: [{ stat: 'luck', op: 'flat', value: 0.1 }],
  },
  {
    id: 'reroll', name: 'Fate Lever', desc: '+1 augment reroll per expedition.',
    flavor: 'Pull it. The station will think of something else.', maxLevel: 3,
    costs: [{ ash: 80 }, { ash: 150 }, { ash: 240 }],
  },
  {
    id: 'starting_choice', name: 'Kindled Memory', desc: 'Begin each expedition by choosing one of 3 augments.',
    flavor: 'Remember how you won last time. The Hearth will remember with you.', maxLevel: 1,
    costs: [{ ash: 90 }],
  },
  {
    id: 'shop_stock', name: "Maren's Ledger", desc: '+1 item in Maren\'s stock (and the wandering merchant\'s) per level.',
    flavor: 'Fund her contacts. She has contacts on worlds that no longer exist.', maxLevel: 2,
    costs: [{ ash: 50 }, { ash: 120 }],
  },
  {
    id: 'dash_charge', name: 'Second Wind Coil', desc: '+1 Dash charge.',
    flavor: 'A Warden\'s Core, wound into your boots. It does not like standing still.', maxLevel: 1,
    costs: [{ ash: 150, cores: 1 }],
    perLevel: [{ stat: 'dashCharges', op: 'flat', value: 1 }],
    requires: { bosses: ['crucible_saint'] },
  },
  {
    id: 'unlock_scatter', name: 'Breach Scattergun Schematic', desc: 'Scatterguns can drop, be sold and crafted.',
    flavor: 'Ilo translated the hilt-script. It is a lullaby.', maxLevel: 1,
    costs: [{ ash: 60 }], grantsUnlock: 'weapon:scatter',
  },
  {
    id: 'unlock_launcher', name: 'Cinder Launcher Schematic', desc: 'Launchers can drop, be sold and crafted.',
    flavor: 'Cinder needs a Core to temper the head. And a bigger anvil.', maxLevel: 1,
    costs: [{ ash: 80, cores: 1 }], grantsUnlock: 'weapon:launcher', requires: { bosses: ['crucible_saint'] },
  },
  {
    id: 'unlock_arc', name: 'Arc Projector Schematic', desc: 'Arc Projectors can drop, be sold and crafted.',
    flavor: 'Maren traded three crates of rations for the wiring diagram.', maxLevel: 1,
    costs: [{ ash: 100 }], grantsUnlock: 'weapon:arc',
  },
  {
    id: 'unlock_rail', name: 'Lance Rail Schematic', desc: 'Lance Rails can drop, be sold and crafted.',
    flavor: 'They came from Verge. Nobody asked how Maren got them.', maxLevel: 1,
    costs: [{ ash: 120, cores: 1 }], grantsUnlock: 'weapon:rail', requires: { bosses: ['choir_engine'] },
  },
];

export const META_DEFS: Record<string, MetaUpgradeDef> = Object.fromEntries(META_UPGRADES.map((m) => [m.id, m]));

/** Healing per flask as a fraction of max HP. */
export const FLASK_HEAL = 0.35;
