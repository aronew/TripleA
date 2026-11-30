/**
 * Biome styles. One parametric material kit + per-biome signature painters (faces, liquids, motifs).
 * lab   : training ring — clean steel deck, painted ring lines, padded panels with light strips
 * hub   : The Last Ember — riveted deck plates, bulkheads, pipes, warm lamps, windows to space
 * ashkar: pyre-foundry — basalt flagstones, hex-column wall tops, columnar basalt faces, lava
 * ulun  : drowned archive — cathedral diamond tiles, verdigris, arched data-stack niches, flood water
 * verge : orbital necropolis — bone grave slabs, tomb niches, crimson reliquary lamps, void rifts
 */
import type { BiomeId, RoomInfo } from '@/shared/types';
import type { Style, TopEdge, FaceInfo, Feature } from '../style';
import { flagstone, plates, bevel, crackAt, grain, stars } from '../style';
import type { Col } from '../pal';
import { bayer } from '../pal';
import { pc, shade, darken, dith, hash2, vnoise, fbm, voronoi, topRim, layFeatures, roomPolar, combatRoom, loop, inArch, inRoundArch } from './common';
import type { RampName } from '@/art/core/palette';

const K = (r: RampName, i: number) => pc(r, i);
const OUT = K('ink', 0);

// ------------------------------------------------------------------ shared slab floor
function slabFloor(x: number, y: number, s: ReturnType<typeof flagstone>, tones: Col[], grout: Col, seed: number, grainAmt = 0.35): Col {
  const b = bevel(s, x, y);
  if (b === -1) return grout;
  const tone = tones[Math.floor(s.id * tones.length) % tones.length];
  let c = grain(x, y, tone, shade(tone, 1), seed, grainAmt);
  if (hash2(x, y, seed + 3) < 0.04) c = darken(tone, 1);
  if (b === 1) c = shade(tone, 1);
  else if (b === -0.5) c = darken(tone, 1);
  return c;
}

// ------------------------------------------------------------------ liquids
function lava(x: number, y: number, ph: number, shore: number): [Col, Col] {
  // V-017: a DARK cooled-crust body (deep ember/ink plates) so Rook and telegraphs stay the brightest things;
  // heat shows only in a thin animated seam network and a pulsing bright crust edge at the shore (pattern + motion).
  const [ox, oy] = loop(ph, 2);
  const v = voronoi(x + ox * 0.5 - ph * 4, y + oy * 0.5, 12, 77);
  const seam = v.d2 - v.d1;
  if (shore <= 1) return [K('ink', 1), 0];
  if (shore === 2) { // bright animated crust edge
    const p = Math.sin(ph * 6.283 + (x + y) * 0.35);
    return p > 0.2 ? [K('ember', 5), K('ember', 4)] : [K('ember', 4), K('ember', 3)];
  }
  if (shore === 3) return [K('ember', 2), K('ember', 1)];
  if (seam < 1.1) { const hot = Math.sin(ph * 6.283 + v.id * 20) > 0.3; return hot ? [K('ember', 4), K('ember', 3)] : [K('ember', 3), K('ember', 2)]; }
  if (seam < 2.2) return [K('ember', 1), K('ember', 0)];
  // plate interiors: dark crust, slightly lighter toward the plate centre (rounded slag)
  const c = v.d1 < 3 ? K('ember', 1) : v.d1 < 6 ? K('ember', 0) : K('ink', 2);
  return [hash2(x, y, 9) < 0.04 ? K('ink', 3) : c, 0];
}
function water(x: number, y: number, ph: number, shore: number, charged: boolean): [Col, Col] {
  const [ox, oy] = loop(ph, 2.5);
  const n = fbm(x + ox, y * 1.6 + oy, 18, 12);
  const rip = Math.sin((x + y * 0.4) * 0.35 + n * 9 + ph * 6.283);
  if (shore === 0) return [K('teal', 1), 0];
  if (shore === 1) return [(ph * 4 + x / 5) % 2 < 1 ? K('teal', 6) : K('teal', 4), 0];
  if (shore === 2) return [K('teal', 3), 0];
  let c = n > 0.62 ? K('teal', 3) : n > 0.42 ? K('teal', 2) : K('teal', 1);
  let e: Col = 0;
  if (rip > 0.93) { c = K('cyan', 2); e = K('cyan', 0); }
  if (charged) {
    const sp = hash2(Math.floor(x / 3), Math.floor(y / 3), Math.floor(ph * 6) + 3);
    if (sp > 0.992) { c = K('cyan', 4); e = K('cyan', 3); }
  }
  return [c, e];
}
function rift(x: number, y: number, ph: number, shore: number): [Col, Col] {
  const [ox, oy] = loop(ph, 3);
  const a = Math.atan2(y % 48 - 24, x % 48 - 24);
  const n = fbm(x + ox, y + oy, 12, 66);
  const sw = Math.sin(a * 3 + n * 8 + ph * 6.283);
  if (shore <= 1) return [K('void', 5), K('void', 4)];
  if (shore === 2) return [K('void', 1), 0];
  const st = hash2(x, y, 900 + Math.floor(ph * 4)) > 0.994;
  if (st) return [K('void', 5), K('void', 5)];
  if (sw > 0.8) return [K('void', 4), K('void', 3)];
  if (sw > 0.3) return [K('void', 2), K('void', 1)];
  return [dith(x, y, K('void', 0), K('ink', 0), 0.4), 0];
}
function plasma(x: number, y: number, ph: number, shore: number): [Col, Col] {
  // lab/hub conduit trench: hatched grill over glowing plasma (shape + motion)
  if (shore <= 1) return [K('ink', 1), 0];
  const bar = ((x + y) % 6 + 6) % 6 < 2;
  if (bar) return [K('ink', 3), 0];
  const p = Math.sin(x * 0.25 + ph * 6.283 + Math.sin(y * 0.2) * 2);
  return p > 0.4 ? [K('ember', 5), K('ember', 4)] : [K('ember', 3), K('ember', 2)];
}

// ------------------------------------------------------------------ factory
interface Params {
  id: BiomeId; ambient: number; fill: { color: number; intensity: number };
  outline: Col;
  topBase: (x: number, y: number) => Col; topHi: Col; topFront: Col; topLo: Col;
  lowBase: Col; lowFace: Col;
  bankA: Col; bankB: Col;
  pitDeep: Col; pitGlow: Col | 0;
  doorFrame: { a: Col; b: Col; c: Col; glow: Col };
  decals: Style['decals'];
  bridgeA: Col; bridgeB: Col;
}

