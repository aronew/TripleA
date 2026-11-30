/** One-call registration for the M2 loop scenes. main.ts: `registerFlowScenes(scenes)` (default scene 'title'). */
import type { SceneManager } from '../../engine/scene';
import { TitleScene } from '../scenes/title';
import { HubScene } from '../scenes/hub';
import { DungeonScene } from '../scenes/dungeon';

import { installArt } from '../../ui/artBridge';
let artInstalled = false;

export function registerFlowScenes(scenes: SceneManager) {
  if (!artInstalled) { artInstalled = true; try { installArt(); } catch (e) { console.warn('[integration] installArt', e); } }
  scenes.register('title', () => new TitleScene());
  scenes.register('hub', () => new HubScene());
  scenes.register('dungeon', () => new DungeonScene());
}
