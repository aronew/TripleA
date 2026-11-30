/**
 * Prop sprite library. All props: 1px ink[0] outline, upper-left light, origin = south-centre of the
 * footprint (feet point). Tall props y-sort; flat props bake into the ground.
 */
import type { BiomeId, LightDef } from '@/shared/types';
import { Buf } from './buf';
import { pc, shade, darken, dith, type Col } from './pal';
import { hash2, vnoise } from './noise';

export interface RawPropAnim { x: number; y: number; w: number; h: number; frames: Buf[]; em: Array<Buf | null>; frameMs: number }
export interface RawProp {
  buf: Buf; em: Buf | null; ox: number; oy: number;
  footprint: { w: number; h: number }; tall: boolean;
  lights: LightDef[]; anims: RawPropAnim[];
  shadow?: { dx: number; dy: number; rx: number; ry: number };
  sortInset?: number;
}

const K = pc;
const OUT = K('ink', 0);

interface Mat { top: Col; hi: Col; face: Col; dark: Col; acc: Col; glow: Col; glowL: number }
function mat(b: BiomeId): Mat {
  switch (b) {
    case 'ashkar': return { top: K('steel', 0), hi: K('steel', 1), face: K('ink', 4), dark: K('ink', 2), acc: K('teal', 2), glow: K('ember', 5), glowL: 0xf5822a };
    case 'ulun': return { top: K('teal', 4), hi: K('teal', 5), face: K('teal', 2), dark: K('teal', 1), acc: K('bone', 3), glow: K('cyan', 3), glowL: 0x1fa3c2 };
    case 'verge': return { top: K('bone', 4), hi: K('bone', 5), face: K('bone', 2), dark: K('bone', 1), acc: K('void', 3), glow: K('crimson', 4), glowL: 0xb7243a };
    case 'hub': return { top: K('steel', 1), hi: K('steel', 2), face: K('ink', 5), dark: K('ink', 3), acc: K('ember', 2), glow: K('ember', 5), glowL: 0xffb45c };
    default: return { top: K('steel', 2), hi: K('steel', 3), face: K('steel', 0), dark: K('ink', 4), acc: K('ember', 2), glow: K('cyan', 2), glowL: 0x4fd2e6 };
  }
}

/** 3/4 box: top (th tall) over face (fh tall), at x,y top-left. Lit from the upper left. */
function box(g: Buf, x: number, y: number, w: number, th: number, fh: number, m: Mat) {
  for (let j = 0; j < th; j++) for (let i = 0; i < w; i++) g.set(x + i, y + j, j === 0 || i === 0 ? m.hi : i === w - 1 ? darken(m.top, 1) : m.top);
  for (let j = 0; j < fh; j++) for (let i = 0; i < w; i++) {
    let c = i === 0 ? shade(m.face, 1) : i === w - 1 ? m.dark : m.face;
    if (j === 0) c = m.dark;
    if (j > fh * 0.6) c = dith(i, j, c, m.dark, (j - fh * 0.6) / (fh * 0.4) * 0.6);
    g.set(x + i, y + th + j, c);
  }
}

function flame(w: number, h: number, frames: number, warm = true): { frames: Buf[]; em: Buf[] } {
  const fr: Buf[] = [], em: Buf[] = [];
  const ramp = warm ? 'ember' : 'cyan';
  for (let f = 0; f < frames; f++) {
    const g = new Buf(w, h), e = new Buf(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = 1 - y / h; // 1 at bottom? y=0 top
      const wob = Math.sin(y * 0.7 + f * 1.6) * 1.2;
      const half = (w / 2 - 0.5) * Math.pow(y / h, 0.7);
      const d = Math.abs(x - w / 2 + 0.5 - wob * t);
      if (d > half) continue;
      if (hash2(x, y, f + 3) > 0.92 && y < h / 2) continue;
      const core = d < half * 0.45 && y > h * 0.45;
      const c = core ? K(ramp, warm ? 7 : 5) : y > h * 0.5 ? K(ramp, warm ? 5 : 3) : K(ramp, warm ? 4 : 2);
      g.set(x, y, c); e.set(x, y, c);
    }
    fr.push(g); em.push(e);
  }
  return { frames: fr, em };
}

function finish(g: Buf, em: Buf | null, ox: number, oy: number, fw: number, fh: number, tall: boolean, extra: Partial<RawProp> = {}): RawProp {
  if (tall) g.outline(OUT);
  return { buf: g, em: em && !em.isEmpty() ? em : null, ox, oy, footprint: { w: fw, h: fh }, tall, lights: [], anims: [], ...extra };
}

const L = (x: number, y: number, radius: number, color: number, intensity: number, flicker = 0): LightDef => ({ x, y, radius, color, intensity, flicker });

type Maker = (v: number, b: BiomeId, m: Mat) => RawProp;