function make(p: Params, o: Partial<Style> & Pick<Style, 'floor' | 'face' | 'hazard' | 'features' | 'voidPx' | 'outer'>): Style {
  const base: Omit<Style, "floor" | "face" | "hazard" | "features" | "voidPx" | "outer"> = {
    id: p.id, ambient: p.ambient, clear: 0x04060b, fill: p.fill, hazardFrameMs: 140, hazardFrames: 6,
    bankLiquidH: 5, bankPitH: 9, outline: p.outline, doorFrame: p.doorFrame, decals: p.decals,
    bank(x, v, h) {
      if (v === 0) return shade(p.bankA, 1);
      const joint = ((x * 7) % 11 + 11) % 11 === 0;
      let c = joint ? p.bankB : v < 3 ? p.bankA : p.bankB;
      if (v > h - 4) c = dith(x, v, c, K('ink', 0), (v - (h - 4)) / 4);
      return c;
    },
    pit(x, y, depth) {
      const t = Math.min(1, depth / 22);
      let c = dith(x, y, p.bankB, K('ink', 1), Math.min(1, t * 2));
      if (t > 0.5) c = dith(x, y, K('ink', 1), p.pitDeep, (t - 0.5) * 2);
      let e: Col = 0;
      if (p.pitGlow && depth > 22 && vnoise(x, y, 12, 5) > 0.68 && hash2(x, y, 4) > 0.8) { c = p.pitGlow; e = p.pitGlow; }
      return [c, e];
    },
    top(x, y, e) { return topRim(p.topBase(x, y), e, p.topHi, p.topFront, p.topLo); },
    lowTop(x, y, e) {
      if (e.n === 1 || e.w === 1) return shade(p.lowBase, 2);
      if (e.s === 0) return K('ember', 2); // hot front rim: cover reads at a glance
      if (e.s === 1) return shade(p.lowBase, 1);
      return ((x & 7) === 3 && (y & 3) === 1) ? darken(p.lowBase, 1) : p.lowBase;
    },
    lowFace(x, v) {
      const c = v === 0 ? darken(p.lowFace, 1) : p.lowFace;
      return (x % 8 === 0) ? darken(c, 1) : c;
    },
    bridge(x, y, along, edge) {
      if (edge === 0) return OUT;
      if (edge === 1) return shade(p.bridgeA, 1);
      const k = along ? x : y;
      if (edge === 2) return p.bridgeA;
      return (k % 5 + 5) % 5 === 0 ? darken(p.bridgeB, 1) : p.bridgeB;
    },
    threshold(x, y, along) {
      const k = along ? y : x;
      const m = ((k % 16) + 16) % 16;
      if (m === 0 || m === 15) return darken(p.bridgeB, 1);
      const stripe = (((x + y) >> 2) & 1) === 0;
      if (m < 4 || m > 11) return stripe ? K('ember', 2) : K('ink', 2);
      return grain(x, y, p.bridgeB, p.bridgeA, 8, 0.3);
    },
  };
  return { ...base, ...o };
}

