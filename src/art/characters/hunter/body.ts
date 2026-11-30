/**
 * The Hunter — pose-keyed part rig. A Pose describes joints in local body space (f forward, r right, u up; px).
 * drawHunter() rasterises one 48x48 frame for a facing via Rig3D, then runs the cleanup passes.
 */
import { c } from '@/art/core/palette';
import { PixelCanvas, hash2 } from '@/art/core/pixel';
import type { Facing, WeaponArchetype } from '@/shared/types';
import { Rig3D, FACING_YAW, type V3, type Mat } from './rig3d';
import { HOOD_MAPS, HOOD_LEGEND, LANTERN_MAP, lanternLegend, ROOK_HOOD_MAPS, ROOK_HOOD_LEGEND } from './maps';

export const FRAME = 48;
export const ORIGIN_X = 24;
export const ORIGIN_Y = 42;

export interface Pose {
  bob: number;                 // pelvis/upper body vertical offset
  root: [number, number];      // whole-body ground offset (f, r) — keep small, the sim moves the actor
  lean: number;                // chest forward offset at shoulder height
  side: number;                // chest lateral offset
  twist: number;               // shoulder yaw (rad), + = turn right shoulder back
  head: V3;                    // extra hood offset (lag / nod)
  footL: V3; footR: V3;        // ankle targets
  handL: V3; handR: V3;        // wrist targets
  wepDir: V3;                  // main-hand weapon direction
  wepDirL: V3;                 // off-hand weapon direction (fangs) / unused
  wepGlow: number;             // 0..1 weapon heat (emissive edge)
  cloakTrail: [number, number];
  cloakLift: number;           // back hem lift (billow)
  cloakFlare: number;
  hemPhase: number;
  capeTrail: [number, number];
  lantern: [number, number];   // lantern swing (f, r)
  lanternGlow: number;         // 0..1 flicker
  crouch: number;              // lowers pelvis (knees bend)
  dissolve: number;            // 0..1 death dissolve (top-down to ash)
  materialize: number;         // 0..1 spawn (1 = fully formed)
  showWeapon: boolean;
  cloakOpen?: number;          // front opening half-angle (rad)
  hemRaise?: number;           // lifts the whole hem (legs read in motion)
  /** draw an extra glow trail ghost of the weapon at these directions (subtle in-sprite motion arc) */
  wepTrail?: V3[];
}

export function basePose(): Pose {
  return {
    bob: 0, root: [0, 0], lean: 0, side: 0, twist: 0, head: [0, 0, 0],
    footL: [0.2, -2.0, 1], footR: [-0.2, 2.0, 1],
    handL: [0.6, -4.2, 11.2], handR: [0.6, 4.2, 11.2],
    wepDir: [0.6, 0.3, -0.75], wepDirL: [0.6, -0.3, -0.75], wepGlow: 0,
    cloakTrail: [0, 0], cloakLift: 0, cloakFlare: 0, hemPhase: 0, capeTrail: [0, 0],
    lantern: [0, 0], lanternGlow: 0.5, crouch: 0, dissolve: 0, materialize: 1, showWeapon: false,
  };
}

export function P(over: Partial<Pose>): Pose { return { ...basePose(), ...over }; }

// ------------------------------------------------------------------ vector helpers
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vec = { add, sub, mul, dot, len, nrm, cross };

/** 2-bone IK. Returns the middle joint. */
export function ik(a: V3, t: V3, l1: number, l2: number, pole: V3): [V3, V3] {
  let d = sub(t, a);
  let dl = len(d);
  const maxL = (l1 + l2) * 0.999;
  if (dl > maxL) { d = mul(d, maxL / dl); t = add(a, d); dl = maxL; }
  if (dl < 0.01) return [add(a, [0, 0, -l1]), t];
  const dir = mul(d, 1 / dl);
  const x = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let pp = sub(pole, mul(dir, dot(pole, dir)));
  if (len(pp) < 1e-4) pp = [0, 0, 1];
  pp = nrm(pp);
  return [add(add(a, mul(dir, x)), mul(pp, h)), t];
}

