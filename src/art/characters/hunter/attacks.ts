/**
 * Per-weapon hunter animations. Every attack is anticipation -> active ('active' event on the impact frame) -> recovery.
 * Poses are keyed in local body space: f forward, r = character's right (weapon hand), u up.
 */
import type { WeaponArchetype } from '@/shared/types';
import { P, type Pose } from './body';
import { idleFrames, runFrames, dashFrames, hitFrames, type AnimDef, type FrameDef } from './anims';
import type { V3 } from './rig3d';

type K = [Partial<Pose>, number, string?];

function seq(keys: K[], loop = false, common: Partial<Pose> = {}): AnimDef {
  const frames: FrameDef[] = keys.map(([p, ms, ev], i) => ({ ms, event: ev, pose: P({ showWeapon: true, hemPhase: i * 0.7, ...common, ...p }) }));
  return { frames, loop };
}

const STANCE: Partial<Pose> = { footR: [0.9, 2.1, 1], footL: [-0.9, -2.0, 1] };
const LUNGE_R: Partial<Pose> = { cloakOpen: 1.2, hemRaise: 1.8, footR: [3.6, 2.0, 1], footL: [-2.8, -1.9, 1] };
const STEP_R: Partial<Pose> = { cloakOpen: 1.0, hemRaise: 0.8, footR: [2.2, 2.0, 1], footL: [-1.6, -2.0, 1] };
const STEP_L: Partial<Pose> = { cloakOpen: 1.0, hemRaise: 0.8, footR: [-1.4, 2.0, 1], footL: [2.2, -2.0, 1] };

// ------------------------------------------------------------------ BLADE — Ember Sabre
const BLADE_GUARD: Partial<Pose> = { handR: [2.2, 4.1, 10.6], wepDir: [0.72, 0.34, -0.6], handL: [0.8, -4.0, 11.3] };

