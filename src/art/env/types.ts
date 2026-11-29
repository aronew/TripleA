/**
 * Environment art public types (src/art/env). Owned by the env-art agent.
 *
 * Coordinates are WORLD PIXELS (1 tile = 16 px, +y down) unless a field says "tiles".
 * Layer order the engine must use:
 *   1. ground chunks            (albedo, lit by the light buffer)
 *   2. animated 'ground' tiles  (albedo overlay drawn on top of ground, same depth as ground)
 *   3. actors + uppers + animated 'upper' tiles, y-sorted by sortY (actors use feet y)
 *   4. light buffer multiply    (ambient + LightDefs)
 *   5. emissive add             (groundEmissive chunks, UpperSprite.emissive, AnimatedTile.emissive)
 */
import type { LightDef } from '@/shared/types';

export type Canvas = HTMLCanvasElement;

/** A baked square of ground (floor, decals, pits, hazards, wall footprints, contact shadows). */
export interface Chunk {
  x: number; // world px of the chunk's top-left corner
  y: number;
  canvas: Canvas; // CHUNK_SIZE x CHUNK_SIZE (edge chunks are cropped to the map)
}

/**
 * Anything with height that must y-sort against actors: wall faces, wall tops, south-wall lips,
 * low cover, door frames, tall props. Draw at (x, y) = canvas top-left in world px.
 * An actor whose feet y < sortY is drawn BEHIND this sprite; feet y >= sortY in front.
 */
export interface UpperSprite {
  x: number;
  y: number;
  sortY: number;
  canvas: Canvas;
  emissive?: Canvas | null;
  /** index into LogicalMap.props when this sprite is a baked prop (engine may hide it, e.g. destroyed) */
  propIndex?: number;
}

/**
 * Animated overlay. Frames are the same size; frame k is shown during
 * [k*frameMs, (k+1)*frameMs) of a loop of frames.length*frameMs (use a global clock, all in phase).
 * Frame 0 is already baked into the static layers, so ignoring `animated` is always safe.
 *  - layer 'ground': draw right after ground chunks (no sorting). `frames` replace the pixels beneath
 *    them (they are opaque where the liquid is, transparent elsewhere).
 *  - layer 'upper' : y-sort with actors using `sortY` (flames on braziers, vent plumes).
 */
export interface AnimatedTile {
  x: number;
  y: number;
  w: number;
  h: number;
  frames: Canvas[];
  emissive?: Array<Canvas | null>;
  frameMs: number;
  layer: 'ground' | 'upper';
  sortY?: number;
}

export interface MapLayers {
  ground: Chunk[];
  /** additive full-bright layer for ground (lava, glyph inlays, glowing cracks). Only non-empty chunks are listed. */
  groundEmissive: Chunk[];
  uppers: UpperSprite[];
  lights: LightDef[];
  /** biome ambient light colour 0xRRGGBB that the light buffer is cleared to */
  ambient: number;
  animated?: AnimatedTile[];
  /** chunk edge in px (256) */
  chunkSize: number;
  /** colour 0xRRGGBB to clear the screen with outside the map (Void) */
  clearColor: number;
}

export interface PropSprite {
  canvas: Canvas;
  emissive: Canvas | null;
  /** origin in canvas px. The origin sits on the SOUTH-CENTRE of the footprint (feet point). */
  ox: number;
  oy: number;
  /** collider footprint in tiles (top-left tile = PropPlacement.x,y). 0x0 for flat decals. */
  footprint: { w: number; h: number };
  /** true = y-sorted upper sprite; false = flat ground decal */
  tall: boolean;
  /** lights relative to the origin (world = origin world px + x/y) */
  lights: LightDef[];
}

export type DoorOrientation = 'h' | 'v'; // 'h' = door spans along x (passage runs north-south); 'v' = spans along y
export type DoorState = 'open' | 'closed' | 'sealed';

export interface DoorSprite {
  canvas: Canvas;
  emissive: Canvas | null;
  /** canvas px that maps onto the door's top-left tile corner (DoorInfo.x*16, DoorInfo.y*16) */
  ox: number;
  oy: number;
  /** add to the door's world y: sortY = DoorInfo.y*16 + sortDy */
  sortDy: number;
}
