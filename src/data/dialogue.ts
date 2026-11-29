/**
 * NPC greeting lines that change with progression. `npcGreeting()` (systems/progression.ts) picks among the
 * eligible lines with the highest priority, using the injected RNG for variety.
 */
import type { BossId } from '../systems/types';

export type NpcId = 'maren' | 'cinder' | 'ilo' | 'hearth';

export interface DialogueCond {
  minRuns?: number;
  maxRuns?: number;
  bossDefeated?: BossId;
  bossNotDefeated?: BossId;
  minLore?: number;
  maxLore?: number;
  minDeaths?: number;
  lastOutcome?: 'died' | 'returned';
  minMetaLevels?: number;
}

export interface DialogueLine {
  id: string;
  npc: NpcId;
  text: string;
  priority: number;
  when?: DialogueCond;
}

const L = (npc: NpcId, id: string, priority: number, text: string, when?: DialogueCond): DialogueLine => ({ npc, id: `${npc}_${id}`, priority, text, when });

export const DIALOGUE: DialogueLine[] = [
  // ---------------------------------------------------------------- Maren Vey, quartermaster
  L('maren', 'first', 10, 'Another one the Hearth spat out. Fine. You will want a blade, a coat, and a reason. I can sell you two of those.', { maxRuns: 0 }),
  L('maren', 'died', 6, 'Back already? Your pockets came home lighter than you did. Scrap does not survive the trip. Remember that.', { lastOutcome: 'died' }),
  L('maren', 'returned', 6, 'You walked back in on your own feet. Good. Empty those pockets on my counter and we will talk prices.', { lastOutcome: 'returned' }),
  L('maren', 'regular', 2, 'Stock turns over every time you leave. If you like something, do not wait for it to like you back.', { minRuns: 1 }),
  L('maren', 'saint', 8, 'You killed the Saint. The foundry\'s quiet on the long-range. First quiet I have heard from Ashkar in my whole life.', { bossDefeated: 'crucible_saint', bossNotDefeated: 'choir_engine' }),
  L('maren', 'ulun', 4, 'Ulun salvage smells like wet paper and bad decisions. Bring me some anyway.', { bossDefeated: 'crucible_saint' }),
  L('maren', 'choir', 8, 'The Choir stopped singing on my receiver. I used to fall asleep to it. Do not tell anyone that.', { bossDefeated: 'choir_engine', bossNotDefeated: 'last_regent' }),
  L('maren', 'regent', 9, 'Three worlds quiet. You know what that makes us? The loudest thing for a hundred light-years. Drink?', { bossDefeated: 'last_regent' }),
  L('maren', 'veteran', 3, 'I have stopped putting your name in the ledger. I just draw a little flame. Saves ink.', { minRuns: 8 }),

  // ---------------------------------------------------------------- Old Cinder, smith
  L('cinder', 'first', 10, 'Hm. You are new. Or new again. Bring me metal and I will make it remember being sharp.', { maxRuns: 1 }),
  L('cinder', 'regular', 2, 'Every upgrade is a promise between you and the steel. Do not make promises you cannot fund.', { minRuns: 1 }),
  L('cinder', 'died', 5, 'You died holding that? Good. The gear you wear comes back with you. The gear you carry does not. Wear the good things.', { lastOutcome: 'died' }),
  L('cinder', 'saint', 8, 'You put down the Saint. I was built in its foundry. I... do not know what I feel. Bring me its slag. I want to see.', { bossDefeated: 'crucible_saint', bossNotDefeated: 'choir_engine' }),
  L('cinder', 'materials', 3, 'Salvage what you do not use. Slag for the small work, filament for the fine, emberglass for the impossible.', { minRuns: 2 }),
  L('cinder', 'choir', 7, 'Ulunai wire sings when I bend it. I have started humming back. Do not laugh. It works.', { bossDefeated: 'choir_engine', bossNotDefeated: 'last_regent' }),
  L('cinder', 'regent', 9, 'The last warden is down. My foundry orders say I can stop now. I think I will keep working. I like it here.', { bossDefeated: 'last_regent' }),
  L('cinder', 'warm', 4, 'The Hearth is running hotter. I have had to re-temper my own joints twice this cycle. Keep it up.', { minMetaLevels: 6 }),

  // ---------------------------------------------------------------- Archivist Ilo
  L('ilo', 'first', 10, 'You found writing down there. Bring it to me. Everything written wants to be read, even the things that should not be.', { maxLore: 0 }),
  L('ilo', 'reader', 4, 'The fragments disagree with each other. That is how I know they are true.', { minLore: 3 }),
  L('ilo', 'accord', 6, 'The Station Accord. Three worlds, three gifts. Fire, memory, authority. And then they all died anyway. Why build a lifeboat and drown?', { minLore: 8 }),
  L('ilo', 'died', 5, 'You died again. The Hearth rebuilt you from its record. I keep wondering what it chooses to leave out.', { lastOutcome: 'died', minDeaths: 2 }),
  L('ilo', 'saint', 7, 'The Saint\'s inscription asked you to take the fire. You did. Look at the Hearth, hunter. It is brighter.', { bossDefeated: 'crucible_saint', bossNotDefeated: 'choir_engine' }),
  L('ilo', 'choir', 8, 'The Choir is quiet and I can hear one voice still singing, very faintly. It sounds like me. That should not be possible.', { bossDefeated: 'choir_engine', bossNotDefeated: 'last_regent' }),
  L('ilo', 'regent', 9, 'Verge gave the station authority over who returns. The Hearth chose you. Now that every world is quiet, it may choose to rest.', { bossDefeated: 'last_regent' }),
  L('ilo', 'codex', 5, 'The codex is filling. Some pages I did not write are appearing in my handwriting. Bring me more, quickly.', { minLore: 16 }),

  // ---------------------------------------------------------------- The Hearth
  L('hearth', 'cold', 10, '...a low hum, barely warm. The reactor\'s light gutters as you approach, then steadies.', { maxRuns: 0 }),
  L('hearth', 'warming', 3, 'The Hearth pulses once, like a heartbeat, when you set down your Ash.', { minRuns: 1 }),
  L('hearth', 'bright', 6, 'Heat rolls off the core in slow waves. For a moment you remember a sky you have never seen.', { minMetaLevels: 8 }),
  L('hearth', 'saint', 7, 'Fire of Ashkar, returned. The flame leans toward you like a plant toward the sun.', { bossDefeated: 'crucible_saint', bossNotDefeated: 'choir_engine' }),
  L('hearth', 'all', 9, 'Three gifts returned. The Hearth burns white, and very quietly, it says your name.', { bossDefeated: 'last_regent' }),
];
