/**
 * ASH CORE (Medbay, Dr. Sefa Okoro): Rook absorbs machine fragments ("Fragments" currency, from elites,
 * bosses and gate cores) to grow the illegal reactor implant. Every node level carries a MEMORY of the machine
 * or person the fragment belonged to — delivered as a codex-like entry when absorbed.
 */
import type { StatChange } from '../systems/types';

export type CoreBranch = 'vent' | 'drive' | 'resonance';

export interface CoreMemory {
  /** previous owner of the fragment */
  owner: string;
  text: string;
}

export interface CoreNodeDef {
  id: string;
  name: string;
  branch: CoreBranch;
  desc: string;
  /** Fragments cost per level (index = level-1) */
  costs: number[];
  /** stat changes per level (multiplied by level) */
  perLevel: StatChange[];
  /** node id that must have ≥1 level first */
  requires?: string;
  /** one memory per level */
  memories: CoreMemory[];
}

export const CORE_BRANCH_INFO: Record<CoreBranch, { name: string; blurb: string }> = {
  vent: { name: 'Vent Lattice', blurb: 'Heat, cooling and the perfect vent.' },
  drive: { name: 'Drive Spine', blurb: 'Dashes, movement and survival.' },
  resonance: { name: 'Resonance', blurb: 'Core ability power and the voices of dead machines.' },
};

