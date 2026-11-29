/** training_dummy — TEMP stub until the real art lands. */
import type { BakedSheet } from '@/shared/types';
import { ENEMY_KEYS, tempSheet } from './lib';

export function bakeTrainingDummy(): BakedSheet {
  return tempSheet('training_dummy', 48, 'steel', [...ENEMY_KEYS, 'rebuild']);
}
