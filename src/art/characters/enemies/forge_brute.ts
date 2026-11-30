/**
 * forge_brute — Ashkar heavy bruiser (64×64, origin 32,58).
 * A walking foundry: a barrel furnace torso behind riveted iron, colossal pauldrons, a small helm
 * sunk between them (crimson visor slit), twin smokestacks on the back, and two anvil-block fists
 * that hang near the ground. Silhouette: top-heavy trapezoid + stacks + huge fists = "bruiser".
 *
 * windup_slam (720 ms): both fists joined overhead, leaning back, fists heat to crimson.
 * attack_slam: fists crash down in front (active), ground burst + shock ring.
 * windup_sweep (600 ms): torso twists away, the lead fist cocked far behind the body, glowing.
 * attack_sweep: a 180° horizontal haymaker with a wide crimson smear (active), follow-through.
 * recover: fists planted, hunched, chest furnace VENTED OPEN — the emissive weak point.
 */
import type { BakedSheet } from '@/shared/types';
import type { PixelCanvas } from '@/art/core/pixel';
import {
  Frame, R, K, sEllipse, sCapsule, sPoly, finish, sideSheet, intent, heat, arcBand, shatter, lerp, clamp, machineBurst, hitSparks, type AnimDef,
} from './lib';

const W = 64, OX = 32, OY = 58;
const IRON = R(['ink', 2], ['ember', 1], ['bone', 3]);       // foundry iron: scorched, warm (Ashkar, not player steel)       // dark armour plate
const IRON_D = R(['ink', 1], ['ink', 3], ['bone', 1]);       // far-side / shadowed iron
const BELLY = R(['ink', 1], ['ink', 3], ['ember', 0]);        // furnace barrel
const HELM = R(['ember', 0], ['bone', 2], ['bone', 4]);
const STACK = R(['ink', 1], ['ink', 3], ['ink', 5]);
const SPEC = K('bone', 5);
const RUST = K('ember', 2);

type Pt = [number, number];
interface Pose {
  bx: number; by: number;
  crouch: number;          // 0..1
  pitch: number;           // torso pitch (+ forward)
  fa: number; fb: number;  // foot x offsets
  la: number; lb: number;  // foot lift
  // front arm: shoulder->elbow, elbow->wrist angles; back arm likewise
  a1: number; a2: number;
  b1: number; b2: number;
  frontBehind?: boolean;   // front arm drawn behind the torso (sweep windup)
  visor: number;           // intent 0..1
  furnace: number;         // furnace heat 0..1
  vent: number;            // chest grille open 0..1
  fistGlow: number;        // 0..1 crimson heat on the fists
  smoke?: number;          // stack smoke phase 0..1 (NaN none)
  slam?: number;           // ground impact 0..1
  sweep?: number;          // sweep smear 0..1
  shake?: number;
  sparks?: number;         // hit sparks
}
const BASE: Pose = {
  bx: 0, by: 0, crouch: 0, pitch: 0, fa: 0, fb: 0, la: 0, lb: 0,
  a1: 1.35, a2: 1.5, b1: 1.75, b2: 1.6, visor: 0.2, furnace: 0.4, vent: 0, fistGlow: 0,
};
const P = (o: Partial<Pose>): Pose => ({ ...BASE, ...o });

const TORSO: Pt[] = [[-10, 1], [-12, -7], [-10, -15], [-4, -19], [5, -19], [10, -15], [12, -7], [10, 1], [4, 4], [-5, 4]];

