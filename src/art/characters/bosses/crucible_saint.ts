/**
 * crucible_saint — Ashkar boss (160×160, origin 80,150). Warden of the Ashkar Circuit gate core:
 * a colossal pontiff-machine — bell robe of foundry plate on the ground, a mitre crown, a broken
 * Circuit gate ring as its halo, a forge-hammer sceptre in the near hand and a molten crucible
 * cradled in the far arm. Its chest holds the GATE CORE behind iron ribs.
 *
 * Weak points (emissive): P1 — the crucible's molten surface flares during pour/rain; the chest
 * core glows through the rib gaps. P2 — ribs torn open: the gate core (cyan-white, the only bright
 * cyan on an enemy, allowed for weak points) is exposed in every P2 anim.
 */
import type { BakedSheet } from '@/shared/types';
import type { PixelCanvas } from '@/art/core/pixel';
import {
  Frame, R, K, sEllipse, sCapsule, sPoly, finish, sideSheet, intent, heat, arcBand, shatter, lerp,
  machineBurst, hitSparks, type AnimDef,
} from '../enemies/lib';

const W = 160, OX = 80, OY = 150;
const IRON = R(['ink', 2], ['ember', 1], ['bone', 3]);
const IRON_D = R(['ink', 1], ['ink', 3], ['ember', 0]);
const ROBE = R(['ink', 2], ['bone', 0], ['bone', 2]);
const GILT = R(['ember', 1], ['ember', 3], ['ember', 5]);       // tarnished brass trim
const BASALT = R(['ink', 1], ['ember', 0], ['ember', 2]);

type Pt = [number, number];
interface Pose {
  dx: number; dy: number;      // torso offset (lean/crouch)
  h1: number; h2: number;      // hammer arm angles
  hRot: number;                // hammer head direction (shaft angle)
  cru: Pt; tilt: number;       // crucible centre + tilt (radians, + pours forward)
  melt: number;                // crucible heat 0..1
  core: number;                // chest core 0..1
  halo: number;                // halo intent 0..1
  visor: number;
  p2: number;                  // 0 = phase 1, 1 = fully transformed
  slam?: number; pour?: number; rain?: number; runes?: number; volley?: number; sparks?: number;
  rise?: number;               // robe bob
  spin?: number;               // halo node rotation phase 0..1
}
const BASE: Pose = { dx: 0, dy: 0, h1: 1.0, h2: 0.4, hRot: -1.45, cru: [50, 86], tilt: 0, melt: 0.5, core: 0.3, halo: 0.1, visor: 0.25, p2: 0 };
const P = (o: Partial<Pose>): Pose => ({ ...BASE, ...o });

