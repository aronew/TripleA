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
  /** (procgen, optional) encounter plan for combat/elite/boss rooms (and the cursed-altar ambush) */
  encounter?: EncounterPlan;
  /** (procgen, optional) used entrances: socket cells on the room's ring, side, and the room beyond */
  entrances?: Array<{ x: number; y: number; w: number; h: number; side: 'n' | 's' | 'e' | 'w'; to: number; secret?: boolean }>;
  /** (procgen, optional) event subtype: 'shrine' | 'npc' | 'lore' | 'altar' */
  eventType?: string;
  /** (procgen, optional) template design tags (motifs) */
  tags?: string[];
}

/** (procgen) one enemy spawn; x/y are tile coords (fractional = centre of tile is +0.5) */
export interface EncounterSpawn { enemy: string; x: number; y: number; elite?: boolean; boss?: boolean }
export interface EncounterWave {
  spawns: EncounterSpawn[];
  /** 'enter' = on encounter start; 'remaining' = when <= `remaining` enemies of the previous wave are alive */
  trigger: 'enter' | 'remaining';
  remaining?: number;
  delayMs: number;
}
export interface EncounterPlan {
  kind: 'normal' | 'elite' | 'boss' | 'ambush';
  /** 'enter' = player steps into the room interior; 'interact' = player uses the room's altar marker */
  trigger: 'enter' | 'interact';
  sealDoors: boolean;
  budget: number;
  cost: number;
  waves: EncounterWave[];
}

export interface DoorInfo {
  x: number; y: number; // tile coords of the door cell(s) origin
  w: number; h: number; // usually 1x2 / 2x1 / 3x1
  rooms: [number, number];
  /** (procgen, optional) wall side of rooms[0] that holds the door; rooms[0] owns the door */
  side?: 'n' | 's' | 'e' | 'w';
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
  /** (procgen, optional) footprint in tiles from the top-left (x,y) */
  w?: number; h?: number;
  /** (procgen, optional) this prop is the visual of a room marker with this tag */
  markerTag?: string;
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
  /** (procgen, optional) per-cell owner: room id for room cells, -2 corridor, -1 wall/void */
  roomOf?: Int16Array;
  /** (procgen, optional) room ids start -> exit/boss */
  mainPath?: number[];
  /** (procgen, optional) corridor rects (tiles) and the rooms they join */
  corridors?: Array<{ rooms: [number, number]; rects: Array<{ x: number; y: number; w: number; h: number }>; secret?: boolean }>;
  /** (procgen, optional) generation metadata: attempts, failed derived seeds, metrics */
  gen?: { attempts: number; usedSeed: number; failures: Array<{ seed: number; reason: string }>; ms: number; stats: Record<string, number> };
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
  // (systems, optional) firearm stats, always filled by computeStats. Combat multiplies the gun's base values.
  /** heat capacity before overheat (base 100) */
  heatCapacity?: number;
  /** heat dissipated per second when not firing (base 35) */
  coolRate?: number;
  /** fire-rate multiplier (1 = gun base) */
  fireRate?: number;
  /** spread multiplier (1 = gun base; lower = tighter) */
  spread?: number;
  /** projectile speed multiplier */
  projectileSpeed?: number;
  /** extra enemies pierced per projectile */
  pierce?: number;
  /** damage multiplier on the melee Breaker strike */
  meleeMult?: number;
}

/** Event-driven augment hooks executed by the combat system. */
export type TriggerOn =
  | 'hit' | 'crit' | 'kill' | 'dash' | 'dashEnd' | 'special' | 'heavy' | 'light'
  | 'damaged' | 'roomClear' | 'statusApplied' | 'perfectDodge' | 'perfectVent' | 'overheat';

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