const MAKERS: Record<string, Maker> = {
  pillar(v, b, m) {
    const g = new Buf(18, 52), e = new Buf(18, 52);
    box(g, 1, 1, 16, 6, 4, m); // capital
    for (let y = 11; y < 46; y++) for (let x = 3; x < 15; x++) {
      const u = x - 3;
      let c = u < 2 ? m.hi : u < 5 ? m.top : u < 9 ? m.face : m.dark;
      if ((y - 11) % 9 === 0) c = darken(c, 1);
      if (b === 'ulun' && hash2(x, y, 4) > 0.8 && y > 34) c = K('teal', 5);
      if (b === 'verge' && (y === 20 || y === 21) ) c = u < 6 ? m.acc : darken(m.acc, 1);
      if (b === 'ashkar' && y > 38 && x === 8 + ((y >> 1) & 1)) { c = K('ember', 3); e.set(x, y, K('ember', 2)); }
      if (b === 'lab' && y === 24 && u > 1 && u < 10) { c = K('steel', 4); e.set(x, y, K('steel', 2)); }
      g.set(x, y, c);
    }
    box(g, 1, 45, 16, 3, 4, m); // plinth
    if (v & 1) for (let i = 0; i < 6; i++) g.set(3 + Math.floor(hash2(i, v, 2) * 12), 12 + Math.floor(hash2(v, i, 3) * 30), darken(m.face, 2));
    return finish(g, e, 9, 51, 1, 1, true, { shadow: { dx: 5, dy: -3, rx: 9, ry: 4 }, sortInset: 2 });
  },
  monolith(v, b, m) {
    const w = 30, h = 70;
    const g = new Buf(w + 2, h + 2), e = new Buf(w + 2, h + 2);
    const pts: Array<[number, number]> = [[4, 6], [12, 1], [24, 3], [28, 12], [28, h - 2], [2, h - 2], [2, 14]];
    g.poly(pts.map(([x, y]) => [x + 1, y + 1]), m.face);
    for (let y = 0; y < h + 2; y++) for (let x = 0; x < w + 2; x++) {
      if (!g.get(x, y)) continue;
      let c = x < 8 ? m.top : x < 18 ? m.face : m.dark;
      if (y < 12 && x < 22) c = m.hi;
      if (y > h - 12) c = dith(x, y, c, m.dark, 0.5);
      if (Math.abs(x - 15) < 5 && y > 18 && y < 50 && ((y >> 2) & 1) && x % 3 === 0) { // carved glyph column
        c = b === 'ulun' ? K('cyan', 1) : b === 'verge' ? K('void', 3) : K('ember', 3);
        e.set(x, y, b === 'verge' ? K('void', 2) : b === 'ulun' ? K('cyan', 1) : K('ember', 2));
      }
      g.set(x, y, c);
    }
    if (b === 'ashkar') for (let y = 8; y < h - 4; y++) { const x = 24 + Math.round(Math.sin(y * 0.3) * 1.5); g.set(x, y, K('ember', 3)); e.set(x, y, K('ember', 2)); }
    return finish(g, e, 16, h, 2, 1, true, { shadow: { dx: 8, dy: -3, rx: 18, ry: 6 }, sortInset: 3, lights: [L(0, -30, 56, m.glowL, 0.45, 0.1)] });
  },
  statue(v, b, m) {
    const g = new Buf(30, 58), e = new Buf(30, 58);
    box(g, 2, 42, 26, 5, 9, m); // pedestal
    // hooded robed figure, hands clasped around an orb
    g.poly([[15, 4], [21, 10], [23, 40], [7, 40], [9, 10]], m.face);
    g.poly([[15, 4], [19, 9], [19, 40], [9, 40], [10, 10]], m.top);
    g.ellipse(15, 9, 5, 5, m.hi); g.ellipse(15, 10, 3, 3, m.dark);
    g.ellipse(15, 26, 4, 4, m.glow); e.ellipse(15, 26, 2.5, 2.5, m.glow);
    g.line(9, 18, 15, 24, m.dark); g.line(21, 18, 15, 24, m.dark);
    if (v & 1) g.line(20, 6, 23, 18, darken(m.face, 2));
    return finish(g, e, 15, 57, 2, 1, true, { shadow: { dx: 7, dy: -3, rx: 15, ry: 5 }, sortInset: 3, lights: [L(0, -30, 48, m.glowL, 0.5, 0.08)] });
  },
  brazier(v, b, m) {
    const g = new Buf(18, 22);
    // bowl on tripod
    g.line(4, 21, 7, 11, m.dark); g.line(14, 21, 11, 11, m.dark); g.line(9, 21, 9, 12, m.face);
    g.ellipse(9, 9, 8, 3.5, m.face); g.hline(2, 16, 9, m.hi); g.ellipse(9, 8, 6, 2, K('ink', 1));
    for (let x = 4; x < 15; x++) g.set(x, 8, K('ember', 4));
    box(g, 3, 15, 12, 3, 4, m); // plinth: lit top + south face
    const em = new Buf(18, 22); for (let x = 4; x < 15; x++) em.set(x, 8, K('ember', 4));
    const f = flame(10, 14, 4, b !== 'ulun');
    const p = finish(g, em, 9, 21, 1, 1, true, { shadow: { dx: 4, dy: -2, rx: 7, ry: 3 } });
    p.anims.push({ x: -5, y: -21 - 6, w: 10, h: 14, frames: f.frames, em: f.em, frameMs: 90 });
    p.lights.push(L(0, -14, 84, b === 'ulun' ? 0x4fd2e6 : 0xf5822a, 1.1, 0.3));
    return p;
  },
  console(v, b, m) {
    const g = new Buf(20, 24), e = new Buf(20, 24);
    box(g, 2, 8, 16, 4, 11, m);
    g.poly([[3, 9], [17, 9], [15, 2], [5, 2]], m.dark); // slanted screen
    for (let y = 3; y < 9; y++) for (let x = 6; x < 15; x++) { const c = (y + x * (v + 1)) % 4 === 0 ? K('cyan', 3) : K('cyan', 1); g.set(x, y, c); e.set(x, y, c); }
    g.set(5, 13, K('ember', 4)); e.set(5, 13, K('ember', 4)); g.set(8, 13, K('cyan', 2)); e.set(8, 13, K('cyan', 1));
    return finish(g, e, 10, 23, 1, 1, true, { shadow: { dx: 4, dy: -2, rx: 8, ry: 3 }, lights: [L(0, -14, 44, 0x1fa3c2, 0.55, 0.05)] });
  },
  crate(v, b, m) {
    const g = new Buf(16, 22);
    const wood: Mat = { ...m, top: K('bone', 3), hi: K('bone', 4), face: K('bone', 2), dark: K('bone', 1) };
    const mm = b === 'hub' || b === 'lab' ? { ...m, top: K('steel', 2), hi: K('steel', 3), face: K('ink', 5), dark: K('ink', 3) } : wood;
    box(g, 1, 1, 14, 6, 14, mm);
    g.hline(2, 13, 3, darken(mm.top, 1)); // lid seam on the top
    const band = b === 'hub' || b === 'lab' ? K('steel', 1) : K('steel', 0);
    g.vline(3, 8, 20, band); g.vline(12, 8, 20, band); g.hline(2, 13, 13, darken(mm.face, 1));
    if (b === 'hub' || b === 'lab') { g.rect(6, 10, 4, 2, K('ember', 2)); }
    return finish(g, null, 8, 21, 1, 1, true, { shadow: { dx: 5, dy: -3, rx: 9, ry: 4 } });
  },
  debris(v, b, m) {
    const g = new Buf(28, 16);
    for (let i = 0; i < 7; i++) { const x = 3 + Math.floor(hash2(i, v, 1) * 22), y = 3 + Math.floor(hash2(v, i, 2) * 10), r = 1 + hash2(i, i, v) * 2.5; g.ellipse(x + 1, y + 1, r, r * 0.7, 2); g.ellipse(x, y, r, r * 0.7, m.top); g.set(x - 1, y - 1, m.hi); }
    g.line(2, 12, 18, 9, m.dark);
    return finish(g, null, 14, 12, 0, 0, false);
  },
  vent(v, b, m) {
    const g = new Buf(16, 16);
    g.rect(1, 2, 14, 12, K('ink', 1)); for (let x = 1; x < 15; x++) { g.set(x, 2, m.hi); g.set(x, 13, m.dark); }
    for (let y = 4; y < 13; y += 2) for (let x = 2; x < 14; x++) g.set(x, y, m.face);
    const em = new Buf(16, 16); for (let y = 5; y < 13; y += 2) for (let x = 3; x < 13; x++) em.set(x, y, b === 'ashkar' ? K('ember', 1) : 0);
    const p = finish(g, em, 8, 15, 1, 1, false);
    const f = flame(10, 20, 4, b === 'ashkar');
    if (b === 'ashkar') p.lights.push(L(0, -8, 48, 0xcf5114, 0.6, 0.35));
    return { ...p, tall: false, anims: [], plume: f } as RawProp;
  },
  cables(v, b, m) {
    const g = new Buf(40, 14);
    for (let k = 0; k < 3; k++) { let y = 4 + k * 3; for (let x = 0; x < 40; x++) { y += Math.round(Math.sin((x + k * 9 + v * 5) * 0.2) * 0.5); y = Math.max(1, Math.min(12, y)); g.set(x, y + 1, 1); g.set(x, y, k === 1 ? K('ember', 1) : K('ink', 1)); } }
    return finish(g, null, 20, 8, 0, 0, false);
  },
  banner(v, b, m) {
    const g = new Buf(16, 48), e = new Buf(16, 48);
    g.vline(2, 2, 46, m.dark); g.hline(1, 14, 3, m.hi); g.set(2, 1, m.hi);
    const cloth = b === 'ulun' ? K('teal', 2) : b === 'verge' ? K('void', 2) : b === 'ashkar' ? K('ember', 1) : K('bone', 2);
    for (let y = 4; y < 34; y++) for (let x = 4; x < 14; x++) { if (y > 28 && (x + (y - 28)) % 5 < (y - 28) / 2) continue; g.set(x, y, x === 4 ? shade(cloth, 1) : x > 11 ? darken(cloth, 1) : cloth); }
    g.ellipse(9, 14, 2.5, 2.5, m.acc); g.vline(9, 18, 24, m.acc);
    return finish(g, e, 3, 47, 1, 1, true);
  },
  crystal(v, b, m) {
    const g = new Buf(20, 28), e = new Buf(20, 28);
    const ramp = b === 'verge' ? 'void' : b === 'ashkar' ? 'ember' : 'cyan';
    const shard = (x: number, h: number, w: number) => {
      g.poly([[x - w, 26], [x - w + 1, 26 - h + 4], [x, 26 - h], [x + w - 1, 26 - h + 4], [x + w, 26]], K(ramp, 2));
      for (let y = 26 - h; y < 26; y++) { g.over(x - 1, y, K(ramp, 4)); g.over(x, y, K(ramp, 3)); e.set(x - 1, y, K(ramp, 2)); }
    };
    shard(10, 22, 4); shard(5, 12 + (v % 3) * 2, 3); shard(15, 15, 3);
    g.ellipse(10, 26, 8, 2, m.dark);
    return finish(g, e, 10, 27, 1, 1, true, { lights: [L(0, -12, 56, ramp === 'cyan' ? 0x4fd2e6 : ramp === 'void' ? 0x9a6ad0 : 0xf5822a, 0.7, 0.05)] });
  },
  coral(v, b, m) { const p = MAKERS.crystal(v, 'ulun', m); return p; },
  sarcophagus(v, b, m) {
    const g = new Buf(34, 24), e = new Buf(34, 24);
    box(g, 1, 2, 32, 10, 10, m);
    g.ellipse(17, 7, 9, 3, m.hi); g.ellipse(17, 7, 7, 2, m.top); g.ellipse(9, 7, 2.5, 2, m.hi);
    if (b === 'verge') { g.set(25, 17, K('crimson', 4)); e.set(25, 17, K('crimson', 3)); }
    return finish(g, e, 17, 23, 2, 1, true, { shadow: { dx: 6, dy: -2, rx: 17, ry: 4 }, lights: b === 'verge' ? [L(8, -6, 32, 0xb7243a, 0.4, 0.2)] : [] });
  },
  chest_base(v, b, m) {
    const g = new Buf(26, 16);
    g.rect(1, 3, 24, 11, m.dark); for (let x = 1; x < 25; x++) { g.set(x, 3, m.hi); g.set(x, 4, m.top); g.set(x, 13, OUT); }
    for (let x = 3; x < 23; x += 4) g.set(x, 8, m.acc);
    return finish(g, null, 13, 12, 0, 0, false);
  },
  shrine(v, b, m) {
    const g = new Buf(34, 46), e = new Buf(34, 46);
    box(g, 1, 30, 32, 5, 9, m);
    g.poly([[6, 30], [6, 12], [17, 3], [28, 12], [28, 30]], m.face);
    g.poly([[6, 30], [6, 12], [17, 3], [17, 30]], m.top);
    g.poly([[11, 30], [11, 16], [17, 11], [23, 16], [23, 30]], K('ink', 1));
    g.ellipse(17, 22, 3, 4, K('teal', 6)); e.ellipse(17, 22, 2, 3, K('teal', 5));
    return finish(g, e, 17, 45, 2, 1, true, { shadow: { dx: 6, dy: -3, rx: 16, ry: 4 }, lights: [L(0, -22, 80, 0x78bfa9, 0.8, 0.08)] });
  },
  crucible(v, b, m) {
    const g = new Buf(34, 50), e = new Buf(34, 50);
    g.vline(8, 0, 22, K('steel', 1)); g.vline(26, 0, 22, K('steel', 1));
    for (let y = 0; y < 22; y += 3) { g.set(7, y, K('steel', 0)); g.set(25, y, K('steel', 0)); }
    g.ellipse(17, 32, 13, 10, m.face); g.ellipse(14, 29, 6, 5, m.top);
    g.ellipse(17, 23, 12, 4, m.hi); g.ellipse(17, 23, 10, 3, K('ember', 5)); e.ellipse(17, 23, 10, 3, K('ember', 5));
    g.ellipse(17, 23, 5, 1.5, K('ember', 7)); e.ellipse(17, 23, 5, 1.5, K('ember', 7));
    g.line(28, 25, 31, 36, K('ember', 5)); e.line(28, 25, 31, 36, K('ember', 4));
    box(g, 6, 41, 22, 3, 5, m);
    return finish(g, e, 17, 49, 2, 1, true, { shadow: { dx: 6, dy: -2, rx: 14, ry: 4 }, lights: [L(0, -26, 96, 0xf5822a, 1.2, 0.2)] });
  },
  data_stack(v, b, m) {
    const g = new Buf(20, 46), e = new Buf(20, 46);
    box(g, 1, 1, 18, 4, 40, m);
    for (let y = 8; y < 42; y += 5) for (let x = 3; x < 17; x++) { const h = hash2(x, y, v); g.set(x, y, m.dark); if (h > 0.85) { g.set(x, y + 2, K('cyan', 2)); e.set(x, y + 2, K('cyan', 1)); } else g.set(x, y + 2, h > 0.4 ? K('bone', 2) : K('teal', 1)); }
    for (let i = 0; i < 9; i++) { const x = 2 + Math.floor(hash2(i, v, 3) * 16), y = 28 + Math.floor(hash2(v, i, 4) * 16); g.ellipse(x, y, 2, 1.5, K('bone', 3)); g.set(x, y - 1, K('teal', 5)); }
    return finish(g, e, 10, 45, 1, 1, true, { shadow: { dx: 5, dy: -2, rx: 10, ry: 3 }, lights: [L(0, -20, 36, 0x1fa3c2, 0.35)] });
  },
  halo_fragment(v, b, m) {
    const g = new Buf(44, 40), e = new Buf(44, 40);
    for (let a = -0.3; a < 2.4; a += 0.01) {
      const x = 22 + Math.cos(a + Math.PI) * 18, y = 22 - Math.sin(a) * 16;
      g.ellipse(x, y, 2.6, 2.6, m.top); g.set(x - 1, y - 1, m.hi);
    }
    for (let a = 0; a < 2.2; a += 0.35) { const x = 22 + Math.cos(a + Math.PI) * 18, y = 22 - Math.sin(a) * 16; g.set(x, y, K('void', 4)); e.set(x, y, K('void', 3)); }
    g.ellipse(6, 36, 5, 2, m.dark);
    return finish(g, e, 22, 39, 2, 1, true, { lights: [L(0, -18, 50, 0x9a6ad0, 0.4, 0.1)] });
  },
  tomb(v, b, m) {
    const g = new Buf(34, 40), e = new Buf(34, 40);
    box(g, 1, 14, 32, 8, 16, m);
    g.poly([[4, 14], [17, 2], [30, 14]], m.top); g.line(4, 14, 17, 2, m.hi);
    g.rect(13, 25, 8, 8, K('ink', 1)); g.ellipse(17, 29, 2, 2, K('crimson', 4)); e.ellipse(17, 29, 1.5, 1.5, K('crimson', 3));
    return finish(g, e, 17, 39, 2, 1, true, { shadow: { dx: 6, dy: -2, rx: 16, ry: 4 }, lights: [L(0, -10, 44, 0xb7243a, 0.5, 0.2)] });
  },
  floor_lamp(v, b, m) {
    // station work lamp: tripod, hooded warm lamp head
    const g = new Buf(16, 40), e = new Buf(16, 40);
    g.line(3, 39, 7, 30, K('steel', 0)); g.line(12, 39, 8, 30, K('ink', 4)); g.vline(8, 8, 37, K('steel', 1)); g.vline(7, 10, 36, K('steel', 2));
    g.poly([[2, 9], [13, 9], [11, 3], [4, 3]], K('steel', 1)); g.hline(4, 11, 3, K('steel', 3));
    box(g, 2, 32, 12, 3, 5, mat('lab'));
    for (let x = 3; x < 13; x++) { g.set(x, 9, K('ember', 6)); e.set(x, 9, K('ember', 5)); g.set(x, 10, K('ember', 4)); e.set(x, 10, K('ember', 3)); }
    return finish(g, e, 8, 39, 1, 1, true, { shadow: { dx: 5, dy: -2, rx: 7, ry: 3 }, lights: [L(0, -6, 120, 0xffb45c, 1.0, 0.04)] });
  },

  // ---------------------------------------------------------------- THE LAST EMBER decks (wave 2)
  dropship(v, b, m) {
    // Hangar landmark (8x4 footprint): a battered wedge dropship on landing struts, 3/4 from the south.
    // Drawn with a coordinate scale (not pixel scaling) so pixel density stays native. v&1 = damaged (tarp + open panel)
    const S = 1.55, W = 180, H = 132, g = new Buf(W, H), e = new Buf(W, H);
    const P = (pts: Array<[number, number]>) => pts.map(([x, y]) => [Math.round(x * S), Math.round(y * S)] as [number, number]);
    const steel: Mat = { ...m, top: K('steel', 1), hi: K('steel', 2), face: K('ink', 4), dark: K('ink', 2) };
    for (const lx of [18, 96]) { const X = Math.round(lx * S); g.line(X, Math.round(60 * S), X - 6, Math.round(80 * S), K('steel', 1)); g.line(X + 1, Math.round(60 * S), X - 5, Math.round(80 * S), K('ink', 3)); g.line(X + 2, Math.round(60 * S), X - 4, Math.round(80 * S), K('ink', 3)); box(g, X - 14, Math.round(78 * S), 16, 3, 5, steel); }
    const topPoly = P([[8, 30], [30, 12], [86, 12], [112, 34], [106, 44], [10, 44]]);
    const facePoly = P([[10, 44], [106, 44], [104, 64], [14, 64]]);
    g.poly(topPoly, K('steel', 2)); g.poly(facePoly, K('ink', 5));
    const yTop0 = Math.round(12 * S), yFace0 = Math.round(44 * S), yFace1 = Math.round(64 * S);
    for (let y = yTop0; y < yFace0; y++) for (let x = 0; x < W; x++) if (g.get(x, y) === K('steel', 2)) {
      const u = x - Math.round(20 * S);
      if (u % 26 === 0) g.set(x, y, K('steel', 1));
      else if (u % 26 === 1) g.set(x, y, K('steel', 3));
      if (y === Math.round(24 * S) || y === Math.round(34 * S)) g.set(x, y, K('steel', 1));
      if (x < 62 && y < 34) g.set(x, y, (x + y) % 9 === 0 ? K('steel', 2) : K('steel', 3)); // lit nose-left plating
      if (vnoise(x, y, 10, 5) > 0.82 && hash2(x, y, 6) > 0.6) g.set(x, y, K('steel', 1)); // scorch / wear streaks
      if (y > yFace0 - 3) g.set(x, y, K('steel', 1));
    }
    for (let y = yFace0; y < yFace1; y++) for (let x = 0; x < W; x++) if (g.get(x, y) === K('ink', 5)) {
      const u = x - Math.round(14 * S);
      if (y === yFace0) g.set(x, y, K('steel', 3));
      else if (u % 20 === 0) g.set(x, y, K('ink', 3));
      else if (y > yFace1 - 8) g.set(x, y, K('ink', 4));
      if ((u % 20 === 4 || u % 20 === 15) && (y - yFace0) % 8 === 3) g.set(x, y, K('steel', 1)); // rivets
    }
    // hull livery stripe + registration plate
    for (let x = Math.round(16 * S); x < Math.round(100 * S); x++) { g.set(x, Math.round(50 * S), K('ember', 2)); g.set(x, Math.round(50 * S) + 1, K('ember', 1)); }
    g.rect(Math.round(24 * S), Math.round(53 * S), 22, 7, K('ink', 2)); for (let i = 0; i < 4; i++) g.rect(Math.round(24 * S) + 2 + i * 5, Math.round(53 * S) + 2, 3, 3, K('bone', 3));
    // cockpit canopy with reflection
    g.poly(P([[78, 16], [100, 30], [92, 34], [74, 22]]), K('cyan', 0)); g.line(Math.round(80 * S), Math.round(18 * S), Math.round(96 * S), Math.round(29 * S), K('cyan', 2)); g.line(Math.round(81 * S), Math.round(20 * S), Math.round(90 * S), Math.round(26 * S), K('cyan', 1));
    // dorsal antenna + sensor mast
    g.vline(Math.round(50 * S), Math.round(4 * S), Math.round(14 * S), K('steel', 3)); g.set(Math.round(50 * S), Math.round(4 * S), K('ember', 5)); e.set(Math.round(50 * S), Math.round(4 * S), K('ember', 5));
    // engine nacelle glow at the tail
    const ex = Math.round(6 * S), ey = Math.round(46 * S);
    g.rect(ex, ey, 10, 20, K('ink', 1)); for (let y = ey + 3; y < ey + 17; y++) for (let x = ex + 2; x < ex + 6; x++) { const c = x === ex + 3 ? K('ember', 6) : K('ember', 4); g.set(x, y, c); e.set(x, y, c); }
    // boarding ramp lowered at the front
    g.poly(P([[44, 64], [72, 64], [76, 77], [40, 77]]), K('steel', 0)); for (let y = yFace1 + 3; y < Math.round(77 * S); y += 4) g.hline(Math.round(42 * S), Math.round(74 * S), y, K('ink', 3));
    g.hline(Math.round(40 * S), Math.round(76 * S), Math.round(77 * S), K('steel', 2));
    if (v & 1) {
      g.poly(P([[30, 14], [60, 13], [64, 40], [26, 42]]), K('bone', 2)); g.line(Math.round(30 * S), Math.round(14 * S), Math.round(26 * S), Math.round(42 * S), K('bone', 3));
      for (let k = 0; k < 6; k++) g.line(Math.round((32 + k * 5) * S), Math.round(14 * S), Math.round((30 + k * 5) * S), Math.round(41 * S), K('bone', 1));
      g.rect(Math.round(60 * S), Math.round(54 * S), 18, 12, K('ink', 1)); g.set(Math.round(66 * S), Math.round(57 * S), K('ember', 5)); e.set(Math.round(66 * S), Math.round(57 * S), K('ember', 5));
    }
    return finish(g, e, 90, 128, 8, 4, true, { shadow: { dx: 16, dy: -8, rx: 80, ry: 12 }, sortInset: 30, lights: [L(-78, -50, 70, 0xf5822a, 0.7, 0.1), L(0, -6, 130, 0x97abc6, 0.35), L(0, -100, 30, 0xf5822a, 0.4, 0.5)] });
  },
  nav_table(v, b, m) {
    // Bridge: holographic planet-select table (three colony worlds orbiting a gate ring)
    const g = new Buf(58, 52), e = new Buf(58, 52);
    box(g, 2, 32, 54, 8, 10, { ...m, top: K('steel', 1), hi: K('steel', 3), face: K('ink', 4), dark: K('ink', 2) });
    const put = (x: number, y: number, c: Col) => { g.set(x, y, c); e.set(x, y, c); };
    for (let a = 0; a < 6.283; a += 0.015) put(29 + Math.cos(a) * 22, 22 + Math.sin(a) * 7, K('cyan', 1));
    for (let a = 0; a < 6.283; a += 0.05) put(29 + Math.cos(a) * 5, 22 + Math.sin(a) * 5, K('cyan', 2)); // circuit gate ring
    const planet = (x: number, y: number, r: number, ramp: 'ember' | 'teal' | 'void') => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) put(x + i, y + j, K(ramp, i + j < 0 ? 5 : 3)); };
    planet(9, 21, 3, 'ember'); planet(44, 26, 3, 'teal'); planet(36, 15, 2, 'void');
    for (let y = 27; y < 33; y++) if (y & 1) put(29, y, K('cyan', 0));
    for (let x = 6; x < 52; x += 3) put(x, 34, K('cyan', 1));
    return finish(g, e, 29, 51, 3, 2, true, { shadow: { dx: 8, dy: -3, rx: 28, ry: 5 }, lights: [L(0, -26, 96, 0x4fd2e6, 0.75, 0.06)] });
  },
  viewport(v, b, m) {
    // Bridge viewport, mounted on a north wall face (place on the wall's bottom face row): orbit view of the planet
    const W = 128, H = 30, g = new Buf(W, H), e = new Buf(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let c: Col;
      if (x < 3 || x >= W - 3 || y < 2 || y >= H - 3) c = x === 0 || y === 0 ? K('steel', 3) : K('steel', 1);
      else if ((x - 3) % 31 === 0) c = K('steel', 0);
      else {
        const d = Math.hypot(x - W * 0.58, y - 70);
        if (d < 52) { const lit = x < W * 0.58 - 8; c = d > 50 ? K('ember', 5) : lit ? (Math.sin(x * 0.2 + y * 0.6) > 0.5 ? K('ember', 3) : K('ember', 2)) : K('ember', 1); }
        else if (d < 55) c = K('ember', 0);
        else { const st = hash2(x, y, 7); c = st > 0.985 ? K('steel', 4) : st > 0.97 ? K('steel', 1) : K('ink', 0); }
        if (c !== K('ink', 0)) e.set(x, y, darken(c, 1));
      }
      g.set(x, y, c);
    }
    return finish(g, e, 64, 30, 0, 0, true, { sortInset: -2, lights: [L(0, 10, 150, 0xcf5114, 0.55, 0.02)] });
  },
  med_scanner(v, b, m) {
    // Medbay: Ash Core scanner pod — a reclined bed under a cyan scanning arch
    const g = new Buf(38, 40), e = new Buf(38, 40);
    box(g, 3, 24, 32, 6, 8, { ...m, top: K('bone', 4), hi: K('bone', 5), face: K('steel', 0), dark: K('ink', 3) });
    g.ellipse(19, 26, 12, 2, K('bone', 3));
    for (let a = Math.PI; a <= 2 * Math.PI; a += 0.02) { const x = 19 + Math.cos(a) * 15, y = 26 + Math.sin(a) * 20; g.set(x, y, K('steel', 2)); g.set(x + 1, y, K('steel', 0)); }
    for (let x = 6; x < 33; x++) { const y = 12; if (x % 2 === 0) { g.set(x, y, K('cyan', 3)); e.set(x, y, K('cyan', 2)); } }
    g.set(19, 7, K('ember', 5)); e.set(19, 7, K('ember', 5)); // ash core sample glow
    return finish(g, e, 19, 39, 2, 1, true, { shadow: { dx: 6, dy: -2, rx: 16, ry: 4 }, lights: [L(0, -20, 64, 0x4fd2e6, 0.6, 0.05)] });
  },
  bunk(v, b, m) {
    // two-tier crew bunk, seen 3/4: mattress tops (lit), pillows, blanket folds, ladder, dark under-bunk gap
    const g = new Buf(36, 40);
    const frame = K('steel', 1), frameD = K('ink', 3);
    const blanket = v & 1 ? K('teal', 2) : K('crimson', 1), blanketHi = v & 1 ? K('teal', 3) : K('crimson', 2);
    const tier = (y0: number) => {
      // mattress top
      g.rect(3, y0, 30, 9, K('bone', 3)); g.hline(3, 32, y0, K('bone', 4));
      g.rect(4, y0 + 1, 7, 5, K('bone', 5)); g.hline(4, 10, y0 + 6, K('bone', 2)); // pillow
      g.rect(13, y0 + 1, 19, 8, blanket); g.hline(13, 31, y0 + 1, blanketHi); // blanket
      g.line(14, y0 + 4, 30, y0 + 3, darken(blanket, 1)); g.line(14, y0 + 7, 30, y0 + 6, darken(blanket, 1)); // folds
      // front rail + mattress side face
      g.rect(3, y0 + 9, 30, 3, K('bone', 1)); g.hline(2, 33, y0 + 12, frame); g.hline(2, 33, y0 + 13, frameD);
    };
    tier(2); g.rect(3, 16, 30, 4, K('ink', 1)); // shadow gap beneath top bunk
    tier(20); g.rect(3, 34, 30, 4, K('ink', 1));
    g.vline(2, 1, 38, frame); g.vline(33, 1, 38, frameD); g.vline(1, 1, 38, K('steel', 2));
    for (let y = 4; y < 36; y += 4) g.hline(34, 35, y, frame); g.vline(35, 2, 37, frameD); // ladder
    if (v & 2) { g.rect(20, 23, 4, 3, K('ember', 3)); g.set(21, 23, K('ember', 5)); } // a mug left on the blanket
    return finish(g, null, 18, 39, 2, 1, true, { shadow: { dx: 6, dy: -2, rx: 17, ry: 4 } });
  },
  locker(v, b, m) {
    // crew/storage locker, v&1 = door hanging open (damaged)
    const g = new Buf(16, 36);
    box(g, 1, 1, 14, 4, 30, { ...m, top: K('steel', 2), hi: K('steel', 3), face: K('steel', 0), dark: K('ink', 3) });
    for (let y = 9; y < 14; y += 2) g.hline(4, 11, y, K('ink', 3));
    g.set(12, 20, K('steel', 3)); g.hline(3, 12, 30, K('ink', 3));
    if (v & 1) { g.rect(2, 6, 7, 24, K('ink', 1)); g.line(1, 6, -2, 30, K('steel', 1)); g.rect(3, 22, 4, 3, K('bone', 2)); }
    else { g.rect(4, 24, 8, 3, K('bone', 3)); g.hline(4, 11, 24, K('bone', 4)); } // name tag
    return finish(g, null, 8, 35, 1, 1, true, { shadow: { dx: 5, dy: -2, rx: 7, ry: 3 } });
  },
  shelf(v, b, m) {
    // storage rack with boxes, canisters and a lit tag; v&1 = ransacked
    const g = new Buf(34, 38), e = new Buf(34, 38);
    const fr = K('steel', 1);
    g.vline(1, 2, 36, K('steel', 2)); g.vline(32, 2, 36, K('ink', 3));
    for (const y of [8, 20, 32]) { g.hline(1, 32, y, fr); g.hline(1, 32, y + 1, K('ink', 2)); }
    const items = (y: number, k: number) => {
      for (let i = 0; i < 4; i++) {
        if ((v & 1) && hash2(i, k, 3) > 0.45) continue;
        const x = 3 + i * 7, hh = 3 + Math.floor(hash2(i, k, 4) * 4);
        const c = [K('bone', 3), K('teal', 3), K('ember', 2), K('steel', 2)][Math.floor(hash2(k, i, 5) * 4)];
        g.rect(x, y - hh, 5, hh, c); g.hline(x, x + 4, y - hh, shade(c, 1));
      }
    };
    items(8, 0); items(20, 1); items(32, 2);
    if (!(v & 1)) { g.set(28, 4, K('cyan', 2)); e.set(28, 4, K('cyan', 1)); }
    return finish(g, e, 17, 37, 2, 1, true, { shadow: { dx: 6, dy: -2, rx: 16, ry: 3 } });
  },
  debris_heap(v, b, m) {
    // collapsed ceiling panels, beams and cable (hub damaged state)
    const g = new Buf(36, 24);
    g.poly([[2, 22], [8, 10], [18, 6], [30, 9], [34, 22]], K('ink', 4));
    g.poly([[6, 20], [12, 9], [22, 8], [18, 20]], K('steel', 0)); g.line(12, 9, 22, 8, K('steel', 2));
    g.line(4, 6, 30, 18, K('steel', 1)); g.line(4, 7, 30, 19, K('ink', 2));
    g.line(20, 4, 26, 20, K('ember', 1));
    for (let i = 0; i < 6; i++) g.set(4 + Math.floor(hash2(i, v, 2) * 28), 14 + Math.floor(hash2(v, i, 3) * 8), K('steel', 2));
    return finish(g, null, 18, 23, 2, 1, true, { shadow: { dx: 6, dy: -2, rx: 16, ry: 3 } });
  },
  planter(v, b, m) {
    // hydroponic column: teal growth under a cyan grow-lamp (restored crew comfort, cool practical light)
    const g = new Buf(18, 40), e = new Buf(18, 40);
    box(g, 2, 26, 14, 3, 9, { ...m, top: K('steel', 1), hi: K('steel', 2), face: K('ink', 4), dark: K('ink', 2) });
    for (let i = 0; i < 26; i++) { const x = 4 + (i % 10), h = 6 + Math.floor(hash2(i, v, 4) * 14); g.vline(x, 26 - h, 26, i & 1 ? K('teal', 4) : K('teal', 5)); if (h > 15) g.set(x, 26 - h, K('teal', 6)); }
    g.hline(1, 16, 3, K('steel', 2)); g.hline(3, 14, 4, K('cyan', 3)); e.hline(3, 14, 4, K('cyan', 2));
    g.vline(1, 3, 26, K('steel', 0)); g.vline(16, 3, 26, K('ink', 3));
    return finish(g, e, 9, 39, 1, 1, true, { shadow: { dx: 4, dy: -2, rx: 7, ry: 3 }, lights: [L(0, -30, 50, 0x4fd2e6, 0.45)] });
  },
  clutter(v, b, m) {
    // small hand-placed items (flat, ground): 0 toolbox 1 mug+plate 2 papers 3 bottles 4 deck stencil 5 cable coil 6 wrench+bolts 7 planter
    const g = new Buf(16, 16), e = new Buf(16, 16);
    switch (v & 7) {
      case 0: g.rect(3, 6, 10, 6, K('ember', 2)); g.hline(3, 12, 6, K('ember', 4)); g.rect(6, 4, 4, 2, K('steel', 1)); g.hline(3, 12, 12, 2 as Col); break;
      case 1: g.ellipse(6, 9, 4, 2, K('steel', 2)); g.ellipse(6, 9, 2, 1, K('steel', 3)); g.rect(10, 6, 3, 4, K('bone', 4)); g.set(13, 7, K('bone', 4)); g.set(11, 6, K('ink', 2)); break;
      case 2: g.rect(2, 5, 7, 5, K('bone', 4)); g.rect(6, 7, 7, 5, K('bone', 3)); for (let y = 8; y < 11; y++) g.hline(7, 11, y + (y & 1 ? 0 : 0), y & 1 ? K('bone', 1) : K('bone', 3)); break;
      case 3: for (const [x, c] of [[4, K('teal', 3)], [7, K('ember', 2)], [10, K('steel', 2)]] as Array<[number, Col]>) { g.rect(x, 5, 2, 7, c); g.set(x, 5, K('steel', 4)); g.set(x, 4, K('ink', 2)); } break;
      case 4: { // painted deck stencil arrow + number
        for (let i = 0; i < 6; i++) { g.set(2 + i, 8 - (i >> 1), K('bone', 2)); g.set(2 + i, 8 + (i >> 1), K('bone', 2)); }
        g.hline(2, 12, 8, K('bone', 2)); g.rect(10, 3, 2, 3, K('bone', 2)); break;
      }
      case 5: for (let a = 0; a < 6.283; a += 0.05) for (const r of [5, 3.5]) g.set(8 + Math.cos(a) * r, 8 + Math.sin(a) * r * 0.6, r > 4 ? K('ink', 1) : K('ember', 1)); break;
      case 6: g.line(3, 11, 11, 5, K('steel', 3)); g.line(3, 12, 11, 6, K('steel', 1)); g.ellipse(12, 5, 2, 2, K('steel', 2)); g.set(12, 5, K('ink', 2)); g.set(5, 4, K('steel', 2)); g.set(9, 12, K('steel', 2)); break;
      case 7: { // hydroponic planter: the station's "plants" (teal growth under a cyan grow-strip)
        g.rect(3, 8, 10, 5, K('steel', 0)); g.hline(3, 12, 8, K('steel', 2));
        for (let i = 0; i < 9; i++) { const x = 4 + i, h = 2 + ((i * 7) % 4); g.vline(x, 8 - h, 7, i & 1 ? K('teal', 4) : K('teal', 5)); }
        g.hline(4, 11, 12, K('cyan', 1)); e.hline(4, 11, 12, K('cyan', 0)); break;
      }
    }
    return finish(g, e, 8, 12, 0, 0, false);
  },
  mess_table(v, b, m) {
    const g = new Buf(50, 26), e = new Buf(50, 26);
    box(g, 1, 6, 48, 8, 7, { ...m, top: K('bone', 2), hi: K('bone', 3), face: K('bone', 1), dark: K('ink', 3) });
    for (const x of [6, 18, 30, 42]) { box(g, x - 3, 19, 6, 2, 4, { ...m, top: K('steel', 1), hi: K('steel', 2), face: K('ink', 4), dark: K('ink', 2) }); }
    g.ellipse(12, 9, 3, 1.5, K('steel', 3)); g.ellipse(34, 10, 3, 1.5, K('steel', 3)); g.rect(24, 8, 3, 3, K('ember', 4)); e.set(25, 8, K('ember', 5));
    return finish(g, e, 25, 25, 3, 1, true, { shadow: { dx: 6, dy: -2, rx: 24, ry: 4 }, lights: [L(0, -16, 60, 0xffb45c, 0.5, 0.15)] });
  },
  cargo(v, b, m) {
    const g = new Buf(34, 36);
    const c1 = { ...m, top: K('steel', 2), hi: K('steel', 3), face: K('ink', 5), dark: K('ink', 3) };
    const c2 = { ...m, top: K('bone', 3), hi: K('bone', 4), face: K('bone', 1), dark: K('ink', 3) };
    box(g, 1, 14, 32, 6, 15, v & 1 ? c2 : c1); box(g, 4, 1, 18, 5, 8, v & 1 ? c1 : c2);
    for (let x = 3; x < 31; x += 4) g.vline(x, 21, 33, K('ink', 3));
    g.rect(24, 24, 6, 3, K('ember', 2));
    return finish(g, null, 17, 35, 2, 1, true, { shadow: { dx: 6, dy: -3, rx: 16, ry: 4 } });
  },
  salvage(v, b, m) {
    // recovered Circuit machinery: a broken gate segment with a dead core
    const g = new Buf(40, 34), e = new Buf(40, 34);
    box(g, 2, 20, 36, 4, 8, { ...m, top: K('steel', 0), hi: K('steel', 1), face: K('ink', 3), dark: K('ink', 2) });
    for (let a = Math.PI * 1.05; a < Math.PI * 1.9; a += 0.01) { const x = 20 + Math.cos(a) * 16, y = 24 + Math.sin(a) * 20; g.ellipse(x, y, 2.5, 2.5, K('steel', 1)); g.set(x - 1, y - 1, K('steel', 3)); }
    g.ellipse(20, 14, 4, 4, K('ink', 1)); g.ellipse(20, 14, 2, 2, K('teal', 2)); if (!(v & 1)) { g.set(20, 14, K('cyan', 3)); e.set(20, 14, K('cyan', 2)); }
    return finish(g, e, 20, 33, 2, 1, true, { shadow: { dx: 6, dy: -2, rx: 18, ry: 4 } });
  },
  lift(v, b, m) {
    // lift platform between decks (flat): ringed plate with hazard chevrons
    const g = new Buf(32, 32), e = new Buf(32, 32);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const edge = x < 2 || y < 2 || x > 29 || y > 29;
      g.set(x, y, edge ? ((((x + y) >> 2) & 1) ? K('ember', 2) : K('ink', 1)) : (x + y) % 8 === 0 ? K('steel', 0) : K('ink', 4));
    }
    g.rect(13, 13, 6, 6, K('steel', 1)); g.rect(14, 14, 4, 4, K('cyan', 1)); e.rect(15, 15, 2, 2, K('cyan', 2));
    return finish(g, e, 16, 32, 0, 0, false);
  },
  weapon_rack(v, b, m) {
    const g = new Buf(34, 36), e = new Buf(34, 36);
    box(g, 1, 26, 32, 3, 6, { ...m, top: K('steel', 1), hi: K('steel', 2), face: K('ink', 4), dark: K('ink', 2) });
    g.rect(2, 2, 30, 24, K('ink', 2)); g.hline(2, 31, 2, K('steel', 2)); g.vline(2, 2, 25, K('steel', 1));
    for (let i = 0; i < 4; i++) { const x = 6 + i * 7; g.vline(x, 5, 23, K('steel', 3)); g.vline(x + 1, 5, 23, K('steel', 1)); g.rect(x - 1, 14, 4, 3, K('ink', 4)); g.set(x, 20, K('cyan', 2)); e.set(x, 20, K('cyan', 1)); }
    return finish(g, e, 17, 35, 2, 1, true, { shadow: { dx: 6, dy: -2, rx: 16, ry: 4 }, lights: [L(0, -14, 44, 0x4fd2e6, 0.3)] });
  },
  // ---------------------------------------------------------------- Circuit gate architecture (Ashkar & all planets)
  circuit_gate(v, b, m) {
    // end-of-floor landmark: a colossal ring gate in basalt and brass, core plasma active (v&1 = dormant)
    const W = 92, H = 104, g = new Buf(W, H), e = new Buf(W, H);
    box(g, 2, 84, 88, 8, 10, m); // dais
    const cx = 46, cy = 50, R0 = 38, R1 = 28;
    for (let y = 0; y < 86; y++) for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - cx, (y - cy) * 1.05);
      if (d <= R0 && d >= R1) {
        const a = Math.atan2(y - cy, x - cx);
        const seg = Math.abs(((a / (Math.PI / 6)) % 1 + 1) % 1 - 0.5) < 0.06;
        let c = x < cx - 6 ? m.hi : x < cx + 10 ? m.top : m.face;
        if (d > R0 - 1.5) c = m.dark; if (d < R1 + 1.5) c = m.dark;
        if (seg) c = K('steel', 1);
        if (Math.abs(d - (R0 + R1) / 2) < 0.8 && !seg) { c = v & 1 ? K('ink', 2) : K('ember', 4); if (!(v & 1)) e.set(x, y, K('ember', 3)); }
        g.set(x, y, c);
      } else if (d < R1 && !(v & 1)) {
        const sw = Math.sin(Math.atan2(y - cy, x - cx) * 3 + d * 0.35);
        const c = d < 2.5 ? K('ember', 5) : d < 5 ? K('ember', 3) : sw > 0.8 ? K('ember', 2) : sw > 0.3 ? K('ember', 1) : K('ink', 1);
        g.set(x, y, c); if (c !== K('ink', 1)) e.set(x, y, darken(c, 1));
      } else if (d < R1) g.set(x, y, K('ink', 1));
    }
    for (const px of [6, W - 14]) box(g, px, 40, 8, 4, 44, m); // pylons
    return finish(g, e, 46, 103, 4, 1, true, { shadow: { dx: 12, dy: -4, rx: 44, ry: 7 }, sortInset: 6, lights: v & 1 ? [L(0, -50, 50, 0x93300d, 0.3)] : [L(0, -50, 130, 0xf5822a, 0.9, 0.12)] });
  },
  gate_core(v, b, m) {
    // boss arena centrepiece: a gate core socket in the floor ringed by conduits (flat, emissive)
    const g = new Buf(64, 40), e = new Buf(64, 40);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) {
      const d = Math.hypot((x - 32) / 1.6, y - 20);
      if (d > 19) continue;
      let c: Col = d > 18 ? K('ink', 1) : d > 15 ? K('steel', 0) : d > 13 ? K('ink', 2) : d > 6 ? ((Math.floor(Math.atan2(y - 20, x - 32) * 4) & 1) ? K('ink', 3) : K('ink', 4)) : K('ember', d < 3 ? 6 : 4);
      if (d > 13.6 && d < 14.4) { c = K('ember', 3); e.set(x, y, K('ember', 2)); }
      if (d <= 6) e.set(x, y, c);
      g.set(x, y, c);
    }
    return finish(g, e, 32, 30, 0, 0, false, { lights: [L(0, -10, 120, 0xf5822a, 0.9, 0.15)] });
  },

  // ---------------------------------------------------------------- hub specials
  hearth_reactor(v, b, m) {
    const W = 66, H = 100;
    const g = new Buf(W, H), e = new Buf(W, H);
    box(g, 1, 70, 64, 8, 20, { ...m, top: K('steel', 1), face: K('ink', 4) }); // base ring
    // cylindrical core cage
    for (let y = 14; y < 76; y++) for (let x = 13; x < 53; x++) {
      const u = (x - 13) / 40;
      const rib = (x - 13) % 8 === 0;
      let c: Col;
      const inner = u > 0.15 && u < 0.85 && y > 20 && y < 70;
      if (inner && !rib) {
        const hot = 1 - Math.abs(u - 0.5) * 2;
        const pul = Math.sin(y * 0.35) * 0.15;
        c = hot + pul > 0.8 ? K('ember', 6) : hot + pul > 0.45 ? K('ember', 5) : K('ember', 3);
        if ((y - 20) % 12 === 0) c = K('steel', 1);
        else if ((y - 20) % 12 === 1) c = K('ink', 2);
        else e.set(x, y, darken(c, 1));
      } else c = rib ? (u < 0.5 ? K('steel', 2) : K('steel', 0)) : u < 0.3 ? K('steel', 1) : K('ink', 4);
      g.set(x, y, c);
    }
    g.ellipse(33, 14, 22, 6, K('steel', 2)); g.ellipse(33, 14, 18, 4, K('ink', 2)); g.ellipse(33, 13, 10, 2, K('ember', 5)); e.ellipse(33, 13, 10, 2, K('ember', 5));
    for (const x of [5, 59]) { g.rect(x, 30, 3, 42, K('steel', 0)); g.vline(x, 30, 72, K('steel', 2)); } // gantry legs
    g.hline(5, 61, 30, K('steel', 2)); g.hline(5, 61, 31, K('ink', 2));
    const p = finish(g, e, 33, 99, 4, 2, true, { shadow: { dx: 10, dy: -4, rx: 34, ry: 9 }, sortInset: 6 });
    p.lights.push(L(0, -50, 190, 0xf5822a, 1.35, 0.12), L(0, -12, 90, 0xffb45c, 0.6, 0.05));
    const fr = flame(14, 18, 4);
    p.anims.push({ x: -7, y: -99 + 0, w: 14, h: 18, frames: fr.frames, em: fr.em, frameMs: 110 });
    return p;
  },
  shop_counter(v, b, m) {
    const g = new Buf(50, 28), e = new Buf(50, 28);
    box(g, 1, 8, 48, 6, 13, { ...m, top: K('bone', 3), hi: K('bone', 4), face: K('bone', 1), dark: K('ink', 3) });
    for (let i = 0; i < 5; i++) { const x = 6 + i * 9; g.rect(x, 3, 5, 6, i & 1 ? K('steel', 1) : K('teal', 3)); g.set(x, 3, K('steel', 3)); }
    g.ellipse(40, 6, 3, 3, K('ember', 5)); e.ellipse(40, 6, 2, 2, K('ember', 5));
    return finish(g, e, 25, 27, 3, 1, true, { shadow: { dx: 6, dy: -2, rx: 25, ry: 4 }, lights: [L(15, -18, 60, 0xffb45c, 0.6, 0.1)] });
  },
  forge(v, b, m) {
    const g = new Buf(34, 46), e = new Buf(34, 46);
    box(g, 1, 18, 32, 6, 20, { ...m, top: K('ink', 5), face: K('ink', 3) });
    g.poly([[8, 18], [10, 2], [24, 2], [26, 18]], K('ink', 4)); g.vline(10, 2, 18, K('steel', 0));
    // arched firebox mouth with coals
    for (let y = 26; y < 36; y++) for (let x = 9; x < 25; x++) {
      const inside = y > 29 || Math.hypot(x - 16.5, y - 30) < 8;
      if (!inside) continue;
      const c = y > 32 ? ((x + y) % 3 === 0 ? K('ember', 6) : K('ember', 4)) : y > 29 ? K('ember', 2) : K('ink', 1);
      g.set(x, y, c); if (y > 29) e.set(x, y, c);
    }
    g.hline(8, 25, 25, K('steel', 1));
    return finish(g, e, 17, 45, 2, 1, true, { shadow: { dx: 6, dy: -2, rx: 16, ry: 4 }, lights: [L(0, -12, 100, 0xf5822a, 1.1, 0.3)] });
  },
  anvil(v, b, m) {
    const g = new Buf(20, 16);
    g.poly([[2, 3], [18, 3], [15, 7], [5, 7]], K('steel', 2)); g.hline(2, 18, 3, K('steel', 4));
    g.rect(7, 7, 6, 4, K('steel', 0)); box(g, 4, 11, 12, 2, 3, { ...m, top: K('bone', 2), face: K('bone', 1), hi: K('bone', 3), dark: K('ink', 3) });
    return finish(g, null, 10, 15, 1, 1, true, { shadow: { dx: 3, dy: -2, rx: 8, ry: 2 } });
  },
  star_chart(v, b, m) {
    const g = new Buf(52, 46), e = new Buf(52, 46);
    box(g, 1, 28, 50, 6, 10, { ...m, top: K('steel', 1), face: K('ink', 4) });
    for (let x = 4; x < 48; x++) { g.set(x, 30, K('cyan', 1)); e.set(x, 30, K('cyan', 0)); }
    // holographic orbit display
    const put = (x: number, y: number, c: Col) => { g.set(x, y, c); e.set(x, y, c); };
    for (let a = 0; a < 6.283; a += 0.02) { put(26 + Math.cos(a) * 20, 18 + Math.sin(a) * 6, K('cyan', 1)); put(26 + Math.cos(a) * 12, 18 + Math.sin(a) * 3.5, K('cyan', 2)); }
    put(26, 18, K('cyan', 5)); for (const [x, y] of [[26, 16], [25, 17], [27, 17], [26, 19]]) put(x, y, K('cyan', 4));
    put(7, 19, K('ember', 5)); put(8, 19, K('ember', 4)); put(37, 20, K('teal', 6)); put(31, 15, K('void', 4));
    for (let y = 21; y < 29; y++) if (y & 1) put(26, y, K('cyan', 0));
    return finish(g, e, 26, 45, 3, 2, true, { shadow: { dx: 6, dy: -2, rx: 25, ry: 5 }, lights: [L(0, -26, 80, 0x4fd2e6, 0.75, 0.08)] });
  },
  ring_post(v, b, m) {
    const g = new Buf(10, 30), e = new Buf(10, 30);
    g.rect(3, 4, 4, 22, K('steel', 1)); g.vline(3, 4, 25, K('steel', 3)); g.vline(6, 4, 25, K('ink', 3));
    g.rect(2, 1, 6, 4, K('ember', 3)); g.hline(2, 7, 1, K('ember', 5)); e.rect(3, 2, 4, 2, K('ember', 3));
    box(g, 1, 25, 8, 1, 3, m);
    return finish(g, e, 5, 29, 1, 1, true, { lights: [L(0, -26, 30, 0xf5822a, 0.35, 0.05)] });
  },
  ring_rope(v, b, m) {
    // horizontal rope segment (flat-ish low barrier), 3 tiles long
    const g = new Buf(48, 14);
    for (let x = 0; x < 48; x++) { const y = 4 + Math.round(Math.sin(x / 47 * Math.PI) * 3); g.set(x, y, K('bone', 4)); g.set(x, y + 1, K('bone', 2)); g.set(x + 2, y + 6, 1); }
    return finish(g, null, 24, 10, 0, 0, false);
  },
  training_dummy_post(v, b, m) { return MAKERS.ring_post(v, b, m); },
  bulkhead_door(v, b, m) {
    const g = new Buf(34, 48), e = new Buf(34, 48);
    box(g, 0, 0, 34, 4, 44, { ...m, top: K('steel', 1), face: K('steel', 0) });
    g.rect(5, 8, 24, 36, K('ink', 4)); g.vline(17, 8, 43, K('ink', 1));
    for (let y = 10; y < 44; y += 6) { g.hline(6, 15, y, K('ink', 3)); g.hline(19, 28, y, K('ink', 3)); }
    for (let y = 8; y < 44; y++) if (((y >> 2) & 1) === 0) { g.set(5, y, K('ember', 3)); g.set(28, y, K('ember', 3)); }
    g.rect(15, 22, 5, 4, K('ember', 4)); e.rect(16, 23, 3, 2, K('ember', 4));
    return finish(g, e, 17, 47, 2, 1, true, { lights: [L(0, -22, 36, 0xf5822a, 0.4)] });
  },
  window(v, b, m) {
    const g = new Buf(34, 28), e = new Buf(34, 28);
    g.rect(0, 0, 34, 28, K('steel', 0)); g.hline(0, 33, 0, K('steel', 2));
    for (let y = 3; y < 25; y++) for (let x = 3; x < 31; x++) {
      const s = hash2(x, y, v + 4);
      const planet = Math.hypot(x - 24, y - 20) < 7 && v % 2 === 0;
      const c = planet ? (Math.hypot(x - 22, y - 18) < 6 ? K('ember', 3) : K('ember', 1)) : s > 0.97 ? K('steel', 4) : s > 0.94 ? K('steel', 1) : K('ink', 0);
      g.set(x, y, c); if (c !== K('ink', 0)) e.set(x, y, darken(c, 1));
    }
    g.vline(17, 3, 24, K('steel', 1));
    return finish(g, e, 17, 27, 2, 0, true, { lights: [L(0, 4, 48, 0x97abc6, 0.35)] });
  },
};