// ================================================================== LAB
const lab = make({
  id: 'lab', ambient: 0x4e5670, fill: { color: 0x97abc6, intensity: 0.22 }, outline: OUT,
  topBase: (x, y) => {
    const s = plates(x, y, 16, 16, 0, 9);
    const b = bevel(s, x, y);
    if (b === -1) return K('steel', 1);
    const e = { l: x - s.x, t: y - s.y };
    if ((e.l === 3 || e.l === 12) && (e.t === 3 || e.t === 12)) return K('steel', 3);
    return s.id > 0.5 ? K('steel', 2) : K('steel', 2);
  },
  topHi: K('steel', 4), topFront: K('steel', 4), topLo: K('steel', 0),
  lowBase: K('steel', 1), lowFace: K('ink', 4),
  bankA: K('steel', 0), bankB: K('ink', 3), pitDeep: K('ember', 0), pitGlow: K('ember', 3),
  doorFrame: { a: K('steel', 1), b: K('steel', 2), c: K('steel', 3), glow: K('cyan', 2) },
  decals: [{ kind: 'scuff', weight: 5, where: 'any' }, { kind: 'stripes', weight: 2, where: 'wall' }, { kind: 'bolt', weight: 2, where: 'any' }, { kind: 'cable', weight: 2, where: 'wall' }, { kind: 'crack', weight: 1, where: 'open' }],
  bridgeA: K('steel', 1), bridgeB: K('ink', 4),
}, {
  floor(x, y) {
    // Last Ember training deck: ink/steel plates of mixed size, teal-oxidised service panels, worn traffic lanes
    const s = flagstone(x, y, 16, 21);
    const e = { l: x - s.x, r: s.x + s.w - 1 - x, t: y - s.y, b: s.y + s.h - 1 - y };
    if (e.r === 0 || e.b === 0) return K('ink', 2);
    const svc = s.id < 0.025; // teal-oxidised service hatch
    const tone = svc ? K('ink', 3) : s.id > 0.78 ? K('ink', 5) : s.id > 0.4 ? K('ink', 4) : K('ink', 4);
    if (e.t === 0 || e.l === 0) return shade(tone, 1);
    if (e.b === 1 || e.r === 1) return K('ink', 3);
    if ((e.l === 2 || e.r === 2) && (e.t === 2 || e.b === 2) && s.w > 16) return K('steel', 0);
    let c = tone;
    if (svc && e.l > 2 && e.r > 2 && e.t > 2 && e.b > 2) c = (y & 1) ? K('ink', 1) : K('steel', 0); // grille
    // brushed-metal streaks, along the plate
    if (!svc && hash2(Math.floor(x / 5), y, 11) < 0.06) c = darken(tone, 1);
    // worn traffic lanes (low-frequency), scuffed lighter
    const lane = vnoise(x, y, 56, 8);
    if (lane > 0.66 && hash2(x, y, 1) < (lane - 0.66) * 0.8) c = shade(tone, 1);
    // grime gathers away from lanes
    if (lane < 0.28 && hash2(x, y, 2) < (0.28 - lane) * 0.8) c = K('ink', 3);
    return c;
  },
  motif(room: RoomInfo, x, y, b) {
    // Training medallion: a broad inlaid band with a key-pattern trim, concentric inner plating and a
    // compass sigil; the deck darkens toward the walls so the medallion is the focal stage.
    const q = roomPolar(room, x, y);
    const R = q.R * 0.74;
    const d = q.r - R;
    // vignette toward the walls
    if (q.r > R + 10) {
      const t = Math.min(1, (q.r - R - 10) / 60);
      if (t * 0.85 > bayer(x, y)) return darken(b, 1);
      return 0;
    }
    if (d > 2 && d <= 3) return K('ink', 1);
    if (d > -8 && d <= 2) {
      if (d > 1 || d <= -7) return K('steel', 1);
      // key/meander trim along the band
      const u = Math.floor(((q.a + Math.PI) * R) / 2) % 6, w = Math.floor(d + 7);
      const key = (u === 0 && w > 0) || (w === 4 && u < 4) || (u === 3 && w > 1 && w < 5) || (w === 1 && u > 1);
      return key ? K('teal', 2) : K('ink', 2);
    }
    if (d > -10 && d <= -8) return K('ink', 2);
    const r = q.r;
    // inner concentric plating
    if (r < R - 10) {
      if (Math.abs(r - (R - 26)) < 0.6 || Math.abs(r - 18) < 0.6) return K('ink', 3);
      // compass sigil: 4 long + 4 short rays
      const a8 = ((q.a / (Math.PI / 4)) % 1 + 1) % 1;
      const ray = Math.min(a8, 1 - a8) * (Math.PI / 4) * r;
      const long = Math.round(q.a / (Math.PI / 4)) % 2 === 0;
      if (r < (long ? 30 : 18) && ray < Math.max(0.6, (long ? 4 : 2.5) * (1 - r / (long ? 30 : 18)))) return ray < 0.8 ? K('steel', 0) : K('ink', 5);
      if (r < 4) return K('steel', 1);
      const n = vnoise(x, y, 7, 99);
      if (r < R * 0.45 && n > 0.5 && hash2(x, y, 3) < 0.35) return darken(b, 1); // scorch of old duels
    }
    return 0;
  },
  voidPx(x, y) { return stars(x, y, 3, 0.006) || K('ink', 0); },
  hazard: plasma,
  outer(x, v) { return v % 8 === 0 ? K('ink', 2) : (x % 16 === 0 ? K('ink', 2) : K('ink', 3)); },
  face(f: FaceInfo): [Col, Col] {
    const { x, v, h } = f;
    if (v === 0) return [K('steel', 3), 0];
    if (v === 1) return [K('ink', 2), 0];
    if (f.feat?.kind === 'buttress') {
      const u = x - f.feat.x0, w = f.feat.x1 - f.feat.x0;
      if (u === 0) return [K('steel', 2), 0];
      if (u === w - 1) return [K('ink', 2), 0];
      return [v % 10 === 4 ? K('steel', 0) : K('steel', 1), 0];
    }
    if (f.feat?.kind === 'observation') {
      const u = x - f.feat.x0, w = f.feat.x1 - f.feat.x0;
      if (v >= 3 && v < h - 4) {
        if (u < 3 || u >= w - 3 || v < 5 || v >= h - 6) return [u === 0 || v === 3 ? K('steel', 3) : u < 3 || v < 5 ? K('steel', 1) : K('ink', 3), 0];
        if ((u - 3) % 24 === 0) return [K('steel', 0), 0]; // mullions
        // planet Ashkar rising in the lower right of the window
        const px = w * 0.66, py = h + 14, pr = 26;
        const dd = Math.hypot(u - px, v - py);
        if (dd < pr) {
          const lit = (u - px) + (v - py) < -12;
          const band = Math.sin(v * 0.9 + u * 0.15) > 0.6;
          const col = lit ? (band ? K('ember', 5) : K('ember', 4)) : band ? K('ember', 2) : K('ember', 1);
          return [col, darken(col, 1)];
        }
        if (dd < pr + 2) return [K('ember', 1), K('ember', 0)];
        const st = stars(x * 5, v * 7, 21, 0.06);
        if (st) return [st, darken(st, 1)];
        return [hash2(x >> 2, v >> 2, 3) > 0.85 ? K('ink', 1) : K('ink', 0), 0];
      }
    }
    if (f.feat?.kind === 'rack') {
      const u = x - f.feat.x0, w = f.feat.x1 - f.feat.x0;
      if (v >= 4 && v < h - 4 && u >= 1 && u < w - 1) {
        if (v === 4 || v === h - 5) return [K('steel', 2), 0];
        const slot = (u - 2) % 7;
        if (slot === 3 && v > 6 && v < h - 7) return [v < 10 ? K('steel', 4) : K('steel', 2), 0]; // blade
        if (slot === 3 && v === h - 7) return [K('ember', 2), 0];
        if ((slot === 2 || slot === 4) && v === 12) return [K('steel', 1), 0]; // crossguard
        return [K('ink', 2), 0];
      }
    }
    if (f.feat?.kind === 'screen') {
      const u = x - f.feat.x0, w = f.feat.x1 - f.feat.x0;
      if (v >= 5 && v < 18 && u >= 1 && u < w - 1) {
        if (u === 1 || u === w - 2 || v === 5 || v === 17) return [K('steel', 0), 0];
        const line = (v - 7) % 3 === 0 && u > 3 && u < w - 4 - ((f.feat.seed * 97 + v) % 9);
        return line ? [K('cyan', 2), K('cyan', 1)] : [K('cyan', 0), 0];
      }
    }
    // light strip across the face
    if (v === 4) return [K('steel', 4), K('steel', 2)];
    if (v === 3 || v === 5) return [K('steel', 1), 0];
    // padded panels
    const u = ((x % 16) + 16) % 16;
    if (u === 0) return [K('ink', 2), 0];
    if (u === 1) return [K('ink', 5), 0];
    if (v >= h - 5) return [v === h - 5 ? K('steel', 1) : ((x >> 3) & 1) ? K('ink', 3) : K('ink', 2), 0]; // kick plate
    if (v === h - 6) return [K('ink', 2), 0];
    const pad = (v - 7) % 8;
    if (pad === 0) return [K('ink', 3), 0];
    return [pad === 1 ? K('steel', 0) : K('ink', 4), 0];
  },
  features(tx0, tx1, row) {
    const len = tx1 - tx0 + 1;
    if (len >= 20) {
      // asymmetric composition: wide observation window off-centre (landmark), weapon rack + screens elsewhere
      const ow = 96, cx = (tx0 + Math.round(len * 0.62)) * 16;
      const out: Feature[] = [{ kind: 'observation', x0: cx - ow / 2, x1: cx + ow / 2, seed: 0.3 }];
      out.push({ kind: 'buttress', x0: cx - ow / 2 - 12, x1: cx - ow / 2, seed: 0.1 }, { kind: 'buttress', x0: cx + ow / 2, x1: cx + ow / 2 + 12, seed: 0.2 });
      const rx = (tx0 + Math.round(len * 0.2)) * 16;
      out.push({ kind: 'rack', x0: rx - 22, x1: rx + 22, seed: 0.4 });
      out.push({ kind: 'screen', x0: (tx0 + 2) * 16 + 2, x1: (tx0 + 2) * 16 + 22, seed: 0.5 });
      out.push({ kind: 'screen', x0: (tx1 - 2) * 16 - 6, x1: (tx1 - 2) * 16 + 14, seed: 0.7 });
      return out;
    }
    return layFeatures(tx0, tx1, row, 12, 6, [{ kind: 'screen', w: 20, weight: 2 }, { kind: 'none', w: 0, weight: 1 }]);
  },
  featureLight(f) {
    if (f.kind === 'screen') return { dx: 0, dy: 10, radius: 40, color: 0x1fa3c2, intensity: 0.4 };
    if (f.kind === 'observation') return { dx: 12, dy: 30, radius: 170, color: 0xcf5114, intensity: 0.55, flicker: 0.02 };
    if (f.kind === 'rack') return { dx: 0, dy: 16, radius: 80, color: 0xffb45c, intensity: 0.7, flicker: 0.04 };
    return null;
  },
});

