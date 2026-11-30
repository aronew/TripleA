/**
 * ROOK (Direction v2) animation set. The gun is NOT drawn in these frames: it is a separate overlay layer
 * (src/art/characters/hunter/guns.ts) composited by the engine at ROOK_HAND_ANCHOR. Hands hold a two-handed aim pose.
 */
import { P, type Pose } from './body';
import { idleFrames, runFrames, dashFrames, hitFrames, deathFrames, spawnFrames, type AnimDef, type FrameDef } from './anims';
import { weaponAnims } from './attacks';

const TAU = Math.PI * 2;
export const AIM_HOLD: Partial<Pose> = { handR: [3.4, 1.5, 12.6], handL: [3.1, -0.7, 13.1], twist: -0.12 };

type K = [Partial<Pose>, number, string?];
const seq = (keys: K[], loop = false): AnimDef => ({ loop, frames: keys.map(([p, ms, ev], i): FrameDef => ({ ms, event: ev, pose: P({ hemPhase: i * 0.8, ...p }) })) });

function reverse(def: AnimDef, over: (i: number) => Partial<Pose>): AnimDef {
  const fr = [...def.frames].reverse().map((f, i) => ({ ...f, pose: { ...f.pose, ...over(i) } }));
  return { loop: def.loop, frames: fr };
}

function strafe(dir: 1 | -1): AnimDef {
  const N = 8;
  const frames: FrameDef[] = [];
  for (let i = 0; i < N; i++) {
    const t = i / N, a = TAU * t;
    const lift = (ph: number) => Math.max(0, Math.sin(TAU * ph)) * 2.2;
    frames.push({
      ms: 85, event: i === 0 || i === 4 ? 'step' : undefined,
      pose: P({
        ...AIM_HOLD, bob: [-1, 0, 1, 0, -1, 0, 1, 0][i],
        footR: [0.5, 2.0 + dir * 1.8 * Math.cos(a), 1 + lift(t)], footL: [-0.5, -2.0 + dir * 1.8 * Math.cos(a + Math.PI), 1 + lift(t + 0.5)],
        cloakTrail: [-0.6, -dir * 2.4], cloakLift: 0.8, hemRaise: 1.6, capeTrail: [0, -dir * 0.8], side: dir * 0.4,
        hemPhase: i * 0.9,
      }),
    });
  }
  return { loop: true, frames };
}

