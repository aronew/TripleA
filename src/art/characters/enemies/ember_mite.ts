/**
 * ember_mite — Ashkar swarm/exploder (32×32, origin 16,27).
 * A tick-sized slag louse: a bloated molten abdomen armoured in cooling crust plates, tiny head,
 * six needle legs splayed wide (spiky, low, tiny = "swarm" at a glance).
 * Windup (fuse, 500 ms): legs tuck, abdomen swells, plates part, the glow climbs from ember to
 * crimson to white while the body vibrates. Attack: the burst (active frame) then smoke. Death
 * (killed before the fuse): plates pop off and the core gutters out.
 */
import type { BakedSheet } from '@/shared/types';
import {
  Frame, R, K, sEllipse, sCapsule, sPoly, finish, sideSheet, intent, heat, arcBand, shatter, lerp, machineBurst, type AnimDef,
} from './lib';

const W = 32, OX = 16, OY = 27;
const PLATE = R(['ink', 3], ['bone', 1], ['bone', 2]);
const LEG = R(['ink', 1], ['ink', 3], ['bone', 1]);

interface Pose {
  bx: number; by: number;
  swell: number;      // 0..1 abdomen inflation
  tuck: number;       // 0..1 legs pulled in
  gait: number;       // walk phase (radians) or NaN for still
  glow: number;       // molten level 0..1
  fuse: number;       // crimson fuse 0..1 (overrides molten colour)
  shake?: number;     // x jitter px
  tilt?: number;      // body tilt (hit)
  legsUp?: number;    // flailing (hit)
}
const BASE: Pose = { bx: 0, by: 0, swell: 0, tuck: 0, gait: NaN, glow: 0.45, fuse: 0 };
const P = (o: Partial<Pose>): Pose => ({ ...BASE, ...o });

// legs: [hip x offset along body, hip side (0 back row / 1 front row), base angle]
const LEGS: Array<[number, number, number]> = [
  [-3, 0, 2.5], [0, 0, 1.95], [3, 0, 1.2],
  [-3.5, 1, 2.75], [0.5, 1, 1.75], [4, 1, 0.75],
];