function drawBrute(p: Pose): Frame {
  const f = new Frame(W, W);
  const hipX = 31 + p.bx + (p.shake ?? 0), hipY = 44 + p.by + p.crouch * 3;
  const cs = Math.cos(p.pitch), sn = Math.sin(p.pitch);
  const T = (lx: number, ly: number): Pt => [hipX + lx * cs - ly * sn, hipY + lx * sn + ly * cs];
  const fsh = T(9, -14), bsh = T(-7, -15);
  const fel: Pt = [fsh[0] + Math.cos(p.a1) * 8, fsh[1] + Math.sin(p.a1) * 8];
  const fwr: Pt = [fel[0] + Math.cos(p.a2) * 8, fel[1] + Math.sin(p.a2) * 8];
  const bel: Pt = [bsh[0] + Math.cos(p.b1) * 8, bsh[1] + Math.sin(p.b1) * 8];
  const bwr: Pt = [bel[0] + Math.cos(p.b2) * 8, bel[1] + Math.sin(p.b2) * 8];

  const fist = (L: PixelCanvas, w: Pt, a: number, mat: string[], glow: number, far: boolean) => {
    // anvil block: 9 long x 8 wide, oriented along the forearm
    const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
    const c: Pt = [w[0] + ux * 3.5, w[1] + uy * 3.5];
    const hl = 4.6, hw = 4.2;
    const pts: Pt[] = [
      [c[0] - ux * hl - vx * hw, c[1] - uy * hl - vy * hw],
      [c[0] + ux * hl - vx * hw * 1.05, c[1] + uy * hl - vy * hw * 1.05],
      [c[0] + ux * hl + vx * hw * 1.05, c[1] + uy * hl + vy * hw * 1.05],
      [c[0] - ux * hl + vx * hw, c[1] - uy * hl + vy * hw],
    ];
    sPoly(L, pts, mat, { bias: far ? -0.1 : 0.06, round: 0.7 });
    // knuckle band: the striking face
    for (let k = -3; k <= 3; k++) {
      const x = Math.round(c[0] + ux * (hl - 1) + vx * k), y = Math.round(c[1] + uy * (hl - 1) + vy * k);
      if (L.isSet(x, y)) L.px(x, y, glow > 0 ? intent(glow)[0] : mat[0]);
    }
    // rivet spec
    L.px(Math.round(c[0] - ux * 1.5 - vx * 2), Math.round(c[1] - uy * 1.5 - vy * 2), far ? mat[2] : SPEC);
  };

  // --- back arm (far side)
  f.part((L) => {
    sCapsule(L, bsh[0], bsh[1], bel[0], bel[1], 3.6, 3.0, IRON_D, { bias: -0.15 });
    sCapsule(L, bel[0], bel[1], bwr[0], bwr[1], 3.2, 3.6, IRON_D, { bias: -0.15 });
  });
  f.part((L) => fist(L, bwr, p.b2, IRON_D, p.fistGlow * 0.6, true));
  // --- back leg
  f.part((L) => {
    const [ax, ay] = T(-5, 1);
    const fx = 25 + p.fb + p.bx * 0.4, fy = OY - p.lb;
    sCapsule(L, ax, ay, (ax + fx) / 2 - 1, (ay + fy) / 2, 4.2, 3.6, IRON_D, { bias: -0.15 });
    sCapsule(L, (ax + fx) / 2 - 1, (ay + fy) / 2, fx, fy - 2, 3.6, 3.4, IRON_D, { bias: -0.15 });
    sPoly(L, [[fx - 4, fy - 4], [fx + 4, fy - 4], [fx + 5, fy], [fx - 4, fy]], IRON_D, { bias: -0.1 });
  });
  // --- front arm when cocked behind the body
  const frontArm = (L: PixelCanvas) => {
    sCapsule(L, fsh[0], fsh[1], fel[0], fel[1], 4.0, 3.4, IRON, { bias: 0.02 });
    sCapsule(L, fel[0], fel[1], fwr[0], fwr[1], 3.4, 4.0, IRON, { bias: 0.02 });
    // forearm rust band
    const mx = Math.round(lerp(fel[0], fwr[0], 0.45)), my = Math.round(lerp(fel[1], fwr[1], 0.45));
    if (L.isSet(mx, my)) L.px(mx, my, RUST);
  };
  if (p.frontBehind) { f.part(frontArm); f.part((L) => fist(L, fwr, p.a2, IRON, p.fistGlow, false)); }
  // --- smokestacks
  f.part((L) => {
    const s1 = T(-8, -16), s1t = T(-10, -28), s2 = T(-3, -17), s2t = T(-4, -25);
    sCapsule(L, s1[0], s1[1], s1t[0], s1t[1], 2.2, 2.0, STACK);
    sCapsule(L, s2[0], s2[1], s2t[0], s2t[1], 1.8, 1.6, STACK);
    L.rect(Math.round(s1t[0]) - 2, Math.round(s1t[1]) - 1, 5, 2, K('ink', 4));
    L.rect(Math.round(s2t[0]) - 2, Math.round(s2t[1]) - 1, 4, 2, K('ink', 4));
  });
  // --- back pauldron
  f.part((L) => { const [x, y] = T(-6, -17); sEllipse(L, x, y, 6.5, 5.2, IRON_D, { bias: 0.05 }); });
  // --- torso (furnace barrel)
  const torso = f.part((L) => {
    sPoly(L, TORSO.map(([x, y]) => T(x, y)), BELLY, { bias: 0.05 });
    // riveted iron breastplate band across the top
    sPoly(L, [T(-10, -15), T(-4, -19), T(5, -19), T(10, -15), T(11, -11), T(-11, -11)], IRON, { bias: 0.1 });
    // belt
    sPoly(L, [T(-11, -2), T(11, -3), T(11, 0), T(-10, 1)], IRON_D);
    for (const [x, y] of [T(-6, -13), T(0, -13), T(6, -13)]) L.px(Math.round(x), Math.round(y), SPEC);
  });
  // furnace grille on the forward belly: slats over glowing coals; vent swings the slats open
  const [, fe] = heat(clamp(p.furnace + p.vent * 0.6, 0, 1));
  const [, fe2] = heat(clamp(p.furnace * 0.7 + p.vent * 0.5, 0, 1));
  for (let ly = -9; ly <= -3; ly++)
    for (let lx = 2; lx <= 9; lx++) {
      const [x, y] = T(lx, ly);
      const rx = Math.round(x), ry = Math.round(y);
      if (!torso.isSet(rx, ry)) continue;
      const slat = ((ly + 9) % 3 === 0);
      const open = p.vent > 0.5 ? (ly + 9) % 3 === 0 && lx > 7 : slat;
      if (open) f.a.px(rx, ry, ly === -9 ? IRON[2] : IRON[1]);
      else f.glow(rx, ry, (lx === 2 || lx === 9 || ly === -9 || ly === -3) ? fe2 : fe);
    }
  // vented: hatch swings out to the front (silhouette change on the belly) + weak point core
  if (p.vent > 0.5) {
    const [hx, hy] = T(11, -9);
    f.part((L) => sPoly(L, [[hx, hy - 1], [hx + 4, hy - 3], [hx + 4.5, hy + 4], [hx, hy + 6]], IRON, { bias: 0.1 }));
    const [cx, cy] = T(6, -6);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 5) f.glow(Math.round(cx) + dx, Math.round(cy) + dy, dx * dx + dy * dy <= 1 ? K('ember', 7) : K('ember', 6));
  }
  // --- front leg
  f.part((L) => {
    const [ax, ay] = T(4, 1);
    const fx = 36 + p.fa + p.bx * 0.6, fy = OY - p.la;
    sCapsule(L, ax, ay, (ax + fx) / 2 + 1, (ay + fy) / 2, 4.6, 3.8, IRON, { bias: 0.02 });
    sCapsule(L, (ax + fx) / 2 + 1, (ay + fy) / 2, fx, fy - 2, 3.8, 3.6, IRON, { bias: 0.02 });
    sPoly(L, [[fx - 4, fy - 4], [fx + 4, fy - 4], [fx + 6, fy], [fx - 4, fy]], IRON, { bias: 0.04 });
    // knee guard
    sEllipse(L, (ax + fx) / 2 + 1.5, (ay + fy) / 2 - 0.5, 3, 2.5, IRON, { bias: 0.2 });
  });
  // --- dormant Circuit sigil on the breastplate (dim cyan)
  { const [x, y] = T(-2, -14); for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) if (torso.isSet(Math.round(x) + dx, Math.round(y) + dy)) f.glow(Math.round(x) + dx, Math.round(y) + dy, K('cyan', dx + dy ? 0 : 1)); }
  // --- head: squat helm with visor slit
  const [hx, hy] = T(3.5, -20);
  f.part((L) => {
    sEllipse(L, hx, hy, 4.6, 4.2, HELM, { bias: 0.05 });
    sPoly(L, [[hx - 1, hy - 1.5], [hx + 5.5, hy - 1], [hx + 5, hy + 2.5], [hx, hy + 3.5]], HELM, { bias: -0.05 }); // faceplate
  });
  // interior detail clusters: dents + rivet pairs on the breastplate / belly
  for (const [lx, ly] of [[-6, -16], [-1, -17], [4, -16], [-8, -6], [-3, -4], [-9, -11]] as Array<[number, number]>) {
    const [x, y] = T(lx, ly); const rx = Math.round(x), ry = Math.round(y);
    if (torso.isSet(rx, ry) && !f.e.isSet(rx, ry) && !f.e.isSet(rx + 1, ry)) { f.a.px(rx, ry, K('ink', 2)); f.a.px(rx + 1, ry, K('bone', 3)); }
  }
  const [, ve] = intent(p.visor);
  // visor lens: a bright 2x2 sensor at the slit's front end
  f.glow(Math.round(hx + 3), Math.round(hy) - 1, ve); f.glow(Math.round(hx + 4), Math.round(hy) - 1, ve);
  for (let i = 0; i < 4; i++) f.glow(Math.round(hx + 1 + i), Math.round(hy + 0.5), i === 3 && p.visor < 0.5 ? intent(p.visor * 0.6)[1] : ve);
  if (p.visor > 0.7) f.glow(Math.round(hx + 4), Math.round(hy - 0.5), ve);
  // --- front pauldron (big, overlapping the head's back)
  f.part((L) => {
    const [x, y] = T(8, -16);
    sEllipse(L, x, y, 7.5, 6, IRON, { bias: 0.08 });
    // rim + rivets
    L.px(Math.round(x - 4), Math.round(y - 3), SPEC);
    L.px(Math.round(x + 1), Math.round(y - 5), SPEC);
    for (let k = -5; k <= 5; k++) { const xx = Math.round(x + k), yy = Math.round(y + 4.5 - Math.abs(k) * 0.25); if (L.isSet(xx, yy)) L.px(xx, yy, RUST); }
  });
  // --- front arm (near side)
  if (!p.frontBehind) { f.part(frontArm); f.part((L) => fist(L, fwr, p.a2, IRON, p.fistGlow, false)); }
  // fist heat glow (emissive knuckles)
  if (p.fistGlow > 0.25) {
    for (const [w, a, s] of [[fwr, p.a2, 1], [bwr, p.b2, 0.6]] as Array<[Pt, number, number]>) {
      const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
      for (let k = -3; k <= 3; k++) {
        const x = Math.round(w[0] + ux * 7.1 + vx * k), y = Math.round(w[1] + uy * 7.1 + vy * k);
        if (f.a.isSet(x, y) && (s === 1 || !p.frontBehind)) f.glow(x, y, intent(p.fistGlow * s)[1]);
      }
    }
  }
  // molten seams along the plate joins (emissive): break up overlapping brutes and say 'Ashkar'
  for (const [a, b] of [[T(-11, -11), T(11, -11)], [T(-10, -2), T(10, -3)]] as Array<[Pt, Pt]>)
    for (let k = 0; k <= 22; k++) {
      const x = Math.round(lerp(a[0], b[0], k / 22)), y = Math.round(lerp(a[1], b[1], k / 22));
      if (torso.isSet(x, y) && f.a.get(x, y) === torso.get(x, y) && (k % 5 !== 2)) f.glow(x, y, heat(0.35 + p.furnace * 0.3)[1]);
    }
  // stack embers
  const s1t = T(-10, -29), s2t = T(-4, -26);
  f.glow(Math.round(s1t[0]), Math.round(s1t[1]) + 1, heat(p.furnace * 0.8)[1]);
  f.glow(Math.round(s2t[0]), Math.round(s2t[1]) + 1, heat(p.furnace * 0.6)[1]);

  finish(f, { rim: K('ember', 4), rimGlow: true, shadow: { cx: 31 + p.bx * 0.8, cy: OY, rx: 15, ry: 3.5 } });

  // smoke (drawn after outline: soft puffs, not part of the silhouette)
  if (p.smoke !== undefined && !isNaN(p.smoke)) {
    for (let i = 0; i < 3; i++) {
      const t = (p.smoke + i / 3) % 1;
      const x = s1t[0] - 1 - t * 4 + i, y = s1t[1] - 3 - t * 9;
      sEllipse(f.a, x, y, 1.6 + t * 1.6, 1.3 + t * 1.2, R(['ink', 2], ['ink', 3], ['ink', 4]), { mask: (xx, yy) => !f.a.isSet(xx, yy) });
    }
  }
  // slam impact: ground burst under the fists + expanding shock ring (emissive)
  if (p.slam) {
    const gx = fwr[0] + 4, gy = OY - 1;
    const s = p.slam;
    if (s < 0.5) {
      f.e.ellipse(gx, gy - 1, 7, 3, K('ember', 6));
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI + (i / 6) * Math.PI;
        sCapsule(f.e, gx + Math.cos(a) * 5, gy + Math.sin(a) * 2, gx + Math.cos(a) * 12, gy + Math.sin(a) * 9 - 2, 1.4, 0.4, [K('ember', 5)]);
      }
    }
    const r = lerp(9, 22, s);
    arcBand(f.e, gx - 2, gy, r - 2, r, 0, Math.PI * 2, s < 0.5 ? K('crimson', 5) : K('crimson', 3), 0.32);
    // rock chips
    for (let i = 0; i < 6; i++) {
      const a = -0.3 - i * 0.5;
      const d = 4 + s * 12;
      const x = gx + Math.cos(a) * d, y = gy - Math.abs(Math.sin(a)) * d * 0.8 + s * s * 10;
      if (y < OY + 2) f.a.rect(Math.round(x), Math.round(y), 2, 2, K('steel', 0));
    }
  }
  if (p.sweep) {
    const s = p.sweep;
    const [cx, cy] = fsh;
    arcBand(f.e, cx - 2, cy + 6, 18, 25, -2.2, -2.2 + 3.2 * s, K('crimson', 3), 0.75, true);
    arcBand(f.e, cx - 2, cy + 6, 22, 25, -2.2 + 1.6 * s, -2.2 + 3.2 * s, K('crimson', 5), 0.75, true);
  }
  if (p.sparks) {
    for (let i = 0; i < 6; i++) {
      const a = -2.4 + i * 0.35;
      const d = 6 + p.sparks * 6 + (i % 2) * 2;
      const [x, y] = T(4, -12);
      f.e.px(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d), i % 2 ? K('ember', 6) : K('ember', 7));
    }
  }
  return f;
}

