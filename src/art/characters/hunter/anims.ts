/**
 * Hunter animation definitions: each anim is a list of frames { pose, ms, event? }.
 * Base locomotion/reaction anims live here; weapon attacks live in attacks.ts.
 */
import { P, type Pose } from './body';
import type { V3 } from './rig3d';

export interface FrameDef { pose: Pose; ms: number; event?: string }
export interface AnimDef { frames: FrameDef[]; loop: boolean }

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerpV = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// ------------------------------------------------------------------ idle
export function idleFrames(extra: (i: number) => Partial<Pose> = () => ({})): AnimDef {
  const bob = [0, 0, -1, -1];
  const glow = [0.9, 0.55, 1, 0.4];
  const frames: FrameDef[] = [];
  for (let i = 0; i < 4; i++) {
    frames.push({
      ms: 190,
      pose: P({
        bob: bob[i],
        head: [0, 0, i === 2 ? 0.6 : 0],
        hemPhase: i * 0.5,
        cloakTrail: [-0.3 * Math.sin((i / 4) * TAU), 0.25 * Math.cos((i / 4) * TAU)],
        lantern: [0.25 * Math.sin((i / 4) * TAU), 0],
        lanternGlow: glow[i],
        handL: [0.6, -4.2, 11.2 + bob[i] * 0.6], handR: [0.6, 4.2, 11.2 + bob[i] * 0.6],
        ...extra(i),
      }),
    });
  }
  return { frames, loop: true };
}

// ------------------------------------------------------------------ run
export function runFrames(extra: (i: number, t: number) => Partial<Pose> = () => ({})): AnimDef {
  const N = 8;
  const frames: FrameDef[] = [];
  for (let i = 0; i < N; i++) {
    const t = i / N;
    const foot = (ph: number): V3 => {
      const a = TAU * ph;
      const f = 3.4 * Math.cos(a);
      const swing = Math.sin(a) < 0; // foot travelling forward
      const lift = swing ? 2.6 * Math.pow(-Math.sin(a), 0.9) : 0;
      return [f, 0, 1 + lift];
    };
    const fr = foot(t), fl = foot(t + 0.5);
    // contact frames (0, 4) are lowest; passing (2, 6) highest
    const bob = [-1, 0, 1, 0, -1, 0, 1, 0][i];
    const lag = (i + 7) % N; // cloak/hood lag by one frame
    const lt = lag / N;
    frames.push({
      ms: 82,
      event: i === 0 || i === 4 ? 'step' : undefined,
      pose: P({
        bob,
        lean: 1.6,
        head: [0.3, 0, [-1, 0, 1, 0, -1, 0, 1, 0][lag] * 0.5 - 0.5],
        footR: [fr[0], 1.9, fr[2]], footL: [fl[0], -1.9, fl[2]],
        handR: [0.8 - 2.2 * Math.cos(TAU * t), 4.4, 11.6], handL: [0.8 + 2.2 * Math.cos(TAU * t), -4.4, 11.6],
        cloakTrail: [-3.4 - 0.7 * Math.sin(TAU * lt * 2), 0.6 * Math.sin(TAU * lt)],
        cloakLift: 1.6 + 0.9 * Math.sin(TAU * lt * 2),
        cloakFlare: 0.4, cloakOpen: 1.25, hemRaise: 3.4,
        capeTrail: [-1.2, 0.3 * Math.sin(TAU * lt)],
        hemPhase: i * 0.9,
        lantern: [-1.1 - 0.5 * Math.sin(TAU * lt * 2), 0.4 * Math.sin(TAU * lt)],
        lanternGlow: [1, 0.6, 0.9, 0.5, 1, 0.7, 0.85, 0.45][i],
        ...extra(i, t),
      }),
    });
  }
  return { frames, loop: true };
}