// ================================================================== HUB
const hub = make({
  id: 'hub', ambient: 0x4c4862, fill: { color: 0xffb45c, intensity: 0.28 }, outline: OUT,
  topBase: (x, y) => {
    // hull-top service layer: armour plates crossed by pipe runs, cable trays and vent grilles
    const py = ((y % 48) + 48) % 48, px = ((x % 64) + 64) % 64;
    if (py === 20 || py === 24) return K('ink', 2);
    if (py > 20 && py < 24) return py === 21 ? K('steel', 3) : py === 22 ? K('steel', 1) : K('steel', 0); // pipe
    if (px >= 40 && px < 52 && py > 30 && py < 42) return (py & 1) ? K('ink', 2) : K('steel', 0); // vent grille
    if (px === 8 && (py < 18 || py > 26)) return K('ember', 1); // cable tray
    const s = plates(x, y, 16, 32, 8, 5);
    const b = bevel(s, x, y);
    if (b === -1) return K('ink', 3);
    const e = { l: x - s.x, t: y - s.y };
    if ((e.l === 3 || e.l === 12) && (e.t === 3 || e.t === 28)) return K('steel', 1);
    return s.id > 0.5 ? K('ink', 5) : K('steel', 0);
  },
  topHi: K('steel', 1), topFront: K('steel', 2), topLo: K('ink', 3),
  lowBase: K('bone', 2), lowFace: K('ink', 4),
  bankA: K('steel', 0), bankB: K('ink', 2), pitDeep: K('ink', 0), pitGlow: K('ember', 0),
  doorFrame: { a: K('steel', 0), b: K('steel', 1), c: K('steel', 2), glow: K('ember', 4) },
  decals: [{ kind: 'scuff', weight: 4, where: 'any' }, { kind: 'cable', weight: 4, where: 'wall' }, { kind: 'stripes', weight: 1, where: 'wall' }, { kind: 'oil', weight: 2, where: 'any' }, { kind: 'bolt', weight: 2, where: 'any' }, { kind: 'rubble', weight: 1, where: 'wall' }],
  bridgeA: K('steel', 1), bridgeB: K('ink', 4),
}, {
  floor(x, y) {
    const s = plates(x, y, 32, 16, 16, 31);
    const e = { l: x - s.x, r: s.x + 31 - x, t: y - s.y, b: s.y + 15 - y };
    if (e.r === 0 || e.b === 0) return K('ink', 2);
    if (e.t === 0 || e.l === 0) return K('ink', 5);
    if ((e.l === 2 || e.r === 2) && (e.t === 2 || e.b === 2)) return K('steel', 0);
    if (s.id < 0.05) { // grating plate: slots over a warm under-deck
      if (e.l > 2 && e.r > 2 && e.t > 2 && e.b > 2) return (x & 1) ? K('ink', 1) : K('ink', 4);
    }
    const tone = s.id > 0.6 ? K('ink', 4) : s.id > 0.3 ? K('ink', 4) : K('ink', 3);
    let c = grain(x, y, tone, shade(tone, 1), 7, 0.3);
    const wear = fbm(x, y, 48, 3);
    if (wear > 0.64) c = dith(x, y, c, K('bone', 1), (wear - 0.64) * 2.5);
    return c;
  },
  floorEm(x, y) {
    const s = plates(x, y, 32, 16, 16, 31);
    if (s.id < 0.05) { const lx = x - s.x, ly = y - s.y; if (lx > 2 && lx < 29 && ly > 2 && ly < 13 && (x & 1) && (y % 3 === 0)) return K('ember', 0); }
    return 0;
  },
  motif(room, x, y, b) {
    const d = ((): Col => {
    const tid = room.templateId;
    if (tid === 'hub_training') return lab.motif!(room, x, y, K('ink', 4));
    if (tid === 'hub_hangar') {
      // landing pad: painted ring + corner chevrons (hazard zone), worn
      const q = roomPolar(room, x, y), R = q.R * 0.8, worn = hash2(x >> 1, y >> 1, 9) > 0.78;
      if (worn) return 0;
      if (Math.abs(q.r - R) < 1.2) return K('bone', 2);
      if (Math.abs(q.r - R) < 4 && q.r > R && (Math.floor(q.a * 16) & 1)) return K('ink', 2);
      return 0;
    }
    if (tid === 'hub_bridge') {
      // command runner down the middle: ink border, teal inlay lines
      const q = roomPolar(room, x, y), off = Math.abs(q.dx);
      if (off < 24 && q.dy > -40) return off > 22 ? K('ink', 2) : off > 20 ? K('teal', 2) : (Math.abs(q.dy) % 12 < 1 ? K('teal', 1) : K('ink', 3));
      return 0;
    }
    if (tid === 'hub_engineering') {
      const q = roomPolar(room, x, y);
      if (q.r < 56 && q.r > 44) return (Math.floor(q.a * 10) & 1) ? K('ink', 2) : K('ink', 3);
      if (Math.abs(q.r - 57) < 1) return K('steel', 0);
      return 0;
    }
    if (tid && tid.startsWith('hub_') && tid !== 'hub_quarters') return 0;
    if (tid !== 'hub_quarters' && room.kind !== 'hub' && room.kind !== 'start') return 0;
    const q = roomPolar(room, x, y);
    // woven hearth rug: filled oval, bone weave with an ember border and a diamond band
    const R = q.R * 0.75, rr = Math.hypot(q.dx, q.dy * 1.6);
    if (rr < R) {
      if (rr > R - 1.5) return K('ink', 2);
      if (rr > R - 4) return K('ember', 1);
      if (Math.abs(rr - (R - 9)) < 2.5) return ((Math.abs(q.dx) + Math.abs(q.dy)) % 6 < 2) ? K('ember', 2) : K('bone', 1);
      return ((x + y) % 4 === 0) ? K('ink', 4) : K('bone', 1);
    }
    return 0;
    })();
    if (d) return d;
    return hubDeckMaterial(room.templateId, x, y, b, room);
  },
  voidPx(x, y) {
    // far backdrop: the planet Ashkar's limb hangs beyond the hull (west of the bridge), plus nebula + stars
    const d = Math.hypot(x - 140, y - 520);
    if (d < 260) {
      if (d > 257) return K('ember', 3);
      const lit = (x - 140) + (y - 520) * 0.4 > 60;
      const band = Math.sin(y * 0.09 + Math.sin(x * 0.02) * 3) > 0.55;
      return lit ? (band ? K('ember', 2) : K('ember', 1)) : band ? K('ember', 0) : K('ink', 1);
    }
    if (d < 266) return dith(x, y, K('ink', 0), K('ember', 0), (266 - d) / 9);
    return stars(x, y, 17, 0.02) || (fbm(x, y, 80, 2) > 0.7 ? dith(x, y, K('ink', 0), K('ink', 1), 0.4) : K('ink', 0));
  },
  voidEm(x, y) { const d = Math.hypot(x - 140, y - 520); return d < 260 && d > 254 ? K('ember', 1) : 0; },
  hazard: plasma,
  outer(x, v) { return (x % 24 === 0 || v % 10 === 0) ? K('ink', 1) : K('ink', 2); },
  face(f) {
    const { x, v, h } = f;
    if (v === 0) return [K('steel', 2), 0];
    if (v === 1 || v === 2) return [K('ink', 2), 0];
    const k = f.feat?.kind;
    if (k) {
      const u = x - f.feat!.x0, w = f.feat!.x1 - f.feat!.x0;
      if (k === 'buttress') {
        if (u === 0) return [K('steel', 2), 0];
        if (u >= w - 2) return [K('ink', 2), 0];
        if (v % 7 === 3 && (u === 2 || u === w - 4)) return [K('steel', 3), 0];
        return [K('steel', 0), 0];
      }
      if (k === 'window') {
        if (v >= 4 && v < h - 7 && u >= 0 && u < w) {
          if (u < 2 || u >= w - 2 || v < 6 || v >= h - 9) return [u === 0 || v === 4 ? K('steel', 2) : K('steel', 0), 0];
          const sx = stars(x * 3, v * 5, 4, 0.05);
          return [sx || (u + v) % 11 === 0 && v < 10 ? K('steel', 3) : K('ink', 0), sx ? K('ink', 3) : 0];
        }
      }
      if (k === 'lamp') {
        if (v >= 5 && v <= 9 && u >= w / 2 - 3 && u <= w / 2 + 2) {
          if (v === 5 || v === 9) return [K('steel', 0), 0];
          return [K('ember', 6), K('ember', 5)];
        }
      }
      if (k === 'lamp_off' && v >= 5 && v <= 9 && u >= w / 2 - 3 && u <= w / 2 + 2) return [v === 5 || v === 9 ? K('steel', 0) : K('ink', 2), 0];
      if (k === 'breach' && v >= 3 && v < h - 4) {
        // hull breach patched with a riveted plate (damaged) — jagged hole edge showing space
        const cxr = w / 2, dd = Math.hypot(u - cxr, (v - h / 2) * 1.3) + (hash2(u, v, 4) - 0.5) * 3;
        if (dd < 6) return HUB.state === 0 ? [stars(x * 3, v * 3, 2, 0.08) || K('ink', 0), 0] : [(u + v) % 5 === 0 ? K('steel', 2) : K('bone', 2), 0];
        if (dd < 8) return [K('ink', 1), 0];
        if (dd < 9.5) return [K('ember', 1), 0];
      }
      if (k === 'pipes') {
        const pu = u % 5;
        return [pu === 0 ? K('steel', 2) : pu === 4 ? K('ink', 2) : K('steel', 1), 0];
      }
    }
    // horizontal pipe run
    if (v === 8) return [K('steel', 2), 0];
    if (v === 9 || v === 10) return [K('steel', 0), 0];
    if (v === 11) return [K('ink', 2), 0];
    const u = ((x % 24) + 24) % 24;
    if (u === 0) return [K('ink', 2), 0];
    if (u === 1) return [K('ink', 5), 0];
    if (v >= h - 4) return [v === h - 4 ? K('steel', 0) : K('ink', 3), 0];
    if (v > 14 && v < h - 6 && u > 6 && u < 18 && (v & 1) === 0) return [K('ink', 2), 0]; // vent slits
    return [grain(x, v, K('ink', 4), K('ink', 5), 9, 0.15), 0];
  },
  features(tx0, tx1, row) {
    const fs = layFeatures(tx0, tx1, row, 33, 5, [{ kind: 'window', w: 28, weight: 2 }, { kind: 'lamp', w: 12, weight: 3 }, { kind: 'pipes', w: 15, weight: 1 }, { kind: 'breach', w: 20, weight: HUB.state === 0 ? 2 : HUB.state === 1 ? 1 : 0 }]);
    // damaged ship: most lamps dead until repaired
    for (const f of fs) if (f.kind === 'lamp' && f.seed < [0.75, 0.35, 0][HUB.state]) f.kind = 'lamp_off';
    return fs;
  },
  featureLight(f) {
    if (f.kind === 'lamp_off') return HUB.state === 0 && f.seed < 0.2 ? { dx: 0, dy: 8, radius: 30, color: 0xcf5114, intensity: 0.4, flicker: 0.8 } : null;
    if (f.kind === 'breach') return { dx: 0, dy: 10, radius: 40, color: 0x97abc6, intensity: 0.3, flicker: 0.3 };
    if (f.kind === 'lamp') return { dx: 0, dy: 10, radius: 72, color: 0xffb45c, intensity: 0.85, flicker: 0.06 };
    if (f.kind === 'window') return { dx: 0, dy: 10, radius: 48, color: 0x97abc6, intensity: 0.35 };
    return null;
  },
});