export function bakeForgeBrute(): BakedSheet {
  const idle: AnimDef = {
    frames: [
      drawBrute(P({ smoke: 0 })),
      drawBrute(P({ smoke: 0.25, by: 0, furnace: 0.5, a1: 1.38, b1: 1.78 })),
      drawBrute(P({ smoke: 0.5, by: 1, furnace: 0.55, a1: 1.42, a2: 1.55, b1: 1.8 })),
      drawBrute(P({ smoke: 0.75, by: 1, furnace: 0.45, a1: 1.38, b1: 1.78 })),
    ],
    dur: [200, 180, 200, 180], loop: true,
  };
  // heavy stomp: 6 frames, big vertical bob on contact
  const move: AnimDef = {
    frames: [0, 1, 2, 3, 4, 5].map((i) => {
      const ph = (i / 6) * Math.PI * 2;
      const s = Math.sin(ph), c = Math.cos(ph);
      return drawBrute(P({
        fa: s * 4, fb: -s * 4, la: Math.max(0, c) * 3, lb: Math.max(0, -c) * 3,
        by: Math.abs(c) > 0.8 ? 1 : 0, pitch: 0.06,
        a1: 1.35 - s * 0.25, a2: 1.5 - s * 0.2, b1: 1.75 + s * 0.25, b2: 1.6 + s * 0.2,
        smoke: i / 6, furnace: 0.45,
      }));
    }),
    dur: 120, loop: true, events: { 0: 'step', 3: 'step' },
  };
  // slam windup 720 ms: rear back, fists joined overhead, crimson builds
  const wSlam = [
    P({ pitch: -0.05, crouch: 0.3, a1: -0.2, a2: -0.9, b1: 0.2, b2: -0.6, visor: 0.4, fistGlow: 0.2, furnace: 0.5 }),
    P({ pitch: -0.15, crouch: 0.1, by: -1, a1: -1.4, a2: -1.7, b1: -1.0, b2: -1.5, visor: 0.55, fistGlow: 0.4, furnace: 0.6 }),
    P({ pitch: -0.22, by: -2, a1: -1.45, a2: -1.0, b1: -1.6, b2: -1.15, visor: 0.75, fistGlow: 0.6, furnace: 0.7 }),
    P({ pitch: -0.25, by: -2, a1: -1.45, a2: -1.0, b1: -1.7, b2: -1.1, visor: 0.9, fistGlow: 0.8, furnace: 0.8, shake: 1 }),
    P({ pitch: -0.26, by: -2, a1: -1.45, a2: -1.0, b1: -1.72, b2: -1.08, visor: 1, fistGlow: 1, furnace: 0.9, shake: -1 }),
  ];
  const windup_slam: AnimDef = { frames: wSlam.map(drawBrute), dur: [120, 150, 150, 150, 150], loop: false };
  const attack_slam: AnimDef = {
    frames: [
      drawBrute(P({ pitch: 0.1, crouch: 0.3, a1: -0.6, a2: -0.1, b1: -0.4, b2: 0.0, visor: 1, fistGlow: 1, furnace: 0.9 })),
      drawBrute(P({ pitch: 0.38, crouch: 1, bx: 2, a1: 0.55, a2: 1.15, b1: 0.75, b2: 1.25, visor: 1, fistGlow: 0.8, furnace: 1, slam: 0.15, fa: 3 })),
      drawBrute(P({ pitch: 0.4, crouch: 1, bx: 2, a1: 0.55, a2: 1.15, b1: 0.75, b2: 1.25, visor: 0.7, fistGlow: 0.5, furnace: 0.9, slam: 0.55, fa: 3 })),
      drawBrute(P({ pitch: 0.4, crouch: 1, bx: 2, a1: 0.55, a2: 1.15, b1: 0.75, b2: 1.25, visor: 0.5, fistGlow: 0.3, furnace: 0.8, slam: 0.9, fa: 3 })),
    ],
    dur: [50, 80, 90, 110], loop: false, events: { 1: 'active' },
  };
  // sweep windup 600 ms: twist away, lead fist cocked far behind, glowing
  const windup_sweep: AnimDef = {
    frames: [
      drawBrute(P({ pitch: -0.05, a1: 2.2, a2: 2.0, b1: 2.2, b2: 1.9, visor: 0.4, fistGlow: 0.3, frontBehind: true, bx: -1 })),
      drawBrute(P({ pitch: -0.1, crouch: 0.4, a1: 2.6, a2: 2.5, b1: 2.5, b2: 2.2, visor: 0.6, fistGlow: 0.55, frontBehind: true, bx: -2, fa: 2 })),
      drawBrute(P({ pitch: -0.12, crouch: 0.6, a1: 2.8, a2: 2.75, b1: 2.6, b2: 2.3, visor: 0.85, fistGlow: 0.8, frontBehind: true, bx: -3, fa: 3, shake: 1 })),
      drawBrute(P({ pitch: -0.12, crouch: 0.6, a1: 2.85, a2: 2.8, b1: 2.62, b2: 2.32, visor: 1, fistGlow: 1, frontBehind: true, bx: -3, fa: 3, shake: -1 })),
    ],
    dur: [120, 160, 160, 160], loop: false,
  };
  const attack_sweep: AnimDef = {
    frames: [
      drawBrute(P({ pitch: 0.05, crouch: 0.5, a1: 1.6, a2: 1.2, b1: 2.4, b2: 2.2, visor: 1, fistGlow: 1, bx: 0, fa: 3 })),
      drawBrute(P({ pitch: 0.15, crouch: 0.5, a1: 0.15, a2: 0.05, b1: 2.6, b2: 2.4, visor: 1, fistGlow: 0.9, bx: 2, fa: 4, sweep: 1 })),
      drawBrute(P({ pitch: 0.2, crouch: 0.6, a1: -0.5, a2: -0.8, b1: 2.5, b2: 2.3, visor: 0.7, fistGlow: 0.5, bx: 2, fa: 4, sweep: 0.5 })),
      drawBrute(P({ pitch: 0.15, crouch: 0.4, a1: 0.6, a2: 1.0, b1: 2.0, b2: 1.8, visor: 0.4, fistGlow: 0.2, bx: 1, fa: 2 })),
    ],
    dur: [60, 80, 90, 120], loop: false, events: { 1: 'active' },
  };
  // recover ~780 ms: fists planted, hunched, furnace vented — the weak point is exposed
  const recover: AnimDef = {
    frames: [
      drawBrute(P({ pitch: 0.4, crouch: 1, bx: 2, a1: 0.7, a2: 1.3, b1: 0.9, b2: 1.35, visor: 0.05, furnace: 0.9, vent: 1, smoke: 0.1 })),
      drawBrute(P({ pitch: 0.38, crouch: 1, bx: 2, by: 1, a1: 0.72, a2: 1.32, b1: 0.92, b2: 1.37, visor: 0, furnace: 1, vent: 1, smoke: 0.35 })),
      drawBrute(P({ pitch: 0.36, crouch: 1, bx: 2, a1: 0.72, a2: 1.32, b1: 0.92, b2: 1.37, visor: 0, furnace: 0.9, vent: 1, smoke: 0.6 })),
      drawBrute(P({ pitch: 0.2, crouch: 0.6, bx: 1, a1: 1.0, a2: 1.4, b1: 1.3, b2: 1.5, visor: 0.05, furnace: 0.7, vent: 0.6, smoke: 0.85 })),
      drawBrute(P({ pitch: 0.06, crouch: 0.2, a1: 1.3, a2: 1.5, b1: 1.7, b2: 1.6, visor: 0.15, furnace: 0.5, vent: 0 })),
    ],
    dur: [180, 180, 180, 130, 110], loop: false,
  };
  const hit: AnimDef = {
    frames: [
      drawBrute(P({ pitch: -0.1, bx: -1, a1: 1.6, a2: 1.8, b1: 2.0, b2: 1.9, visor: 0.5, sparks: 0.3 })),
      drawBrute(P({ pitch: -0.04, a1: 1.45, a2: 1.6, b1: 1.85, b2: 1.7, visor: 0.3, sparks: 1 })),
    ],
    dur: [80, 120], loop: false,
  };
  hit.frames = hit.frames.map((fr, i) => hitSparks(fr, 36, 30, 11 + i, true));
  // death: staggers, drops to its knees, the furnace bursts and the iron falls apart
  const kneel = drawBrute(P({ pitch: 0.5, crouch: 1, by: 4, bx: 2, a1: 1.3, a2: 1.6, b1: 1.4, b2: 1.6, visor: 0, furnace: 1, vent: 1, fa: 2, fb: -2 }));
  const death: AnimDef = {
    frames: [
      drawBrute(P({ pitch: -0.2, bx: -2, a1: 2.0, a2: 2.2, b1: 2.3, b2: 2.2, visor: 0.6, furnace: 1, sparks: 0.6 })),
      drawBrute(P({ pitch: 0.2, crouch: 0.8, by: 2, a1: 1.4, a2: 1.7, b1: 1.6, b2: 1.8, visor: 0.2, furnace: 1, vent: 1, smoke: 0.3 })),
      kneel,
      ...[0.08, 0.2, 0.34, 0.5, 0.66, 0.82, 1].map((t) => shatter(kneel, t, { seed: 91, cell: 6, cx: 34, cy: 38, groundY: OY + 1, power: 14, lift: 8, dissolveFrom: 0.4, keepShadow: true })),
    ],
    dur: [100, 120, 160, 70, 80, 90, 100, 120, 140, 160], loop: false,
  };
  death.frames = death.frames.map((fr, i) => i >= 3 ? machineBurst(fr, 34, 36, (i - 3) / 6, 93, 16, 24, OY) : fr);
  return sideSheet('forge_brute', OX, OY, {
    idle, move,
    windup: windup_slam, attack: attack_slam, recover, hit, death,
    windup_slam, attack_slam, windup_sweep, attack_sweep,
  });
}