function blade(): Record<string, AnimDef> {
  return {
    idle: idleFrames((i) => ({ showWeapon: true, ...BLADE_GUARD, handR: [2.2, 4.1, 10.6 + (i >= 2 ? -0.6 : 0)], wepGlow: 0 })),
    run: runFrames((i, t) => ({ showWeapon: true, handR: [-0.4 - 1.2 * Math.cos(t * Math.PI * 2), 4.4, 11.2], wepDir: [-0.62, 0.3, -0.72] })),
    dash: dashFrames((i) => ({ showWeapon: true, handR: i === 0 ? [0.5, 4.6, 11] : [-2.8, 4.8, 12], wepDir: [-0.85, 0.2, -0.45] })),
    hit: hitFrames(() => ({ showWeapon: true, wepDir: [-0.2, 0.5, 0.84] })),
    light1: seq([
      [{ ...STANCE, twist: 0.45, crouch: 0.6, handR: [-0.8, 5.2, 14.6], wepDir: [-0.45, 0.55, 0.7], handL: [1.8, -3.6, 12.4], head: [-0.2, 0, 0], cloakTrail: [0.5, 0] }, 55],
      [{ ...STANCE, twist: 0.6, crouch: 0.9, handR: [-1.6, 5.4, 15.2], wepDir: [-0.62, 0.45, 0.64], handL: [2.2, -3.4, 12.8], head: [-0.3, 0, -0.2], cloakTrail: [0.6, 0], wepGlow: 0.3 }, 45],
      [{ ...STEP_R, twist: -0.45, lean: 2.2, root: [1, 0], crouch: 1.0, handR: [4.6, -2.6, 12.4], wepDir: [0.45, -0.88, -0.1], handL: [-1.2, -4.6, 12], head: [0.6, 0, -0.3], cloakTrail: [-2.6, 1.6], cloakLift: 1.2, capeTrail: [-0.6, 0.8], wepGlow: 1, lantern: [-0.8, -0.6] }, 50, 'active'],
      [{ ...STEP_R, twist: -0.7, lean: 1.8, root: [1, 0], crouch: 0.9, handR: [2.6, -4.6, 11.6], wepDir: [-0.15, -0.95, -0.25], handL: [-1.6, -4.6, 11.8], head: [0.4, 0, -0.2], cloakTrail: [-1.8, 2.0], cloakLift: 0.8, capeTrail: [-0.3, 0.9], wepGlow: 0.6, lantern: [-0.4, -0.9] }, 60],
      [{ ...STEP_R, twist: -0.5, lean: 1.0, root: [0.6, 0], crouch: 0.6, handR: [2.4, -3.6, 11], wepDir: [0.3, -0.62, -0.72], handL: [-0.8, -4.4, 11.4], cloakTrail: [-0.8, 1.0], wepGlow: 0.25, lantern: [0, -0.4] }, 80],
      [{ ...STANCE, twist: -0.1, lean: 0.4, crouch: 0.2, handR: [2.0, 2.6, 10.8], wepDir: [0.7, 0.1, -0.7], cloakTrail: [-0.2, 0.3] }, 100],
    ]),
    light2: seq([
      [{ ...STEP_R, twist: -0.6, crouch: 0.8, lean: 0.8, handR: [1.4, -4.6, 13.8], wepDir: [-0.25, -0.7, 0.66], handL: [-1.2, -4.6, 12], head: [0.2, 0, -0.2], cloakTrail: [-0.4, 1.0], wepGlow: 0.3 }, 45],
      [{ ...STEP_L, twist: 0.5, lean: 2.4, root: [1, 0], crouch: 1.1, handR: [4.4, 3.6, 12.2], wepDir: [0.5, 0.86, -0.08], handL: [1.2, -4.8, 12.6], head: [0.6, 0, -0.3], cloakTrail: [-2.6, -1.8], cloakLift: 1.2, capeTrail: [-0.6, -0.8], wepGlow: 1, lantern: [-0.6, 0.8] }, 50, 'active'],
      [{ ...STEP_L, twist: 0.7, lean: 1.8, root: [1, 0], crouch: 0.9, handR: [1.8, 5.2, 11.6], wepDir: [-0.3, 0.92, -0.25], handL: [0.6, -4.6, 12], cloakTrail: [-1.6, -2.0], cloakLift: 0.8, capeTrail: [-0.3, -0.9], wepGlow: 0.6, lantern: [-0.2, 1.0] }, 60],
      [{ ...STEP_L, twist: 0.4, lean: 1.0, root: [0.6, 0], crouch: 0.6, handR: [1.6, 4.6, 11], wepDir: [0.25, 0.75, -0.62], cloakTrail: [-0.6, -1.0], wepGlow: 0.25, lantern: [0, 0.5] }, 80],
      [{ ...STANCE, twist: 0.1, lean: 0.4, crouch: 0.2, ...BLADE_GUARD, cloakTrail: [-0.2, -0.3] }, 100],
    ]),
    light3: seq([
      [{ ...STANCE, twist: 0.75, crouch: 1.3, lean: -0.6, handR: [-2.0, 3.4, 13.2], wepDir: [0.98, 0.1, 0.1], handL: [2.6, -2.6, 13.6], head: [-0.3, 0, -0.3], cloakTrail: [0.8, 0], wepGlow: 0.3 }, 60],
      [{ ...STANCE, twist: 0.85, crouch: 1.7, lean: -0.8, handR: [-2.6, 3.2, 12.8], wepDir: [0.99, 0.06, 0.12], handL: [3.0, -2.4, 13.8], head: [-0.4, 0, -0.5], cloakTrail: [1.0, 0], wepGlow: 0.6 }, 50],
      [{ ...LUNGE_R, twist: -0.35, crouch: 2.0, lean: 3.6, root: [2.4, 0], handR: [7.2, 1.6, 13.0], wepDir: [0.92, 0.34, -0.1], handL: [-2.6, -4.6, 13.2], head: [1.2, 0, -0.6], cloakTrail: [-5.2, 0.4], cloakLift: 2.8, cloakFlare: 1, capeTrail: [-2.0, 0], wepGlow: 1, lantern: [-2.2, 0] }, 50, 'active'],
      [{ ...LUNGE_R, twist: -0.3, crouch: 1.9, lean: 3.3, root: [2.4, 0], handR: [7.0, 1.0, 12.8], wepDir: [1, -0.04, 0.0], handL: [-2.6, -4.6, 12.8], head: [1.0, 0, -0.5], cloakTrail: [-3.6, -0.4], cloakLift: 1.6, cloakFlare: 0.8, capeTrail: [-1.2, 0], wepGlow: 0.7, lantern: [-1.0, 0] }, 70],
      [{ ...STEP_R, twist: 0.1, crouch: 1.0, lean: 1.6, root: [1.2, 0], handR: [3.4, 3.0, 11.6], wepDir: [0.85, 0.2, -0.45], cloakTrail: [-1.2, 0], wepGlow: 0.3, lantern: [0.4, 0] }, 90],
      [{ ...STANCE, twist: 0, lean: 0.4, crouch: 0.3, ...BLADE_GUARD, cloakTrail: [0.2, 0] }, 130],
    ]),
    heavyCharge: seq([0, 1, 2, 3].map((i): K => [{
      footR: [-0.6, 2.4, 1], footL: [1.8, -2.2, 1], twist: 0.65, crouch: 1.8 + (i % 2) * 0.3, lean: 0.8,
      handR: [-2.4, 4.8, 9.2], wepDir: [-0.62, 0.45, -0.62], handL: [1.6, -3.6, 11.8],
      wepGlow: i % 2 ? 1 : 0.6, lanternGlow: i % 2 ? 1 : 0.7, cloakTrail: [0.6, -0.5 + (i % 2) * 0.4], cloakLift: 0.4 + (i % 2) * 0.4, hemPhase: i * 1.3,
      head: [0.2, 0, -0.3],
    }, 90]), true),
    heavy: seq([
      [{ footR: [-0.4, 2.4, 1], footL: [1.8, -2.2, 1], twist: 0.85, crouch: 1.4, lean: 0.2, handR: [-2.8, 5.0, 14.6], wepDir: [-0.6, 0.42, 0.68], handL: [2.2, -3.2, 13], head: [-0.3, 0, -0.2], wepGlow: 1, cloakTrail: [0.8, 0] }, 50],
      [{ ...LUNGE_R, twist: -0.6, crouch: 2.2, lean: 4.2, root: [3, 0], handR: [5.8, -1.6, 11.2], wepDir: [0.6, -0.78, -0.18], handL: [-2.6, -4.8, 12.6], head: [1.2, 0, -0.6], cloakTrail: [-6.0, 1.6], cloakLift: 3.4, cloakFlare: 1.4, capeTrail: [-2.2, 0.6], wepGlow: 1, lantern: [-2.6, -0.6] }, 60, 'active'],
      [{ ...LUNGE_R, twist: -0.85, crouch: 2.1, lean: 3.4, root: [3, 0], handR: [3.6, -5.0, 9.8], wepDir: [-0.12, -0.86, -0.5], handL: [-2.8, -4.4, 12], head: [1.0, 0, -0.5], cloakTrail: [-3.6, 2.4], cloakLift: 2, cloakFlare: 1, capeTrail: [-1.2, 1], wepGlow: 0.8, lantern: [-1.2, -1.0] }, 70],
      [{ ...LUNGE_R, twist: -0.6, crouch: 1.6, lean: 2.2, root: [2.2, 0], handR: [3.0, -4.4, 9.2], wepDir: [0.2, -0.62, -0.76], cloakTrail: [-1.6, 1.4], cloakLift: 0.8, wepGlow: 0.4, lantern: [-0.2, -0.6] }, 90],
      [{ ...STEP_R, twist: -0.1, crouch: 0.6, lean: 0.8, root: [0.8, 0], ...BLADE_GUARD, cloakTrail: [-0.3, 0.3], wepGlow: 0.15 }, 130],
    ]),
    special: seq([
      [{ ...STANCE, crouch: 0.4, lean: -0.6, handR: [0.6, 2.2, 20.4], wepDir: [-0.42, 0.2, 0.88], handL: [0.6, -1.0, 19.8], head: [-0.4, 0, 0.3], wepGlow: 0.6, cloakTrail: [0.6, 0] }, 70],
      [{ ...STANCE, crouch: 0.2, lean: -0.9, handR: [-0.4, 1.8, 21.2], wepDir: [-0.72, 0.12, 0.68], handL: [-0.2, -0.8, 20.6], head: [-0.6, 0, 0.4], wepGlow: 1, lanternGlow: 1, cloakTrail: [0.8, 0], cloakLift: 0.6 }, 60],
      [{ ...LUNGE_R, crouch: 2.2, lean: 3.2, root: [1.6, 0], handR: [5.8, 0.8, 10.6], wepDir: [0.8, 0.0, -0.6], handL: [4.6, -0.6, 11.4], head: [1.0, 0, -0.8], cloakTrail: [-4.2, 0], cloakLift: 3, cloakFlare: 1.2, capeTrail: [-1.6, 0], wepGlow: 1, lantern: [-1.6, 0] }, 50, 'active'],
      [{ ...LUNGE_R, crouch: 2.0, lean: 2.6, root: [1.6, 0], handR: [4.8, 1.0, 8.2], wepDir: [0.5, 0.05, -0.86], handL: [3.6, -1.2, 10], head: [0.8, 0, -0.6], cloakTrail: [-2.6, 0], cloakLift: 1.6, cloakFlare: 0.8, wepGlow: 0.7, lantern: [-0.6, 0] }, 80],
      [{ ...STEP_R, crouch: 1.0, lean: 1.2, root: [0.8, 0], handR: [3.0, 3.2, 9.6], wepDir: [0.65, 0.3, -0.7], cloakTrail: [-0.8, 0], wepGlow: 0.3 }, 100],
      [{ ...STANCE, crouch: 0.2, lean: 0.3, ...BLADE_GUARD }, 120],
    ]),
  };
}

export function weaponAnims(w: WeaponArchetype): Record<string, AnimDef> {
  switch (w) {
    case 'blade': return blade();
    default: return blade(); // TEMP: replaced per weapon below as they are authored
  }
}

export type { V3 };