// ================================================================== ASHKAR
const ashkar = make({
  id: 'ashkar', ambient: 0x564048, fill: { color: 0xb9aa8f, intensity: 0.32 }, outline: OUT,
  topBase: (x, y) => {
    const v = voronoi(x, y, 7, 13);
    if (v.d2 - v.d1 < 1.1) return K('ink', 3);
    const tone = v.id > 0.7 ? K('steel', 0) : v.id > 0.25 ? K('ink', 5) : K('ink', 4);
    // lit upper-left side of each hex column end
    if ((x - v.cx) + (y - v.cy) < -3.5) return shade(tone, 1);
    return grain(x, y, tone, darken(tone, 1), 2, 0.25);
  },
  topHi: K('steel', 1), topFront: K('steel', 2), topLo: K('ink', 2),
  lowBase: K('steel', 1), lowFace: K('ink', 3),
  bankA: K('ink', 4), bankB: K('ink', 2), pitDeep: K('ink', 0), pitGlow: 0,
  doorFrame: { a: K('ink', 4), b: K('steel', 0), c: K('steel', 1), glow: K('ember', 4) },
  decals: [{ kind: 'crack', weight: 3, where: 'any' }, { kind: 'ash', weight: 4, where: 'any' }, { kind: 'rubble', weight: 3, where: 'wall' }, { kind: 'scorch', weight: 2, where: 'open' }, { kind: 'slag', weight: 4, where: 'liquid' }, { kind: 'chain', weight: 1, where: 'any' }, { kind: 'bones', weight: 1, where: 'any' }, { kind: 'glyph', weight: 1, where: 'open' }],
  bridgeA: K('steel', 0), bridgeB: K('ink', 3),
}, {
  floor(x, y) {
    const s = flagstone(x, y, 16, 101);
    const tone = s.id < 0.04 ? K('ink', 2) : s.id > 0.5 && s.id < 0.52 ? K('bone', 1) : s.id > 0.7 ? K('ink', 4) : K('ink', 3);
    const b = bevel(s, x, y);
    if (b === -1) return K('ink', 1);
    let c = tone;
    if (b === 1) c = shade(tone, 1); else if (b === -0.5) c = darken(tone, 1);
    else if (hash2(x, y, 3) < 0.05) c = darken(tone, 1);
    else if (hash2(x, y, 4) < 0.03) c = shade(tone, 1);
    if (s.id > 0.85 && crackAt(x, y, 9, Math.floor(s.id * 100))) c = K('ink', 1);
    // Circuit traces: dead colony conduits inlaid in the basalt, right-angled runs on a 24 px lattice (rare zones)
    if (vnoise(x, y, 90, 404) > 0.62) {
      const cx = Math.floor(x / 24), cy = Math.floor(y / 24), lx = x - cx * 24, ly = y - cy * 24;
      const hrz = hash2(cx, cy, 405) > 0.5, off = 6 + Math.floor(hash2(cx, cy, 406) * 12);
      const on = hrz ? (ly === off && lx > 2) || (lx === 2 && Math.abs(ly - off) < 6) : (lx === off && ly > 2) || (ly === 2 && Math.abs(lx - off) < 6);
      if (on) c = K('teal', 1);
      if (on && hash2(cx, cy, 407) > 0.8 && ((hrz ? lx : ly) === 20)) c = K('teal', 3);
    }
    const ash = vnoise(x, y, 30, 77);
    if (ash > 0.75 && hash2(x, y, 6) < (ash - 0.75) * 1.5) c = shade(c, 1);
    return c;
  },
  floorEm(x, y) {
    const s = flagstone(x, y, 16, 101);
    if (s.id > 0.975 && crackAt(x, y, 9, Math.floor(s.id * 100), 0.02)) return K('ember', 1);
    return 0;
  },
  motif(room, x, y) {
    if (!combatRoom(room)) return 0;
    const q = roomPolar(room, x, y);
    const R = q.R * 0.62;
    if (Math.abs(q.r - R) < 1) return K('teal', 2);
    if (Math.abs(q.r - (R - 4)) < 0.6) return K('teal', 1);
    return 0;
  },
  motifEm(room, x, y) {
    if (!combatRoom(room)) return 0;
    const q = roomPolar(room, x, y);
    const R = q.R * 0.62;
    return 0;
  },
  voidPx(x, y) { const h = hash2(x, y, 5); return h < 0.002 ? K('ember', 2) : K('ink', 0); },
  hazard: lava,
  outer(x, v) {
    const col = Math.floor((x + Math.floor(hash2(Math.floor(x / 6), 0, 3) * 3)) / 6);
    const u = x - col * 6;
    return u === 0 ? K('ink', 1) : u === 1 ? K('ink', 3) : K('ink', 2);
  },
  face(f) {
    const { x, v, h } = f;
    if (v === 0) return [K('steel', 1), 0];
    if (v === 1) return [K('ink', 4), 0];
    if (v === 2) return [K('ink', 1), 0];
    const k = f.feat?.kind;
    const u = f.feat ? x - f.feat.x0 : 0, w = f.feat ? f.feat.x1 - f.feat.x0 : 0;
    if (k === 'buttress') {
      // stepped ziggurat pilaster
      const step = v < 10 ? 2 : v < 20 ? 1 : 0;
      if (u < step || u >= w - step) return [K('ink', 1), 0];
      if (u === step) return [K('steel', 1), 0];
      if (u === w - step - 1) return [K('ink', 2), 0];
      if (v === 10 || v === 20) return [K('steel', 0), 0];
      return [grain(x, v, K('ink', 5), K('steel', 0), 5, 0.3), 0];
    }
    if (k === 'alcove') {
      if (inArch(u - 2, v - 5, w - 4, h - 9)) {
        const iv = v - 5;
        if (iv > h - 18) { // crucible glow bowl
          const g = (u + iv) % 3 === 0;
          return [g ? K('ember', 6) : K('ember', 4), g ? K('ember', 5) : K('ember', 3)];
        }
        return [iv < 4 ? K('ink', 0) : dith(x, v, K('ink', 1), K('ember', 1), iv / (h - 9)), 0];
      }
      if (inArch(u - 1, v - 4, w - 2, h - 7)) return [u < w / 2 ? K('steel', 0) : K('ink', 2), 0];
    }
    if (k === 'chain') {
      const cx = w >> 1;
      if ((u === cx || u === cx + 1) && v < h - 6) return [(v & 3) < 2 ? (u === cx ? K('steel', 2) : K('steel', 0)) : (u === cx ? K('ink', 1) : K('steel', 1)), 0];
    }
    if (k === 'glyph' && v > 8 && v < 22) {
      const gx = Math.floor(u / 4), gy = Math.floor((v - 9) / 4);
      const on = hash2(gx, gy, Math.floor(f.feat!.seed * 1000)) > 0.55 && (u % 4) !== 3 && ((v - 9) % 4) !== 3;
      if (on) return [K('ember', 2), K('ember', 2)];
    }
    // columnar basalt
    const ci = Math.floor((x + Math.floor(hash2(Math.floor(x / 6), 1, 3) * 3)) / 6);
    const cu = x - ci * 6 + (Math.floor(hash2(Math.floor(x / 6), 1, 3) * 3));
    const joint = Math.floor(hash2(ci, 7, 9) * (h - 8)) + 4;
    let c: Col;
    if (cu <= 0) c = K('ink', 1);
    else if (cu === 1) c = K('ink', 5);
    else if (cu >= 5) c = K('ink', 2);
    else c = hash2(ci, 3, 3) > 0.5 ? K('ink', 3) : K('ink', 4);
    if (v === joint) c = K('ink', 1);
    if (v === joint + 1 && cu > 0) c = shade(c, 1);
    // band of ziggurat step
    if (v === 13) c = K('ink', 1); else if (v === 14) c = K('steel', 0);
    let e: Col = 0;
    if (v >= h - 3) { c = v === h - 3 ? K('ember', 1) : K('ink', 1); if (v === h - 3 && hash2(x, 3, 1) > 0.5) e = K('ember', 1); }
    else if (v > h - 9) c = dith(x, v, c, K('ink', 2), (v - (h - 9)) / 6);
    return [c, e];
  },
  features(tx0, tx1, row) {
    return layFeatures(tx0, tx1, row, 51, 6, [{ kind: 'alcove', w: 14, weight: 3 }, { kind: 'chain', w: 6, weight: 2 }, { kind: 'glyph', w: 16, weight: 2 }, { kind: 'none', w: 0, weight: 1 }], 14);
  },
  featureLight(f) {
    if (f.kind === 'alcove') return { dx: 0, dy: 12, radius: 80, color: 0xf5822a, intensity: 1.0, flicker: 0.25 };
    if (f.kind === 'glyph') return { dx: 0, dy: 6, radius: 36, color: 0x93300d, intensity: 0.5, flicker: 0.1 };
    return null;
  },
});
ashkar.hazardFrameMs = 160;

