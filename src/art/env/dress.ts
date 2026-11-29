/**
 * Automatic set dressing for maps that ship without props (the engine combat lab).
 * Deterministic, asymmetric, hugging the walls so the combat floor stays clear.
 * The engine should merge `dressMap(map)` into map.props to get colliders for the solid ones.
 */
import { Cell, type LogicalMap, type PropPlacement } from '@/shared/types';
import { cellAt } from './layout';
import { implicitRooms } from './bake';

export function dressMap(map: LogicalMap): PropPlacement[] {
  if (map.props.length || map.rooms.length) return [];
  const room = implicitRooms(map)[0];
  if (!room || room.w < 16 || room.h < 12) return [];
  const x0 = room.x, y0 = room.y, x1 = room.x + room.w - 1, y1 = room.y + room.h - 1;
  const out: PropPlacement[] = [];
  const free = (x: number, y: number, w = 1, h = 1) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (cellAt(map, x + i, y + j) !== Cell.Floor) return false;
    return !out.some((p) => x < p.x + 2 && x + w > p.x && y < p.y + 1 + 0 && y + h > p.y);
  };
  const put = (kind: string, x: number, y: number, solid: boolean, variant = 0, w = 1, h = 1) => {
    if (free(x, y, w, h)) out.push({ kind, x, y, variant, solid });
  };
  // north-west: warm armoury corner (lamp + crates under the weapon rack)
  put('floor_lamp', x0 + Math.round(room.w * 0.2) - 3, y0, true);
  put('crate', x0 + Math.round(room.w * 0.2) + 2, y0, true, 1);
  put('banner', x0, y0 + 3, false, 0);
  // north-east: training consoles flanking the observation window
  put('console', x1 - 2, y0, true, 1);
  put('console', x1 - 3, y0, true, 2);
  // south-east: supply stack
  put('crate', x1, y1, true, 0); put('crate', x1 - 1, y1, true, 2); put('crate', x1, y1 - 1, true, 3);
  // south-west: wrecked sparring automaton + cable run, dummies' graveyard
  put('debris', x0 + 2, y1, false, 1);
  put('cables', x0 + 6, y1, false, 0);
  put('cables', x1 - 8, y0 + 1, false, 1);
  put('vent', x0 + 1, y1 - 4, false, 0);
  // extra warm hearth sconces: braziers bracket the arena asymmetrically (west-south, east-mid)
  put('brazier', x0, y0 + Math.round(room.h * 0.62), true, 0);
  put('brazier', x1, y0 + Math.round(room.h * 0.45), true, 1);
  return out;
}
