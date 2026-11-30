/**
 * censer_knight — Ashkar elite (64×64, origin 32,58). A foundry warden automaton woken by the Circuit.
 * Front: a towering slab shield of foundry iron (bright bone rim + scored face) that visibly
 * STOPS bullets — 'block' shows sparks and a hot rim flare on its face. Back hand: a chain censer
 * (caged crucible of crimson fire). Tall exhaust crest on the helm.
 * Silhouette: slab rectangle in front + hanging sphere behind + crest = "shielded elite".
 *
 * windup (censer, 600 ms): censer whirled overhead, fire ramps to crimson-white.
 * attack: censer slammed over the shield top (active 1) with a fire smear.
 * windup_charge (520 ms): crouched low behind the shield, rim + visor crimson, vents steam.
 * attack_charge: shield-first rush (loop while charging; active on frame 0).
 * recover: shield swung aside, censer dragging, back reactor exposed (weak point).
 */
import type { BakedSheet } from '@/shared/types';
import type { PixelCanvas } from '@/art/core/pixel';
import {
  Frame, R, K, sEllipse, sCapsule, sPoly, finish, sideSheet, intent, heat, arcBand, shatter, lerp,
  machineBurst, hitSparks, type AnimDef,
} from './lib';

const W = 64, OX = 32, OY = 58;
const IRON = R(['ink', 2], ['ember', 1], ['bone', 3]);
const IRON_D = R(['ink', 1], ['ink', 3], ['ember', 0]);
const SHIELD = R(['ember', 1], ['bone', 2], ['bone', 4]);
const CLOTH = R(['ink', 1], ['ink', 3], ['bone', 1]);
const CHAIN = R(['ink', 2], ['steel', 0], ['steel', 2]);

type Pt = [number, number];
interface Pose {
  bx: number; by: number; crouch: number; pitch: number;
  fa: number; fb: number; la: number; lb: number;
  sx: number; sy: number;       // shield offset from its rest position
  sAside?: number;              // 0..1 shield swung aside (recover)
  cen: Pt;                      // censer position (absolute frame px)
  fire: number;                 // censer fire level (crimson intent when > 0.5)
  visor: number;
  rim: number;                  // shield rim intent glow 0..1
  core: number;                 // back reactor exposure 0..1
  smear?: number;
  speed?: number;               // charge motion lines
  blockSpark?: number;
}
const BASE: Pose = { bx: 0, by: 0, crouch: 0, pitch: 0, fa: 0, fb: 0, la: 0, lb: 0, sx: 0, sy: 0, cen: [17, 46], fire: 0.35, visor: 0.2, rim: 0, core: 0 };
const P = (o: Partial<Pose>): Pose => ({ ...BASE, ...o });