// ================================================================== ULUN
const ulun = make({
  id: 'ulun', ambient: 0x3e5a66, fill: { color: 0x78bfa9, intensity: 0.3 }, outline: OUT,
  topBase: (x, y) => {
    const s = flagstone(x, y, 8, 41);
    const b = bevel(s, x, y);
    if (b === -1) return K('teal', 2);
    const pat = fbm(x, y, 10, 3);
    return pat > 0.62 ? dith(x, y, K('teal', 4), K('teal', 5), (pat - 0.62) * 4) : K('teal', 3);
  },
  topHi: K('teal', 5), topFront: K('teal', 6), topLo: K('teal', 1),
  lowBase: K('bone', 2), lowFace: K('teal', 1),
  bankA: K('teal', 4), bankB: K('teal', 1), pitDeep: K('ink', 0), pitGlow: 0,
  doorFrame: { a: K('teal', 2), b: K('teal', 3), c: K('teal', 4), glow: K('cyan', 2) },
  decals: [{ kind: 'puddle', weight: 5, where: 'any' }, { kind: 'coral', weight: 3, where: 'wall' }, { kind: 'crack', weight: 2, where: 'any' }, { kind: 'pages', weight: 2, where: 'open' }, { kind: 'rubble', weight: 2, where: 'wall' }, { kind: 'glyph', weight: 1, where: 'open' }],
  bridgeA: K('teal', 3), bridgeB: K('bone', 1),
}, {
  floor(x, y) {
    // rotated-checker diamonds with borders
    const u = x + y, v = x - y;
    const du = ((u % 16) + 16) % 16, dv = ((v % 16) + 16) % 16;
    const cellc = ((Math.floor(u / 16) + Math.floor(v / 16)) & 1) === 0;
    let c: Col = du === 0 || dv === 0 ? K('teal', 1) : cellc ? K('teal', 2) : K('teal', 3);
    if (du === 1 || dv === 1) c = shade(c, 1);
    const wet = fbm(x, y, 40, 9);
    if (wet > 0.6) c = dith(x, y, c, K('teal', 2), (wet - 0.6) * 2);
    if (wet > 0.7 && hash2(x, y, 3) > 0.97) c = K('cyan', 0);
    const verd = fbm(x, y, 22, 31);
    if (verd > 0.7) c = dith(x, y, c, K('teal', 3), (verd - 0.7) * 2.5);
    return c;
  },
  motif(room, x, y) {
    if (room.kind === 'corridor') return 0;
    const horiz = room.w >= room.h;
    const q = roomPolar(room, x, y);
    const off = Math.abs(horiz ? q.dy : q.dx);
    const along = horiz ? q.dx : q.dy;
    const L = (horiz ? room.w : room.h) * 8 - 32;
    if (Math.abs(along) > L) return 0;
    if (off < 20 && off > 18.5) return K('teal', 3);
    if (off < 17 && off > 16) return K('teal', 1);
    if (off < 16) {
      const a = ((Math.abs(along) + off) % 12), b = ((Math.abs(along) - off + 120) % 12);
      if (a < 1 || b < 1) return K('teal', 3);
      return K('teal', 1);
    }
    return 0;
  },
  motifEm(room, x, y) {
    if (room.kind === 'corridor') return 0;
    const horiz = room.w >= room.h;
    const q = roomPolar(room, x, y);
    const off = Math.abs(horiz ? q.dy : q.dx), along = horiz ? q.dx : q.dy;
    if (off < 1 && Math.abs(along) < (horiz ? room.w : room.h) * 8 - 32 && ((Math.floor(along) % 8) + 8) % 8 === 0) return K('cyan', 1);
    return 0;
  },
  voidPx(x, y) { const r = Math.sin(x * 0.08 + Math.sin(y * 0.15) * 2); return r > 0.97 ? K('teal', 0) : K('ink', 0); },
  hazard: (x, y, ph, s) => water(x, y, ph, s, true),
  outer(x, v) { const u = ((x % 32) + 32) % 32; return inRoundArch(u - 6, v - 4, 20, 40) ? K('ink', 1) : K('teal', 1); },
  face(f) {
    const { x, v, h } = f;
    if (v === 0) return [K('teal', 5), 0];
    if (v === 1) return [K('teal', 2), 0];
    const k = f.feat?.kind;
    const u = f.feat ? x - f.feat.x0 : 0, w = f.feat ? f.feat.x1 - f.feat.x0 : 0;
    if (k === 'buttress') {
      if (u === 0) return [K('teal', 4), 0];
      if (u >= w - 1) return [K('teal', 1), 0];
      if (v > h - 7) return [hash2(x, v, 2) > 0.5 ? K('bone', 3) : K('teal', 5), 0]; // coral crust
      return [(v % 8 === 0) ? K('teal', 2) : K('teal', 3), 0];
    }
    if (k === 'coral') {
      const cx = w / 2, d = Math.hypot(u - cx, (v - h + 8) * 1.2);
      if (d < 7) { const b = hash2(x, v, 7); return b > 0.6 ? [K('cyan', 3), K('cyan', 2)] : b > 0.3 ? [K('teal', 5), K('cyan', 0)] : [K('teal', 3), 0]; }
    }
    if (k === 'rose') {
      const d = Math.hypot(u - w / 2 + 0.5, v - 13);
      if (d < 9) {
        if (d > 7.6) return [K('teal', 4), 0];
        const a = Math.atan2(v - 13, u - w / 2 + 0.5);
        const spoke = Math.abs(Math.sin(a * 4)) < 0.25 || Math.abs(d - 4) < 0.6;
        return spoke ? [K('teal', 3), 0] : [K('cyan', 1), K('cyan', 1)];
      }
    }
    // arched data-stack niches every 16px
    const au = ((x % 16) + 16) % 16;
    if (inArch(au - 3, v - 4, 10, h - 8)) {
      const iv = v - 4;
      if (iv < 6) return [K('ink', 1), 0];
      const shelf = (iv - 6) % 5;
      if (shelf === 0) return [K('steel', 0), 0];
      const book = hash2(x, Math.floor((iv - 6) / 5), 13);
      if (book > 0.9) return [K('cyan', 1), K('cyan', 0)];
      return [book > 0.5 ? K('bone', 1) : book > 0.2 ? K('teal', 1) : K('ink', 2), 0];
    }
    if (inArch(au - 2, v - 3, 12, h - 6)) return [au < 8 ? K('teal', 4) : K('teal', 1), 0];
    let c = (v % 9 === 5) ? K('teal', 1) : K('teal', 2);
    const streak = hash2(x, 0, 21) > 0.82 && v < h * 0.7;
    if (streak) c = K('teal', 1);
    if (v > h - 9) c = dith(x, v, c, K('teal', 1), 0.6); // water line
    if (v > h - 5 && hash2(x, v, 3) > 0.55) c = hash2(x, v, 4) > 0.5 ? K('bone', 2) : K('teal', 4);
    return [c, 0];
  },
  features(tx0, tx1, row) {
    return layFeatures(tx0, tx1, row, 61, 6, [{ kind: 'coral', w: 16, weight: 3 }, { kind: 'rose', w: 20, weight: 1 }, { kind: 'none', w: 0, weight: 2 }], 10);
  },
  featureLight(f) {
    if (f.kind === 'coral') return { dx: 0, dy: 4, radius: 60, color: 0x1fa3c2, intensity: 0.75, flicker: 0.08 };
    if (f.kind === 'rose') return { dx: 0, dy: 12, radius: 64, color: 0x4f9e8f, intensity: 0.5 };
    return null;
  },
});

