/** Enemy spawn registry: id -> factory. Later agents add roster/bosses via registerEnemy(). */
import type { Enemy } from './base';
import { TrainingDummy, CinderHusk, SlagSpitter, ForgeBrute, EmberMite } from './ashkar';
import { CenserKnight } from './censer_knight';
import { CrucibleSaint } from '../bosses/crucible_saint';

export type EnemyFactory = (x: number, y: number) => Enemy;
export const ENEMIES = new Map<string, EnemyFactory>([
  ['training_dummy', (x, y) => new TrainingDummy(x, y)],
  ['cinder_husk', (x, y) => new CinderHusk(x, y)],
  ['slag_spitter', (x, y) => new SlagSpitter(x, y)],
  ['forge_brute', (x, y) => new ForgeBrute(x, y)],
  ['ember_mite', (x, y) => new EmberMite(x, y)],
  ['censer_knight', (x, y) => new CenserKnight(x, y)],
  ['crucible_saint', (x, y) => new CrucibleSaint(x, y)],
]);
export function registerEnemy(id: string, f: EnemyFactory) { ENEMIES.set(id, f); }
export function createEnemy(id: string, x: number, y: number): Enemy | null { return ENEMIES.get(id)?.(x, y) ?? null; }

// lab debug helpers (window.__enemyAI): resolves the world through the lab's window.__game handle
import { installEnemyAIDebug } from '../bosses/arena';
installEnemyAIDebug(() => (typeof window !== 'undefined' ? (window as any).__game?.world?.() ?? null : null));
