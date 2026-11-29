/**
 * ASH CIRCUIT — shared cross-module contracts.
 * Owned by the lead. Agents may ADD optional fields; never rename/remove without lead approval.
 *
 * Coordinate conventions:
 *  - World units are logical pixels. 1 tile = 16 px.
 *  - World +x is right, +y is DOWN (screen-like). Renderer maps to Three.js (x, -y).
 *  - Depth sorting uses an entity's feet y (sortY). Larger y draws in front.
 *  - Angles are radians, 0 = +x (right), PI/2 = +y (down/south).
 */

export const TILE = 16;
export const LOGICAL_W = 640;
export const LOGICAL_H = 360;
export const SIM_HZ = 60;

export type PlanetId = 'ashkar' | 'ulun' | 'verge';
export type SceneId = 'title' | 'hub' | 'dungeon' | 'lab';
export type BiomeId = PlanetId | 'hub' | 'lab';

// ---------------------------------------------------------------- Map / procgen

export const enum Cell {
  Void = 0, // outside the map, renders as darkness
  Floor = 1,
  Wall = 2, // solid; renders with a top + visible south face
  Pit = 3, // blocks walking, not projectiles; falling = damage + respawn at last safe tile
  Hazard = 4, // planet liquid (lava / flood / void-rift): walkable, damages over time
  Door = 5, // floor that becomes solid while the room's encounter is active
  Bridge = 6, // floor over pit/hazard (visual variant)
  Low = 7, // low cover: blocks walking, not projectiles
}

export type RoomKind =
  | 'start' | 'combat' | 'elite' | 'treasure' | 'event' | 'secret'
  | 'rest' | 'shop' | 'boss' | 'exit' | 'corridor' | 'hub' | 'arena';

export interface Point { x: number; y: number }

export interface RoomInfo {
  id: number;
  kind: RoomKind;
  templateId: string;
  /** tile-space bounds (inclusive x,y; exclusive x+w,y+h) */
  x: number; y: number; w: number; h: number;
  /** graph distance from start along main route */
  depth: number;
  onMainPath: boolean;
  connections: number[];
  /** 0..1 escalating difficulty along the floor */
  intensity: number;
  /** tile-space enemy spawn points, already validated as reachable floor */
  spawnPoints: Point[];
  /** optional named markers from the template (e.g. 'chest', 'npc', 'bossSpawn', 'lore') */
  markers: Array<Point & { tag: string }>;
}

export interface DoorInfo {
  x: number; y: number; // tile coords of the door cell(s) origin
  w: number; h: number; // usually 1x2 / 2x1 / 3x1
  rooms: [number, number];
  /** secret doors are hidden walls until revealed */
  secret?: boolean;
}

export interface PropPlacement {
  kind: string; // e.g. 'pillar', 'brazier', 'debris', 'console', 'statue', 'crate', 'vent'
  x: number; y: number; // tile coords (may be fractional)
  variant: number;
  solid: boolean; // engine adds a collider footprint
  destructible?: boolean;
  roomId?: number;
}

export interface LogicalMap {
  w: number; h: number; // tiles
  cells: Uint8Array; // row-major Cell values, length w*h
  biome: BiomeId;
  seed: number;
  floorIndex: number;
  rooms: RoomInfo[];
  doors: DoorInfo[];
  props: PropPlacement[];
  playerStart: Point; // tile coords
  bossRoomId: number | null;
  exitRoomId: number | null;
}

// ---------------------------------------------------------------- Art contracts

/** Facing set. 'side' faces RIGHT; the engine mirrors for left. Diagonals optional. */
export type Facing = 'down' | 'downSide' | 'side' | 'upSide' | 'up';

export interface BakedAnim {
  frames: HTMLCanvasElement[] | OffscreenCanvas[];
  /** optional full-bright emissive layer per frame (same size), null if none */
  emissive?: Array<HTMLCanvasElement | OffscreenCanvas | null>;
  durations: number[]; // ms per frame
  ox: number; oy: number; // origin in frame pixels (feet/pivot)
  loop: boolean;
  /** frame index -> event tag ('active' marks the impact frame of an attack, 'step' footsteps) */
  events?: Record<number, string>;
}

export interface BakedSheet {
  name: string;
  anims: Record<string, Partial<Record<Facing, BakedAnim>>>;
}

/** Light emitted into the 2D light buffer. Positions in world px. */
export interface LightDef {
  x: number; y: number;
  radius: number;
  color: number; // 0xRRGGBB
  intensity: number; // 0..2
  flicker?: number; // 0..1 amplitude
}

// ---------------------------------------------------------------- Combat / RPG

export type StatusId = 'burn' | 'shock' | 'rend' | 'slow';
export type DamageType = 'physical' | 'fire' | 'arc' | 'void';
/** Firearms + 'blade' (melee Breaker). See docs/DIRECTION.md. */
export type WeaponArchetype = 'carbine' | 'scatter' | 'rail' | 'launcher' | 'arc' | 'blade';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'relic' | 'ascendant';
export type ItemSlot = 'weapon' | 'armor' | 'charm';

/** Fully computed player stats. Produced by systems (computeStats), consumed by combat. */
export interface StatBlock {
  maxHp: number;
  armor: number; // flat damage reduction %, 0..0.6
  moveSpeed: number; // px/s
  damageMult: number; // multiplier on all player damage
  lightMult: number;
  heavyMult: number;
  specialMult: number;
  attackSpeed: number; // 1 = base
  critChance: number; // 0..1
  critMult: number; // e.g. 1.75
  dashCharges: number;
  dashCooldown: number; // s per charge
  emberMax: number; // special resource cap
  emberGain: number; // multiplier
  statusChance: Record<StatusId, number>; // added proc chance on hit
  statusPower: number; // multiplier on status potency/duration
  lifeOnKill: number;
  scrapFind: number; // multiplier
  bossDamage: number; // multiplier vs bosses
  /** (systems, optional) loot luck: shifts rarity weights toward rarer tiers. 0 = none. */
  luck?: number;
}

/** Event-driven augment hooks executed by the combat system. */
export type TriggerOn =
  | 'hit' | 'crit' | 'kill' | 'dash' | 'dashEnd' | 'special' | 'heavy' | 'light'
  | 'damaged' | 'roomClear' | 'statusApplied' | 'perfectDodge';

export interface TriggerEffect {
  on: TriggerOn;
  effect:
    | 'applyStatus' | 'explode' | 'chain' | 'heal' | 'gainEmber' | 'shockwave'
    | 'projectileBurst' | 'shield' | 'haste' | 'damageBuff' | 'detonateStatus';
  chance?: number; // 0..1, default 1
  cooldown?: number; // s
  params: Record<string, number | string>;
}

export interface Modifier {
  id: string;
  value: number;
  /** (systems, optional) rolled tier 1..3, used for reforge/tooltips */
  tier?: number;
}

export interface ItemInstance {
  uid: string;
  baseId: string; // key into item base table
  slot: ItemSlot;
  rarity: Rarity;
  level: number; // upgrade level 0..5
  mods: Modifier[];
  /** (systems, optional) item level from planet/floor (1..12); scales implicits. Defaults to 1. */
  ilvl?: number;
}

export interface Loadout {
  weapon: ItemInstance | null;
  armor: ItemInstance | null;
  charm: ItemInstance | null;
}
