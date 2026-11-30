/**
 * Hand-authored pixel maps for the hunter's iconic parts (hood per facing, ember lantern).
 * The outline is NOT part of the maps; the rig adds the silhouette outline after compositing.
 *
 * Hood legend: 1 ink[3] shadow · 2 ink[4] mid · 3 ink[5] light · 4 steel[0] rim light
 *              v ink[1] face void · w ink[2] void falloff · l bone[1] lining (dim) · L bone[2] lining
 *              g cyan[5] visor glint (emissive) · c cyan[3] glint halo (emissive)
 */
import { c } from '@/art/core/palette';
import type { Facing } from '@/shared/types';

export interface HoodMap { rows: string[]; ax: number; ay: number }

const E = 1 | 2; // emissive + locked

export const HOOD_LEGEND: Record<string, string | [string, number]> = {
  '1': c('ink', 3), '2': c('ink', 4), '3': c('ink', 5), '4': c('steel', 1), // 4 = cool rim light
  v: [c('ink', 1), 2], w: [c('ink', 2), 2], l: [c('bone', 1), 2], L: [c('bone', 2), 2],
  g: [c('cyan', 5), E], c: [c('cyan', 3), E],
};

export const HOOD_MAPS: Record<Facing, HoodMap> = {
  down: {
    ax: 5, ay: 6,
    rows: [
      '.....3.....',
      '....432....',
      '...43322...',
      '..4332221..',
      '.433222221.',
      '.32LLLLL21.',
      '32Lvvvvvl21',
      '32vvggcvv21',
      '32vvvvvvv11',
      '.2lwvvvwl1.',
      '..2111111..',
    ],
  },
  downSide: {
    ax: 5, ay: 6,
    rows: [
      '...3.......',
      '..4332.....',
      '..433222...',
      '.43322222..',
      '.332222221.',
      '.3222LLLL1.',
      '3322Lvvvvl1',
      '3222vvggcv1',
      '3222vvvvvw.',
      '.221lwvvwl.',
      '..111111...',
    ],
  },
  side: {
    ax: 5, ay: 6,
    rows: [
      '3..........',
      '43.........',
      '.4332......',
      '.433222....',
      '..33222222.',
      '..3222222LL',
      '.33222222lv',
      '.3222222lgg',
      '.2222221lvc',
      '.12222lwvw.',
      '..1111111..',
    ],
  },
  upSide: {
    ax: 5, ay: 6,
    rows: [
      '..3........',
      '..433......',
      '..43322....',
      '.4332222...',
      '.33322222..',
      '.332222221.',
      '3322222221l',
      '3222222221l',
      '322222221l.',
      '.22222111..',
      '..111111...',
    ],
  },
  up: {
    ax: 5, ay: 6,
    rows: [
      '.....3.....',
      '....431....',
      '...433122..',
      '..4332122..',
      '.433321222.',
      '.332221221.',
      '33222212211',
      '32222212211',
      '32222221111',
      '.222221111.',
      '..2111111..',
    ],
  },
};

/** Lantern 3x5: k frame, s cap, o glass, y/Y core. */
export const LANTERN_MAP = ['.k.', 'ksk', 'oyo', 'yYy', 'oYo', 'kok'];

export function lanternLegend(glow: number): Record<string, string | [string, number]> {
  return {
    k: [c('bone', 1), 2],
    s: [c('steel', 1), 2],
    o: [glow > 0.3 ? c('ember', 6) : c('ember', 5), E],
    y: [glow > 0.6 ? c('ember', 7) : c('ember', 6), E],
    Y: [glow > 0.15 ? c('ember', 6) : c('ember', 5), E],
  };
}

// ------------------------------------------------------------------ ROOK (Direction v2)
/**
 * Rook hood legend: 1 crimson[1] · 2 crimson[2] · 3 crimson[3] (deep desaturated crimson; never the bright intent crimson)
 *   4 bone[2] cool-pale rim · w ink[2] hood shadow · v ink[1] void · m bone[5] ceramic mask · M bone[3] mask shade
 *   g cyan[5] visor slit (emissive) · c cyan[3] (emissive)
 */
export const ROOK_HOOD_LEGEND: Record<string, string | [string, number]> = {
  '1': c('crimson', 1), '2': c('crimson', 2), '3': c('ember', 2), '4': c('bone', 2), // light tone = rust (browner, away from the pink enemy telegraph)
  w: [c('ink', 2), 2], v: [c('ink', 1), 2], m: [c('bone', 5), 2], M: [c('bone', 3), 2],
  g: [c('cyan', 5), E], c: [c('cyan', 3), E],
};

export const ROOK_HOOD_MAPS: Record<Facing, HoodMap> = {
  down: {
    ax: 5, ay: 6,
    rows: [
      '.....3.....',
      '....432....',
      '...43322...',
      '..4332221..',
      '.433222221.',
      '.32wvvvw21.',
      '32vmmmmMv21',
      '32vgggccv21',
      '32vmmmMMv11',
      '.2wvMMMvw1.',
      '..2111111..',
    ],
  },
  downSide: {
    ax: 5, ay: 6,
    rows: [
      '...3.......',
      '..4332.....',
      '..433222...',
      '.43322222..',
      '.332222221.',
      '.3222wvvw1.',
      '3322vmmmMv1',
      '3222vmgggc1',
      '3222vmmMMv.',
      '.221wvMMvw.',
      '..111111...',
    ],
  },
  side: {
    ax: 5, ay: 6,
    rows: [
      '3..........',
      '43.........',
      '.4332......',
      '.433222....',
      '..33222222.',
      '..3222222w.',
      '.33222222vm',
      '.3222222vmg',
      '.2222221vMm',
      '.12222wvM..',
      '..1111111..',
    ],
  },
  upSide: {
    ax: 5, ay: 6,
    rows: [
      '..3........',
      '..433......',
      '..43322....',
      '.4332222...',
      '.33322222..',
      '.332222221.',
      '3322222221v',
      '3222222221M',
      '322222221w.',
      '.22222111..',
      '..111111...',
    ],
  },
  up: {
    ax: 5, ay: 6,
    rows: [
      '.....3.....',
      '....431....',
      '...433122..',
      '..4332122..',
      '.433321222.',
      '.332221221.',
      '33222212211',
      '32222212211',
      '32222221111',
      '.222221111.',
      '..2111111..',
    ],
  },
};
