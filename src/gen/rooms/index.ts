import { GENERIC_COMBAT } from './generic';
import { COVER_ARENAS } from './cover';
import { ASHKAR_ROOMS, ULUN_ROOMS, VERGE_ROOMS } from './planets';
import { SPECIAL_ROOMS, BOSS_ROOMS } from './special';
import type { RoomTemplate } from './template';

export * from './template';

/** Every authored template. To add one: append a RoomTemplate to any of these lists; tests/gen validates it. */
export const ALL_TEMPLATES: RoomTemplate[] = [
  ...GENERIC_COMBAT, ...COVER_ARENAS, ...ASHKAR_ROOMS, ...ULUN_ROOMS, ...VERGE_ROOMS, ...SPECIAL_ROOMS, ...BOSS_ROOMS,
];