// ------------------------------------------------------------------ dash
export function dashFrames(extra: (i: number) => Partial<Pose> = () => ({})): AnimDef {
  const poses: Array<[Partial<Pose>, number]> = [
    // anticipation: compress
    [{ crouch: 1.6, lean: 1.5, footR: [1.2, 1.9, 1], footL: [-1.6, -1.9, 1], cloakTrail: [-1.5, 0], cloakLift: 0.5, head: [0.4, 0, -0.4] }, 40],
    // launch: long stretched lean, back leg extended
    [{ crouch: 2.2, lean: 4.2, root: [1, 0], footR: [3.6, 1.8, 1.6], footL: [-4.6, -1.8, 2.2], handR: [-2.6, 4.6, 12], handL: [-2.8, -4.6, 12], cloakTrail: [-5.8, 0.4], cloakLift: 3.2, cloakFlare: 1.2, cloakOpen: 1.3, hemRaise: 2.5, capeTrail: [-2.4, 0], head: [1.2, 0, -0.6], lantern: [-2.4, 0], hemPhase: 1 }, 60],
    [{ crouch: 2.0, lean: 4.0, root: [1, 0], footR: [3.2, 1.8, 1.0], footL: [-4.2, -1.8, 1.6], handR: [-2.4, 4.6, 12.2], handL: [-2.6, -4.6, 12.2], cloakTrail: [-6.2, -0.4], cloakLift: 3.8, cloakFlare: 1.4, cloakOpen: 1.3, hemRaise: 2.5, capeTrail: [-2.6, 0], head: [1.0, 0, -0.5], lantern: [-2.8, 0], hemPhase: 2 }, 60],
    // brake / settle
    [{ crouch: 1.0, lean: 1.2, footR: [1.8, 1.9, 1], footL: [-1.8, -1.9, 1], cloakTrail: [-2.4, 0.3], cloakLift: 1.4, cloakFlare: 0.6, capeTrail: [-0.8, 0], head: [-0.2, 0, 0], lantern: [-1.2, 0], hemPhase: 3 }, 80],
  ];
  return { loop: false, frames: poses.map(([p, ms], i) => ({ ms, pose: P({ ...p, ...extra(i) }) })) };
}

// ------------------------------------------------------------------ hit
export function hitFrames(extra: (i: number) => Partial<Pose> = () => ({})): AnimDef {
  const poses: Array<[Partial<Pose>, number]> = [
    [{ lean: -3.6, root: [-1.2, 0], crouch: 0.9, head: [-1.8, 0, 0.6], cloakTrail: [2.2, 0], cloakLift: 0.8, capeTrail: [1.0, 0], footR: [-0.4, 2.1, 1], footL: [-1.8, -2.1, 1], handR: [1.6, 4.8, 13.5], handL: [1.6, -4.8, 13.5], lantern: [1.4, 0], lanternGlow: 1 }, 60],
    [{ lean: -2.2, root: [-0.8, 0], crouch: 1.0, head: [-1.0, 0, 0], cloakTrail: [1.6, 0], cloakLift: 0.4, capeTrail: [0.6, 0], footR: [-0.4, 2.1, 1], footL: [-1.8, -2.1, 1], handR: [1.0, 4.6, 12.5], handL: [1.0, -4.6, 12.5], lantern: [0.9, 0], hemPhase: 1 }, 90],
    [{ lean: -0.4, crouch: 0.3, cloakTrail: [0.4, 0], footR: [-0.2, 2.0, 1], footL: [-1.0, -2.0, 1], lantern: [0.3, 0], hemPhase: 2 }, 110],
  ];
  return { loop: false, frames: poses.map(([p, ms], i) => ({ ms, pose: P({ ...p, ...extra(i) }) })) };
}

