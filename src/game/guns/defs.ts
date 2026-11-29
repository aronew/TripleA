/**
 * The five firearm archetypes (Direction v2). Distinct rhythms:
 *  carbine  steady 9/s auto; alt = 3-round staggering burst              (sustain + control)
 *  scatter  1.6/s 8-pellet blasts with heavy knockback; alt = piercing slug (close range spacing)
 *  rail     2.2/s semi-auto 26-dmg hitscan-speed bolts; alt = charged beam (patience, lines)
 *  launcher 1.4/s igniting arc grenades to the cursor; alt = remote charge (area denial)
 *  arc      held chaining shock beam; alt = proximity arc mine            (crowds, status)
 */
import type { GunDef } from './types';

export const CARBINE: GunDef = {
  id: 'carbine', name: 'Ash Carbine',
  heatMax: 100, coolDelay: 0.25, coolRate: 55, ventMs: 900, sweet: [0.42, 0.6], perfect: { dmgMult: 1.25, seconds: 3 },
  muzzleDist: 15, core: 0x4fd2e6,
  primary: {
    mode: 'auto', rate: 9, dmg: 6, speed: 540, r: 3, life: 0.7, kb: 40, poise: 5,
    bloom: { base: 1.5, per: 0.7, max: 7, recover: 18 }, heat: 4.6,
    recoil: 2, kick: 0.6, sfx: 'carbine_fire', tracer: { len: 16, color: 0x4fd2e6 }, shells: 1, muzzle: 'small', moveMult: 0.85,
  },
  alt: {
    mode: 'burst', rate: 2.2, dmg: 9, speed: 600, r: 3, life: 0.7, kb: 110, poise: 22, burst: { count: 3, gapMs: 55 },
    bloom: { base: 0.6, per: 0.4, max: 3, recover: 18 }, heat: 6,
    recoil: 3, kick: 1.2, sfx: 'carbine_alt', tracer: { len: 20, color: 0xa6f0f7, width: 2 }, shells: 1, muzzle: 'big', moveMult: 0.7,
  },
};

export const SCATTER: GunDef = {
  id: 'scatter', name: 'Breach Scattergun',
  heatMax: 100, coolDelay: 0.35, coolRate: 50, ventMs: 1000, sweet: [0.45, 0.62], perfect: { dmgMult: 1.3, seconds: 3 },
  muzzleDist: 15, core: 0xffb45c,
  primary: {
    mode: 'semi', rate: 1.6, dmg: 4.5, speed: 470, r: 3, life: 0.32, kb: 150, poise: 8, pellets: 8, fanDeg: 30,
    heat: 17, recoil: 5, kick: 2.6, shake: 0.08, sfx: 'scatter_fire', tracer: { len: 9, color: 0xffb45c }, shells: 1, muzzle: 'big', moveMult: 0.75,
  },
  alt: {
    mode: 'semi', rate: 1.1, dmg: 30, speed: 620, r: 4, life: 0.6, pierce: 3, kb: 280, poise: 60, heat: 26,
    recoil: 6, kick: 3.2, hitstop: 4, shake: 0.12, sfx: 'scatter_alt', tracer: { len: 16, color: 0xfff7de, width: 2 }, shells: 1, muzzle: 'big', moveMult: 0.6,
  },
};

export const RAIL: GunDef = {
  id: 'rail', name: 'Lance Rail',
  heatMax: 100, coolDelay: 0.4, coolRate: 45, ventMs: 1000, sweet: [0.5, 0.64], perfect: { dmgMult: 1.35, seconds: 3 },
  muzzleDist: 17, core: 0xa6f0f7,
  primary: {
    mode: 'semi', rate: 2.2, dmg: 26, speed: 1150, r: 3, life: 0.4, pierce: 1, kb: 120, poise: 30, heat: 14,
    recoil: 4, kick: 1.8, hitstop: 3, sfx: 'rail_fire', tracer: { len: 26, color: 0xe8feff, width: 2 }, shells: 0, muzzle: 'arc', moveMult: 0.8,
  },
  alt: {
    mode: 'charge', rate: 1, dmg: 24, speed: 0, r: 5, life: 0.12, pierce: 99, kb: 260, poise: 80, heat: 18,
    charge: { ms: 850, minMs: 220, dmgMax: 70, heatMax: 42 },
    recoil: 7, kick: 3.5, hitstop: 6, shake: 0.25, sfx: 'rail_beam', tracer: { len: 0, color: 0xa6f0f7, width: 3 }, shells: 0, muzzle: 'arc', moveMult: 0.35,
  },
};

export const LAUNCHER: GunDef = {
  id: 'launcher', name: 'Cinder Launcher',
  heatMax: 100, coolDelay: 0.4, coolRate: 45, ventMs: 1000, sweet: [0.45, 0.6], perfect: { dmgMult: 1.3, seconds: 3 },
  muzzleDist: 15, core: 0xf5822a,
  primary: {
    mode: 'lob', rate: 1.4, dmg: 24, speed: 0, r: 34, life: 0, kb: 220, poise: 45, heat: 19,
    lob: { maxRange: 190, flight: 0.42, radius: 34, status: 'burn' }, status: { id: 'burn', chance: 1, stacks: 2 },
    recoil: 4, kick: 1.6, shake: 0.18, sfx: 'launcher_fire', tracer: { len: 0, color: 0xffb45c }, shells: 0, muzzle: 'big', moveMult: 0.8,
  },
  alt: {
    mode: 'remote', rate: 2, dmg: 34, speed: 0, r: 40, life: 0, kb: 260, poise: 60, heat: 16,
    lob: { maxRange: 160, flight: 0.35, radius: 40 },
    recoil: 3, kick: 1.2, shake: 0.25, sfx: 'launcher_detonate', tracer: { len: 0, color: 0xffb45c }, shells: 0, muzzle: 'small', moveMult: 0.8,
  },
};

export const ARC: GunDef = {
  id: 'arc', name: 'Arc Projector',
  heatMax: 100, coolDelay: 0.3, coolRate: 50, ventMs: 900, sweet: [0.42, 0.58], perfect: { dmgMult: 1.25, seconds: 3 },
  muzzleDist: 14, core: 0x4fd2e6,
  primary: {
    mode: 'beam', rate: 10, dmg: 4, speed: 0, r: 0, life: 0, kb: 20, poise: 4, heat: 3.2,
    beam: { range: 120, tickMs: 100, coneDeg: 50, chain: 2, chainRange: 64 }, status: { id: 'shock', chance: 0.5 },
    recoil: 1, kick: 0.3, sfx: 'arc_fire', tracer: { len: 0, color: 0xa6f0f7 }, shells: 0, muzzle: 'arc', moveMult: 0.85,
  },
  alt: {
    mode: 'mine', rate: 1.2, dmg: 18, speed: 0, r: 0, life: 0, kb: 120, poise: 30, heat: 24,
    mine: { maxRange: 120, armMs: 400, radius: 30, chain: 4 }, status: { id: 'shock', chance: 1 },
    recoil: 2, kick: 0.8, sfx: 'arc_mine', tracer: { len: 0, color: 0xa6f0f7 }, shells: 0, muzzle: 'small', moveMult: 0.8,
  },
};

export const GUNS: Record<string, GunDef> = { carbine: CARBINE, scatter: SCATTER, rail: RAIL, launcher: LAUNCHER, arc: ARC };
export const GUN_ORDER = ['carbine', 'scatter', 'rail', 'launcher', 'arc'] as const;