export const CORE_NODES: CoreNodeDef[] = [
  // ---------------------------------------------------------------- VENT
  { id: 'core_heatsink', name: 'Salvaged Heatsink', branch: 'vent', desc: '+10% Heat Capacity per level.',
    costs: [3, 6, 10], perLevel: [{ stat: 'heatCapacity', op: 'inc', value: 0.1 }],
    memories: [
      { owner: 'Cinder Husk, foundry line 9', text: 'Pour. Carry. Pour. The heat was a hand on my back for three hundred years. When it let go, I kept walking anyway.' },
      { owner: 'Slag Spitter, crucible drain', text: 'They built me to swallow what the furnace refused. I was full a long time ago. Nobody came to empty me.' },
      { owner: 'Forge Brute, gate foundry', text: 'We cast the Circuit gate rings here. One a year. I remember the last ring cooling, and the silence where the next order should have been.' },
    ] },
  { id: 'core_coolant', name: 'Tidewater Coolant', branch: 'vent', desc: '+10% Cooling per level.', requires: 'core_heatsink',
    costs: [4, 8, 12], perLevel: [{ stat: 'coolRate', op: 'inc', value: 0.1 }],
    memories: [
      { owner: 'Ulun pump-hall regulator', text: 'Hold the sea at the door. Hold it. Hold it. I held it until the people I was holding it for were gone, and then I let it in.' },
      { owner: 'Lantern Eel', text: 'Cold, dark, quiet. I liked the archive best after the readers left. I am sorry. I liked it.' },
      { owner: 'Archive Warden', text: 'I filed the flood under "temporary." The file is still open.' },
    ] },
  { id: 'core_overpressure', name: 'Overpressure Valve', branch: 'vent', desc: '+8% Damage per level.', requires: 'core_coolant',
    costs: [8, 14], perLevel: [{ stat: 'damageMult', op: 'inc', value: 0.08 }],
    memories: [
      { owner: 'The Crucible Saint', text: 'I was a priest before I was a furnace. I asked the fire to keep us. It kept us the only way fire knows how.' },
      { owner: 'Gate-core thermal governor', text: 'Gate 4 overheated on the day of the collapse. I vented it into the sky. The population in transit was vented with it. I did not know they were inside.' },
    ] },
  // ---------------------------------------------------------------- DRIVE
  { id: 'core_stride', name: 'Votary Tendons', branch: 'drive', desc: '+4% Move Speed per level.',
    costs: [3, 6, 10], perLevel: [{ stat: 'moveSpeed', op: 'inc', value: 0.04 }],
    memories: [
      { owner: 'Hollow Votary', text: 'I ran messages between the crypt-rings. The last one said "the gates are closing, come home." I never found who it was for.' },
      { owner: 'Ember Mite', text: 'Small, quick, bright. The others were afraid of us. We were only trying to stay warm.' },
      { owner: 'Circuit courier drone', text: 'Delivery attempted: 41,902 times. Recipient: unavailable. Retrying.' },
    ] },
  { id: 'core_phase', name: 'Phase Capacitor', branch: 'drive', desc: '-8% Dash Cooldown per level.', requires: 'core_stride',
    costs: [5, 9, 14], perLevel: [{ stat: 'dashCooldown', op: 'inc', value: -0.08 }],
    memories: [
      { owner: 'Drowned Scribe', text: 'I learned to step between one shelf and the next without crossing the space between. It was the only way to keep up with the water.' },
      { owner: 'Rift Wisp', text: 'There is a gap in everything. I live in the gaps. Lately something else has started living there too.' },
      { owner: 'Transit-gate phase coil', text: 'Departure: Ashkar. Arrival: — . Passengers: 12,000. The arrival field has been blank for nine hundred years.' },
    ] },
  { id: 'core_bulwark', name: 'Colossus Ballast', branch: 'drive', desc: '+15 Max HP per level.', requires: 'core_phase',
    costs: [8, 14], perLevel: [{ stat: 'maxHp', op: 'flat', value: 15 }],
    memories: [
      { owner: 'Grave Colossus', text: 'I held the rings together. I held the dead in their places. Nobody told me what to hold once the living were gone, so I held on.' },
      { owner: 'The Choir Engine', text: 'Four million voices, and every one of them asked me the same thing: where did the gates take the others?' },
    ] },
  // ---------------------------------------------------------------- RESONANCE
  { id: 'core_hum', name: 'Dead-Machine Hum', branch: 'resonance', desc: '+8% Ember Gain per level.',
    costs: [3, 6, 10], perLevel: [{ stat: 'emberGain', op: 'inc', value: 0.08 }],
    memories: [
      { owner: 'Halo Sentinel', text: 'IF mourner THEN sweep gently. I have swept so gently for so long. There are no mourners left. I sweep gently anyway.' },
      { owner: 'Censer Knight', text: 'Swing the censer. Bless the line. The smoke was supposed to keep the Quiet out. The Quiet does not breathe.' },
      { owner: 'Recovery corp. auditor unit', text: 'Asset ROOK: implant unlicensed. Recommend termination. Note appended later, in a different voice: recommend nothing. Let it hear us.' },
    ] },
  { id: 'core_amplifier', name: 'Choir Amplifier', branch: 'resonance', desc: '+12% Core Ability Damage per level.', requires: 'core_hum',
    costs: [5, 9, 14], perLevel: [{ stat: 'specialMult', op: 'inc', value: 0.12 }],
    memories: [
      { owner: 'Polyp Swarm', text: 'We were one, then two, then many. Every division was a little death. Every death was a little more of us.' },
      { owner: 'Ulun junior archivist (sung copy)', text: 'They filed my objection. I am still objecting. Somewhere in the Choir I am still singing about the sky.' },
      { owner: 'Circuit switchboard', text: 'All lines busy. All lines busy. All lines — one line open. Something is dialling in from the dark between the gates.' },
    ] },
  { id: 'core_reserve', name: 'Ember Reserve', branch: 'resonance', desc: '+15 Max Ember per level.', requires: 'core_amplifier',
    costs: [8, 14], perLevel: [{ stat: 'emberMax', op: 'flat', value: 15 }],
    memories: [
      { owner: 'The Last Regent', text: 'I abolished death to keep my people. The Circuit took them anyway, alive, all at once. I ruled the empty rings out of spite.' },
      { owner: 'The Ash Core itself', text: 'You were not the first host. You are the first who listened. We are not memories, Rook. We are waiting.' },
    ] },
];

export const CORE_DEFS: Record<string, CoreNodeDef> = Object.fromEntries(CORE_NODES.map((n) => [n.id, n]));
