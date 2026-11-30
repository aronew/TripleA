/**
 * slag_spitter — Ashkar ranged lobber (32×32, origin 16,28).
 * A squat basalt crab carrying a swollen slag gland on its back and a stubby mortar-throat that
 * points up and forward. Silhouette: low wide base + tall round sac + angled tube = "artillery".
 * Windup: squats, the gland inflates and the throat tilts up while a crimson core rises into the
 * mouth. Attack (active on the spit): gland slams shut, muzzle burst with the glob leaving.
 * Recover: deflated wrinkled gland, drooping smoking throat, dark eye — open to punishment.
 */
import type { BakedSheet } from '@/shared/types';
import type { PixelCanvas } from '@/art/core/pixel';
import {
  Frame, R, K, sEllipse, sCapsule, sPoly, finish, sideSheet, intent, heat, shatter, lerp, machineBurst, hitSparks, type AnimDef,
} from './lib';

const W = 32, OX = 16, OY = 28;
const SHELL = R(['ink', 2], ['ember', 1], ['bone', 2]);       // basalt shell, warm
const SAC = R(['ink', 3], ['bone', 1], ['bone', 2]);           // cooled slag skin
const LEG = R(['ink', 1], ['bone', 1], ['bone', 3]);
const LIP = R(['bone', 1], ['bone', 2], ['bone', 3]);

interface Pose {
  bx: number; by: number;
  squat: number;     // 0..1
  sac: number;       // gland inflation -0.5 (deflated) .. 1 (full)
  aim: number;       // throat angle (radians, 0 = right, -PI/2 = up)
  glow: number;      // molten level
  charge: number;    // crimson charge in the throat 0..1
  gait: number;      // NaN = still
  flash?: number;    // muzzle burst 0..1
  glob?: number;     // glob travel 0..1 (leaves the mouth)
  smoke?: number;    // smoke puffs 0..1
  eye?: number;
  tilt?: number;     // body tilt px (hit)
}
const BASE: Pose = { bx: 0, by: 0, squat: 0, sac: 0, aim: -1.0, glow: 0.45, charge: 0, gait: NaN };
const P = (o: Partial<Pose>): Pose => ({ ...BASE, ...o });