function drawSaint(p: Pose): Frame {
  const f = new Frame(W, W);
  const tx = 80 + p.dx, ty = 0 + p.dy;
  const S = (x: number, y: number): Pt => [x + p.dx, y + ty];

  // ---------------- halo: broken Circuit gate ring behind the head
  const [hcx, hcy] = S(80, 40);
  const ringCol = p.p2 > 0.5 ? [K('ember', 5), K('ember', 7)] : p.halo > 0.15 ? intent(p.halo) : [K('cyan', 0), K('cyan', 1)];
  if (p.p2 > 0.5) { arcBand(f.e, hcx, hcy, 30, 31.5, -3.6, 0.5, K('ember', 4)); arcBand(f.e, hcx, hcy, 23.5, 24.5, -3.6, 0.5, K('crimson', 4)); }
  f.part((L) => {
    arcBand(L, hcx, hcy, 25, 30, -3.6, 0.5, K('ink', 3));
    arcBand(L, hcx, hcy, 26, 29, -3.6, 0.5, K('steel', 0));
    if (p.p2 > 0.5) arcBand(L, hcx, hcy, 25, 30, -2.0, -1.5, K('ink', 0)); // the break widens in P2
  });
  for (let i = 0; i < 9; i++) {
    const a = -3.5 + ((i + (p.spin ?? 0)) % 9) * 0.48;
    if (p.p2 > 0.5 && a > -2.0 && a < -1.5) continue;
    const x = Math.round(hcx + Math.cos(a) * 27.5), y = Math.round(hcy + Math.sin(a) * 27.5);
    f.glow(x, y, ringCol[1]); f.glow(x + 1, y, ringCol[0]);
  }

  // ---------------- far arm + crucible
  const fsh = S(60, 60);
  const fel: Pt = [lerp(fsh[0], p.cru[0], 0.5) - 4, lerp(fsh[1], p.cru[1], 0.5) + 2];
  f.part((L) => {
    sCapsule(L, fsh[0], fsh[1], fel[0], fel[1], 6, 5, IRON_D, { bias: -0.1 });
    sCapsule(L, fel[0], fel[1], p.cru[0] + 6, p.cru[1] - 2, 5, 5.5, IRON_D, { bias: -0.1 });
  });
  const ct = p.tilt, cc = Math.cos(ct), cs2 = Math.sin(ct);
  const CR = (x: number, y: number): Pt => [p.cru[0] + x * cc - y * cs2, p.cru[1] + x * cs2 + y * cc];
  const bowl = f.part((L) => {
    sPoly(L, [CR(-16, -4), CR(16, -4), CR(13, 8), CR(6, 13), CR(-6, 13), CR(-13, 8)], BASALT, { bias: 0.05 });
    sPoly(L, [CR(-17, -6), CR(17, -6), CR(16, -2), CR(-16, -2)], GILT, { bias: 0.1 });
    if (p.p2 > 0.5) for (let k = 0; k < 8; k++) { const [x, y] = CR(-3 + (k % 3), 1 + k); L.px(Math.round(x), Math.round(y), K('ink', 1)); } // crack
  });
  // molten surface (weak point during pour/rain)
  const [, me] = heat(p.melt);
  for (let x = -15; x <= 15; x++) for (let y = -10; y <= -6; y++) {
    if (Math.abs(x) > 15 - Math.abs(y + 8) * 2.5) continue;
    const [px, py] = CR(x, y);
    f.glow(Math.round(px), Math.round(py), y <= -9 && Math.abs(x) < 7 ? heat(Math.min(1, p.melt + 0.3))[1] : me);
  }
  for (const dxp of [-9, 4]) for (let k = 0; k < 4; k++) { const [x, y] = CR(dxp, -1 + k); if (bowl.isSet(Math.round(x), Math.round(y))) f.glow(Math.round(x), Math.round(y), heat(p.melt * (1 - k * 0.2))[1]); }
  if (p.p2 > 0.5) for (let k = 0; k < 8; k++) { const [x, y] = CR(-3 + (k % 3), 1 + k); if (bowl.isSet(Math.round(x), Math.round(y))) f.glow(Math.round(x), Math.round(y), K('ember', 5)); }

  // ---------------- robe (bell of plate) with seams
  // tiered lames (bottom first so each upper lame overlaps the one below); molten light leaks from the gaps
  const LAMES: Array<[number, number, number, number]> = [[132, OY, 40, 36], [114, 134, 33, 29], [97, 116, 27, 23]];
  LAMES.forEach(([y0, y1, wb, wt], li) => {
    const yy0 = y0 + ty * (li === 0 ? 0.1 : li === 1 ? 0.4 : 0.8);
    if (p.p2 > 0.5 && li === 2) {
      // P2: the upper robe plates are SHED — a molten interior frame shows through
      const M = f.part((Lm) => sPoly(Lm, [[tx - wb, y1], [tx - wt, yy0], [tx + wt, yy0], [tx + wb, y1]], R(['ember', 2], ['ember', 3], ['ember', 4])));
      for (let y = Math.round(yy0); y < y1; y++) for (let x = Math.round(tx - wb); x <= tx + wb; x++) {
        if (!M.isSet(x, y)) continue;
        const rib = (x - Math.round(tx) + 60) % 7 < 2;
        if (rib) f.a.px(x, y, K('ink', 1)); else f.glow(x, y, (x + y) % 5 === 0 ? K('ember', 7) : K('ember', 5));
      }
      return;
    }
    f.part((Lr) => {
      sPoly(Lr, [[tx - wb, y1], [tx - wt, yy0], [tx + wt, yy0], [tx + wb, y1]], li === 2 ? ROBE : R(['ink', 1], ['ink', 3], ['ember', 0]), { bias: 0.08, k: 1.3 });
      for (let x = -wt + 1; x < wt; x++) { const xx = Math.round(tx + x), y = Math.round(yy0); if (Lr.isSet(xx, y)) Lr.px(xx, y, x < 0 ? K('bone', 3) : K('bone', 2)); if ((x + 40) % 7 === 0 && Lr.isSet(xx, y + 2)) Lr.px(xx, y + 2, K('bone', 4)); }
      for (const sx of [-0.55, -0.15, 0.25, 0.62]) for (let y = Math.round(yy0) + 3; y < y1 - 1; y++) {
        const k = (y - yy0) / (y1 - yy0), x = Math.round(tx + sx * lerp(wt, wb, k));
        if (Lr.isSet(x, y)) Lr.px(x, y, K('ink', 1));
      }
    });
    if (li > 0) for (let x = -wb + 2; x < wb - 2; x++) { const xx = Math.round(tx + x), y = Math.round(y1); if ((x * 7 + li * 3) % 9 < 6 && f.a.isSet(xx, y)) f.glow(xx, y, heat(0.45 + p.p2 * 0.35 + (x % 3 === 0 ? 0.15 : 0))[1]); }
  });
  // glowing vent slots on each lame + verdigris patina (hue variation)
  LAMES.forEach(([y0, y1, wb], li) => {
    const yc = Math.round((y0 + y1) / 2 + ty * 0.3);
    for (let v = -2; v <= 2; v++) { const xc = Math.round(tx + v * wb * 0.36 + (li % 2) * 4); for (let k = 0; k < 3; k++) if (f.a.isSet(xc + k, yc)) f.glow(xc + k, yc, heat(0.55 + p.p2 * 0.3 - (k === 1 ? 0 : 0.2))[1]); }
    for (let k = 0; k < 14; k++) { const x = Math.round(tx - wb + 4 + ((k * 37 + li * 11) % (wb * 2 - 8))), y = Math.round(y0 + 2 + ((k * 13) % Math.max(2, y1 - y0 - 4)) + ty * 0.3); if (f.a.isSet(x, y) && !f.e.isSet(x, y)) { f.a.px(x, y, K('teal', 2)); if (f.a.isSet(x + 1, y) && !f.e.isSet(x + 1, y)) f.a.px(x + 1, y, K('teal', 1)); } }
  });
  f.part((Lh) => { for (let x = -39; x < 39; x += 5) sPoly(Lh, [[tx + x, OY - 3], [tx + x + 4, OY - 3], [tx + x + 2, OY]], R(['ink', 1], ['ink', 3], ['ember', 0])); });
  // ---------------- torso (cuirass) + core ribs
  const [cx, cy] = S(80, 74);
  const torso = f.part((L) => {
    sPoly(L, [S(58, 96), S(55, 66), S(66, 50), S(94, 50), S(105, 66), S(102, 96)], IRON, { bias: 0.06 });
    sPoly(L, [S(56, 92), S(104, 92), S(102, 98), S(58, 98)], GILT, { bias: 0.1 });
    for (const [a, b] of [[S(58, 64), S(78, 58)], [S(82, 58), S(103, 64)], [S(57, 84), S(103, 84)]] as Array<[Pt, Pt]>) for (let k = 0; k <= 24; k++) { const x = Math.round(lerp(a[0], b[0], k / 24)), y = Math.round(lerp(a[1], b[1], k / 24)); if (L.isSet(x, y)) { L.px(x, y, K('bone', 3)); if (L.isSet(x, y + 1)) L.px(x, y + 1, K('ink', 1)); } if (k % 6 === 3 && L.isSet(x, y + 3)) L.px(x, y + 3, K('bone', 4)); }
    // plate splits (dark seam + lit lip under it) and a third shadow cluster on the right flank
    for (const [ax, ay, bx2, by2] of [[66, 52, 62, 92], [94, 52, 98, 92], [58, 74, 102, 74]] as Array<[number, number, number, number]>) {
      const [x0, y0] = S(ax, ay), [x1, y1] = S(bx2, by2); const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let k = 0; k <= n; k++) { const x = Math.round(lerp(x0, x1, k / n)), y = Math.round(lerp(y0, y1, k / n)); if (L.isSet(x, y)) L.px(x, y, K('ink', 1)); if (L.isSet(x + 1, y + 1)) L.px(x + 1, y + 1, K('bone', 2)); }
    }
    for (let y = 54; y < 92; y++) for (let x = 96; x < 105; x++) { const [px, py] = S(x, y); const rx = Math.round(px), ry = Math.round(py); if (L.isSet(rx, ry) && (x + y) % 2 === 0 || (L.isSet(rx, ry) && x > 99)) L.px(rx, ry, K('ember', 0)); }
    { const [a0, a1] = S(60, 70), [b0, b1] = S(64, 90); sCapsule(L, a0, a1, b0, b1, 1.4, 1.4, R(['ink', 1], ['ink', 3], ['steel', 0])); }
  });
  // core: a disc in the chest; ribs closed in P1, torn open in P2
  const coreR = 7 + p.p2 * 5;
  const coreCol = p.p2 > 0.5 ? [K('cyan', 3), K('cyan', 5)] : intent(Math.max(0.3, p.core));
  for (let y = -coreR; y <= coreR; y++) for (let x = -coreR; x <= coreR; x++) {
    const d = Math.hypot(x, y);
    if (d > coreR) continue;
    const xx = Math.round(cx + x), yy = Math.round(cy + y);
    if (!torso.isSet(xx, yy)) continue;
    const rib = p.p2 < 0.5 && ((d > coreR - 3.5 && d < coreR - 2.2) || ((Math.abs(x) < 1 || Math.abs(y) < 1) && d > 2.5));
    if (rib) f.a.px(xx, yy, x + y < 0 ? K('bone', 3) : IRON[1]);
    else if (d < coreR - 1.5) f.glow(xx, yy, d < 2.5 ? (p.p2 > 0.5 ? K('cyan', 5) : (p.core > 0.8 ? K('ember', 7) : coreCol[1])) : coreCol[d < 4.5 ? 1 : 0]);
    else f.a.px(xx, yy, K('ink', 1));
  }
  if (p.p2 > 0.5) {
    // torn rib flaps peeled outward (silhouette change)
    f.part((L) => {
      sPoly(L, [S(70, 66), S(64, 60), S(60, 80), S(68, 84)], IRON, { bias: 0.1 });
      sPoly(L, [S(90, 66), S(97, 58), S(101, 80), S(92, 84)], IRON, { bias: 0.1 });
    });
  }
  // hanging reliquary chains with ember lamps from the belt (break up the robe plane)
  for (const [cxo, len] of [[-16, 18], [0, 26], [14, 14]] as Array<[number, number]>) {
    const [x0, y0] = S(80 + cxo, 98);
    f.part((Lc) => { for (let k = 0; k < len; k++) { const xx = Math.round(x0 + Math.sin(k * 0.3) * 0.6); Lc.px(xx, Math.round(y0 + k), k % 3 === 0 ? K('bone', 4) : K('steel', 2)); if (k % 3 === 0) Lc.px(xx + 1, Math.round(y0 + k), K('steel', 1)); } sEllipse(Lc, x0, y0 + len + 2, 2.5, 3, R(['ink', 1], ['bone', 1], ['bone', 3])); });
    f.glow(Math.round(x0), Math.round(y0 + len + 2), heat(p.melt)[1]);
  }
  // shoulder finials (spiked)
  f.part((Lf) => { const [x, y] = S(58, 52); sPoly(Lf, [[x - 4, y + 2], [x + 3, y + 2], [x - 3, y - 9]], IRON, { bias: 0.15 }); });
  // ---------------- head: mask + mitre crown (split + burning in P2)
  const [hx, hy] = S(81, 44);
  f.part((L) => {
    sPoly(L, [S(72, 50), S(73, 38), S(81, 34), S(89, 38), S(90, 50), S(81, 54)], IRON, { bias: 0.08 });
    if (p.p2 < 0.5) {
      sPoly(L, [S(72, 38), S(74, 20), S(81, 10), S(88, 20), S(90, 38)], IRON, { bias: 0.15 });
      sPoly(L, [S(83, 16), S(88, 20), S(90, 38), S(84, 38)], R(['ink', 2], ['ember', 0], ['ember', 1])); // shadowed facet
      for (const yy of [22, 28]) for (let x = 73; x < 90; x++) { const [px, py] = S(x, yy); if (L.isSet(Math.round(px), Math.round(py))) L.px(Math.round(px), Math.round(py), K('ink', 1)); }
      sPoly(L, [S(72, 34), S(90, 34), S(90, 38), S(72, 38)], GILT);
    }
    else {
      sPoly(L, [S(71, 38), S(70, 18), S(76, 8), S(79, 36)], IRON, { bias: 0.15 });
      sPoly(L, [S(83, 36), S(86, 8), S(92, 18), S(91, 38)], IRON, { bias: 0.15 });
    }
  });
  if (p.p2 > 0.5) for (let y = 12; y < 36; y++) { const x = Math.round(hx - 0.5 + Math.sin(y * 0.7) * 1.2); f.glow(x, Math.round(y + ty), heat(1 - (36 - y) / 40)[1]); f.glow(x + 1, Math.round(y + ty), heat(0.7)[1]); }
  else for (let y = 18; y < 34; y += 3) f.glow(Math.round(hx), Math.round(y + ty), heat(0.4)[1]);
  const [, ve] = intent(p.visor);
  for (let i = 0; i < 7; i++) f.glow(Math.round(hx - 3 + i), Math.round(hy), ve);
  // circuit traces on the cuirass (dim cyan enemy tech) + ember rivet lights
  for (const [ax, ay, bx2, by2] of [[62, 70, 70, 70], [70, 70, 70, 64], [90, 70, 98, 70], [90, 70, 90, 86], [66, 86, 74, 86]] as Array<[number, number, number, number]>) {
    const [x0, y0] = S(ax, ay), [x1, y1] = S(bx2, by2);
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let k = 0; k <= n; k++) { const x = Math.round(lerp(x0, x1, k / n)), y = Math.round(lerp(y0, y1, k / n)); if (torso.isSet(x, y) && !f.e.isSet(x, y)) f.glow(x, y, k % 4 === 0 ? K('cyan', 1) : K('cyan', 0)); }
  }
  for (const [rx, ry] of [[61, 60], [99, 60], [66, 92], [94, 92], [80, 54]] as Pt[]) { const [x, y] = S(rx, ry); f.glow(Math.round(x), Math.round(y), heat(0.7)[1]); }
  // ---------------- near pauldron
  f.part((L) => { const [x, y] = S(101, 58); sEllipse(L, x, y, 10, 8, IRON, { bias: 0.1 }); sPoly(L, [[x - 9, y + 5], [x + 10, y + 5], [x + 9, y + 8], [x - 8, y + 8]], GILT); });
  // ---------------- near arm + hammer sceptre
  const nsh = S(102, 62);
  const nel: Pt = [nsh[0] + Math.cos(p.h1) * 15, nsh[1] + Math.sin(p.h1) * 15];
  const nwr: Pt = [nel[0] + Math.cos(p.h2) * 14, nel[1] + Math.sin(p.h2) * 14];
  const hdx = Math.cos(p.hRot), hdy = Math.sin(p.hRot);
  const head: Pt = [nwr[0] + hdx * 30, nwr[1] + hdy * 30];
  const hammer = (L: PixelCanvas) => {
    sCapsule(L, nwr[0] - hdx * 12, nwr[1] - hdy * 12, head[0], head[1], 2.4, 2.4, IRON_D);
    const ux = hdx, uy = hdy, vx = -uy, vy = ux;
    const pts: Pt[] = [[head[0] - vx * 13 - ux * 8, head[1] - vy * 13 - uy * 8], [head[0] + vx * 13 - ux * 8, head[1] + vy * 13 - uy * 8], [head[0] + vx * 11 + ux * 9, head[1] + vy * 11 + uy * 9], [head[0] - vx * 11 + ux * 9, head[1] - vy * 11 + uy * 9]];
    sPoly(L, pts, IRON, { bias: 0.1, round: 0.6 });
    sPoly(L, [[head[0] - vx * 10 - ux * 2, head[1] - vy * 10 - uy * 2], [head[0] + vx * 10 - ux * 2, head[1] + vy * 10 - uy * 2], [head[0] + vx * 10 + ux * 1, head[1] + vy * 10 + uy * 1], [head[0] - vx * 10 + ux * 1, head[1] - vy * 10 + uy * 1]], GILT);
  };
  f.part(hammer);
  f.part((L) => {
    sCapsule(L, nsh[0], nsh[1], nel[0], nel[1], 6.5, 5.5, IRON, { bias: 0.04 });
    sCapsule(L, nel[0], nel[1], nwr[0], nwr[1], 5.5, 6.5, IRON, { bias: 0.04 });
  });
  // hammer face glows with intent when charged
  if (p.halo > 0.4) {
    const ux = hdx, uy = hdy, vx = -uy, vy = ux;
    for (let k = -11; k <= 11; k++) f.glow(Math.round(head[0] + vx * k + ux * 8), Math.round(head[1] + vy * k + uy * 8), intent(p.halo)[1]);
  }

  finish(f, { rim: K('bone', 4), shadow: { cx: 80, cy: OY, rx: 44, ry: 7 } });

  // ---------------- FX layers (emissive, unoutlined)
  if (p.slam) {
    const gx = head[0], gy = OY - 2, s = p.slam;
    if (s < 0.5) { f.e.ellipse(gx, gy, 18, 5, K('ember', 6)); f.e.ellipse(gx, gy, 10, 3, K('ember', 7)); }
    const r = lerp(14, 46, s);
    arcBand(f.e, gx, gy, r - 3, r, 0, Math.PI * 2, s < 0.5 ? K('crimson', 5) : K('crimson', 3), 0.3);
    for (let i = 0; i < 10; i++) { const a = -Math.PI + (i / 9) * Math.PI; sCapsule(f.e, gx + Math.cos(a) * 8, gy + Math.sin(a) * 3, gx + Math.cos(a) * (14 + s * 18), gy + Math.sin(a) * (10 + s * 14) - 4, 2, 0.6, [K('ember', 5)]); }
  }
  if (p.pour) {
    const [lx, ly] = CR(15, -4);
    for (let y = Math.round(ly); y < OY; y++) {
      const w = 2 + (y - ly) * 0.05 * p.pour;
      for (let x = -w; x <= w; x++) f.glow(Math.round(lx + 2 + x + Math.sin(y * 0.4) * 0.8), y, Math.abs(x) < w - 1 ? K('ember', 6) : K('ember', 4));
    }
    f.e.ellipse(lx + 2, OY - 1, 10 * p.pour, 3, K('ember', 5));
  }
  if (p.rain) for (let i = 0; i < 7; i++) {
    const x = p.cru[0] - 30 + i * 10 + (i % 2) * 3, y = Math.max(4 + (i % 3) * 4, p.cru[1] - 6 - p.rain * (20 + (i * 13) % 24));
    f.a.disc(x, y, 3, K('ink', 0)); f.glow(Math.round(x), Math.round(y), K('ember', 6));
    f.e.disc(x, y, 2.2, K('ember', 5)); f.a.disc(x, y, 2.2, K('ember', 5)); f.e.px(Math.round(x), Math.round(y) - 1, K('crimson', 4));
  }
  if (p.runes) for (const [rx, r] of [[26, 14], [134, 14], [80, 18]] as Array<[number, number]>) {
    arcBand(f.e, rx, OY - 4, r - 1.5, r, 0, Math.PI * 2, intent(p.runes)[1], 0.35);
    if (p.runes > 0.7) arcBand(f.e, rx, OY - 4, r * 0.5 - 1, r * 0.5, 0, Math.PI * 2, intent(p.runes)[1], 0.35);
  }
  if (p.volley) {
    // bullet ring leaving the gate core: crimson/orange cores, ink outline (DIRECTION colour rule)
    const n = 12, rr = 12 + p.volley * 30;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.13;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.8;
      f.a.disc(x, y, 2.6, K('ink', 0)); f.a.disc(x, y, 1.8, K('ember', 5)); f.e.disc(x, y, 1.8, K('ember', 5)); f.glow(Math.round(x), Math.round(y), K('crimson', 5));
    }
    if (p.volley < 0.4) f.e.disc(cx, cy, 10, K('ember', 6));
  }
  if (p.sparks && p.sparks > 1) { f.e.disc(cx, cy, 6 + p.sparks * 3, K('ember', 6)); f.e.disc(cx, cy, 4 + p.sparks * 2, K('cyan', 5)); }
  return f;
}