function drawKnight(p: Pose): Frame {
  const f = new Frame(W, W);
  const hipX = 30 + p.bx, hipY = 41 + p.by + p.crouch * 4;
  const cs = Math.cos(p.pitch), sn = Math.sin(p.pitch);
  const T = (lx: number, ly: number): Pt => [hipX + lx * cs - ly * sn, hipY + lx * sn + ly * cs];
  const bsh = T(-5, -16);

  // chain + censer (behind)
  const hand: Pt = [lerp(bsh[0], p.cen[0], 0.35), lerp(bsh[1], p.cen[1], 0.35)];
  f.part((L) => {
    sCapsule(L, bsh[0], bsh[1], hand[0], hand[1], 2.6, 2.2, IRON_D, { bias: -0.1 });
    const n = 7;
    for (let i = 0; i <= n; i++) {
      const x = lerp(hand[0], p.cen[0], i / n), y = lerp(hand[1], p.cen[1], i / n) + Math.sin((i / n) * Math.PI) * 2;
      L.px(Math.round(x), Math.round(y), CHAIN[i % 2 ? 1 : 2]);
    }
  });
  const cage = f.part((L) => {
    sEllipse(L, p.cen[0], p.cen[1], 5, 5, IRON_D);
  });
  // fire inside the cage bars
  const fl = p.fire > 0.5 ? intent(p.fire) : heat(p.fire + 0.2);
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
    if (x * x + y * y > 10) continue;
    const bar = (x + 4) % 3 === 0;
    const px = Math.round(p.cen[0] + x), py = Math.round(p.cen[1] + y);
    if (!bar && cage.isSet(px, py)) f.glow(px, py, x * x + y * y < 3 ? (p.fire > 0.85 ? K('ember', 7) : fl[1]) : fl[0]);
  }
  // back leg
  f.part((L) => {
    const [ax, ay] = T(-4, 0); const fx = 25 + p.fb + p.bx * 0.5, fy = OY - p.lb;
    sCapsule(L, ax, ay, fx, fy - 2, 3.6, 3, IRON_D, { bias: -0.1 });
    sPoly(L, [[fx - 3, fy - 3], [fx + 4, fy - 3], [fx + 4, fy], [fx - 3, fy]], IRON_D);
  });
  // body: tabard + cuirass + back reactor
  const body = f.part((L) => {
    sPoly(L, [T(-7, 2), T(-8, -10), T(-5, -19), T(5, -19), T(8, -10), T(7, 2)], IRON, { bias: 0.06 });
    sPoly(L, [T(-5, -2), T(5, -2), T(6, 10), T(-6, 10)], CLOTH); // tabard
    sEllipse(L, ...T(-8, -13), 3.5, 5, IRON_D); // back reactor housing
  });
  if (p.core > 0) {
    const [rx, ry] = T(-9, -13);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = Math.round(rx + dx), y = Math.round(ry + dy);
      if (body.isSet(x, y)) f.glow(x, y, Math.abs(dy) + Math.abs(dx) <= 1 ? K('ember', 7) : heat(p.core * 0.8)[1]);
    }
  }
  // front leg
  f.part((L) => {
    const [ax, ay] = T(3, 0); const fx = 35 + p.fa + p.bx * 0.6, fy = OY - p.la;
    sCapsule(L, ax, ay, fx, fy - 2, 3.8, 3.2, IRON, { bias: 0.02 });
    sPoly(L, [[fx - 3, fy - 3], [fx + 5, fy - 3], [fx + 5, fy], [fx - 3, fy]], IRON);
  });
  // helm with exhaust crest
  const [hx, hy] = T(1, -22);
  f.part((L) => {
    sCapsule(L, hx - 2, hy - 3, hx - 6, hy - 12, 1.8, 1.2, IRON_D);
    sCapsule(L, hx, hy - 4, hx - 2, hy - 11, 1.6, 1.0, IRON_D);
    sPoly(L, [[hx - 4, hy - 4], [hx + 3, hy - 5], [hx + 5, hy + 2], [hx + 2, hy + 5], [hx - 4, hy + 4]], IRON, { bias: 0.1 });
  });
  const [, ve] = intent(p.visor);
  for (let i = 0; i < 3; i++) f.glow(Math.round(hx + 1 + i), Math.round(hy), ve);
  f.glow(Math.round(hx + 3), Math.round(hy) - 1, ve); f.glow(Math.round(hx + 3), Math.round(hy) + 1, intent(p.visor * 0.6)[1]);
  f.glow(Math.round(hx - 6), Math.round(hy - 12), heat(0.5)[1]);

  // shield: tall slab held in front (near side), swung aside in recover
  const aside = p.sAside ?? 0;
  const scx = hipX + 11 + p.sx + aside * 5, scy = hipY - 10 + p.sy + aside * 13;
  const sw = lerp(11, 9, aside), sh = lerp(17, 8, aside);
  const shield = f.part((L) => {
    const pts: Pt[] = [[scx - sw / 2, scy - sh], [scx + sw / 2, scy - sh + 1.5], [scx + sw / 2 + 0.5, scy + sh - 4], [scx, scy + sh], [scx - sw / 2, scy + sh - 3]];
    sPoly(L, pts, SHIELD, { bias: 0.05, facet: { x: 0.3, y: 0, z: 0.95, w: 0.6 } });
    // scored face lines + boss
    for (let k = -sh + 4; k < sh - 4; k += 5) L.px(Math.round(scx), Math.round(scy + k), SHIELD[0]);
    sEllipse(L, scx + 0.5, scy - 2, 1.6, 1.6, R(['bone', 2], ['bone', 4], ['bone', 5]));
  });
  // forge sigil burned into the shield face: emissive ember cross + slots (reads on dark floors)
  for (let k = -sh + 5; k < sh - 5; k++) { const x = Math.round(scx), y = Math.round(scy + k); if (shield.isSet(x, y) && Math.abs(k + 2) > 2) f.glow(x, y, heat(0.55)[1]); }
  for (let k = -3; k <= 3; k++) { const x = Math.round(scx + k), y = Math.round(scy - 6); if (shield.isSet(x, y)) f.glow(x, y, heat(0.6)[1]); }
  // bright rim on the shield's front (right) edge: the "this blocks" read
  for (let y = 0; y < W; y++) {
    let edge = -1;
    for (let x = W - 1; x >= 0; x--) if (shield.isSet(x, y)) { edge = x; break; }
    if (edge < 0) continue;
    if (p.rim > 0.1) f.glow(edge, y, intent(p.rim)[1]);
    else f.a.px(edge, y, K('bone', 4));
  }

  finish(f, { rim: K('ember', 4), rimGlow: true, shadow: { cx: 30 + p.bx, cy: OY, rx: 13, ry: 3 } });

  if (p.smear) {
    arcBand(f.e, hipX + 8, hipY - 14, 15, 20, -1.5, -1.5 + 2.3 * p.smear, K('crimson', 3), 0.9, true);
    arcBand(f.e, hipX + 8, hipY - 14, 18, 20, -1.5 + 1.1 * p.smear, -1.5 + 2.3 * p.smear, K('ember', 6), 0.9, true);
  }
  if (p.speed) for (let i = 0; i < 5; i++) {
    const y = 22 + i * 7, x0 = 6 + (i % 2) * 3;
    f.e.line(x0, y, x0 + 6 + p.speed * 4, y, i % 2 ? K('crimson', 3) : K('bone', 3));
  }
  if (p.blockSpark) {
    const ex = Math.round(scx + sw / 2 + 1);
    for (let i = 0; i < 6; i++) {
      const y = Math.round(scy - 8 + i * 3), d = 2 + ((i * 5) % 4) + p.blockSpark * 3;
      f.e.line(ex, y, ex + d, y - 2 + (i % 3), i % 2 ? K('ember', 7) : K('ember', 6));
      f.a.line(ex, y, ex + d, y - 2 + (i % 3), i % 2 ? K('ember', 7) : K('ember', 6));
    }
  }
  return f;
}