// ------------------------------------------------------------------ death
export function deathFrames(): AnimDef {
  const poses: Array<[Partial<Pose>, number]> = [
    [{ lean: -2.6, head: [-1.4, 0, 0.3], cloakTrail: [2.4, 0], footR: [-0.6, 2.1, 1], footL: [-2.0, -2.1, 1], handR: [1.8, 5, 13.8], handL: [1.8, -5, 13.8], lanternGlow: 1 }, 90],
    [{ lean: -1.4, crouch: 1.6, head: [-0.6, 0, -0.4], cloakTrail: [1.4, 0], cloakLift: 0.4, footR: [0.4, 2.2, 1], footL: [-1.6, -2.2, 1], handR: [1.4, 4.8, 11], handL: [1.4, -4.8, 11], lanternGlow: 0.8 }, 110],
    // drop to one knee
    [{ lean: 1.0, crouch: 4.2, head: [0.8, 0, -1.2], cloakFlare: 0.8, footR: [2.4, 2.2, 1], footL: [-2.2, -2.0, 1.2], handR: [2.6, 4.2, 6.5], handL: [1.6, -4.4, 8.5], lanternGlow: 0.7 }, 130],
    [{ lean: 1.8, crouch: 5.0, head: [1.6, 0, -2.0], cloakFlare: 1.0, footR: [2.4, 2.2, 1], footL: [-2.4, -2.0, 1.2], handR: [2.8, 4.2, 5.2], handL: [2.2, -4.2, 6], lanternGlow: 0.6 }, 160],
    [{ lean: 1.8, crouch: 5.0, head: [1.6, 0, -2.0], cloakFlare: 1.0, footR: [2.4, 2.2, 1], footL: [-2.4, -2.0, 1.2], handR: [2.8, 4.2, 5.2], handL: [2.2, -4.2, 6], lanternGlow: 0.5, dissolve: 0.12 }, 90],
    [{ lean: 1.8, crouch: 5.0, head: [1.6, 0, -2.0], cloakFlare: 1.0, footR: [2.4, 2.2, 1], footL: [-2.4, -2.0, 1.2], handR: [2.8, 4.2, 5.2], handL: [2.2, -4.2, 6], lanternGlow: 0.4, dissolve: 0.3 }, 90],
    [{ lean: 1.8, crouch: 5.0, head: [1.6, 0, -2.0], cloakFlare: 1.0, footR: [2.4, 2.2, 1], footL: [-2.4, -2.0, 1.2], handR: [2.8, 4.2, 5.2], handL: [2.2, -4.2, 6], lanternGlow: 0.35, dissolve: 0.5 }, 90],
    [{ lean: 1.8, crouch: 5.0, head: [1.6, 0, -2.0], cloakFlare: 1.0, footR: [2.4, 2.2, 1], footL: [-2.4, -2.0, 1.2], handR: [2.8, 4.2, 5.2], handL: [2.2, -4.2, 6], lanternGlow: 0.3, dissolve: 0.7 }, 100],
    [{ lean: 1.8, crouch: 5.0, head: [1.6, 0, -2.0], cloakFlare: 1.0, footR: [2.4, 2.2, 1], footL: [-2.4, -2.0, 1.2], handR: [2.8, 4.2, 5.2], handL: [2.2, -4.2, 6], lanternGlow: 0.2, dissolve: 0.88 }, 110],
    [{ dissolve: 1, lanternGlow: 0.1 }, 400],
  ];
  return { loop: false, frames: poses.map(([p, ms]) => ({ ms, pose: P(p) })) };
}

// ------------------------------------------------------------------ spawn
export function spawnFrames(): AnimDef {
  const frames: FrameDef[] = [];
  const steps = [0.08, 0.22, 0.38, 0.55, 0.72, 0.88, 1, 1];
  steps.forEach((m, i) => {
    const settle = i >= 6 ? (i === 6 ? 1.2 : 0.3) : 1.6 * (1 - m * 0.4);
    frames.push({
      ms: i < 6 ? 70 : i === 6 ? 90 : 120,
      pose: P({ materialize: m, crouch: settle, cloakLift: i < 6 ? 2.4 * (1 - m) + 0.6 : 0.3, cloakFlare: i < 6 ? 0.8 : 0.2, hemPhase: i, lanternGlow: i < 6 ? m : 1, head: [0, 0, i < 6 ? 0.4 : 0] }),
    });
  });
  return { loop: false, frames };
}