let FORCE_P2 = 0;
export function bakeCrucibleSaint(): BakedSheet {
  FORCE_P2 = 0;
  const a1 = saintDefs();
  FORCE_P2 = 1;
  const a2 = saintDefs();
  FORCE_P2 = 0;
  const all: Record<string, AnimDef> = { ...a1 };
  // phase-2 variants: '<key>2' for every key (idle2/hit2 included) — the AI should prefer them in P2
  for (const [k, v] of Object.entries(a2)) if (!['death', 'phase2', 'idle2', 'hit2'].includes(k)) all[k + '2'] = v;
  all.idle2 = a1.idle2; all.hit2 = a1.hit2;
  return sideSheet('crucible_saint', OX, OY, all);
}

function saintDefs(): Record<string, AnimDef> {
  const D = (o: Partial<Pose>) => drawSaint(P({ ...o, p2: Math.max(o.p2 ?? 0, FORCE_P2) }));
  const idleSet = (p2: number): AnimDef => ({
    frames: [0, 1, 2, 3].map((i) => D({ p2, spin: i / 4, dy: i > 1 ? 1 : 0, melt: 0.45 + (i % 2) * 0.1, core: p2 ? 1 : 0.3 + (i % 2) * 0.1, h1: 1.0 + (i > 1 ? 0.04 : 0), halo: p2 ? 0.3 : 0.1 })),
    dur: 190, loop: true,
  });
  const idle = idleSet(0), idle2 = idleSet(1);
  const move: AnimDef = { frames: [0, 1, 2, 3].map((i) => D({ spin: i / 4, dy: [0, 2, 3, 1][i], dx: [0, 1, 1, 0][i], cru: [50, 86 + [0, 2, 3, 1][i]] })), dur: 160, loop: true, events: { 0: 'step', 2: 'step' } };
  // slam (900 ms windup): hammer raised overhead behind the halo
  const windup_slam: AnimDef = {
    frames: [
      D({ h1: 0.2, h2: -0.6, hRot: -1.2, halo: 0.3, visor: 0.4, dy: 1 }),
      D({ h1: -0.9, h2: -1.5, hRot: -2.2, halo: 0.5, visor: 0.6, dx: -2 }),
      D({ h1: -1.3, h2: -1.6, hRot: -2.2, halo: 0.75, visor: 0.85, dx: -3, dy: -2 }),
      D({ h1: -1.35, h2: -1.65, hRot: -2.25, halo: 0.95, visor: 1, dx: -4, dy: -3 }),
      D({ h1: -1.37, h2: -1.67, hRot: -2.27, halo: 1, visor: 1, dx: -4, dy: -3 }),
    ],
    dur: [150, 180, 190, 190, 200], loop: false,
  };
  const slamDown = { h1: 0.8, h2: 1.35, hRot: 1.5, dx: 4, dy: 6 };
  const attack_slam: AnimDef = {
    frames: [D({ h1: -0.4, h2: -0.1, hRot: 0.2, halo: 1, visor: 1, dx: 1 }), D({ ...slamDown, halo: 0.9, visor: 1, slam: 0.15 }), D({ ...slamDown, halo: 0.6, visor: 0.7, slam: 0.55 }), D({ ...slamDown, halo: 0.3, visor: 0.4, slam: 0.9 })],
    dur: [60, 90, 100, 130], loop: false, events: { 1: 'active' },
  };
  // pour: crucible swung forward and tipped; the molten stream is the active hit line
  const windup_pour: AnimDef = {
    frames: [D({ cru: [58, 82], tilt: 0.1, melt: 0.7, visor: 0.5 }), D({ cru: [70, 76], tilt: 0.2, melt: 0.85, visor: 0.75, halo: 0.4 }), D({ cru: [82, 72], tilt: 0.3, melt: 1, visor: 1, halo: 0.7 })],
    dur: [180, 200, 220], loop: false,
  };
  const attack_pour: AnimDef = {
    frames: [D({ cru: [96, 74], tilt: 0.7, melt: 1, visor: 1, pour: 0.5 }), D({ cru: [98, 74], tilt: 0.85, melt: 1, visor: 1, pour: 1 }), D({ cru: [98, 74], tilt: 0.85, melt: 0.9, visor: 0.9, pour: 1 }), D({ cru: [90, 76], tilt: 0.5, melt: 0.6, visor: 0.6, pour: 0.4 })],
    dur: [70, 120, 160, 120], loop: false, events: { 1: 'active' },
  };
  // summon: sceptre raised upright, halo + ground runes flare (husks climb from the runes)
  const windup_summon: AnimDef = {
    frames: [0.3, 0.6, 0.9].map((t) => D({ h1: -0.6 * t, h2: -1.4 * t - 0.2, hRot: -1.57, halo: t, visor: t, runes: t * 0.8 })),
    dur: [180, 200, 220], loop: false,
  };
  const attack_summon: AnimDef = {
    frames: [1, 0.8, 0.5].map((t, i) => D({ h1: -0.6, h2: -1.6, hRot: -1.57, halo: t, visor: t, runes: 1 - i * 0.2, dy: i ? 0 : 2 })),
    dur: [90, 160, 160], loop: false, events: { 0: 'active' },
  };
  // molten rain: crucible hoisted over the crown, globs flung skyward (grid lands later)
  const windup_molten_rain: AnimDef = {
    frames: [D({ cru: [56, 60], melt: 0.8, visor: 0.5 }), D({ cru: [64, 34], melt: 0.95, visor: 0.8, halo: 0.5, dy: 2 }), D({ cru: [72, 18], tilt: -0.15, melt: 1, visor: 1, halo: 0.8, dy: 3 })],
    dur: [200, 220, 240], loop: false,
  };
  const attack_molten_rain: AnimDef = {
    frames: [D({ cru: [74, 14], tilt: 0.2, melt: 1, visor: 1, halo: 1, rain: 0.2, dy: -2 }), D({ cru: [72, 16], tilt: 0.1, melt: 0.8, visor: 0.9, rain: 0.6 }), D({ cru: [66, 30], melt: 0.6, visor: 0.6, rain: 1 })],
    dur: [80, 120, 160], loop: false, events: { 0: 'active' },
  };
  // volley: gate-core bullet ring (bullet-pattern attacks); fire the pattern on 'active'
  const windup_volley: AnimDef = { frames: [0.4, 0.7, 1].map((t) => D({ core: t, visor: t, dx: -t * 2, dy: t * 2 })), dur: [150, 160, 170], loop: false };
  const attack_volley: AnimDef = { frames: [0.15, 0.5, 0.9].map((t) => D({ core: 1, visor: 1, volley: t, dx: 1 })), dur: [70, 90, 110], loop: false, events: { 0: 'active' } };
  const recover: AnimDef = {
    frames: [D({ ...slamDown, visor: 0, core: 0.8, melt: 0.3, dy: 7 }), D({ ...slamDown, visor: 0, core: 0.8, melt: 0.3, dy: 7 }), D({ h1: 0.9, h2: 1.4, hRot: 1.4, visor: 0.1, core: 0.5, dy: 3 }), D({ visor: 0.2 })],
    dur: [220, 220, 160, 120], loop: false,
  };
  const hit: AnimDef = { frames: [hitSparks(D({ dx: -2, visor: 0.6, sparks: 1 }), 84, 70, 3, true), D({ dx: -1, visor: 0.4 })], dur: [80, 120], loop: false };
  const hit2: AnimDef = { frames: [hitSparks(D({ p2: 1, core: 1, dx: -2, visor: 0.6 }), 80, 74, 4, true), D({ p2: 1, core: 1, dx: -1, visor: 0.4 })], dur: [80, 120], loop: false };
  // phase 2 transform: staggers, ribs tear open, crown splits, the core is laid bare
  const phase2: AnimDef = {
    frames: [
      hitSparks(D({ dx: -3, dy: 3, visor: 1, core: 1, halo: 0.6 }), 80, 74, 21, true),
      machineBurst(D({ dx: -2, dy: 5, visor: 1, core: 1, halo: 0.9, melt: 1, sparks: 3 }), 80, 74, 0.2, 22, 14, 30, OY),
      machineBurst(D({ p2: 1, dx: 0, dy: 4, visor: 1, core: 1, halo: 1, melt: 1, sparks: 2 }), 80, 70, 0.5, 23, 16, 34, OY),
      machineBurst(D({ p2: 1, dy: -2, visor: 1, core: 1, halo: 1, melt: 1 }), 80, 70, 0.8, 24, 16, 38, OY),
      D({ p2: 1, visor: 0.8, core: 1, halo: 0.5, melt: 0.8 }),
    ],
    dur: [160, 180, 200, 200, 260], loop: false,
  };
  // death: the core overloads, the body breaks into burning plate, the halo falls
  const last = D({ p2: 1, visor: 0, core: 1, halo: 1, melt: 1, dy: 6 });
  const death: AnimDef = {
    frames: [
      hitSparks(D({ p2: 1, dx: -3, visor: 1, core: 1, halo: 1 }), 80, 74, 31, true),
      machineBurst(last, 80, 74, 0.15, 32, 20, 40, OY),
      ...[0.1, 0.22, 0.35, 0.5, 0.65, 0.8, 0.92, 1].map((t, i) => machineBurst(
        shatter(last, t, { seed: 33, cell: 10, cx: 80, cy: 74, groundY: OY + 1, power: 30, lift: 16, dissolveFrom: 0.5, keepShadow: true }), 80, 74, 0.2 + i * 0.1, 34 + i, 18, 46, OY)),
    ],
    dur: [160, 200, 90, 90, 100, 110, 130, 150, 180, 220], loop: false,
  };
  return {
    idle, idle2, move, recover, hit, hit2, death, phase2,
    windup: windup_slam, attack: attack_slam,
    windup_slam, attack_slam, windup_pour, attack_pour, windup_summon, attack_summon,
    windup_molten_rain, attack_molten_rain, windup_volley, attack_volley,
  };
}

export type { PixelCanvas };
