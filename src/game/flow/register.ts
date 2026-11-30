/** One-call registration for the M2 loop scenes. main.ts: `registerFlowScenes(scenes)` (default scene 'title'). */
import type { SceneManager } from '../../engine/scene';
import { TitleScene } from '../scenes/title';
import { HubScene } from '../scenes/hub';
import { DungeonScene } from '../scenes/dungeon';

export function registerFlowScenes(scenes: SceneManager) {
  scenes.register('title', () => new TitleScene());
  scenes.register('hub', () => new HubScene());
  scenes.register('dungeon', () => new DungeonScene());
}
