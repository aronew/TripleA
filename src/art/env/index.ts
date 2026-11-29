/**
 * Environment art public API. See types.ts for the layer contract and docs/agents/env-art.md.
 */
import { TILE, type BiomeId, type LogicalMap } from '@/shared/types';
import type { Chunk, MapLayers, PropSprite, UpperSprite, AnimatedTile, DoorOrientation, DoorState, DoorSprite } from './types';
import { Buf } from './buf';
import { bakeMap } from './bake';
import { getRawProp, propKinds } from './props';
import { getStyle } from './styles';
import { pc, darken, shade } from './pal';
export type * from './types';
export { bakeMap } from './bake';
export { dressMap } from './dress';
export { buildHubMap, HUB_DECKS, DECKS as HUB_DECK_DEFS, type HubDeck, type HubMap } from './hubmap';

export function toCanvas(b: Buf): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = b.w; cv.height = b.h;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(b.w, b.h);
  const d = new Uint32Array(img.data.buffer);
  // values 1/2 are decal darken markers and never reach here, but guard anyway
  for (let i = 0; i < b.data.length; i++) { const v = b.data[i]; d[i] = v > 2 ? v : 0; }
  ctx.putImageData(img, 0, 0);
  return cv;
}

export function getBiomeAmbient(biome: BiomeId): number { return getStyle(biome).ambient; }

export function renderMapLayers(map: LogicalMap): MapLayers {
  const raw = bakeMap(map);
  const ground: Chunk[] = raw.ground.map((c) => ({ x: c.x, y: c.y, canvas: toCanvas(c.buf) }));
  const groundEmissive: Chunk[] = raw.groundEm.map((c) => ({ x: c.x, y: c.y, canvas: toCanvas(c.buf) }));
  const uppers: UpperSprite[] = raw.uppers.map((u) => ({ x: u.x, y: u.y, sortY: u.sortY, canvas: toCanvas(u.buf), emissive: u.em ? toCanvas(u.em) : null, propIndex: u.propIndex }));
  const animated: AnimatedTile[] = raw.animated.map((a) => ({
    x: a.x, y: a.y, w: a.w, h: a.h, frameMs: a.frameMs, layer: a.layer, sortY: a.sortY,
    frames: a.frames.map(toCanvas), emissive: a.em.map((e) => (e ? toCanvas(e) : null)),
  }));
  return { ground, groundEmissive, uppers, lights: raw.lights, ambient: raw.ambient, animated, chunkSize: raw.chunkSize, clearColor: raw.clearColor };
}

export function listPropKinds(biome: BiomeId): string[] { return propKinds(biome); }

const propCache = new Map<string, PropSprite | null>();
export function getPropSprite(kind: string, variant: number, biome: BiomeId): PropSprite | null {
  const key = `${biome}:${kind}:${variant & 3}`;
  if (propCache.has(key)) return propCache.get(key)!;
  const p = getRawProp(kind, variant, biome);
  const out = p ? { canvas: toCanvas(p.buf), emissive: p.em ? toCanvas(p.em) : null, ox: p.ox, oy: p.oy, footprint: p.footprint, tall: p.tall, lights: p.lights } : null;
  propCache.set(key, out);
  return out;
}

/** raw door sprite (DOM-free) */
export function bakeDoor(biome: BiomeId, orientation: DoorOrientation, state: DoorState, length = 1): { buf: Buf; em: Buf; ox: number; oy: number; sortDy: number } | null {
  if (state === 'open') return null;
  const st = getStyle(biome);
  const F = st.doorFrame;
  const sealed = state === 'sealed';
  const glow = sealed ? pc('crimson', 4) : F.glow;
  if (orientation === 'h') {
    const w = length * TILE, h = 32 + 8;
    const g = new Buf(w, h), e = new Buf(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let c = y < 6 ? (y === 0 ? F.c : F.b) : (x % 8 === 0 ? darken(F.a, 1) : F.a);
      if (y === 6) c = pc('ink', 1);
      if (x === 0 || x === w - 1 || y === h - 1) c = pc('ink', 0);
      if (y > 8 && y < h - 3 && (x % 8 === 4)) c = shade(F.a, 1);
      if (y === 20 || y === 21) { c = glow; if (sealed || x % 4 < 2) e.set(x, y, glow); }
      g.set(x, y, c);
    }
    return { buf: g, em: e, ox: 0, oy: h - TILE, sortDy: TILE };
  }
  const w = 10, h = length * TILE + 26;
  const g = new Buf(w, h), e = new Buf(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = y >= h - 22 ? (x < 3 ? F.b : F.a) : x < 3 ? F.c : x > 7 ? darken(F.a, 1) : F.b;
    if (y < h - 22 && x === 5 && y % 6 < 3) { c = glow; e.set(x, y, glow); }
    if (x === 0 || x === w - 1 || y === 0 || y === h - 1) c = pc('ink', 0);
    g.set(x, y, c);
  }
  return { buf: g, em: e, ox: -3, oy: 20, sortDy: length * TILE };
}

export function getDoorSprite(biome: BiomeId, orientation: DoorOrientation, state: DoorState, length = 1): DoorSprite | null {
  const d = bakeDoor(biome, orientation, state, length);
  if (!d) return null;
  return { canvas: toCanvas(d.buf), emissive: d.em.isEmpty() ? null : toCanvas(d.em), ox: d.ox, oy: d.oy, sortDy: d.sortDy };
}