// ================================================================== VERGE
const verge = make({
  id: 'verge', ambient: 0x463a5e, fill: { color: 0xb9aa8f, intensity: 0.3 }, outline: OUT,
  topBase: (x, y) => {
    const s = plates(x, y, 16, 16, 8, 71);
    const b = bevel(s, x, y);
    if (b === -1) return K('bone', 2);
    let c = grain(x, y, K('bone', 3), K('bone', 4), 4, 0.25);
    if (crackAt(x, y, 13, 5, 0.03)) c = K('void', 2);
    return c;
  },
  topHi: K('bone', 5), topFront: K('bone', 5), topLo: K('bone', 1),
  lowBase: K('bone', 3), lowFace: K('bone', 1),
  bankA: K('bone', 2), bankB: K('ink', 3), pitDeep: K('void', 0), pitGlow: 0,
  doorFrame: { a: K('bone', 1), b: K('bone', 2), c: K('bone', 4), glow: K('crimson', 3) },
  decals: [{ kind: 'crack', weight: 3, where: 'any' }, { kind: 'bones', weight: 2, where: 'any' }, { kind: 'rubble', weight: 3, where: 'wall' }, { kind: 'glyph', weight: 2, where: 'open' }, { kind: 'shard', weight: 2, where: 'any' }],
  bridgeA: K('bone', 3), bridgeB: K('bone', 1),
}, {
  floor(x, y) {
    const s = plates(x, y, 32, 16, 16, 81);
    let c = slabFloor(x, y, s, [K('bone', 1), K('bone', 1), K('bone', 1), K('ink', 3)], K('void', 0), 6, 0.15);
    const e = { l: x - s.x, t: y - s.y };
    if (s.id > 0.78 && e.t > 4 && e.t < 12 && e.l > 4 && e.l < 27 && (e.t % 3 === 0) && hash2(x >> 1, y, 3) > 0.35) c = K('ink', 3); // inscription
    if (vnoise(x, y, 60, 2) > 0.62 && crackAt(x, y, 20, 9, 0.02)) c = K('void', 2);
    return c;
  },
  floorEm(x, y) { return vnoise(x, y, 60, 2) > 0.7 && crackAt(x, y, 20, 9, 0.01) ? K('void', 1) : 0; },
  motif(room, x, y) {
    if (!combatRoom(room)) return 0;
    const q = roomPolar(room, x, y);
    const R = q.R * 0.6;
    if (Math.abs(q.r - R) < 1.2 || Math.abs(q.r - R + 6) < 0.6) return K('bone', 2);
    if (q.r < R - 6 && q.r > R - 11 && ((Math.floor(q.a * 10) & 1) === 0)) return K('void', 1);
    return 0;
  },
  voidPx(x, y) {
    const s = stars(x, y, 9, 0.015);
    if (s) return s;
    const n = fbm(x, y, 70, 4);
    if (n > 0.66) return dith(x, y, K('void', 0), K('void', 1), (n - 0.66) * 3);
    return n > 0.5 ? dith(x, y, K('ink', 0), K('void', 0), (n - 0.5) * 5) : K('ink', 0);
  },
  voidEm(x, y) { return hash2(x, y, 9) < 0.0015 ? K('void', 3) : 0; },
  pit(x, y, d) {
    const s = stars(x, y, 9, 0.015);
    if (d < 4) return [K('void', 3), K('void', 2)];
    if (d < 9) return [dith(x, y, K('void', 2), K('void', 0), (d - 4) / 5), K('void', 0)];
    return [s || K('ink', 0), 0];
  },
  hazard: rift,
  outer(x, v) { const n = hash2(Math.floor(x / 5), Math.floor(v / 6), 3); return n > 0.7 ? K('bone', 1) : n > 0.3 ? K('ink', 3) : K('ink', 2); },
  face(f) {
    const { x, v, h } = f;
    if (v === 0) return [K('bone', 4), 0];
    if (v === 1) return [K('bone', 1), 0];
    const k = f.feat?.kind;
    const u = f.feat ? x - f.feat.x0 : 0, w = f.feat ? f.feat.x1 - f.feat.x0 : 0;
    if (k === 'buttress') {
      if (u === 0) return [K('bone', 4), 0];
      if (u >= w - 1) return [K('bone', 1), 0];
      const d = Math.hypot(u - w / 2 + 0.5, v - 9);
      if (Math.abs(d - 4) < 0.8) return [K('bone', 4), 0]; // halo ornament
      return [K('bone', 2), 0];
    }
    if (k === 'reliquary') {
      if (inRoundArch(u - 2, v - 5, w - 4, h - 10)) {
        const iv = v - 5;
        if (Math.hypot(u - w / 2 + 0.5, iv - 8) < 3) return [K('crimson', 4), K('crimson', 3)];
        return [iv < 3 ? K('ink', 0) : dith(x, v, K('ink', 1), K('crimson', 0), 0.4), 0];
      }
    }
    // burial niche rows
    const nu = ((x % 16) + 16) % 16;
    const row2 = v >= 18;
    const nv = row2 ? v - 18 : v - 5;
    if (nu >= 3 && nu <= 12 && nv >= 0 && nv < 9 && v < h - 4) {
      if (nv === 0 || nu === 3) return [K('ink', 1), 0];
      const occupied = hash2(Math.floor(x / 16), row2 ? 1 : 0, 5) > 0.4;
      if (occupied && nv > 2 && nu > 4 && nu < 12) return [nv === 3 ? K('bone', 4) : K('bone', 3), 0];
      return [K('ink', 2), 0];
    }
    let c = (v === 15 || v === 16) ? (v === 15 ? K('bone', 3) : K('bone', 1)) : K('bone', 2);
    if (crackAt(x, v + f.y, 11, 4, 0.03)) c = K('void', 2);
    if (v >= h - 4) c = v === h - 4 ? K('bone', 3) : K('bone', 1);
    return [c, 0];
  },
  features(tx0, tx1, row) {
    return layFeatures(tx0, tx1, row, 71, 6, [{ kind: 'reliquary', w: 14, weight: 2 }, { kind: 'none', w: 0, weight: 1 }], 12);
  },
  featureLight(f) {
    if (f.kind === 'reliquary') return { dx: 0, dy: 10, radius: 56, color: 0xb7243a, intensity: 0.6, flicker: 0.2 };
    if (f.kind === 'buttress') return { dx: 0, dy: 14, radius: 40, color: 0x9a6ad0, intensity: 0.25 };
    return null;
  },
});
verge.bankPitH = 6;

