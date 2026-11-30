/**
 * cinder_husk — Ashkar melee rusher (32×32, origin 16,28).
 * A hunched shell of cooled slag around a still-burning core: ash-crust hide, molten seams,
 * one oversized charred-bone claw (the weapon reads first), a single crimson intent eye.
 * Silhouette: low forward wedge + hanging claw. Windup: coils down/back, claw cocked high over
 * the shoulder, eye + seams flare. Attack: horizontal lunge, claw rakes forward-down with a
 * crimson smear. Recover: overextended slump, claw stuck in the ground, eye dark (punish).
 */
import type { BakedSheet } from '@/shared/types';
import {
  Frame, R, K, sEllipse, sPoly, sCapsule, finish, sideSheet, intent, heat, arcBand, shatter,
  lerp, machineBurst, hitSparks, type AnimDef,
} from './lib';

const W = 32, OX = 16, OY = 28;

// 3-tone materials (shadow / mid / light) per the shared style recipe
const CRUST = R(['ink', 2], ['ember', 1], ['bone', 2]);
const LIMB = R(['ink', 1], ['bone', 1], ['bone', 3]);
const TALON = R(['bone', 2], ['bone', 3], ['bone', 4]);

interface Pose {
  bx: number; by: number;   // hip offset
  pitch: number;            // torso pitch, radians (+ = tipped forward/down)
  crouch: number;           // 0..1 lowers hips
  fa: number; fb: number;   // foot x offsets (front/back)
  la: number; lb: number;   // foot lift
  /** claw shoulder->elbow, elbow->wrist, talon angles (radians, 0 = right, PI/2 = down) */
  a1: number; a2: number; a3: number;
  eye: number;              // intent 0..1
  seam: number;             // heat 0..1
  smear?: number;           // 0..1 smear sweep progress
  ash?: number;             // hit flakes
  backArm?: number;         // back arm swing angle offset
  head?: number;            // head extra drop (px)
}

const BASE: Pose = { bx: 0, by: 0, pitch: 0, crouch: 0, fa: 0, fb: 0, la: 0, lb: 0, a1: 1.45, a2: 1.25, a3: 1.15, eye: 0.15, seam: 0.35 };
const P = (o: Partial<Pose>): Pose => ({ ...BASE, ...o });

// torso outline in hip-local space (x forward, y down): high back hump sloping down to the neck
const TORSO: Array<[number, number]> = [[-5, 1], [-6, -3], [-4, -8], [-1, -10.5], [3, -10], [7, -7.5], [9.5, -4.5], [9, -1.5], [5, 1.5], [0, 2.5]];
const SPIKES: Array<[number, number, number]> = [[-3.5, -8, 3], [-0.5, -10.2, 4], [3, -9.8, 3]];
const CRACKS: Array<Array<[number, number]>> = [
  [[-1, -9], [-2, -7], [-1, -5], [-3, -3], [-2, -1]],
  [[3, -9], [4, -7], [3, -6], [5, -4], [7, -3]],
  [[0, -4], [1, -3], [2, -1]],
];

