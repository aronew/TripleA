/**
 * Codex: lore fragments (8 per planet) + hub/station entries.
 * Ids are stable contracts: procgen/engine place `lore` markers and fire `loreFound{id}`.
 * Use `nextLoreFragment()` (systems/quests.ts) to choose an unfound fragment for a marker.
 */
import type { PlanetId } from '../systems/types';

export interface LoreEntry {
  id: string;
  where: PlanetId | 'hub';
  title: string;
  /** who or what the fragment was recovered from */
  source: string;
  text: string;
}

export const LORE: LoreEntry[] = [
  // ---------------------------------------------------------------- ASHKAR — the pyre foundry
  { id: 'ashkar_01', where: 'ashkar', title: 'The First Pour', source: 'Slag-etched tablet',
    text: 'On the day the Kesh lit the Crucible, every furnace on Ashkar sang at once. The priests wrote that the planet itself '
      + 'drew breath. They did not write what it was breathing in.' },
  { id: 'ashkar_02', where: 'ashkar', title: 'Liturgy of Tongs', source: 'Foundry hymnal, scorched',
    text: 'Hold the iron as you would hold a child. Strike it as you would strike a liar. Quench it as you would bury a saint. '
      + 'The page is signed by four hundred hands, and every signature is the same.' },
  { id: 'ashkar_03', where: 'ashkar', title: 'Husks', source: 'Overseer\'s ledger',
    text: 'Shift nine reports fewer workers than bodies. The extras keep walking to the line, and they keep working, and the '
      + 'ore keeps coming out pure. The overseer has stopped counting. He says the foundry prefers it this way.' },
  { id: 'ashkar_04', where: 'ashkar', title: 'What the Fire Keeps', source: 'Priest\'s confession',
    text: 'We told the people that the Crucible would keep our flame alive through the Quiet. We did not tell them the flame '
      + 'needs fuel. It is a small lie, as lies go. It only costs everything.' },
  { id: 'ashkar_05', where: 'ashkar', title: 'The Saint Ascends', source: 'Mural fragment, melted at the edges',
    text: 'The last high priest walked into the Crucible with her arms open. What climbed out was taller, and wore her hammer, '
      + 'and did not remember her name. The murals call it a blessing. The murals were painted afterwards.' },
  { id: 'ashkar_06', where: 'ashkar', title: 'Slag Children', source: 'A child\'s chalk drawing on a vent cover',
    text: 'Seven stick figures holding hands around a bright circle. Underneath, in careful letters: "When the Quiet comes we '
      + 'will be warm." Someone later scratched out "warm" and wrote "kept".' },
  { id: 'ashkar_07', where: 'ashkar', title: 'Export Manifest 4471', source: 'Shipping terminal, still printing',
    text: 'Cargo: one (1) living spark, Crucible-grade. Destination: Circuit gate 4, then onward to the tender Last Ember. Handling: do not '
      + 'let it go out. Do not let it learn your name. The terminal prints this line every hour, forever.' },
  { id: 'ashkar_08', where: 'ashkar', title: 'The Crucible\'s Heart', source: 'Inscription inside the Saint\'s core',
    text: 'I was asked to keep the fire burning until someone came back for it. No one came back. So I kept everything else '
      + 'burning too, to be sure. If you are reading this, you came back. Take it. Please. Take it and let me rest.' },

  // ---------------------------------------------------------------- ULUN — the drowned archive
  { id: 'ulun_01', where: 'ulun', title: 'The Index of Rain', source: 'Waterlogged catalogue card',
    text: 'The Ulunai believed nothing was ever lost, only misfiled. When the oceans rose, they did not flee; they simply moved '
      + 'the archive downward, shelf by shelf, and kept reading in the dark.' },
  { id: 'ulun_02', where: 'ulun', title: 'Scribe\'s Oath', source: 'Engraved quill-case',
    text: 'I will copy what is true. I will copy what is false and mark it. I will copy myself when my hand grows old, so the '
      + 'copying never stops. The case holds eleven quills, each worn to a different grip.' },
  { id: 'ulun_03', where: 'ulun', title: 'Lantern Eels', source: 'Naturalist\'s marginalia',
    text: 'The eels are drawn to unread pages. They hover over open books like readers at a lectern, and their light makes the '
      + 'ink rise off the paper. I think they are eating the words. I think the words do not mind.' },
  { id: 'ulun_04', where: 'ulun', title: 'The Choir Is Built', source: 'Engineering minutes, session 900',
    text: 'Motion carried: the archive will be sung rather than stored. Each voice in the Engine holds one life, sung end to end, '
      + 'forever. Objection noted from the junior archivist: what if the song is all that remains? Objection filed.' },
  { id: 'ulun_05', where: 'ulun', title: 'Drowned Census', source: 'Ledger sealed in wax',
    text: 'Population on the morning of the flood: four million, one hundred thousand. Population of the Choir by evening: the '
      + 'same number exactly. The census-taker underlined it twice and wrote "a perfect transfer" in a shaking hand.' },
  { id: 'ulun_06', where: 'ulun', title: 'A Wrong Note', source: 'Tuning-fork, cracked',
    text: 'Somewhere in the Choir, one voice is singing a different life than it was given. It is the junior archivist\'s. She '
      + 'is singing about the surface, about the sky, about a ship with a warm light. The Engine keeps trying to correct her.' },
  { id: 'ulun_07', where: 'ulun', title: 'The Station Accord', source: 'Treaty page, three seals',
    text: 'Signed by the Kesh of Ashkar, the Ulunai of the Archive and the Regency of Verge: the Circuit will bind our '
      + 'worlds, and each will send through its gates what it most fears to lose. The Ulunai seal is pressed beside a single word: memory.' },
  { id: 'ulun_08', where: 'ulun', title: 'The Choir\'s Last Verse', source: 'Resonance captured from the Engine\'s core',
    text: 'We sang so long we forgot the tune was meant to end. Every song needs a silence after it, or it is only noise. You '
      + 'carry a quiet with you, hunter. Lend it to us. Let the last voice finish.' },

  // ---------------------------------------------------------------- VERGE — the crimson orbital necropolis
  { id: 'verge_01', where: 'verge', title: 'Order of Interment', source: 'Brass placard, crypt-ring 3',
    text: 'The Regency buried its dead in orbit so that the honoured would never touch ground again. Ring by ring the necropolis '
      + 'grew, until the living had to look up past their ancestors to see the stars.' },
  { id: 'verge_02', where: 'verge', title: 'The Hollow Votaries', source: 'Recruitment litany',
    text: 'Serve in death as in life. Your body will be hollowed, your vow will be kept, your blade will be sharpened by the '
      + 'Regent\'s own hand. The litany ends with an empty line marked: your name here, if you still need one.' },
  { id: 'verge_03', where: 'verge', title: 'Halo Protocol', source: 'Sentinel firmware, fragment',
    text: 'IF intruder THEN sweep. IF mourner THEN sweep gently. IF Regent THEN kneel. IF Quiet THEN — the line is unfinished. '
      + 'Ten thousand sentinels have been waiting nine centuries for the rest of the sentence.' },
  { id: 'verge_04', where: 'verge', title: 'The Regent\'s Decree', source: 'Proclamation, gilded and cracked',
    text: 'By order of the Last Regent: death is abolished. All citizens will continue in their stations. Grief is reclassified '
      + 'as insubordination. The seal at the bottom is still warm, though no hand has touched it in an age.' },
  { id: 'verge_05', where: 'verge', title: 'Gravity Wells', source: 'Colossus maintenance log',
    text: 'The great colossi were built to hold the rings together, each one a knot of collapsed metal heavier than a moon. '
      + 'Lately they pull at things that are not falling. Lately they pull at the living.' },
  { id: 'verge_06', where: 'verge', title: 'A Mourner\'s Wish', source: 'Prayer ribbon, tied to a railing',
    text: 'Let my mother die properly. Let her stop standing at her post. Let her rest the way the old songs promised, in the '
      + 'dark, without orders. I would give anything. I would give the light of every gate, if they asked.' },
  { id: 'verge_07', where: 'verge', title: 'The Third Gift', source: 'Accord annex, Regency copy',
    text: 'Verge pledges to the Circuit its most precious possession: authority. Let the Circuit decide, when we cannot, who '
      + 'lives and who returns. Annotation in another hand: "So that is why the gates took them all."' },
  { id: 'verge_08', where: 'verge', title: 'The Regent Abdicates', source: 'Words spoken from the shattered throne',
    text: 'I held the dead in order because order was all I had to give them. You have something else. You keep coming back. '
      + 'Tell whatever is waking in the gates that Verge yields its crown. Tell it to be kinder with the dead than I was.' },

  // ---------------------------------------------------------------- HUB — The Last Ember (ship)
  { id: 'hub_01', where: 'hub', title: 'The Last Ember', source: 'Hull dedication plate, Hangar deck',
    text: 'Circuit tender, survey class. Commissioned to ride between the gates and keep the transit lines lit. When the Circuit '
      + 'collapsed she was mid-crossing, and came out the other side alone. The plate has been polished recently. Someone still cares.' },
  { id: 'hub_02', where: 'hub', title: 'The Collapse', source: 'Bridge log, Archivist Ilo',
    text: 'Every gate closed in the same second. Twelve million people were in transit. None arrived anywhere. The colonies '
      + 'below lost their cities in the weeks after, one silent district at a time. The locals called it the Quiet.' },
  { id: 'hub_03', where: 'hub', title: 'Gates Reopening', source: 'Engineering telemetry, annotated by Juno',
    text: 'Gate signatures are lighting up across all three worlds, and nobody is opening them. Something is drawing power '
      + 'through the old Circuit lines. Juno\'s note: "It is not repairing the network. It is rebuilding itself out of it."' },
  { id: 'hub_04', where: 'hub', title: 'Old Cinder', source: 'Maintenance tag riveted to the smith\'s shoulder',
    text: 'Unit K-7, foundry servitor, Ashkar export. Assigned to ship upkeep. Decommissioned: yes. Still working: also yes. '
      + 'Beneath it someone has scratched a second name, Cinder, and the date it was chosen.' },
  { id: 'hub_05', where: 'hub', title: 'The Ash Core', source: 'Medbay scan, Dr. Sefa Okoro',
    text: 'Unlicensed reactor implant, recovery-corp pattern, fused to the subject\'s spine. It should have killed Rook years ago. '
      + 'Instead it is growing, and every fragment it absorbs comes with a voice. Okoro has started recording them.' },
  { id: 'hub_06', where: 'hub', title: 'Return Protocol', source: 'Dropship flight recorder',
    text: 'Pilot down. Dropship returned on autopilot with the operative aboard, vitals flat. Vitals restored on docking. '
      + 'The Ash Core keeps bringing Rook back. It has not said why, and it has not said what it keeps for itself.' },
];

export const LORE_BY_ID: Record<string, LoreEntry> = Object.fromEntries(LORE.map((l) => [l.id, l]));

export function loreFor(where: PlanetId | 'hub'): LoreEntry[] {
  return LORE.filter((l) => l.where === where);
}