function drawMite(p: Pose): Frame {
  const f = new Frame(W, W);
  const cx = 14 + p.bx + (p.shake ?? 0), cy = 21 + p.by;
  const ax = cx - 1, ay = cy - 1 - p.swell * 1.5;           // abdomen centre
  const arx = 5.4 + p.swell * 2.0, ary = 4.4 + p.swell * 1.8;
  const hx = cx + 5.5 - p.swell * 0.5, hy = cy + 0.5;          // head

  const leg = (row: number) => (L: import('@/art/core/pixel').PixelCanvas) => {
    LEGS.forEach(([ox, side, a0], i) => {
      if (side !== row) return;
      const ph = isNaN(p.gait) ? 0 : Math.sin(p.gait + i * 2.1) * 0.45;
      const lift = isNaN(p.gait) ? 0 : Math.max(0, Math.cos(p.gait + i * 2.1)) * 1.5;
      const spread = lerp(1, 0.45, p.tuck);
      const a = a0 + ph * 0.6 + (p.legsUp ?? 0) * (a0 > 1.57 ? 0.9 : -0.9);
      const hipX = cx + ox * 0.9, hipY = cy + 1 + side;
      const kx = hipX + Math.cos(a) * 4.5 * spread, ky = hipY - 2.5 - lift - p.tuck * 1;
      const fx = kx + Math.cos(a) * 2.8 * spread, fy = OY - 0.5 - side * 0.5 - lift - p.tuck * 1.5 - (p.legsUp ?? 0) * 3;
      sCapsule(L, hipX, hipY, kx, ky, 0.9, 0.7, LEG, { bias: side ? 0.1 : -0.15 });
      sCapsule(L, kx, ky, fx, fy, 0.7, 0.45, LEG, { bias: side ? 0.1 : -0.15 });
    });
  };
  f.part(leg(0));
  // molten abdomen core
  const [mb, me] = p.fuse > 0 ? intent(p.fuse) : heat(p.glow);
  const core = f.part((L) => {
    sEllipse(L, ax, ay, arx, ary, [mb, me, me], { k: 1.4 });
  });
  // crust plates: two cooling shells on the upper back; they part as it swells, exposing the core
  const gap = p.swell * 1.8;
  f.part((L) => {
    const plates: Array<[number, number, number, number]> = [
      [ax - 1.6 - gap * 0.5, ay - 1.6 - gap * 0.4, 3.4 - p.swell * 0.6, 2.6 - p.swell * 0.4],
      [ax + 2.0 + gap * 0.3, ay - 2.2 - gap * 0.6, 2.6 - p.swell * 0.5, 2.0 - p.swell * 0.3],
    ];
    for (const [x, y, rx, ry] of plates) sEllipse(L, x, y, rx, ry, PLATE, { bias: 0.1, mask: (px, py) => core.isSet(px, py) });
  }, null);
  // head + mandibles
  f.part((L) => {
    sEllipse(L, hx, hy, 2.4, 2.0, PLATE, { bias: 0.05 });
    sPoly(L, [[hx + 1.5, hy + 0.2], [hx + 4, hy + 1.2], [hx + 1.8, hy + 1.8]], R(['bone', 2], ['bone', 3], ['bone', 4]));
  });
  f.part(leg(1));
  // hot seams between the plates (emissive), brighter on the fuse
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    if (!core.isSet(x, y)) continue;
    const v = f.a.get(x, y);
    if (v === core.get(x, y)) {
      const top = (y - (ay - ary)) / (ary * 2);
      const lvl = p.fuse > 0 ? intent(p.fuse * (0.75 + top * 0.25)) : heat(p.glow * (0.8 + (1 - top) * 0.3));
      f.glow(x, y, lvl[1]);
    }
  }
  // eye
  const [, ee] = intent(Math.max(0.3, p.fuse));
  f.glow(Math.round(hx + 0.5), Math.round(hy - 0.8), ee);

  finish(f, { rim: K('ember', 4), rimGlow: true, shadow: { cx: cx, cy: OY, rx: 6 + p.swell, ry: 1.8 } });
  // fuse halo: pulsing crimson ring hugging the body (unoutlined emissive)
  if (p.fuse > 0.3) {
    const r = arx + 2 + p.fuse * 1.5;
    arcBand(f.e, ax, ay, r - 1, r, 0, Math.PI * 2, intent(p.fuse * 0.8)[1], 0.85);
  }
  return f;
}

function burst(t: number): Frame {
  // t 0..1 over the explosion frames (no body)
  const f = new Frame(W, W);
  const cx = 14, cy = 20;
  if (t < 0.3) {
    f.e.ellipse(cx, cy, 9, 8, K('ember', 6));
    f.e.ellipse(cx, cy, 6, 5.5, K('ember', 7));
    arcBand(f.e, cx, cy, 9, 11, 0, Math.PI * 2, K('crimson', 4), 0.85);
    // spikes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      sCapsule(f.e, cx + Math.cos(a) * 8, cy + Math.sin(a) * 7, cx + Math.cos(a) * 14, cy + Math.sin(a) * 12, 1.2, 0.4, [K('ember', 6)]);
    }
  } else {
    const r = lerp(10, 15, t);
    arcBand(f.e, cx, cy + 2, r - 2 * (1 - t), r, 0, Math.PI * 2, t < 0.6 ? K('ember', 5) : K('crimson', 3), 0.6);
    // debris + smoke puffs
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + i;
      const d = lerp(4, 13, t) * (0.6 + ((i * 37) % 10) / 20);
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.7 - t * 4;
      if (i % 3 === 0) { sEllipse(f.a, x, y - t * 3, 2.2 - t, 1.8 - t, R(['ink', 2], ['ink', 3], ['steel', 0])); }
      else if (t < 0.85) f.glow(Math.round(x), Math.round(y), t < 0.6 ? K('ember', 6) : K('ember', 4));
    }
    if (t < 0.6) f.e.ellipse(cx, cy, 4 * (1 - t), 3.5 * (1 - t), K('ember', 6));
  }
  return f;
}