// ------------------------------------------------------------------ materials
export function hunterMats(rig: Rig3D) {
  const m = (x: Mat) => rig.addMat(x);
  return {
    cloak: m({ tones: [c('ink', 3), c('ink', 4), c('ink', 5), c('steel', 0)], th: [0.16, 0.44, 0.68], inner: [c('bone', 1), c('bone', 2), c('bone', 2)], line: c('ink', 2), fold: 5 }),
    cape: m({ tones: [c('bone', 2), c('bone', 3), c('bone', 4), c('bone', 5)], th: [-0.05, 0.38, 0.75], inner: [c('bone', 1), c('bone', 2), c('bone', 3)], line: c('bone', 1), fold: 5 }),
    armour: m({ tones: [c('ink', 2), c('steel', 0), c('steel', 1)], th: [0.1, 0.55, 2], line: c('ink', 1) }),
    pants: m({ tones: [c('ink', 2), c('ink', 3), c('ink', 3)], line: c('ink', 1) }),
    boot: m({ tones: [c('steel', 0), c('steel', 1), c('steel', 2), c('steel', 3)], th: [0.0, 0.45, 0.85], line: c('ink', 2) }),
    sleeve: m({ tones: [c('ink', 3), c('ink', 4), c('ink', 5)], th: [0.05, 0.5, 2], line: c('ink', 2) }),
    glove: m({ tones: [c('steel', 0), c('steel', 1), c('steel', 2)], th: [0.05, 0.5, 2], line: c('ink', 2) }),
    leather: m({ tones: [c('bone', 1), c('bone', 2), c('bone', 3)], line: c('bone', 0) }),
    trim: m({ tones: [c('ink', 5), c('steel', 0), c('steel', 1)], th: [0.0, 0.5, 2], inner: [c('bone', 1), c('bone', 2), c('bone', 2)], line: c('bone', 0) }),
    hood: m({ tones: [c('ink', 3), c('ink', 4), c('ink', 5)], line: c('ink', 2) }),
    metal: m({ tones: [c('steel', 1), c('steel', 2), c('steel', 3), c('steel', 4)], th: [0.0, 0.45, 0.85], line: c('steel', 0) }),
    darkmetal: m({ tones: [c('ink', 3), c('steel', 0), c('steel', 1), c('steel', 2)], th: [0.0, 0.45, 0.85], line: c('ink', 2) }),
    ember: m({ tones: [c('ember', 4), c('ember', 5), c('ember', 6), c('ember', 7)], emissive: true }),
    tide: m({ tones: [c('teal', 3), c('teal', 4), c('teal', 5), c('teal', 6)], th: [0.0, 0.45, 0.85], line: c('teal', 1) }),
    cyanE: m({ tones: [c('cyan', 3), c('cyan', 4), c('cyan', 5)], emissive: true }),
    lantern: m({ tones: [c('ember', 4)], emissive: true }),
  };
}
export type HunterMats = ReturnType<typeof hunterMats>;

// part ids (inner lines are drawn between different parts)
export const PART = { legL: 1, legR: 2, torso: 3, cloak: 4, cape: 5, armL: 6, armR: 7, hood: 8, lantern: 9, weapon: 10, weaponL: 11, belt: 12, fx: 13 };

// ------------------------------------------------------------------ hem shaping
function tri(x: number) { const f = x - Math.floor(x); return 1 - Math.abs(f - 0.5) * 2; }

/** ragged hem offset (downwards) per ring angle, fixed to the cloth, with a gentle flutter phase. */
function tatter(phi: number, teeth: number, depth: number, phase: number, seed: number) {
  const x = ((phi + Math.PI) / (2 * Math.PI)) * teeth + phase * 0.35;
  const k = Math.floor(x);
  const d = depth * (0.45 + 0.9 * hash2(((k % teeth) + teeth) % teeth, 3, seed));
  const t = tri(x);
  return d * Math.pow(t, 1.6);
}

// ------------------------------------------------------------------ the draw call
export interface DrawOpts {
  weapon?: string | null; shadow?: boolean;
  /** 'rook' = Direction v2 hero (crimson hood, short cloak, charcoal armour, ceramic plates, cyan Ash Core) */
  look?: 'hunter' | 'rook';
  /** armour visual tier 0..2 (rook only): plates / pauldrons / bracers */
  armorTier?: number;
}