function drawSpitter(p: Pose): Frame {
  const f = new Frame(W, W);
  const bx = 14 + p.bx, by = 23 + p.by + p.squat * 1.5;
  const tilt = p.tilt ?? 0;

  const legs = (front: boolean) => (L: PixelCanvas) => {
    const set: Array<[number, number]> = front ? [[-4, 0], [4, 1]] : [[-6, 2], [2, 3]];
    for (const [ox, k] of set) {
      const ph = isNaN(p.gait) ? 0 : Math.sin(p.gait + k * Math.PI * 0.5);
      const lift = isNaN(p.gait) ? 0 : Math.max(0, Math.cos(p.gait + k * Math.PI * 0.5)) * 1.5;
      const hx = bx + ox * 0.9, hy = by + 1;
      const out = ox < 0 ? -1 : 1;
      const kx = hx + out * (2.5 + p.squat * 1.5) + ph, ky = hy - 1 + p.squat * 0.5 - lift;
      const fx = kx + out * 1.2 + ph, fy = OY - (front ? 0 : 1) - lift;
      sCapsule(L, hx, hy, kx, ky, 1.5, 1.2, LEG, { bias: front ? 0 : -0.2 });
      sCapsule(L, kx, ky, fx, fy - 0.5, 1.2, 1.0, LEG, { bias: front ? 0 : -0.2 });
    }
  };
  f.part(legs(false));
  // gland on the back (behind the shell's front lip)
  const sr = 5.2 + p.sac * 1.4, sry = 6.2 + p.sac * 1.6;
  const gx = bx - 2.5 + tilt * 0.5, gy = by - 7.5 - p.sac * 1.4 + p.squat * 0.5;
  const sac = f.part((L) => {
    sEllipse(L, gx, gy, sr, sry, SAC, { bias: 0.08 });
    if (p.sac < -0.2) {
      // wrinkles on a deflated sac
      for (let i = -2; i <= 2; i += 2) for (let j = -3; j <= 3; j++) if (L.isSet(Math.round(gx + i + (j & 1)), Math.round(gy + j))) L.px(Math.round(gx + i + (j & 1)), Math.round(gy + j), SAC[0]);
    }
  });
  // molten cracks in the sac crust: branching veins that widen as it inflates
  const lvl = clamp01(p.glow + p.sac * 0.25);
  const veins: Array<Array<[number, number]>> = [
    [[0.1, -0.85], [-0.1, -0.45], [0.15, -0.1], [-0.05, 0.3], [0.2, 0.7]],
    [[-0.1, -0.45], [-0.55, -0.2], [-0.7, 0.2]],
    [[0.15, -0.1], [0.55, 0.05], [0.7, -0.35]],
    [[-0.05, 0.3], [-0.45, 0.6]],
  ];
  const wide = p.sac > 0.45;
  veins.forEach((path, vi) => {
    for (let i = 0; i + 1 < path.length; i++) {
      const x0 = gx + path[i][0] * sr, y0 = gy + path[i][1] * sry, x1 = gx + path[i + 1][0] * sr, y1 = gy + path[i + 1][1] * sry;
      const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let k = 0; k <= n; k++) {
        const x = Math.round(lerp(x0, x1, k / n)), y = Math.round(lerp(y0, y1, k / n));
        const hot = vi === 0 ? lvl : lvl * 0.7;
        if (sac.isSet(x, y)) f.glow(x, y, heat(hot)[1]);
        if ((wide || vi === 0) && sac.isSet(x + 1, y)) f.glow(x + 1, y, heat(hot * (wide ? 0.9 : 0.55))[1]);
      }
    }
  });
  // basalt shell body
  const shell = f.part((L) => {
    sPoly(L, [[bx - 8, by + 1], [bx - 7, by - 3], [bx - 3, by - 4.5], [bx + 4, by - 4], [bx + 8, by - 1.5], [bx + 7, by + 2.5], [bx - 6, by + 3]], SHELL, { bias: 0.08 });
    // ridge plates
    L.px(Math.round(bx - 3), Math.round(by - 3), SHELL[2]); L.px(Math.round(bx - 2), Math.round(by - 3), SHELL[2]);
  });
  // throat / mortar tube from the front of the shell
  const tbx = bx + 4.5, tby = by - 2.5;
  const tl = 7 - Math.max(0, -p.sac) * 1.5;
  const mx = tbx + Math.cos(p.aim) * tl, my = tby + Math.sin(p.aim) * tl;
  const tube = f.part((L) => {
    sCapsule(L, tbx, tby, mx, my, 2.6, 2.2, SHELL, { bias: 0.1 });
    // flared lip
    sEllipse(L, mx, my, 2.6, 2.0, LIP, { bias: 0.1 });
  });
  // mouth interior: dark, filling with crimson charge
  const mi: Array<[number, number]> = [[0, 0], [1, 0], [0, -1], [-1, 0], [1, -1]];
  const [, ce] = p.charge > 0 ? intent(p.charge) : heat(p.glow * 0.6);
  for (const [dx, dy] of mi.slice(0, 3 + Math.round(p.charge * 2))) f.glow(Math.round(mx + dx * 0.8), Math.round(my + dy * 0.8), ce);
  // charge climbing the throat (glowing stripe along the tube) during windup
  if (p.charge > 0.2) {
    const n = Math.round(p.charge * tl);
    for (let i = 0; i < n; i++) {
      const x = Math.round(lerp(tbx, mx, 1 - i / tl)), y = Math.round(lerp(tby, my, 1 - i / tl) + 0.5);
      if (tube.isSet(x, y)) f.glow(x, y, intent(p.charge * (1 - i / (tl * 1.5)))[1]);
    }
  }
  // eye: crimson bead at the throat base
  const [, ee] = intent(p.eye ?? Math.max(0.25, p.charge));
  if (shell.isSet(Math.round(bx + 6), Math.round(by - 1))) { f.a.px(Math.round(bx + 5), Math.round(by - 2), K('ink', 0)); f.a.px(Math.round(bx + 6), Math.round(by - 2), K('ink', 0)); f.glow(Math.round(bx + 6), Math.round(by - 1), ee); f.glow(Math.round(bx + 5), Math.round(by - 1), ee); }

  finish(f, { rim: K('ember', 4), rimGlow: true, shadow: { cx: bx, cy: OY, rx: 8.5, ry: 2 } });

  // muzzle burst + glob (unoutlined emissive)
  if (p.flash) {
    const fl = p.flash;
    f.e.disc(mx + Math.cos(p.aim) * 1.5, my + Math.sin(p.aim) * 1.5, 2.5 * fl + 0.5, K('ember', 6));
    for (let i = -1; i <= 1; i++) {
      const a = p.aim + i * 0.7;
      sCapsule(f.e, mx, my, mx + Math.cos(a) * (3 + 3 * fl), my + Math.sin(a) * (3 + 3 * fl), 0.9, 0.3, [K('ember', 5)]);
    }
  }
  if (p.glob !== undefined) {
    const d = 3 + p.glob * 9;
    const gx2 = mx + Math.cos(p.aim) * d, gy2 = my + Math.sin(p.aim) * d - p.glob * 3;
    f.a.disc(gx2, gy2, 2.4, K('ink', 0));
    f.e.disc(gx2, gy2, 2.0, K('ember', 4));
    f.e.disc(gx2 - 0.3, gy2 - 0.3, 1.2, K('crimson', 4));
    f.a.disc(gx2, gy2, 2.0, K('ember', 4));
    f.a.disc(gx2 - 0.3, gy2 - 0.3, 1.2, K('crimson', 4));
  }
  if (p.smoke) {
    for (let i = 0; i < 3; i++) {
      const t = (p.smoke + i * 0.33) % 1;
      const sx = mx + i - 1 + t * 2, sy = my - 2 - t * 7;
      sEllipse(f.a, sx, sy, 1.2 + t * 0.8, 1.0 + t * 0.6, R(['ink', 2], ['ink', 3], ['ink', 4]), { mask: (x, y) => !f.a.isSet(x, y) || y < my - 2 });
    }
  }
  return f;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function bakeSlagSpitter(): BakedSheet {
  const idle: AnimDef = {
    frames: [
      drawSpitter(P({ sac: 0, glow: 0.4 })),
      drawSpitter(P({ sac: 0.12, glow: 0.5 })),
      drawSpitter(P({ sac: 0.2, glow: 0.55, by: 0, aim: -1.05 })),
      drawSpitter(P({ sac: 0.08, glow: 0.45, aim: -1.05 })),
    ],
    dur: [170, 150, 170, 150], loop: true,
  };
  const move: AnimDef = {
    frames: [0, 1, 2, 3, 4, 5].map((i) => {
      const g = (i / 6) * Math.PI * 2;
      return drawSpitter(P({ gait: g, by: i % 3 === 0 ? 0 : -1 * 0, sac: 0.1 * Math.sin(g + 1.2), aim: -0.95 + 0.08 * Math.sin(g), glow: 0.45 }));
    }),
    dur: 100, loop: true, events: { 0: 'step', 3: 'step' },
  };
  // windup ~560 ms: squat, inflate, tilt up, crimson charge climbs into the mouth
  const windup: AnimDef = {
    frames: [
      drawSpitter(P({ squat: 0.3, sac: 0.3, aim: -1.1, glow: 0.55, charge: 0.25 })),
      drawSpitter(P({ squat: 0.6, sac: 0.55, aim: -1.25, glow: 0.65, charge: 0.45 })),
      drawSpitter(P({ squat: 0.85, sac: 0.8, aim: -1.35, glow: 0.8, charge: 0.7 })),
      drawSpitter(P({ squat: 1, sac: 1, aim: -1.4, glow: 0.9, charge: 0.9, by: 0 })),
      drawSpitter(P({ squat: 1, sac: 1.05, aim: -1.4, glow: 1, charge: 1, bx: 0 })),
    ],
    dur: [110, 110, 110, 110, 120], loop: false,
  };
  const attack: AnimDef = {
    frames: [
      drawSpitter(P({ squat: 0, by: -1, sac: 0.2, aim: -1.2, glow: 1, charge: 1, flash: 1, glob: 0 })),
      drawSpitter(P({ squat: 0.2, sac: -0.2, aim: -1.05, glow: 0.7, charge: 0.4, flash: 0.4, glob: 0.6, smoke: 0.1 })),
      drawSpitter(P({ squat: 0.4, sac: -0.4, aim: -0.9, glow: 0.4, charge: 0, smoke: 0.4 })),
    ],
    dur: [60, 70, 90], loop: false, events: { 0: 'active' },
  };
  const recover: AnimDef = {
    frames: [
      drawSpitter(P({ squat: 0.6, sac: -0.55, aim: -0.35, glow: 0.15, charge: 0, smoke: 0.5, eye: 0 })),
      drawSpitter(P({ squat: 0.6, sac: -0.5, aim: -0.3, glow: 0.12, smoke: 0.75, eye: 0 })),
      drawSpitter(P({ squat: 0.4, sac: -0.3, aim: -0.5, glow: 0.2, smoke: 0.95, eye: 0.05 })),
      drawSpitter(P({ squat: 0.1, sac: -0.1, aim: -0.85, glow: 0.35, eye: 0.15 })),
    ],
    dur: [150, 150, 130, 100], loop: false,
  };
  const hit: AnimDef = {
    frames: [drawSpitter(P({ bx: -2, tilt: -2, sac: 0.3, aim: -1.4, glow: 0.8 })), drawSpitter(P({ bx: -1, sac: -0.1, aim: -1.1, glow: 0.6 }))],
    dur: [70, 100], loop: false,
  };
  hit.frames = hit.frames.map((fr, i) => hitSparks(fr, 16, 18, 7 + i, i === 0));
  const pre = drawSpitter(P({ squat: 0.8, sac: 1.1, aim: -0.6, glow: 1, charge: 0.3, eye: 0 }));
  const death: AnimDef = {
    frames: [
      drawSpitter(P({ bx: -1, sac: 0.6, aim: -1.5, glow: 0.9 })),
      pre,
      ...[0.1, 0.24, 0.4, 0.56, 0.72, 0.88, 1].map((t) => shatter(pre, t, { seed: 53, cell: 3, cx: 12, cy: 17, groundY: OY + 1, power: 8, lift: 5, dissolveFrom: 0.3, keepShadow: true })),
    ],
    dur: [80, 90, 70, 70, 80, 90, 110, 130, 150], loop: false,
  };
  death.frames = death.frames.map((fr, i) => i >= 2 ? machineBurst(fr, 12, 18, (i - 2) / 7, 61, 9, 13, OY) : fr);
  return sideSheet('slag_spitter', OX, OY, { idle, move, windup, attack, recover, hit, death });
}