export function rookAnimDefs(): Record<string, AnimDef> {
  const run = runFrames();
  const aimRun = runFrames(() => ({ ...AIM_HOLD, lean: 1.0 }));
  const out: Record<string, AnimDef> = {
    idle: idleFrames(),
    run,
    dash: dashFrames(),
    hit: hitFrames(),
    death: deathFrames(),
    spawn: spawnFrames(),
    aim: idleFrames((i) => ({ ...AIM_HOLD, handR: [3.4, 1.5, 12.6 + (i >= 2 ? -0.5 : 0)], handL: [3.1, -0.7, 13.1 + (i >= 2 ? -0.5 : 0)] })),
    aim_run: aimRun,
    backpedal: reverse(runFrames(() => ({ ...AIM_HOLD, lean: -0.8 })), () => ({ cloakTrail: [2.2, 0], cloakLift: 0.6, capeTrail: [0.8, 0] })),
    strafeR: strafe(1),
    strafeL: strafe(-1),
    fire: seq([
      [{ ...AIM_HOLD, lean: -2.0, root: [-0.8, 0], bob: 1, handR: [1.4, 1.5, 13.6], handL: [1.2, -0.7, 14.0], head: [-1.0, 0, 0.6], cloakTrail: [1.4, 0], cloakLift: 0.6, capeTrail: [0.6, 0] }, 40, 'active'],
      [{ ...AIM_HOLD, lean: -1.0, root: [-0.4, 0], handR: [2.4, 1.5, 13.0], handL: [2.2, -0.7, 13.5], head: [-0.5, 0, 0.3], cloakTrail: [0.8, 0], capeTrail: [0.3, 0] }, 50],
      [{ ...AIM_HOLD }, 60],
    ]),
    alt: seq([
      [{ ...AIM_HOLD, crouch: 0.9, lean: 0.8, footR: [1.4, 2.1, 1], footL: [-1.2, -2.0, 1] }, 70],
      [{ ...AIM_HOLD, crouch: 0.7, lean: -1.8, root: [-0.8, 0], handR: [1.8, 1.5, 13.4], handL: [1.6, -0.7, 13.8], head: [-0.8, 0, 0.3], footR: [1.4, 2.1, 1], footL: [-1.2, -2.0, 1], cloakTrail: [1.6, 0], cloakLift: 0.6 }, 50, 'active'],
      [{ ...AIM_HOLD, crouch: 0.6, lean: -1.0, root: [-0.5, 0], handR: [2.5, 1.5, 13], handL: [2.3, -0.7, 13.4], footR: [1.4, 2.1, 1], footL: [-1.2, -2.0, 1], cloakTrail: [0.9, 0] }, 70],
      [{ ...AIM_HOLD, crouch: 0.2 }, 100],
    ]),
    ability: seq([
      [{ crouch: 1.0, lean: 0.6, handR: [2.4, 1.0, 13.6], handL: [2.4, -1.0, 13.6], head: [0.3, 0, -0.4], cloakTrail: [0.4, 0] }, 90],
      [{ crouch: 1.6, lean: 0.9, handR: [2.0, 0.6, 14.0], handL: [2.0, -0.6, 14.0], head: [0.4, 0, -0.6], cloakFlare: 0.4, cloakTrail: [0.2, 0] }, 90],
      [{ crouch: 0.2, lean: -1.4, handR: [1.0, 6.2, 15.2], handL: [1.0, -6.2, 15.2], head: [-0.8, 0, 0.6], cloakFlare: 1.6, cloakLift: 2.6, hemRaise: 2.0, capeTrail: [-0.6, 0] }, 60, 'active'],
      [{ crouch: 0.1, lean: -1.0, handR: [1.2, 6.0, 14.6], handL: [1.2, -6.0, 14.6], head: [-0.5, 0, 0.4], cloakFlare: 1.2, cloakLift: 1.6, hemRaise: 1.2 }, 100],
      [{ crouch: 0.4, lean: -0.2, handR: [1.0, 4.6, 12.2], handL: [1.0, -4.6, 12.2], cloakFlare: 0.4, cloakLift: 0.5 }, 110],
      [{ ...AIM_HOLD }, 120],
    ]),
    vent: seq([
      [{ crouch: 0.4, handR: [2.6, 3.2, 10.6], handL: [2.4, 0.2, 11.4], head: [0.2, 0, -0.2] }, 80],
      [{ crouch: 0.8, lean: 0.4, handR: [2.4, 3.6, 9.6], handL: [1.6, -1.4, 12.6], head: [-0.4, 0, 0.2], bob: -1 }, 90, 'active'],
      [{ crouch: 0.8, lean: 0.3, handR: [2.4, 3.6, 9.4], handL: [1.6, -1.4, 12.4], head: [-0.4, 0, 0.3], bob: -1 }, 110],
      [{ crouch: 0.7, lean: 0.3, handR: [2.4, 3.6, 9.6], handL: [1.6, -1.4, 12.6], head: [-0.3, 0, 0.2], bob: 0 }, 110],
      [{ crouch: 0.4, handR: [2.8, 2.6, 11.4], handL: [2.6, -0.2, 12.2] }, 90],
      [{ ...AIM_HOLD }, 100],
    ]),
  };
  for (const [k, def] of Object.entries(weaponAnims('blade'))) out[`blade.${k}`] = def;
  out.melee = out['blade.light1'];
  return out;
}

export type { Pose };
void TAU;
