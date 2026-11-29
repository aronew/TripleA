/**
 * Environment art public API (STEP-0 stub: flat-colour placeholder; real renderer follows).
 */
import { Cell, TILE, type BiomeId, type LogicalMap } from '@/shared/types';
import type { Chunk, MapLayers, PropSprite, UpperSprite, DoorOrientation, DoorState, DoorSprite } from './types';
export type * from './types';

const CHUNK = 256;
const AMBIENT: Record<BiomeId, number> = { lab: 0x6c7490, hub: 0x5a5060, ashkar: 0x5a4448, ulun: 0x3e5a66, verge: 0x463a5e };

export function getBiomeAmbient(biome: BiomeId): number { return AMBIENT[biome] ?? 0x606070; }

function cv(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

export function renderMapLayers(map: LogicalMap): MapLayers {
  const ground: Chunk[] = [];
  const uppers: UpperSprite[] = [];
  const W = map.w * TILE, H = map.h * TILE;
  for (let cy = 0; cy < H; cy += CHUNK) for (let cx = 0; cx < W; cx += CHUNK) {
    const c = cv(Math.min(CHUNK, W - cx), Math.min(CHUNK, H - cy));
    const g = c.getContext('2d')!;
    for (let ty = cy / TILE; ty < Math.min(map.h, (cy + CHUNK) / TILE); ty++)
      for (let tx = cx / TILE; tx < Math.min(map.w, (cx + CHUNK) / TILE); tx++) {
        const v = map.cells[ty * map.w + tx];
        g.fillStyle = v === Cell.Floor || v === Cell.Door || v === Cell.Bridge ? '#1c2a46' : v === Cell.Pit ? '#04060b' : v === Cell.Hazard ? '#cf5114' : '#04060b';
        g.fillRect(tx * TILE - cx, ty * TILE - cy, TILE, TILE);
      }
    ground.push({ x: cx, y: cy, canvas: c });
  }
  for (let ty = 0; ty < map.h; ty++) for (let tx = 0; tx < map.w; tx++) {
    const v = map.cells[ty * map.w + tx];
    if (v !== Cell.Wall && v !== Cell.Low) continue;
    const hgt = v === Cell.Wall ? 32 : 10;
    const c = cv(TILE, TILE + hgt); const g = c.getContext('2d')!;
    g.fillStyle = '#4b6286'; g.fillRect(0, 0, TILE, TILE);
    g.fillStyle = '#141d33'; g.fillRect(0, TILE, TILE, hgt);
    uppers.push({ x: tx * TILE, y: ty * TILE - hgt, sortY: (ty + 1) * TILE, canvas: c });
  }
  return { ground, groundEmissive: [], uppers, lights: [], ambient: getBiomeAmbient(map.biome), animated: [], chunkSize: CHUNK, clearColor: 0x04060b };
}

export function listPropKinds(_biome: BiomeId): string[] { return ['pillar', 'brazier', 'crate']; }

export function getPropSprite(kind: string, _variant: number, _biome: BiomeId): PropSprite | null {
  if (!listPropKinds(_biome).includes(kind)) return null;
  const c = cv(16, 32); const g = c.getContext('2d')!; g.fillStyle = '#6c84a6'; g.fillRect(2, 0, 12, 32);
  return { canvas: c, emissive: null, ox: 8, oy: 32, footprint: { w: 1, h: 1 }, tall: true, lights: [] };
}

export function getDoorSprite(_biome: BiomeId, orientation: DoorOrientation, state: DoorState, length = 1): DoorSprite | null {
  if (state === 'open') return null;
  const w = orientation === 'h' ? length * TILE : TILE, h = orientation === 'h' ? TILE + 32 : length * TILE + 32;
  const c = cv(w, h); const g = c.getContext('2d')!; g.fillStyle = state === 'sealed' ? '#7d1427' : '#33476a'; g.fillRect(0, 0, w, h);
  return { canvas: c, emissive: null, ox: 0, oy: 32, sortDy: (orientation === 'h' ? 1 : length) * TILE };
}