export function drawHunter(pose: Pose, facing: Facing, opts: DrawOpts = {}): { body: PixelCanvas; emissive: PixelCanvas | null } {
  const rig = new Rig3D(FRAME, FRAME, ORIGIN_X, ORIGIN_Y);
  rig.setYaw(FACING_YAW[facing]);
  rig.root = pose.root;
  const M = hunterMats(rig);
  const rook = opts.look === 'rook';
  const tier = opts.armorTier ?? 0;
  if (rook) {
    const set = (id: number, m: Mat) => { rig.mats[id] = m; };
    set(M.cloak, { tones: [c('crimson', 1), c('crimson', 2), c('ember', 2)], th: [0.12, 0.6, 2], inner: [c('ink', 2), c('ink', 3), c('ink', 3)], line: c('crimson', 0), fold: 5 });
    set(M.trim, { tones: [c('crimson', 0), c('crimson', 1), c('crimson', 2)], inner: [c('ink', 2), c('ink', 3), c('ink', 3)], line: c('crimson', 0) });
    set(M.cape, { tones: [c('crimson', 1), c('crimson', 2), c('ember', 2), c('bone', 2)], th: [0.0, 0.55, 0.85], inner: [c('ink', 2), c('ink', 3), c('ink', 3)], line: c('crimson', 0), fold: 5 });
    set(M.armour, { tones: [c('ink', 2), c('ink', 4), c('steel', 1)], th: [0.05, 0.45, 2], line: c('ink', 1) });
    set(M.sleeve, { tones: [c('ink', 2), c('ink', 3), c('ink', 4)], th: [0.05, 0.5, 2], line: c('ink', 1) });
    set(M.pants, { tones: [c('ink', 2), c('ink', 3), c('ink', 4)], line: c('ink', 1) });
  }
  const ceramic = rig.addMat({ tones: [c('bone', 3), c('bone', 4), c('bone', 5)], th: [0.0, 0.45, 2], line: c('bone', 2) });
  const weapon = pose.showWeapon ? opts.weapon ?? null : null;

  const pel: V3 = [pose.lean * 0.35, pose.side * 0.4, 10.4 + pose.bob - pose.crouch];
  const chest: V3 = [pose.lean, pose.side, 17.2 + pose.bob - pose.crouch * 0.85];

  // legs
  for (const s of [-1, 1] as const) {
    const hip: V3 = [pel[0], pel[1] + s * 1.7, pel[2]];
    const foot = s < 0 ? pose.footL : pose.footR;
    const [knee, ank] = ik(hip, foot, 5.4, 5.0, [1, s * 0.25, 0]);
    const part = s < 0 ? PART.legL : PART.legR;
    rig.tube(hip, knee, 1.45, 1.3, M.pants, part);
    // shin: upper half trousers, lower half armoured boot
    const mid = add(knee, mul(sub(ank, knee), 0.38));
    rig.tube(knee, mid, 1.3, 1.25, M.pants, part);
    rig.tube(mid, ank, 1.35, 1.25, M.boot, part);
    // knee guard
    rig.tube(add(knee, [0.5, 0, 0.2]), add(knee, [0.6, 0, -0.6]), 1.05, 0.9, M.boot, part);
    // foot (toe forward)
    rig.tube(add(ank, [-0.7, 0, -0.3]), add(ank, [2.1, 0, -0.5]), 1.15, 0.95, M.boot, part);
  }

  // torso armour + belt
  rig.ellipsoid([pel[0] * 0.5 + chest[0] * 0.5 + 0.2, chest[1] * 0.6, (pel[2] + chest[2]) / 2], 2.4, 3.0, 4.4, M.armour, PART.torso);
  rig.ellipsoid([pel[0] + 0.15, pel[1], pel[2] + 0.4], 2.7, 3.25, 0.75, M.leather, PART.belt);
  rig.mark([pel[0] + 2.75, pel[1] + 0.4, pel[2] + 0.4], c('bone', 4), PART.belt, 0, 1.0, M.leather);
  // chest strap (diagonal) visible in front
  rig.line3([chest[0] + 2.3, chest[1] - 2.2, chest[2] - 0.4], [pel[0] + 2.6, pel[1] + 2.2, pel[2] + 1.3], c('bone', 2), M.leather, PART.belt, 0, 0.4);

  if (rook) {
    const cc: V3 = [chest[0] + 0.3, chest[1] * 0.6, chest[2] - 2.6];
    // ceramic chest plate (all tiers) + Ash Core
    rig.ellipsoid([cc[0] + 0.9, cc[1], cc[2] + 0.4], 1.9, 2.5, 2.3 + tier * 0.3, ceramic, PART.torso);
    rig.mark([cc[0] + 2.9, cc[1], cc[2] + 0.3], c('cyan', 5), PART.fx, 3, 1.2);
    rig.mark([cc[0] + 2.9, cc[1] + 0.9, cc[2] + 0.3], c('cyan', 4), PART.fx, 3, 1.2);
    rig.mark([cc[0] + 2.9, cc[1], cc[2] - 0.7], c('cyan', 3), PART.fx, 3, 1.2);
  }

  // cloak (long, cut-away front, ragged hem)
  const flare = pose.cloakFlare;
  rig.skirt({
    top: [chest[0] - 0.3, chest[1], chest[2] + 0.9], topR: 3.2,
    hemR: 7.0 + flare,
    hemU: (phi) => {
      const back = 0.5 - 0.5 * Math.cos(phi); // 0 front .. 1 back
      if (rook) return 14.4 - 4.6 * Math.pow(back, 0.7) + pose.bob * 0.8 - pose.crouch * 0.8 - tatter(phi, 9, 2.0, pose.hemPhase, 7) * (0.3 + 0.7 * back);
      return 9.4 - 7.4 * Math.pow(back, 0.7) + pose.bob * 0.4 - tatter(phi, 11, 4.0, pose.hemPhase, 7) * (0.3 + 0.7 * back);
    },
    lift: (phi) => pose.cloakLift * Math.max(0, -Math.cos(phi)) + (pose.hemRaise ?? 0) * (1 - 0.45 * Math.max(0, -Math.cos(phi))),
    trail: pose.cloakTrail, open: rook ? Math.max(1.15, pose.cloakOpen ?? 0) : pose.cloakOpen ?? 0.85, trimMat: M.trim, trimH: 1.1, curve: 1.7, bulge: -0.2,
    mat: M.cloak, part: PART.cloak,
  });

  // shoulder mantle / capelet
  rig.skirt({
    top: [chest[0] - 0.2 + pose.head[0] * 0.3, chest[1] + pose.head[1] * 0.3, chest[2] + 2.6], topR: 2.6,
    hemR: rook ? 4.3 : 4.9,
    hemU: (phi) => (rook ? 16.8 : 15.0) + pose.bob - pose.crouch * 0.85 + 0.6 * (0.5 - 0.5 * Math.cos(phi)) - tatter(phi, 6, 2.2, pose.hemPhase * 0.6, 21),
    trail: pose.capeTrail, curve: 1.3, bulge: 0.2,
    mat: M.cape, part: PART.cape,
  });

  // arms
  const tw = pose.twist;
  const shoulder = (s: number): V3 => [chest[0] - s * Math.sin(tw) * 3.3, chest[1] + s * Math.cos(tw) * 3.3, chest[2] - 0.6];
  for (const s of [-1, 1] as const) {
    const sh = shoulder(s);
    const hand = s < 0 ? pose.handL : pose.handR;
    const [elb, wr] = ik(sh, hand, 4.4, 4.3, [-0.6, s * 1, -0.6]);
    const part = s < 0 ? PART.armL : PART.armR;
    rig.tube(sh, elb, 1.45, 1.3, M.sleeve, part);
    rig.tube(elb, wr, 1.3, 1.15, M.sleeve, part);
    rig.tube(add(elb, mul(sub(wr, elb), 0.45)), wr, 1.2, 1.2, M.glove, part);
    rig.ellipsoid(wr, 1.15, 1.15, 1.15, M.glove, part);
  }

  if (rook) {
    for (const s of [-1, 1] as const) {
      const hip: V3 = [pel[0], pel[1] + s * 1.7, pel[2]];
      const [knee] = ik(hip, s < 0 ? pose.footL : pose.footR, 5.4, 5.0, [1, s * 0.25, 0]);
      rig.ellipsoid(add(knee, [0.7, 0, -0.2]), 1.2, 1.4, 1.5, ceramic, s < 0 ? PART.legL : PART.legR);
    }
  }
  if (rook && tier >= 1) {
    for (const s of [-1, 1] as const) {
      const sh = shoulder(s);
      const big = tier >= 2 ? 1.35 : 1;
      rig.ellipsoid(add(sh, [0, s * 0.7, 0.7]), 2.3 * big, 1.6 * big, 1.0 * big, ceramic, s < 0 ? PART.armL : PART.armR);
      rig.ellipsoid(add(sh, [0, s * 1.0, 0.1]), 2.4 * big, 1.5 * big, 0.6, M.armour, s < 0 ? PART.armL : PART.armR); // dark under-rim
      if (tier >= 2) {
        rig.ellipsoid(add(sh, [0, s * 0.9, -0.4]), 1.8, 1.7, 1.1, ceramic, s < 0 ? PART.armL : PART.armR);
        rig.mark(add(sh, [0.8, s * 1.6, 1.6]), c('cyan', 4), PART.fx, 3, 1.0);
        const hand = s < 0 ? pose.handL : pose.handR;
        const [elb, wr] = ik(sh, hand, 4.4, 4.3, [-0.6, s * 1, -0.6]);
        rig.tube(add(elb, mul(sub(wr, elb), 0.3)), add(elb, mul(sub(wr, elb), 0.85)), 1.4, 1.35, ceramic, s < 0 ? PART.armL : PART.armR);
      }
    }
    if (tier >= 2) rig.ellipsoid([chest[0] - 0.6, chest[1], chest[2] + 1.6], 2.6, 3.6, 1.2, ceramic, PART.cape); // gorget/collar
  }

  // hood (hand-authored map per facing)
  {
    const hp: V3 = [chest[0] + 0.25 + pose.head[0], chest[1] + pose.head[1], chest[2] + 4.3 + pose.head[2]];
    const [sx, sy, d] = rig.project(hp);
    const map = (rook ? ROOK_HOOD_MAPS : HOOD_MAPS)[facing];
    rig.stamp(map.rows, rook ? ROOK_HOOD_LEGEND : HOOD_LEGEND, Math.round(sx) - map.ax, Math.round(sy) - map.ay, d + 4.5, M.hood, PART.hood);
  }

  // lantern on a short chain from the right hip, outside the cloak (hunter look only; Rook's light is the Ash Core)
  if (!rook) {
    const anchor: V3 = [pel[0] + 1.8, pel[1] + 6.4, pel[2] - 0.2];
    const lp: V3 = [anchor[0] + pose.lantern[0], anchor[1] + 0.6 + pose.lantern[1], anchor[2] - 3.1];
    rig.line3(anchor, add(lp, [0, 0, 1.6]), c('bone', 1), M.leather, PART.lantern, 0, 0.2);
    const [sx, sy, d] = rig.project(lp);
    rig.stamp(LANTERN_MAP, lanternLegend(pose.lanternGlow), Math.round(sx) - 1, Math.round(sy) - 2, d + 6, M.lantern, PART.lantern); // hangs outside the cloak: always over it
  }

  // weapon
  if (weapon) drawWeapon(rig, M, weapon, pose);

  rig.innerLines(2.0, [PART.fx]);
  rig.cleanup(2);
  if (rook) {
    // cool pale rim on the upper silhouette edge (hood/cowl/cloak): keeps the warm crimson readable over lava
    const W = FRAME, rim = rig.ci(c('bone', 3));
    const top = rig.col.slice();
    for (let y = 1; y < W; y++) for (let x = 1; x < W; x++) {
      const i = y * W + x;
      if (top[i] < 0 || top[i - W] >= 0) continue;
      const pt = rig.part[i];
      if ((pt === PART.hood || pt === PART.cape || pt === PART.cloak) && (top[i - 1] < 0 || top[i - W - 1] < 0)) rig.col[i] = rim;
    }
  }

  // death / spawn masks
  if (pose.dissolve > 0) applyDissolve(rig, pose.dissolve, 'death');
  if (pose.materialize < 1) applyDissolve(rig, 1 - pose.materialize, 'spawn');
  if (pose.dissolve >= 1) {
    // held final frame: ash mound + fallen lantern guttering
    for (let x = -6; x <= 6; x++) {
      const hgt = Math.round(2.6 * (1 - (x / 6.5) ** 2));
      for (let y = 0; y < hgt; y++) rig.splat(ORIGIN_X + x, ORIGIN_Y - y, 0, y === hgt - 1 ? c('bone', 2) : hash2(x, y, 4) > 0.8 ? c('ember', 2) : c('bone', 1), M.leather, PART.fx);
    }
    rig.splat(ORIGIN_X - 2, ORIGIN_Y - 2, 1, c('ember', 3), M.lantern, PART.fx, 3);
    rig.stamp(['ksk', 'oYo'], lanternLegend(pose.lanternGlow), ORIGIN_X + 5, ORIGIN_Y - 1, 2, M.lantern, PART.lantern);
  }

  const shadowScale = pose.dissolve > 0 ? Math.max(0.35, 1 - pose.dissolve * 0.6) : pose.materialize < 1 ? Math.max(0.3, pose.materialize) : 1;
  return rig.toPixelCanvases({ shadow: opts.shadow === false ? null : { cx: ORIGIN_X + pose.root[0] * 0, cy: ORIGIN_Y + 0.5, rx: 7.5 * shadowScale, ry: 2.6 * shadowScale } });
}

