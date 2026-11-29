/**
 * Boss sprite registry (owner: enemy/boss art). Delegated to by src/art/characters/index.ts.
 *
 *   getBossSheet(id)  -> BakedSheet | null  (lazy bake + cache; null for unknown ids)
 *   listBossSheets()  -> boss ids
 *   BOSS_META         -> frame info + weak points for engine/AI agents
 */
import type { BakedSheet } from '@/shared/types';
import type { RampName } from '@/art/core/palette';
import { ENEMY_KEYS, tempSheet } from '../enemies/lib';
import { bakeCrucibleSaint } from './crucible_saint';

export interface BossMeta {
  id: string;
  planet: 'ashkar' | 'ulun' | 'verge';
  frame: number;
  hurtR: number;
  hurtY: number;
  extras: string[];
  bake?: () => BakedSheet;
  tempRamp: RampName;
}

export const BOSS_META: BossMeta[] = [
  {
    id: 'crucible_saint', planet: 'ashkar', frame: 160, hurtR: 30, hurtY: 40,
    extras: ['windup_slam', 'attack_slam', 'windup_pour', 'attack_pour', 'windup_summon', 'attack_summon', 'windup_molten_rain', 'attack_molten_rain', 'windup_volley', 'attack_volley', 'phase2', 'idle2', 'hit2'],
    bake: bakeCrucibleSaint, tempRamp: 'steel',
  },
  { id: 'choir_engine', planet: 'ulun', frame: 160, hurtR: 32, hurtY: 40, extras: ['windup_ring', 'attack_ring', 'windup_bell', 'attack_bell', 'phase2', 'phase3'], tempRamp: 'teal' },
  { id: 'last_regent', planet: 'verge', frame: 128, hurtR: 22, hurtY: 34, extras: ['windup_throw', 'attack_throw', 'windup_gravity', 'attack_gravity', 'phase2', 'phase3'], tempRamp: 'void' },
];

const byId = new Map(BOSS_META.map((m) => [m.id, m]));
const cache = new Map<string, BakedSheet>();

export function getBossSheet(id: string): BakedSheet | null {
  const hit = cache.get(id);
  if (hit) return hit;
  const m = byId.get(id);
  if (!m) return null;
  let s: BakedSheet | null = null;
  if (m.bake) {
    try { s = m.bake(); } catch (e) { console.warn('[enemies-art] boss bake failed, using TEMP', id, e); }
  }
  if (!s) s = tempSheet(id, m.frame, m.tempRamp, [...ENEMY_KEYS, ...m.extras]);
  cache.set(id, s);
  return s;
}

export function listBossSheets(): string[] { return BOSS_META.map((m) => m.id); }