const ALIASES: Record<string, string> = { reliquary: 'tomb', obelisk: 'monolith', terminal: 'console', chest: 'chest_base', rubble: 'debris', pylon: 'ring_post', pod: 'crystal' };

const COMMON = ['pillar', 'monolith', 'statue', 'brazier', 'console', 'crate', 'debris', 'vent', 'cables', 'banner', 'crystal', 'sarcophagus', 'chest_base', 'shrine'];
const BIOME_EXTRA: Record<BiomeId, string[]> = {
  lab: ['ring_post', 'ring_rope', 'window', 'bulkhead_door', 'floor_lamp'],
  hub: ['floor_lamp', 'clutter', 'locker', 'shelf', 'debris_heap', 'planter', 'dropship', 'nav_table', 'viewport', 'med_scanner', 'bunk', 'mess_table', 'cargo', 'salvage', 'lift', 'weapon_rack', 'hearth_reactor', 'shop_counter', 'forge', 'anvil', 'star_chart', 'ring_post', 'ring_rope', 'bulkhead_door', 'window'],
  ashkar: ['crucible', 'circuit_gate', 'gate_core', 'salvage', 'cargo'],
  ulun: ['coral', 'data_stack', 'circuit_gate', 'gate_core'],
  verge: ['tomb', 'halo_fragment', 'circuit_gate', 'gate_core'],
};

export function propKinds(b: BiomeId): string[] { return [...COMMON, ...(BIOME_EXTRA[b] ?? [])]; }

const cache = new Map<string, RawProp | null>();
export function getRawProp(kind: string, variant: number, b: BiomeId): RawProp | null {
  const k = ALIASES[kind] ?? kind;
  const key = `${b}:${k}:${variant & 3}`;
  if (cache.has(key)) return cache.get(key)!;
  const mk = MAKERS[k];
  let p: RawProp | null = null;
  if (mk) {
    p = mk(variant & 3, b, mat(b));
    const plume = (p as RawProp & { plume?: { frames: Buf[]; em: Buf[] } }).plume;
    if (plume && b === 'ashkar') p.anims.push({ x: -5, y: -26, w: 10, h: 20, frames: plume.frames, em: plume.em, frameMs: 90 });
  }
  cache.set(key, p);
  return p;
}
