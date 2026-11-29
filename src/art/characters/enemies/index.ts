/**
 * Enemy sprite registry (owner: enemy/boss art). Delegated to by src/art/characters/index.ts.
 *
 *   getEnemySheet(id)  -> BakedSheet | null   (lazy bake + cache; null for unknown ids)
 *   listEnemySheets()  -> ids in roster order
 *   ENEMY_META         -> role/planet/frame info + suggested hurtbox for engine/AI agents
 *
 * Ids with no finished art return a TEMP sheet (name prefixed 'TEMP:') so nothing ever breaks.
 */
import type { BakedSheet } from '@/shared/types';
import type { RampName } from '@/art/core/palette';
import { ENEMY_KEYS, tempSheet } from './lib';
import { bakeTrainingDummy } from './training_dummy';
import { bakeCinderHusk } from './cinder_husk';
import { bakeSlagSpitter } from './slag_spitter';
import { bakeForgeBrute } from './forge_brute';
import { bakeEmberMite } from './ember_mite';
import { bakeCenserKnight } from './censer_knight';

export interface EnemyMeta {
  id: string;
  planet: 'lab' | 'ashkar' | 'ulun' | 'verge';
  role: string;
  /** frame size (square) */
  frame: number;
  /** suggested circular hurtbox: radius px and centre offset above the feet origin */
  hurtR: number;
  hurtY: number;
  /** extra anim keys beyond the standard set */
  extras: string[];
  bake?: () => BakedSheet;
  /** placeholder colouring while TEMP */
  tempRamp: RampName;
}

export const ENEMY_META: EnemyMeta[] = [
  { id: 'training_dummy', planet: 'lab', role: 'target', frame: 48, hurtR: 8, hurtY: 12, extras: ['rebuild'], bake: bakeTrainingDummy, tempRamp: 'steel' },
  { id: 'cinder_husk', planet: 'ashkar', role: 'melee rusher', frame: 32, hurtR: 7, hurtY: 9, extras: [], bake: bakeCinderHusk, tempRamp: 'ember' },
  { id: 'slag_spitter', planet: 'ashkar', role: 'ranged lobber', frame: 32, hurtR: 8, hurtY: 8, extras: [], bake: bakeSlagSpitter, tempRamp: 'ember' },
  { id: 'forge_brute', planet: 'ashkar', role: 'heavy bruiser', frame: 64, hurtR: 14, hurtY: 18, extras: ['windup_slam', 'attack_slam', 'windup_sweep', 'attack_sweep'], bake: bakeForgeBrute, tempRamp: 'steel' },
  { id: 'ember_mite', planet: 'ashkar', role: 'swarm/exploder', frame: 32, hurtR: 5, hurtY: 5, extras: [], bake: bakeEmberMite, tempRamp: 'ember' },
  { id: 'censer_knight', planet: 'ashkar', role: 'elite', frame: 64, hurtR: 13, hurtY: 18, extras: ['windup_charge', 'attack_charge', 'block'], bake: bakeCenserKnight, tempRamp: 'steel' },
  { id: 'drowned_scribe', planet: 'ulun', role: 'melee blinker', frame: 48, hurtR: 8, hurtY: 12, extras: ['blink_out', 'blink_in'], tempRamp: 'teal' },
  { id: 'lantern_eel', planet: 'ulun', role: 'ranged caster', frame: 48, hurtR: 8, hurtY: 16, extras: [], tempRamp: 'teal' },
  { id: 'archive_warden', planet: 'ulun', role: 'heavy', frame: 64, hurtR: 14, hurtY: 18, extras: ['windup_collapse', 'attack_collapse'], tempRamp: 'teal' },
  { id: 'polyp_swarm', planet: 'ulun', role: 'swarm', frame: 32, hurtR: 7, hurtY: 6, extras: [], tempRamp: 'teal' },
  { id: 'polyp_small', planet: 'ulun', role: 'swarm (split)', frame: 32, hurtR: 4, hurtY: 4, extras: [], tempRamp: 'teal' },
  { id: 'hollow_votary', planet: 'verge', role: 'fast melee', frame: 48, hurtR: 8, hurtY: 12, extras: ['windup_dash', 'attack_dash'], tempRamp: 'void' },
  { id: 'halo_sentinel', planet: 'verge', role: 'turret/ranged', frame: 48, hurtR: 9, hurtY: 14, extras: [], tempRamp: 'void' },
  { id: 'grave_colossus', planet: 'verge', role: 'heavy', frame: 64, hurtR: 15, hurtY: 18, extras: ['windup_pull', 'attack_pull'], tempRamp: 'bone' },
  { id: 'rift_wisp', planet: 'verge', role: 'swarm/diver', frame: 32, hurtR: 5, hurtY: 10, extras: [], tempRamp: 'void' },
];

const byId = new Map(ENEMY_META.map((m) => [m.id, m]));
const cache = new Map<string, BakedSheet>();

export function getEnemySheet(id: string): BakedSheet | null {
  const hit = cache.get(id);
  if (hit) return hit;
  const m = byId.get(id);
  if (!m) return null;
  let s: BakedSheet | null = null;
  if (m.bake) {
    try { s = m.bake(); } catch (e) { console.warn('[enemies-art] bake failed, using TEMP', id, e); }
  }
  if (!s) s = tempSheet(id, m.frame, m.tempRamp, [...ENEMY_KEYS, ...m.extras]);
  cache.set(id, s);
  return s;
}

export function listEnemySheets(): string[] { return ENEMY_META.map((m) => m.id); }