function drawHusk(p: Pose): Frame {
  const f = new Frame(W, W);
  const hipX = 11 + p.bx, hipY = 22 + p.by + p.crouch * 2.5;
  const cs = Math.cos(p.pitch), sn = Math.sin(p.pitch);
  const T = (lx: number, ly: number): [number, number] => [hipX + lx * cs - ly * sn, hipY + lx * sn + ly * cs];
  const [nkx, nky] = T(8.5, -4);
  const hx = nkx + 2.5, hy = nky + 1.5 + (p.head ?? 0);
  const [shx, shy] = T(5.5, -5.5);
  const [bsx, bsy] = T(0.5, -6);

  // back leg
  f.part((L) => {
    const fx = 9 + p.fb + p.bx * 0.3, fy = OY - p.lb;
    const [ax, ay] = T(-3, 0);
    const kx = (ax + fx) / 2 - 2, ky = (ay + fy) / 2;
    sCapsule(L, ax, ay, kx, ky, 2.4, 1.7, LIMB, { bias: -0.25 });
    sCapsule(L, kx, ky, fx, fy - 0.5, 1.7, 1.2, LIMB, { bias: -0.25 });
    L.rect(Math.round(fx) - 1, Math.round(fy) - 1, 3, 1, K('ink', 2));
  });
  // back arm (thin, behind)
  f.part((L) => {
    const ba = 1.75 + (p.backArm ?? 0);
    const ex = bsx + Math.cos(ba) * 3.5, ey = bsy + Math.sin(ba) * 3.5;
    sCapsule(L, bsx, bsy, ex, ey, 1.5, 1.1, LIMB, { bias: -0.3 });
    sCapsule(L, ex, ey, ex + Math.cos(ba - 0.4) * 3.5, ey + Math.sin(ba - 0.4) * 3.5, 1.1, 0.7, LIMB, { bias: -0.3 });
  });
  // torso
  const torso = f.part((L) => {
    sPoly(L, TORSO.map(([x, y]) => T(x, y)), CRUST, { bias: 0.1, k: 1.6 });
    { const [sx, sy] = T(-2, -9); L.px(Math.round(sx), Math.round(sy), K('bone', 3)); L.px(Math.round(sx) + 1, Math.round(sy), K('bone', 3)); }
    for (const [dx, dy, h] of SPIKES) {
      const b0 = T(dx - 1.4, dy + 1.2), b1 = T(dx + 1.4, dy + 1.2), tip = T(dx - 1.3, dy - h);
      sPoly(L, [b0, b1, tip], CRUST, { bias: 0.12 });
    }
  });
  // front leg
  f.part((L) => {
    const fx = 15 + p.fa + p.bx * 0.5, fy = OY - p.la;
    const [ax, ay] = T(1.5, 0.5);
    const kx = (ax + fx) / 2 + 2, ky = (ay + fy) / 2 - 0.5;
    sCapsule(L, ax, ay, kx, ky, 2.5, 1.8, LIMB);
    sCapsule(L, kx, ky, fx, fy - 0.5, 1.8, 1.3, LIMB);
    L.rect(Math.round(fx) - 1, Math.round(fy) - 1, 4, 1, K('ink', 3));
    L.px(Math.round(fx) + 2, Math.round(fy) - 1, K('bone', 2));
  });
  // head: low-slung skull with a forward brow beak
  const head = f.part((L) => {
    sEllipse(L, hx, hy, 3.2, 2.6, CRUST, { bias: 0.22, k: 1.4 });
    sPoly(L, [[hx - 1.5, hy - 2.6], [hx + 4.5, hy - 0.8], [hx + 3.4, hy + 0.6], [hx + 0.5, hy + 0.2]], CRUST, { bias: 0.2 });
    // lower jaw, darker
    sPoly(L, [[hx - 0.5, hy + 1], [hx + 3.5, hy + 1], [hx + 2.5, hy + 2.8], [hx - 0.5, hy + 2.6]], LIMB, { bias: -0.1 });
  });
  // claw arm: heavy club forearm
  const ex = shx + Math.cos(p.a1) * 4.5, ey = shy + Math.sin(p.a1) * 4.5;
  const wx = ex + Math.cos(p.a2) * 5, wy = ey + Math.sin(p.a2) * 5;
  const arm = f.part((L) => {
    sCapsule(L, shx, shy, ex, ey, 2.6, 2.1, CRUST, { bias: 0.06 });
    sCapsule(L, ex, ey, wx, wy, 2.2, 3.0, CRUST, { bias: 0.06 });
  });
  f.part((L) => {
    for (let k = -1; k <= 1; k++) {
      const a = p.a3 + k * 0.42;
      const len = k === 0 ? 6 : 5;
      const sx = wx + Math.cos(a) * 1.8, sy = wy + Math.sin(a) * 1.8;
      const ex2 = wx + Math.cos(a + 0.15) * len, ey2 = wy + Math.sin(a + 0.15) * len;
      sCapsule(L, sx, sy, ex2, ey2, 1.0, 0.45, TALON, { bias: 0.15 });
    }
  });

  // molten cracks (connected, emissive, clipped to the torso)
  const [sb, se] = heat(p.seam);
  const [sb2, se2] = heat(p.seam * 0.6);
  CRACKS.forEach((path, ci) => {
    for (let i = 0; i + 1 < path.length; i++) {
      const [x0, y0] = T(...path[i]), [x1, y1] = T(...path[i + 1]);
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let s = 0; s <= n; s++) {
        const x = Math.round(lerp(x0, x1, s / n)), y = Math.round(lerp(y0, y1, s / n));
        if (!torso.isSet(x, y) || !f.a.isSet(x, y)) continue;
        // only where the torso is still visible (not covered by arm/head)
        if (arm.isSet(x, y) || head.isSet(x, y)) continue;
        const hot = ci === 0 && i === 2;
        f.glow(x, y, hot ? se : se2, hot ? sb : sb2);
      }
    }
  });
  // spike tips smoulder
  for (const [dx, dy, h] of SPIKES.slice(1)) {
    const [x, y] = T(dx - 1, dy - h + 1.2);
    const rx = Math.round(x), ry = Math.round(y);
    if (torso.isSet(rx, ry)) f.glow(rx, ry, heat(p.seam * 0.9)[1], heat(p.seam * 0.9)[0]);
  }
  // forearm seam
  for (const t of [0.35, 0.6]) {
    const x = Math.round(lerp(ex, wx, t)), y = Math.round(lerp(ey, wy, t));
    if (arm.isSet(x, y)) f.glow(x, y, se2, sb2);
  }

  // dormant Circuit node grafted into the hump (dim cyan: enemy tech stays cyan[0..1])
  { const [nx, ny] = T(-3, -6); const rx = Math.round(nx), ry = Math.round(ny); if (torso.isSet(rx, ry)) { f.a.px(rx, ry, K('cyan', 0)); f.glow(rx + 1, ry, K('cyan', 1)); } }
  // interior detail: 2px crust chips on the torso (shadow + lit pairs)
  for (const [lx, ly] of [[-3, -5], [4, -6], [1, -2], [-4, -1], [6, -3]] as Array<[number, number]>) {
    const [x, y] = T(lx, ly); const rx = Math.round(x), ry = Math.round(y);
    if (torso.isSet(rx, ry) && !f.e.isSet(rx, ry) && !f.e.isSet(rx + 1, ry)) { f.a.px(rx, ry, K('ink', 2)); f.a.px(rx + 1, ry, K('bone', 2)); }
  }
  // intent eye: socket ring + bright lens (focal feature at 1x)
  const [eb, ee] = intent(p.eye);
  const exx = Math.round(hx + 1.5), eyy = Math.round(hy);
  for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [2, -1], [-1, 1], [0, 1], [1, 1]]) if (head.isSet(exx + dx, eyy + dy)) f.a.px(exx + dx, eyy + dy, K('ink', 0));
  // 2x2 lens, always at least mid-bright so it reads at 1x on dark floors
  const lens = intent(Math.max(0.5, p.eye))[1];
  f.glow(exx, eyy, lens); f.glow(exx + 1, eyy, lens); f.glow(exx, eyy + 1, intent(Math.max(0.3, p.eye * 0.8))[1]); f.glow(exx + 1, eyy + 1, intent(Math.max(0.3, p.eye * 0.8))[1]);
  void ee; void eb;
  if (p.eye > 0.7) f.glow(exx - 1, eyy, intent(p.eye * 0.6)[1], eb);

  finish(f, { rim: K('ember', 4), rimGlow: true, shadow: { cx: 13 + p.bx * 0.7, cy: OY, rx: 8, ry: 2 } });

  // smear (unoutlined, emissive): claw rake arc from overhead to forward-down
  if (p.smear !== undefined && p.smear > 0) {
    const s = p.smear;
    arcBand(f.e, shx - 1, shy + 2, 9, 12.5, -1.4, -1.4 + 2.5 * s, K('crimson', 3), 1, true);
    arcBand(f.e, shx - 1, shy + 2, 11, 12.5, -1.4 + 1.2 * s, -1.4 + 2.5 * s, K('crimson', 5), 1, true);
  }
  if (p.ash) for (let i = 0; i < 5; i++) {
    const x = Math.round(hipX - 7 - i * 1.4 * p.ash), y = Math.round(hipY - 9 + ((i * 7) % 5) - p.ash * 2);
    f.a.px(x, y, K('bone', 2 + (i & 1)));
  }
  return f;
}

