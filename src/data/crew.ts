/**
 * Rescued survivors. Found in event rooms on each planet (engine fires `survivorRescued{id}`); they board the
 * dropship, live in Crew Quarters & Mess (once repaired), offer a quest and a small permanent perk.
 */
import type { PlanetId, StatChange } from '../systems/types';

export interface SurvivorDef {
  id: string;
  name: string;
  planet: PlanetId;
  role: string;
  /** one-line intro when they come aboard */
  intro: string;
  /** greeting lines in the Mess */
  lines: string[];
  /** permanent perk while aboard (meta category) */
  perk: { desc: string; stats: StatChange[] };
}

export const SURVIVORS: SurvivorDef[] = [
  { id: 'crew_tamsin', name: 'Tamsin Hale', planet: 'ashkar', role: 'gate rigger',
    intro: 'I was riding the lift to Gate 4 when the lights went out. I have been riding it ever since, I think.',
    lines: ['The gates are humming again. I know that hum. It means a crossing is being scheduled.', 'Thanks for the bunk. It does not move. I keep waiting for it to move.'],
    perk: { desc: '+5% Heat Capacity', stats: [{ stat: 'heatCapacity', op: 'inc', value: 0.05 }] } },
  { id: 'crew_bram', name: 'Bram Okafor', planet: 'ashkar', role: 'foundry cook',
    intro: 'You are real? You are real. Do you have salt? I have been cooking for husks for a very long time.',
    lines: ['Eat. Nobody walks into a gate on an empty stomach while I am aboard.', 'The husks never complained about the food. That was the worst part.'],
    perk: { desc: '+10 Max HP', stats: [{ stat: 'maxHp', op: 'flat', value: 10 }] } },
  { id: 'crew_wren', name: 'Wren Ashdown', planet: 'ulun', role: 'archive diver',
    intro: 'I went down to save one book. The water came up to keep all of them.',
    lines: ['Ilo lets me read the codex. Some entries are about me. I do not remember living them.', 'The Choir still sings when I sleep. Quieter now.'],
    perk: { desc: '+10% Scrap Find', stats: [{ stat: 'scrapFind', op: 'inc', value: 0.1 }] } },
  { id: 'crew_ferro', name: 'Ferro', planet: 'ulun', role: 'maintenance automaton',
    intro: 'MAINTENANCE REQUEST RECEIVED. Nine hundred years late. Apologies. Proceeding.',
    lines: ['Juno says I am crew now. I have updated my registry. It felt like something.', 'Your coolant lines are filthy. Hold still.'],
    perk: { desc: '+5% Cooling', stats: [{ stat: 'coolRate', op: 'inc', value: 0.05 }] } },
  { id: 'crew_sabine', name: 'Sabine Vauquelin', planet: 'verge', role: 'regency cartographer',
    intro: 'I mapped every crypt-ring. Then the rings started moving and I had to start again. And again.',
    lines: ['I have begun a new map. The Circuit, all of it. Some routes lead somewhere none of us came from.', 'The Regent was my aunt. Do not apologise.'],
    perk: { desc: '+5% Fortune', stats: [{ stat: 'luck', op: 'flat', value: 0.05 }] } },
  { id: 'crew_ishmael', name: 'Ishmael Rook', planet: 'verge', role: 'former recovery operative',
    intro: 'Same corporation, same implant, older model. Mine went quiet years ago. Yours is still talking, isn\'t it?',
    lines: ['We are not related. The corp named all of us after chess pieces. I was a Rook too, once.', 'Listen to it. But do not believe everything it tells you.'],
    perk: { desc: '+6% Core Ability Damage', stats: [{ stat: 'specialMult', op: 'inc', value: 0.06 }] } },
];

export const SURVIVOR_DEFS: Record<string, SurvivorDef> = Object.fromEntries(SURVIVORS.map((s) => [s.id, s]));
