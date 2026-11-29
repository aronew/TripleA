/** Hub cast (integration): display data + fallback lines; real greetings come from systems npcGreeting(). */
import type { NpcId } from '../../data/dialogue';

export interface NpcInfo { id: NpcId; name: string; role: string; marker: string; color: number; accent: string; fallback: string[] }
export const NPCS: NpcInfo[] = [
  { id: 'ilo', name: 'Archivist Ilo', role: 'Navigator · Bridge', marker: 'npc_ilo', color: 0x4f9e8f, accent: '#4fd2e6', fallback: ['The chart is warm. Ashkar is answering our ping. Pick a world and I will plot the drop.'] },
  { id: 'maren', name: 'Maren Vey', role: 'Quartermaster', marker: 'npc_maren', color: 0xb7a27a, accent: '#e8b45a', fallback: ['Stock turns over every time you leave.'] },
  { id: 'cinder', name: 'Old Cinder', role: 'Smith · Forge', marker: 'npc_cinder', color: 0xcf5114, accent: '#f5822a', fallback: ['Bring me metal that used to be alive. I will make it remember how to cut.'] },
  { id: 'juno', name: 'Juno', role: 'Engineer', marker: 'npc_juno', color: 0x6c84a6, accent: '#9fc4ea', fallback: ['Reactor is holding. Mostly. Ash buys repairs, repairs buy us time.'] },
  { id: 'okoro', name: 'Dr. Sefa Okoro', role: 'Medbay', marker: 'npc_okoro', color: 0xd8d0c0, accent: '#e3d7bd', fallback: ['Hold still. The core in your chest is singing again. I want to know what it is singing about.'] },
];