/** Ash-pile collapse: seams blow out, body slumps and shatters into cinders. */
function deathFrames(): Frame[] {
  const out: Frame[] = [];
  out.push(drawHusk(P({ pitch: -0.35, bx: -2, crouch: 0.2, eye: 0.3, seam: 1, a1: 2.5, a2: 2.2, a3: 2.0, ash: 0.6 })));
  out.push(drawHusk(P({ pitch: -0.15, bx: -1, crouch: 0.5, eye: 0, seam: 1, a1: 2.2, a2: 1.9, a3: 1.8, ash: 1, head: 1 })));
  const base = drawHusk(P({ pitch: 0.35, crouch: 1, eye: 0, seam: 1, a1: 1.0, a2: 1.3, a3: 1.5, head: 2 }));
  out.push(base);
  for (const t of [0.1, 0.22, 0.36, 0.52, 0.7, 0.86, 1]) {
    out.push(shatter(base, t, { seed: 31, cell: 3, cx: 13, cy: 24, groundY: OY + 1, power: 6, lift: 3, dissolveFrom: 0.3, keepShadow: true }));
  }
  return out;
}

export function bakeCinderHusk(): BakedSheet {
  const idle: AnimDef = {
    frames: [
      drawHusk(P({ seam: 0.35 })),
      drawHusk(P({ seam: 0.45, pitch: 0.03, a3: 1.2 })),
      drawHusk(P({ by: 1, seam: 0.4, pitch: 0.06, a1: 1.5, a3: 1.25 })),
      drawHusk(P({ by: 1, seam: 0.3, pitch: 0.03, a1: 1.5 })),
    ],
    dur: [170, 140, 170, 140], loop: true,
  };
  // shamble: lurching 6-frame cycle, claw swings like a dead weight
  const move: AnimDef = {
    frames: [0, 1, 2, 3, 4, 5].map((i) => {
      const ph = (i / 6) * Math.PI * 2;
      const s = Math.sin(ph), c2 = Math.cos(ph);
      return drawHusk(P({
        fa: s * 3, fb: -s * 3, la: Math.max(0, c2) * 2, lb: Math.max(0, -c2) * 2,
        by: Math.abs(c2) < 0.5 ? 1 : 0, pitch: 0.12 + Math.abs(s) * 0.08,
        a1: 1.4 - s * 0.3, a2: 1.2 - s * 0.35, a3: 1.1 - s * 0.3, backArm: s * 0.6,
        seam: 0.35 + (i % 3 === 0 ? 0.12 : 0),
      }));
    }),
    dur: 95, loop: true, events: { 0: 'step', 3: 'step' },
  };
  // windup 350 ms: rear back, claw cocked high over the head, eye ramps to full
  const windup: AnimDef = {
    frames: [
      drawHusk(P({ crouch: 0.3, pitch: -0.15, bx: -1, a1: -1.2, a2: -0.6, a3: -0.2, eye: 0.35, seam: 0.5 })),
      drawHusk(P({ crouch: 0.7, pitch: -0.3, bx: -2, a1: -1.9, a2: -1.0, a3: -0.3, eye: 0.6, seam: 0.65, fa: 1, fb: -2 })),
      drawHusk(P({ crouch: 1, pitch: -0.38, bx: -2, a1: -2.2, a2: -1.2, a3: -0.2, eye: 0.85, seam: 0.8, fa: 1, fb: -2 })),
      drawHusk(P({ crouch: 1, pitch: -0.42, bx: -3, a1: -2.3, a2: -1.25, a3: -0.15, eye: 1, seam: 0.95, fa: 1, fb: -2 })),
    ],
    dur: [80, 90, 90, 90], loop: false,
  };
  // attack: launch, rake (active), follow-through
  const attack: AnimDef = {
    frames: [
      drawHusk(P({ crouch: 0.4, pitch: 0.1, bx: 0, a1: -1.4, a2: -0.4, a3: 0.2, eye: 1, seam: 1, fa: 3, fb: -4, lb: 1 })),
      drawHusk(P({ crouch: 0.5, pitch: 0.45, bx: 2, a1: 0.15, a2: 0.75, a3: 1.15, eye: 1, seam: 1, fa: 5, fb: -4, smear: 1 })),
      drawHusk(P({ crouch: 0.8, pitch: 0.55, bx: 2, a1: 0.75, a2: 1.2, a3: 1.5, eye: 0.7, seam: 0.8, fa: 5, fb: -3, smear: 0.45 })),
    ],
    dur: [50, 70, 80], loop: false, events: { 1: 'active' },
  };
  // recover ~480 ms: claw buried, eye dark, cracks dim — the punish window
  const recover: AnimDef = {
    frames: [
      drawHusk(P({ crouch: 1, pitch: 0.6, bx: 3, a1: 0.8, a2: 1.2, a3: 1.55, eye: 0, seam: 0.12, fa: 5, fb: -3, head: 1 })),
      drawHusk(P({ crouch: 1, pitch: 0.55, bx: 3, by: 1, a1: 0.85, a2: 1.25, a3: 1.55, eye: 0, seam: 0.08, fa: 5, fb: -2, head: 1 })),
      drawHusk(P({ crouch: 0.6, pitch: 0.35, bx: 1, a1: 1.1, a2: 1.3, a3: 1.4, eye: 0.05, seam: 0.2, fa: 3, fb: -1 })),
      drawHusk(P({ crouch: 0.2, pitch: 0.12, a1: 1.35, a2: 1.25, a3: 1.2, eye: 0.1, seam: 0.3 })),
    ],
    dur: [140, 140, 110, 90], loop: false,
  };
  const hit: AnimDef = {
    frames: [
      drawHusk(P({ pitch: -0.3, bx: -2, crouch: 0.2, a1: 2.3, a2: 2.0, a3: 1.9, eye: 0.3, seam: 0.7, ash: 0.5 })),
      drawHusk(P({ pitch: -0.12, bx: -1, crouch: 0.1, a1: 1.9, a2: 1.6, a3: 1.5, eye: 0.2, seam: 0.5, ash: 1 })),
    ],
    dur: [70, 110], loop: false,
  };
  hit.frames = hit.frames.map((fr, i) => hitSparks(fr, 18, 15, 3 + i, i === 0));
  const death: AnimDef = { frames: deathFrames().map((fr, i) => i >= 2 ? machineBurst(fr, 13, 20, Math.min(1, (i - 2) / 7), 41, 8, 12, OY) : fr), dur: [80, 90, 90, 70, 70, 80, 90, 110, 130, 160], loop: false };
  return sideSheet('cinder_husk', OX, OY, { idle, move, windup, attack, recover, hit, death });
}
