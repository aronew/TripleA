/**
 * Data-driven weapon framework. All times are ms from the start of the move (at attackSpeed 1).
 * Cancel windows: `comboCancelFrom` (next light / heavy / special may start) and `dashCancelFrom` (dash may start)
 * are measured from move start; a buffered input (150 ms) fires the moment the window opens.
 */
import type { ShapeDef } from '../../engine/shapes';
import type { StatusId, WeaponArchetype } from '../../shared/types';
import type { HitWeight } from '../combat/damage';

export interface HitDef {
  /** active window (ms from move start) */
  t0: number; t1: number;
  shape: ShapeDef;
  dmg: number;
  poise: number;
  /** knockback impulse px/s */
  kb: number;
  /** 'out' = away from attacker (default), 'fwd' = along aim, 'in' = pull toward attacker */
  kbDir?: 'out' | 'fwd' | 'in';
  weight: HitWeight;
  /** override hit-stop frames (else from weight) */
  hitstop?: number;
  /** camera kick px along the hit direction */
  kick?: number;
  /** trauma 0..1 (heavy/explosive only) */
  shake?: number;
  status?: { id: StatusId; chance: number; stacks?: number };
  /** allow re-hitting the same target every N ms within the window (spins / flurries) */
  rehitMs?: number;
  /** clip capsule/rect length to the first wall (rails) */
  clipToWalls?: boolean;
  /** hitbox anchored where the move started instead of following the player */
  anchored?: boolean;
  critBonus?: number;
  emberGain?: number;
}

export interface SmearDef {
  t: number; // ms (usually = startup)
  type: 'arc' | 'thrust' | 'ring';
  r: number; r0?: number; arc?: number; dir?: 1 | -1;
  fwd0?: number; fwd1?: number; w?: number;
  frameMs?: number;
  pal?: string;
  /** optional VFX-sheet smear name (getSmearAnim) */
  vfx?: string;
}

export interface ProjSpawn {
  t: number;
  kind: string; // visual + behaviour key handled in player.ts
  speed: number;
  dmg: number;
  r: number;
  life: number; // s
  pierce?: number;
  count?: number;
  spreadDeg?: number;
  status?: { id: StatusId; chance: number; stacks?: number };
  kb?: number;
  poise?: number;
}

export interface MoveDef {
  id: string;
  /** anim key without weapon prefix, e.g. 'light1' -> '<w>.light1' */
  anim: string;
  kind: 'light' | 'heavy' | 'special';
  startup: number; active: number; recovery: number;
  comboCancelFrom: number;
  dashCancelFrom: number;
  hits: HitDef[];
  /** forward displacement during [t0,t1] (stops at enemy contact) */
  step?: { t0: number; t1: number; dist: number; ignoreEnemies?: boolean; mode?: 'walk' | 'fly' };
  /** 'start' = aim fixed at move start; 'startup' = tracks aim until active */
  aimLock: 'start' | 'startup';
  /** swing sfx at active start */
  sfx: string;
  smear?: SmearDef[];
  proj?: ProjSpawn[];
  /** area spawn (gravity well / mine) */
  area?: { t: number; kind: string; range: number };
  emberCost?: number;
  /** super armour window: hits do not interrupt */
  armor?: [number, number];
  /** invulnerability window */
  iframes?: [number, number];
  /** fraction of move speed usable during the move (default ~0) */
  moveMult?: number;
  /** next light in the combo */
  next?: string;
  /** auto-repeat while the light button is held (coil) */
  autoRepeat?: boolean;
  camKick?: number;
  /** extra sfx at specific times */
  sfxAt?: Array<{ t: number; id: string }>;
}

export interface ChargeLevel { ms: number; move: string; sfx?: string }

export interface WeaponDef {
  id: WeaponArchetype;
  name: string;
  light: string; // first combo move
  heavy: { levels: ChargeLevel[]; moveMult: number; armor?: boolean; maxMs: number };
  special: string;
  moves: Record<string, MoveDef>;
  /** grace after a move fully recovers during which the next light still continues the combo */
  comboGraceMs: number;
  smearPal: string;
  /** impact sound class preference */
  hitSfx?: string;
}

export const totalMs = (m: MoveDef) => m.startup + m.active + m.recovery;
