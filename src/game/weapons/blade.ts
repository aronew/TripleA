/**
 * EMBER SABRE — balanced, flowing. 3-hit light (slash → backslash → thrust finisher), hold-to-charge heavy
 * (tap quick cleave / L1 wide cleave / full lunging 360° cleave), special Ember Wave (igniting crescent).
 *
 * Frame data (ms, 60 Hz → 16.7 ms/frame):
 *  light1  startup 70  active 60  recovery 190  combo≥150 dash≥130
 *  light2  startup 60  active 60  recovery 200  combo≥140 dash≥120
 *  light3  startup 110 active 70  recovery 300  combo≥330 dash≥190 (finisher: hit-stop 8, kb 300)
 *  heavy   tap<250ms quick cleave · ≥420 ms wide cleave · ≥820 ms lunging 360° cleave (super armour)
 *  special startup 90  active 60  recovery 240  cost 50 ember
 *
 * Hitbox reach vs smear art (hunter-vfx radii: lights 29, thrust 35, heavy 37, ring 38): each hitbox reaches the smear's
 * outer edge + 2 px (target hurt radii are 5-14 px, so the visible arc touching a body = a hit; never hits past the arc).
 * Thrust capsule ends at 35 (r 7 → visual tip). Smears hold 55 ms/frame (lights) and 65 ms/frame (heavy, ring).
 */
import type { WeaponDef } from './types';

export const BLADE: WeaponDef = {
  id: 'blade',
  name: 'Ember Sabre',
  light: 'light1',
  comboGraceMs: 110,
  smearPal: 'blade',
  heavy: {
    moveMult: 0.42,
    maxMs: 2000,
    levels: [
      { ms: 0, move: 'heavy_tap' },
      { ms: 420, move: 'heavy_mid', sfx: 'blade_charge' },
      { ms: 820, move: 'heavy_full', sfx: 'blade_charge_full' },
    ],
  },
  special: 'special',
  moves: {
    light1: {
      id: 'light1', anim: 'light1', kind: 'light',
      startup: 70, active: 60, recovery: 190, comboCancelFrom: 150, dashCancelFrom: 130,
      aimLock: 'startup', sfx: 'blade_light', next: 'light2',
      step: { t0: 0, t1: 120, dist: 9 },
      hits: [{ t0: 70, t1: 130, shape: { k: 'sector', r: 31, arc: 160 }, dmg: 10, poise: 12, kb: 150, weight: 'light', kick: 1.6, emberGain: 6 }],
      smear: [{ t: 70, type: 'arc', r: 26, r0: 10, arc: 150, dir: 1, frameMs: 55, vfx: 'blade_light1' }],
    },
    light2: {
      id: 'light2', anim: 'light2', kind: 'light',
      startup: 60, active: 60, recovery: 200, comboCancelFrom: 140, dashCancelFrom: 120,
      aimLock: 'startup', sfx: 'blade_light', next: 'light3',
      step: { t0: 0, t1: 110, dist: 9 },
      hits: [{ t0: 60, t1: 120, shape: { k: 'sector', r: 31, arc: 165 }, dmg: 11, poise: 12, kb: 160, weight: 'light', kick: 1.6, emberGain: 6 }],
      smear: [{ t: 60, type: 'arc', r: 26, r0: 10, arc: 150, dir: -1, frameMs: 55, vfx: 'blade_light2' }],
    },
    light3: {
      id: 'light3', anim: 'light3', kind: 'light',
      startup: 110, active: 70, recovery: 300, comboCancelFrom: 330, dashCancelFrom: 190,
      aimLock: 'startup', sfx: 'blade_light',
      step: { t0: 70, t1: 170, dist: 18 },
      hits: [
        { t0: 110, t1: 180, shape: { k: 'capsule', from: 4, to: 35, r: 7 }, dmg: 20, poise: 35, kb: 300, kbDir: 'fwd', weight: 'finisher', kick: 3.2, shake: 0.12, emberGain: 10 },
      ],
      smear: [{ t: 110, type: 'thrust', r: 0, fwd0: 2, fwd1: 34, w: 6, frameMs: 55, vfx: 'blade_light3' }],
    },
    heavy_tap: {
      id: 'heavy_tap', anim: 'heavy', kind: 'heavy',
      startup: 110, active: 80, recovery: 290, comboCancelFrom: 340, dashCancelFrom: 210,
      aimLock: 'start', sfx: 'blade_heavy',
      step: { t0: 40, t1: 150, dist: 12 },
      hits: [{ t0: 110, t1: 190, shape: { k: 'sector', r: 39, arc: 210 }, dmg: 22, poise: 40, kb: 230, weight: 'heavy', kick: 2.6, shake: 0.18, emberGain: 10 }],
      smear: [{ t: 110, type: 'arc', r: 34, r0: 10, arc: 200, dir: 1, frameMs: 65, vfx: 'blade_heavy' }],
    },
    heavy_mid: {
      id: 'heavy_mid', anim: 'heavy', kind: 'heavy',
      startup: 70, active: 90, recovery: 320, comboCancelFrom: 360, dashCancelFrom: 220,
      aimLock: 'start', sfx: 'blade_heavy',
      step: { t0: 0, t1: 150, dist: 26 },
      hits: [{ t0: 70, t1: 160, shape: { k: 'sector', r: 39, arc: 250 }, dmg: 30, poise: 55, kb: 270, weight: 'heavy', kick: 3, shake: 0.24, emberGain: 12 }],
      smear: [{ t: 70, type: 'arc', r: 34, r0: 10, arc: 250, dir: 1, frameMs: 65, vfx: 'blade_heavy' }],
    },
    heavy_full: {
      id: 'heavy_full', anim: 'heavy', kind: 'heavy',
      startup: 60, active: 130, recovery: 360, comboCancelFrom: 420, dashCancelFrom: 260,
      aimLock: 'start', sfx: 'blade_heavy', armor: [0, 190],
      step: { t0: 0, t1: 150, dist: 52 },
      hits: [{ t0: 60, t1: 190, shape: { k: 'circle', r: 40 }, dmg: 46, poise: 90, kb: 340, weight: 'finisher', hitstop: 9, kick: 4, shake: 0.4, emberGain: 15 }],
      smear: [
        { t: 60, type: 'ring', r: 38, r0: 14, arc: 360, dir: 1, frameMs: 65, vfx: 'blade_ring' },
      ],
    },
    special: {
      id: 'special', anim: 'special', kind: 'special',
      startup: 90, active: 60, recovery: 240, comboCancelFrom: 300, dashCancelFrom: 160,
      aimLock: 'startup', sfx: 'blade_special', emberCost: 50,
      hits: [],
      proj: [{ t: 90, kind: 'ember_wave', speed: 330, dmg: 18, r: 13, life: 0.65, pierce: 99, kb: 180, poise: 30, status: { id: 'burn', chance: 1, stacks: 2 } }],
      // Ash Core ability: no blade smear (it read as a white blade over the ability anim); core_burst VFX spawns at active
      camKick: 2,
    },
  },
};