export function bakeEmberMite(): BakedSheet {
  const idle: AnimDef = {
    frames: [
      drawMite(P({ glow: 0.4 })),
      drawMite(P({ glow: 0.5, by: 0, swell: 0.08 })),
      drawMite(P({ glow: 0.6, swell: 0.12, gait: 0.6 })),
      drawMite(P({ glow: 0.45, swell: 0.04 })),
    ],
    dur: [130, 110, 130, 110], loop: true,
  };
  const move: AnimDef = {
    frames: [0, 1, 2, 3].map((i) => drawMite(P({ gait: (i / 4) * Math.PI * 2, by: i % 2 ? -1 : 0, glow: 0.5 }))),
    dur: 60, loop: true, events: { 0: 'step', 2: 'step' },
  };
  // fuse 500 ms: legs tuck, swells, colour climbs ember -> crimson -> white, vibrating
  const windup: AnimDef = {
    frames: [
      drawMite(P({ tuck: 0.3, swell: 0.2, fuse: 0.3, glow: 0.7 })),
      drawMite(P({ tuck: 0.5, swell: 0.35, fuse: 0.45, shake: 1 })),
      drawMite(P({ tuck: 0.7, swell: 0.5, fuse: 0.6, shake: -1 })),
      drawMite(P({ tuck: 0.85, swell: 0.65, fuse: 0.75, shake: 1, by: -1 })),
      drawMite(P({ tuck: 1, swell: 0.8, fuse: 0.9, shake: -1, by: -1 })),
      drawMite(P({ tuck: 1, swell: 1, fuse: 1, shake: 0, by: -2 })),
    ],
    dur: [100, 90, 80, 80, 70, 80], loop: false,
  };
  const attack: AnimDef = {
    frames: [burst(0), burst(0.15), burst(0.45), burst(0.7), burst(0.9), new Frame(W, W)],
    dur: [50, 60, 70, 80, 90, 60], loop: false, events: { 0: 'active' },
  };
  // fuse snuffed (stunned out of the windup): splayed, dark, cooling — punishable
  const recover: AnimDef = {
    frames: [
      drawMite(P({ legsUp: 0.3, glow: 0.15, swell: 0.3, by: 0 })),
      drawMite(P({ legsUp: 0.1, glow: 0.1, swell: 0.15 })),
      drawMite(P({ glow: 0.25, swell: 0.05 })),
    ],
    dur: [160, 160, 120], loop: false,
  };
  const hit: AnimDef = {
    frames: [drawMite(P({ bx: -2, by: -2, legsUp: 1, glow: 0.8 })), drawMite(P({ bx: -1, legsUp: 0.4, glow: 0.6 }))],
    dur: [60, 90], loop: false,
  };
  const base = drawMite(P({ legsUp: 0.6, glow: 0.9, swell: 0.3 }));
  const death: AnimDef = {
    frames: [base, ...[0.12, 0.28, 0.45, 0.62, 0.8, 1].map((t) => shatter(base, t, { seed: 77, cell: 2, cx: 13, cy: 20, groundY: OY + 1, power: 7, lift: 6, dissolveFrom: 0.25, keepShadow: true }))],
    dur: [60, 60, 70, 80, 90, 110, 120], loop: false,
  };
  death.frames = death.frames.map((fr, i) => i ? machineBurst(fr, 14, 20, i / 6, 17, 7, 10, OY) : fr);
  return sideSheet('ember_mite', OX, OY, { idle, move, windup, attack, recover, hit, death });
}