/** Ash dissolve: pixels erode from the top down with an ember rim; spawn reverses from the bottom up. */
function applyDissolve(rig: Rig3D, t: number, mode: 'death' | 'spawn') {
  // body spans roughly y = ORIGIN_Y-27 .. ORIGIN_Y
  const top = ORIGIN_Y - 28, bot = ORIGIN_Y + 1;
  const span = bot - top;
  rig.dissolve((x, y) => {
    const n = hash2(x, y, 99) * 5.5;
    const h = (y - top) / span; // both erase from the top: death burns away downward, spawn (reversed t) builds upward from the feet
    const front = t * (1 + 5.5 / span) * span;
    const v = h * span + n;
    if (v < front - 1.6) return 1;
    if (v < front) return 2 + (hash2(x, y, 5) > 0.5 ? 1 : 0);
    return 0;
  }, mode === 'death' ? [c('ember', 3), c('ember', 5)] : [c('cyan', 3), c('cyan', 4)]);
}

// ------------------------------------------------------------------ weapons
let WT = 1.2; // weapon depth tolerance (raised on full-heat impact frames so the blade always reads)
function perpOf(d: V3): V3 {
  const p = cross(d, [0, 0, 1]);
  return len(p) < 0.15 ? [1, 0, 0] : nrm(p);
}