/** hub growth state used while baking a hub map (0 damaged · 1 partly repaired · 2 restored) */
export const HUB = { state: 2 };


/** Per-deck floor materials for The Last Ember (Eastward-style: each place has its own ground) */
function hubDeckMaterial(tid: string, x: number, y: number, b: Col, room?: RoomInfo): Col {
  const wear = hash2(x, y, 31);
  if (room && tid.startsWith('hub_') && tid !== 'hub_training') {
    // threshold trim where a deck material meets corridor plating: dark seam + steel edge strip + dithered blend
    const dx = Math.min(x - room.x * 16, (room.x + room.w) * 16 - 1 - x), dy = Math.min(y - room.y * 16, (room.y + room.h) * 16 - 1 - y);
    const dd = Math.min(dx, dy);
    if (dd === 0) return K('ink', 2);
    if (dd === 1) return K('steel', 0);
    if (dd === 2) return K('ink', 3);
    if (dd < 6 && ((x + y) & 1) && dd - 2 < bayer(x, y) * 4) return b;
  }
  switch (tid) {
    case 'hub_bridge': { // polished dark command tiles with a teal hairline grid
      const u = ((x % 16) + 16) % 16, v = ((y % 16) + 16) % 16;
      if (u === 0 || v === 0) return K('teal', 0);
      if (u === 1 || v === 1) return K('ink', 4);
      return wear < 0.03 ? K('ink', 4) : (u + v) === 24 ? K('ink', 4) : K('ink', 3);
    }
    case 'hub_hangar': { // diamond-tread deck, oil stains, painted bay lines
      const u = ((x % 32) + 32) % 32, v = ((y % 32) + 32) % 32;
      if (u === 0 || v === 0) return K('ink', 2);
      const tread = ((x + 2 * y) % 6 === 0) || ((x - 2 * y) % 6 === 0 && (x + y) % 2 === 0);
      const oil = vnoise(x, y, 40, 41) > 0.8;
      if (oil) return tread ? K('ink', 3) : K('ink', 3);
      return tread ? K('steel', 0) : K('ink', 4);
    }
    case 'hub_armory': { // heavy grating over a dark sump, ember spill under the forge side
      const u = ((x % 8) + 8) % 8;
      if (u === 0 || u === 1) return K('steel', 0);
      return (y & 1) ? K('ink', 2) : K('ink', 3);
    }
    case 'hub_engineering': { // hex grating
      const vv = voronoi(x, y, 6, 3);
      if (vv.d2 - vv.d1 < 1.2) return K('steel', 0);
      return vv.id > 0.85 ? K('ember', 0) : K('ink', 3);
    }
    case 'hub_quarters': { // warm salvaged deck planks
      const row = Math.floor(y / 6), off = (row * 13) % 24;
      const u = ((x + off) % 24 + 24) % 24, v = ((y % 6) + 6) % 6;
      if (v === 0) return K('ink', 2);
      if (u === 0) return K('bone', 0);
      return hash2(Math.floor((x + off) / 24), row, 7) > 0.5 ? (v === 1 ? K('bone', 2) : K('bone', 1)) : (v === 1 ? K('bone', 1) : K('bone', 0));
    }
    case 'hub_medbay': { // clean pale tiles
      const u = ((x % 12) + 12) % 12, v = ((y % 12) + 12) % 12;
      if (u === 0 || v === 0) return K('ink', 5);
      return u === 1 || v === 1 ? K('steel', 2) : K('steel', 1);
    }
  }
  return 0;
}

const STYLES: Record<BiomeId, Style> = { lab, hub, ashkar, ulun, verge };
export function getStyle(b: BiomeId): Style { return STYLES[b] ?? lab; }
export type { TopEdge, Feature };
