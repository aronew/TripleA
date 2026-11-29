/**
 * NPC greeting lines that change with progression. `npcGreeting()` (systems/progression.ts) picks among the
 * eligible lines with the highest priority, using the injected RNG for variety.
 */
import type { BossId } from '../systems/types';

export type NpcId = 'maren' | 'cinder' | 'ilo' | 'okoro' | 'juno' | 'hearth';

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
  L('maren', 'first', 10, 'Another one the dropship dragged home. Fine. You will want a blade, a coat, and a reason. I can sell you two of those.', { maxRuns: 0 }),
  L('maren', 'died', 6, 'Back already? Your pockets came home lighter than you did. Loose scrap does not survive the trip. Remember that.', { lastOutcome: 'died' }),
  L('maren', 'returned', 6, 'You walked back in on your own feet. Good. Empty those pockets on my counter and we will talk prices.', { lastOutcome: 'returned' }),
  L('maren', 'regular', 2, 'Stock turns over every time you leave. If you like something, do not wait for it to like you back.', { minRuns: 1 }),
  L('maren', 'saint', 8, 'You killed the Saint. The foundry\'s quiet on the long-range. First quiet I have heard from Ashkar in my whole life.', { bossDefeated: 'crucible_saint', bossNotDefeated: 'choir_engine' }),
  L('maren', 'ulun', 4, 'Ulun salvage smells like wet paper and bad decisions. Bring me some anyway.', { bossDefeated: 'crucible_saint' }),
  L('maren', 'choir', 8, 'The Choir stopped singing on my receiver. I used to fall asleep to it. Do not tell Juno.', { bossDefeated: 'choir_engine', bossNotDefeated: 'last_regent' }),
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
  L('cinder', 'warm', 4, 'The reactor is running hotter. I have had to re-temper my own joints twice this cycle. Keep it up.', { minMetaLevels: 6 }),

  // ---------------------------------------------------------------- Archivist Ilo
  L('ilo', 'first', 10, 'Navigation is up. Pick a world on the chart and I will plot you a drop. And if you find writing down there, bring it to me.', { maxLore: 0 }),
  L('ilo', 'reader', 4, 'The fragments disagree with each other. That is how I know they are true.', { minLore: 3 }),
  L('ilo', 'accord', 6, 'The Station Accord. Three worlds, three gifts sent through the Circuit. Fire, memory, authority. Then the gates closed with twelve million people inside.', { minLore: 8 }),
  L('ilo', 'died', 5, 'You died again. The core brought you back. I keep wondering what it chooses to leave out.', { lastOutcome: 'died', minDeaths: 2 }),
  L('ilo', 'saint', 7, 'The Saint\'s inscription asked you to take the fire. You did. The Ulun gate is answering our hails now.', { bossDefeated: 'crucible_saint', bossNotDefeated: 'choir_engine' }),
  L('ilo', 'choir', 8, 'The Choir is quiet and I can hear one voice still singing, very faintly. It sounds like me. That should not be possible.', { bossDefeated: 'choir_engine', bossNotDefeated: 'last_regent' }),
  L('ilo', 'regent', 9, 'Verge gave the Circuit authority over who returns. The gates are still opening. Something else is using that authority now.', { bossDefeated: 'last_regent' }),
  L('ilo', 'codex', 5, 'The codex is filling. Some pages I did not write are appearing in my handwriting. Bring me more, quickly.', { minLore: 16 }),

  // ---------------------------------------------------------------- Dr. Sefa Okoro, medbay
  L('okoro', 'first', 10, 'Sit. No, lie down. That thing in your spine is not legal on any world that still has laws. Let me look at it.', { maxRuns: 1 }),
  L('okoro', 'regular', 2, 'Every fragment the core absorbs, it keeps a voice. I log them. Someone should remember who they were.', { minRuns: 1 }),
  L('okoro', 'died', 6, 'Your heart stopped for eleven minutes. The core restarted it. I would like to know what it did during those eleven minutes.', { lastOutcome: 'died' }),
  L('okoro', 'returned', 4, 'Back in one piece. Mostly yours, even. Let me check.', { lastOutcome: 'returned' }),
  L('okoro', 'saint', 7, 'The Saint\'s fragments are the warmest thing I have ever held. They still want to pray.', { bossDefeated: 'crucible_saint', bossNotDefeated: 'choir_engine' }),
  L('okoro', 'deaths', 5, 'Five deaths. Five restarts. You are not getting weaker. That is what frightens me.', { minDeaths: 5 }),
  L('okoro', 'choir', 8, 'The core sings now, very quietly, on the scans. Four million voices fit in less space than you would think.', { bossDefeated: 'choir_engine', bossNotDefeated: 'last_regent' }),
  L('okoro', 'regent', 9, 'Whatever is in the gates knows your core. I can see it reaching for you on the monitors. Be careful who you listen to.', { bossDefeated: 'last_regent' }),

  // ---------------------------------------------------------------- Juno, engineer
  L('juno', 'first', 10, 'Hey! You are the operative? Great. Half this ship is dark and the other half is on fire. Bring scrap. Lots.', { maxRuns: 0 }),
  L('juno', 'regular', 2, 'Reactor is holding. Mostly. Do not lean on that panel.', { minRuns: 1 }),
  L('juno', 'repairs', 5, 'Another deck back online! You hear that? That is the sound of a ship deciding to live.', { minMetaLevels: 3 }),
  L('juno', 'died', 4, 'Dropship came home on autopilot with you flat on the floor. I fixed the scuffs. On the dropship, I mean.', { lastOutcome: 'died' }),
  L('juno', 'gate', 7, 'The Ashkar gate is calibrated. I can route us to Ulun\'s orbit whenever you want. I have never been so scared to press a button.', { bossDefeated: 'crucible_saint', bossNotDefeated: 'choir_engine' }),
  L('juno', 'choir', 7, 'The gate lines are carrying power that is not ours. Something on the other side is drawing a breath.', { bossDefeated: 'choir_engine', bossNotDefeated: 'last_regent' }),
  L('juno', 'warm', 6, 'Every light on the ship is on. I am going to sit here and look at them for a while.', { minMetaLevels: 12 }),
  L('juno', 'regent', 9, 'All three gate cores quiet. So why is the Circuit still powering up?', { bossDefeated: 'last_regent' }),

  // ---------------------------------------------------------------- The Hearth
  L('hearth', 'cold', 10, '...a low hum, barely warm. The reactor\'s light gutters as you approach, then steadies.', { maxRuns: 0 }),
  L('hearth', 'warming', 3, 'The Hearth pulses once, like a heartbeat, when you set down your Ash.', { minRuns: 1 }),
  L('hearth', 'bright', 6, 'Heat rolls off the core in slow waves. For a moment you remember a sky you have never seen.', { minMetaLevels: 8 }),
  L('hearth', 'saint', 7, 'Fire of Ashkar, returned. The flame leans toward you like a plant toward the sun.', { bossDefeated: 'crucible_saint', bossNotDefeated: 'choir_engine' }),
  L('hearth', 'all', 9, 'Three gifts returned. The Hearth burns white, and very quietly, it says your name.', { bossDefeated: 'last_regent' }),
];
