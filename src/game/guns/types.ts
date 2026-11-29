/**
 * Gun framework data (Direction v2: twin-stick firearms, heat instead of ammo).
 * Every number here is a tuning knob; GunRuntime (gun.ts) executes them.
 */
import type { StatusId, WeaponArchetype } from '../../shared/types';

export type FireMode =
  | 'auto' // hold to fire at `rate`
  | 'semi' // one shot per press (buffered), capped at `rate`
  | 'burst' // `burst.count` shots `burst.gapMs` apart per press
  | 'charge' // hold to charge, release fires (charge fraction scales damage)
  | 'beam' // hold: ticking chain beam to the nearest target in a cone
  | 'lob' // arcing grenade to the cursor (explodes on landing)
  | 'remote' // place a charge; next press detonates all live charges
  | 'mine'; // place a proximity mine at the cursor

export interface FireDef {
  mode: FireMode;
  /** shots per second (cooldown = 1/rate) */
  rate: number;
  dmg: number;
  /** bullet speed px/s (projectile modes) */
  speed: number;
  /** bullet hit radius px */
  r: number;
  /** bullet lifetime s */
  life: number;
  pierce?: number;
  kb?: number;
  poise?: number;
  pellets?: number;
  /** fixed pellet fan (deg) for multi-pellet shots */
  fanDeg?: number;
  /** accuracy bloom: base spread, + per shot, max, recovery deg/s */
  bloom?: { base: number; per: number; max: number; recover: number };
  /** heat added per shot (or per beam tick) */
  heat: number;
  burst?: { count: number; gapMs: number };
  charge?: { ms: number; minMs: number; dmgMax: number; heatMax: number };
  lob?: { maxRange: number; flight: number; radius: number; status?: StatusId };
  beam?: { range: number; tickMs: number; coneDeg: number; chain: number; chainRange: number };
  mine?: { maxRange: number; armMs: number; radius: number; chain: number };
  status?: { id: StatusId; chance: number; stacks?: number };
  /** sprite recoil px, camera kick px */
  recoil: number;
  kick: number;
  /** hit-stop frames on hit (heavy shots only; 0 = none) */
  hitstop?: number;
  shake?: number;
  sfx: string;
  /** visual: tracer length px, colour */
  tracer: { len: number; color: number; width?: number };
  /** shells ejected per shot (0 for energy weapons) */
  shells?: number;
  muzzle?: 'small' | 'big' | 'arc';
  moveMult?: number;
}

export interface GunDef {
  id: Exclude<WeaponArchetype, 'blade'>;
  name: string;
  primary: FireDef;
  alt: FireDef;
  /** heat cap (overheat at heatMax) */
  heatMax: number;
  /** seconds after the last shot before heat starts to drop */
  coolDelay: number;
  /** heat per second dissipation */
  coolRate: number;
  /** active vent: bar duration ms, sweet spot as fractions of the bar, perfect buff */
  ventMs: number;
  sweet: [number, number];
  perfect: { dmgMult: number; seconds: number };
  /** px from Rook's feet-centre to the muzzle along the aim (plus chest height) */
  muzzleDist: number;
  /** core glow colour per gun (gun sprite emissive / muzzle light) */
  core: number;
}