export function bakeCenserKnight(): BakedSheet {
  const idle: AnimDef = {
    frames: [0, 1, 2, 3].map((i) => drawKnight(P({ by: i > 1 ? 1 : 0, cen: [17 + Math.sin(i * 1.57) * 1.5, 46], fire: 0.35 + (i % 2) * 0.1 }))),
    dur: 180, loop: true,
  };
  const move: AnimDef = {
    frames: [0, 1, 2, 3, 4, 5].map((i) => {
      const ph = (i / 6) * Math.PI * 2, s = Math.sin(ph), c = Math.cos(ph);
      return drawKnight(P({ fa: s * 4, fb: -s * 4, la: Math.max(0, c) * 2, lb: Math.max(0, -c) * 2, by: Math.abs(c) > 0.8 ? 1 : 0, cen: [16 - s * 2, 46 + Math.abs(s)], sy: Math.abs(c) > 0.8 ? 1 : 0 }));
    }),
    dur: 110, loop: true, events: { 0: 'step', 3: 'step' },
  };
  // censer whirl: a circle overhead
  const whirl: Pt[] = [[12, 36], [14, 22], [24, 12], [36, 10]];
  const windup: AnimDef = {
    frames: whirl.map((c, i) => drawKnight(P({ cen: c, fire: 0.45 + i * 0.18, visor: 0.4 + i * 0.2, crouch: 0.2, pitch: -0.08 }))),
    dur: [120, 150, 160, 170], loop: false,
  };
  const attack: AnimDef = {
    frames: [
      drawKnight(P({ cen: [46, 14], fire: 1, visor: 1, pitch: 0.05 })),
      drawKnight(P({ cen: [55, 34], fire: 1, visor: 1, pitch: 0.2, crouch: 0.4, bx: 2, smear: 1 })),
      drawKnight(P({ cen: [50, 50], fire: 0.7, visor: 0.6, pitch: 0.2, crouch: 0.5, bx: 2, smear: 0.4 })),
    ],
    dur: [60, 80, 100], loop: false, events: { 1: 'active' },
  };
  const windup_charge: AnimDef = {
    frames: [0.3, 0.55, 0.8, 1].map((t, i) => drawKnight(P({ crouch: t, pitch: 0.12 * t, bx: -i, rim: t, visor: t, fa: 3, fb: -4, cen: [14, 50], sx: 1 }))),
    dur: [110, 130, 140, 140], loop: false,
  };
  const attack_charge: AnimDef = {
    frames: [0, 1, 2, 3].map((i) => drawKnight(P({ crouch: 0.7, pitch: 0.28, bx: 2, rim: 1, visor: 1, fa: i % 2 ? 5 : -2, fb: i % 2 ? -5 : 3, la: i % 2 ? 0 : 2, cen: [10, 48], sx: 2, speed: 1 }))),
    dur: 70, loop: true, events: { 0: 'active' },
  };
  const recover: AnimDef = {
    frames: [
      drawKnight(P({ sAside: 1, crouch: 0.6, pitch: 0.2, core: 1, visor: 0, cen: [44, 55], fire: 0.2 })),
      drawKnight(P({ sAside: 1, crouch: 0.5, pitch: 0.15, core: 1, visor: 0, by: 1, cen: [42, 55], fire: 0.15 })),
      drawKnight(P({ sAside: 0.7, crouch: 0.4, pitch: 0.1, core: 0.8, visor: 0.05, cen: [36, 54], fire: 0.2 })),
      drawKnight(P({ sAside: 0.3, crouch: 0.2, core: 0.3, visor: 0.1, cen: [24, 50], fire: 0.3 })),
    ],
    dur: [180, 180, 140, 110], loop: false,
  };
  // block: braced, shield rim flares and sparks fly off its face (bullets stopped)
  const block: AnimDef = {
    frames: [0, 1].map((i) => drawKnight(P({ crouch: 0.4, sx: 1, rim: 0.3 + i * 0.2, blockSpark: i, cen: [15, 50] }))),
    dur: 70, loop: true,
  };
  const hit: AnimDef = {
    frames: [
      hitSparks(drawKnight(P({ bx: -2, pitch: -0.12, sx: -1, visor: 0.4, cen: [14, 44] })), 30, 26, 5, true),
      hitSparks(drawKnight(P({ bx: -1, pitch: -0.05, visor: 0.3, cen: [15, 46] })), 30, 28, 6),
    ],
    dur: [80, 110], loop: false,
  };
  const fall = drawKnight(P({ sAside: 1, crouch: 1, pitch: 0.45, by: 3, core: 1, visor: 0, cen: [40, 56], fire: 0.1 }));
  const death: AnimDef = {
    frames: [
      hitSparks(drawKnight(P({ bx: -2, pitch: -0.2, sAside: 0.5, core: 1, visor: 0.5, cen: [12, 44] })), 26, 28, 9, true),
      fall,
      ...[0.1, 0.25, 0.4, 0.55, 0.72, 0.88, 1].map((t, i) => machineBurst(
        shatter(fall, t, { seed: 71, cell: 6, cx: 28, cy: 36, groundY: OY + 1, power: 14, lift: 8, dissolveFrom: 0.45, keepShadow: true }), 24, 30, i / 6, 72, 14, 22, OY)),
    ],
    dur: [100, 160, 70, 80, 90, 100, 120, 140, 160], loop: false,
  };
  return sideSheet('censer_knight', OX, OY, { idle, move, windup, attack, recover, hit, death, windup_charge, attack_charge, block });
}

export type { PixelCanvas };