function drawWeapon(rig: Rig3D, M: HunterMats, w: string, pose: Pose) {
  WT = pose.wepGlow >= 1 ? 99 : 1.2;
  const H = pose.handR, D = nrm(pose.wepDir);
  const glow = pose.wepGlow;
  const W = PART.weapon;
  const pp = perpOf(D);
  const emberEdge = glow > 0.5 ? c('ember', 6) : glow > 0 ? c('ember', 5) : c('ember', 3);
  const glowFlag = glow > 0 ? 1 | 2 : 2;
  switch (w) {
    case 'blade': {
      // Ember Sabre: dark steel blade, molten edge, slight curve
      rig.mark(add(H, mul(D, -1.7)), c('bone', 3), W, 2);
      rig.line3(add(H, mul(D, -1.3)), add(H, mul(D, 0.4)), c('bone', 2), M.leather, W, 2);
      rig.line3(add(add(H, mul(D, 0.9)), mul(pp, -1.6)), add(add(H, mul(D, 0.9)), mul(pp, 1.6)), c('steel', 2), M.metal, W, 2, 0.3);
      const L = 13.5;
      const hot = glow > 0 ? (glow >= 1 ? c('ember', 7) : c('ember', 6)) : c('ember', 5);
      for (let i = 0; i <= 30; i++) {
        const t = i / 30;
        const curve = Math.sin(t * Math.PI * 0.85) * 0.7;
        const p = add(add(H, mul(D, 1.4 + t * L)), [0, 0, curve * 0.35]);
        rig.mark(add(p, mul(pp, -1.0)), c('steel', 2), W, 2, WT, M.metal);
        rig.mark(p, c('steel', 4), W, 2, WT, M.metal);
        rig.mark(add(p, mul(pp, 1.0)), t > 0.9 ? c('ember', 7) : hot, W, 3, WT, M.ember);
      }
      rig.mark(add(H, mul(D, 1.4 + L + 0.6)), glow > 0 ? c('ember', 7) : c('steel', 4), W, glowFlag, WT, M.ember);
      break;
    }
    case 'glaive': {
      const butt = add(H, mul(D, -9)), headBase = add(H, mul(D, 10));
      rig.tube(butt, headBase, 0.6, 0.6, M.darkmetal, W, 2);
      rig.mark(butt, c('teal', 4), W, 2, WT, M.tide);
      // off-hand grip ring
      rig.mark(add(H, mul(D, -5.5)), c('bone', 2), W, 2, WT, M.leather);
      // crescent head
      for (let i = 0; i <= 18; i++) {
        const t = i / 18;
        const p = add(add(headBase, mul(D, t * 7)), mul(pp, Math.sin(t * Math.PI) * 2.2 - t * 0.8));
        rig.mark(p, c('teal', 5), W, 2, WT, M.tide);
        rig.mark(add(p, mul(pp, 0.9)), glow > 0 ? c('cyan', 4) : c('teal', 6), W, glow > 0 ? 3 : 2, WT, M.cyanE);
        if (t < 0.7) rig.mark(add(p, mul(pp, -0.8)), c('teal', 3), W, 2, WT, M.tide);
      }
      rig.mark(add(headBase, mul(D, 7.6)), glow > 0 ? c('cyan', 5) : c('teal', 6), W, 3, WT, M.cyanE);
      break;
    }
    case 'maul': {
      const head = add(H, mul(D, 10));
      rig.tube(add(H, mul(D, -2.5)), head, 0.65, 0.65, M.darkmetal, W, 2);
      rig.mark(add(H, mul(D, -2.8)), c('steel', 2), W, 2, WT, M.metal);
      rig.ellipsoid(head, 2.8, 2.8, 2.4, M.darkmetal, W);
      rig.ellipsoid(add(head, mul(D, 0.6)), 2.1, 3.3, 1.8, M.metal, W);
      rig.mark(add(head, [0, 0, 0.3]), glow > 0 ? c('ember', 7) : c('ember', 5), W, 3, WT, M.ember);
      rig.mark(add(head, [0.6, 0, 0.3]), glow > 0 ? c('ember', 6) : c('ember', 4), W, 3, WT, M.ember);
      break;
    }
    case 'coil': {
      const muzzle = add(H, mul(D, 7.5));
      rig.tube(add(H, mul(D, -1.5)), muzzle, 1.15, 0.95, M.darkmetal, W, 2);
      rig.tube(add(add(H, mul(D, -0.5)), [0, 0, -1.6]), add(H, mul(D, 0.6)), 0.7, 0.7, M.darkmetal, W, 2);
      for (const k of [1.8, 3.6, 5.4]) rig.mark(add(add(H, mul(D, k)), [0, 0, 1.0]), glow > 0 ? c('cyan', 5) : c('cyan', 3), W, 3, WT, M.cyanE);
      rig.mark(add(muzzle, mul(D, 0.6)), glow > 0 ? c('cyan', 5) : c('cyan', 2), W, 3, WT, M.cyanE);
      break;
    }
    case 'fangs': {
      for (const s of [1, -1]) {
        const h = s > 0 ? pose.handR : pose.handL;
        const d = nrm(s > 0 ? pose.wepDir : pose.wepDirL);
        const q = perpOf(d);
        rig.line3(add(h, mul(d, -0.8)), add(h, mul(d, 0.5)), c('bone', 2), M.leather, s > 0 ? W : PART.weaponL, 2);
        for (let i = 0; i <= 12; i++) {
          const t = i / 12;
          const p = add(h, mul(d, 1 + t * 6));
          rig.mark(p, c('steel', 3), s > 0 ? W : PART.weaponL, 2, WT, M.metal);
          if (t < 0.85) rig.mark(add(p, mul(q, -0.6 * (1 - t))), c('steel', 1), s > 0 ? W : PART.weaponL, 2, WT, M.metal);
        }
        rig.mark(add(h, mul(d, 7.4)), glow > 0 ? c('cyan', 5) : c('steel', 4), s > 0 ? W : PART.weaponL, glow > 0 ? 3 : 2, WT, M.cyanE);
      }
      break;
    }
  }
}
