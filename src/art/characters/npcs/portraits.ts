/**
 * Dialogue PORTRAITS (48x48 busts, Eastward/Unsighted-style large expressive faces) for the UI dialogue box.
 * Sheet name 'portrait_<id>' via getCharacterSheet() or getPortraitSheet(id). id ∈ rook, maren, cinder, ilo, okoro, juno, survivor_a|b|c.
 * Anims (facing 'side' only; portraits face right, mirror for a right-side speaker box):
 *   neutral (1 frame) · talk (2-frame mouth loop, 140 ms) · happy (1) · angry (1) · sad (1)
 * Origin (0,0) = top-left. Emissive layer holds glowing bits (visors, forge arm, goggles).
 */
import type { BakedAnim, BakedSheet, Facing } from '@/shared/types';
import { PixelCanvas } from '@/art/core/pixel';
import { c } from '@/art/core/palette';

type R3 = [string, string, string];
type Hair = 'short' | 'bald' | 'hood' | 'long' | 'bun' | 'cropped' | 'wild';
interface Face {
  skin: R3; hair: R3; hairStyle: Hair; coat: R3; collar?: R3;
  eye: string; brows?: number; scar?: boolean; beard?: boolean; goggles?: boolean; mask?: boolean; glasses?: boolean;
  forge?: boolean; codex?: boolean; age?: number;
}
const SK_L: R3 = [c('bone', 3), c('bone', 4), c('bone', 5)];
const SK_D: R3 = [c('bone', 1), c('bone', 2), c('bone', 3)];

export const PORTRAIT_IDS = ['rook', 'maren', 'cinder', 'ilo', 'okoro', 'juno', 'survivor_a', 'survivor_b', 'survivor_c'];

const FACES: Record<string, Face> = {
  rook: { skin: SK_L, hair: [c('crimson', 1), c('crimson', 2), c('ember', 2)], hairStyle: 'hood', coat: [c('ink', 2), c('ink', 3), c('ink', 4)], collar: [c('bone', 3), c('bone', 4), c('bone', 5)], eye: c('cyan', 4), mask: true },
  maren: { skin: SK_L, hair: [c('ink', 1), c('ink', 3), c('ink', 4)], hairStyle: 'cropped', coat: [c('teal', 1), c('teal', 2), c('teal', 3)], eye: c('teal', 2), scar: true, brows: 1 },
  cinder: { skin: SK_L, hair: [c('bone', 3), c('bone', 4), c('bone', 5)], hairStyle: 'bald', coat: [c('bone', 0), c('bone', 1), c('bone', 2)], eye: c('steel', 1), beard: true, goggles: true, forge: true, age: 2 },
  ilo: { skin: SK_L, hair: [c('teal', 2), c('teal', 3), c('teal', 4)], hairStyle: 'hood', coat: [c('teal', 2), c('teal', 3), c('teal', 4)], eye: c('cyan', 3), glasses: true, codex: true },
  okoro: { skin: SK_D, hair: [c('ink', 0), c('ink', 1), c('ink', 2)], hairStyle: 'bun', coat: [c('bone', 3), c('bone', 4), c('bone', 5)], collar: [c('teal', 1), c('teal', 2), c('teal', 3)], eye: c('ink', 1) },
  juno: { skin: SK_L, hair: [c('bone', 2), c('bone', 3), c('bone', 4)], hairStyle: 'wild', coat: [c('ember', 1), c('ember', 2), c('bone', 3)], eye: c('teal', 3), goggles: true },
  survivor_a: { skin: SK_L, hair: [c('ember', 1), c('ember', 2), c('ember', 3)], hairStyle: 'long', coat: [c('bone', 1), c('bone', 2), c('bone', 3)], eye: c('teal', 2) },
  survivor_b: { skin: SK_D, hair: [c('ink', 1), c('ink', 2), c('ink', 3)], hairStyle: 'short', coat: [c('steel', 0), c('steel', 1), c('steel', 2)], eye: c('ink', 1) },
  survivor_c: { skin: SK_L, hair: [c('steel', 2), c('steel', 3), c('steel', 4)], hairStyle: 'short', coat: [c('ink', 3), c('ink', 4), c('ink', 5)], eye: c('steel', 1), beard: true, age: 3 },
};

type Expr = 'neutral' | 'talk0' | 'talk1' | 'happy' | 'angry' | 'sad';

/** shaded ellipse: upper-left light, 3 tones */
function shadedEllipse(p: PixelCanvas, cx: number, cy: number, rx: number, ry: number, r: R3, clip?: (x: number, y: number) => boolean) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
      const q = nx * nx + ny * ny;
      if (q > 1 || (clip && !clip(x, y))) continue;
      const l = -nx * 0.6 - ny * 0.55 + (1 - q) * 0.5;
      p.px(x, y, l > 0.45 ? r[2] : l > -0.15 ? r[1] : r[0]);
    }
}

function draw(f: Face, e: Expr): { body: PixelCanvas; emi: PixelCanvas } {
  const p = new PixelCanvas(48, 48), em = new PixelCanvas(48, 48);
  const hx = 23, hy = 20; // head centre
  // shoulders / coat
  shadedEllipse(p, 24, 50, 19, 12, f.coat);
  if (f.collar) shadedEllipse(p, 24, 39, 9, 4, f.collar);
  if (f.forge) { shadedEllipse(p, 38, 44, 6, 7, [c('steel', 0), c('steel', 1), c('steel', 2)]); for (let k = 0; k < 4; k++) { p.px(36 + k, 43, c('ember', 5)); em.px(36 + k, 43, c('ember', 5)); } p.px(38, 42, c('ember', 7)); em.px(38, 42, c('ember', 7)); }
  // neck
  p.rect(20, 31, 7, 6, f.skin[0]);
  // back hair / hood behind
  if (f.hairStyle === 'hood') {
    shadedEllipse(p, hx, hy - 1, 14, 15, f.hair);
    p.poly([[hx - 12, hy - 8], [hx - 7, hy - 22], [hx + 2, hy - 13]], f.hair[2]); // hood peak swept back-up
    p.poly([[hx - 11, hy - 8], [hx - 7, hy - 19], [hx - 2, hy - 12]], f.hair[1]);
    if (f.mask) { shadedEllipse(p, 24, 41, 17, 7, f.hair); shadedEllipse(p, 10, 42, 5, 4, [c('bone', 3), c('bone', 4), c('bone', 5)]); shadedEllipse(p, 38, 42, 5, 4, [c('bone', 3), c('bone', 4), c('bone', 5)]); }
  }
  if (f.hairStyle === 'long') { shadedEllipse(p, hx, hy + 4, 13, 16, f.hair, (x) => x < hx - 6 || x > hx + 6); shadedEllipse(p, hx, hy - 2, 12, 10, f.hair); }
  if (f.hairStyle === 'bun') shadedEllipse(p, hx + 2, hy - 12, 5, 4, f.hair);
  // head
  const faceClip = f.hairStyle === 'hood' ? (x: number, y: number) => y > hy - 9 : undefined;
  shadedEllipse(p, hx, hy + 1, 10, 12, f.skin, faceClip);
  // ear
  shadedEllipse(p, hx - 10, hy + 2, 2, 3, f.skin);
  // hair on top
  switch (f.hairStyle) {
    case 'short': shadedEllipse(p, hx, hy - 7, 10.5, 6, f.hair, (x, y) => y < hy - 4 || x < hx - 7); break;
    case 'cropped': shadedEllipse(p, hx + 1, hy - 8, 10, 5, f.hair, (x, y) => y < hy - 5); break;
    case 'bun': shadedEllipse(p, hx, hy - 7, 10.5, 6, f.hair, (x, y) => y < hy - 5 || x < hx - 8); break;
    case 'long': shadedEllipse(p, hx, hy - 7, 11, 7, f.hair, (x, y) => y < hy - 4 || x < hx - 7 || x > hx + 8); break;
    case 'wild': for (let k = 0; k < 7; k++) shadedEllipse(p, hx - 9 + k * 3, hy - 9 - (k % 2) * 2, 3.5, 4, f.hair); break;
    case 'hood': shadedEllipse(p, hx, hy - 6, 13, 8, f.hair, (x, y) => y < hy - 7 || x < hx - 9 || x > hx + 10); break;
    case 'bald': p.px(hx - 4, hy - 9, f.skin[2]); p.px(hx - 3, hy - 9, f.skin[2]); break;
  }
  // eyes (2 px wide with a highlight) + brows by expression
  const ey = hy + 1;
  const browDy = e === 'angry' ? 1 : e === 'sad' ? -1 : 0;
  for (const [ex, side] of [[hx - 4, -1], [hx + 4, 1]] as const) {
    if (f.mask) continue;
    if (e === 'happy') { p.px(ex - 1, ey, c('ink', 1)); p.px(ex, ey - 1, c('ink', 1)); p.px(ex + 1, ey, c('ink', 1)); }
    else { p.rect(ex - 1, ey - 1, 3, 3, c('bone', 5)); p.rect(ex, ey - 1, 2, 3, f.eye); p.px(ex, ey - 1, c('bone', 5)); p.px(ex + 1, ey + 1, c('ink', 1)); }
    // brows
    const by = ey - 4;
    for (let k = -1; k <= 2; k++) {
      const tilt = e === 'angry' ? (side < 0 ? k : -k + 1) * 0.5 : e === 'sad' ? (side < 0 ? -k : k) * 0.5 : 0;
      p.px(ex + k - (side < 0 ? 1 : 0), Math.round(by + tilt + browDy * 0.5) - (f.brows ?? 0), f.hair[0]);
    }
  }
  if (f.glasses) { p.strokeRect(hx - 7, ey - 2, 6, 5, c('steel', 2)); p.strokeRect(hx + 2, ey - 2, 6, 5, c('steel', 2)); p.px(hx - 1, ey, c('steel', 2)); p.px(hx, ey, c('steel', 2)); p.px(hx + 1, ey, c('steel', 2)); }
  if (f.goggles) { p.rect(hx - 9, hy - 6, 19, 3, c('steel', 1)); for (const gx of [hx - 6, hx + 3]) { p.rect(gx, hy - 7, 5, 4, c('steel', 2)); p.rect(gx + 1, hy - 6, 3, 2, c('cyan', 3)); em.rect(gx + 1, hy - 6, 3, 2, c('cyan', 3)); p.px(gx + 1, hy - 6, c('cyan', 5)); em.px(gx + 1, hy - 6, c('cyan', 5)); } }
  if (f.mask) {
    // Rook: pale ceramic mask with the cyan visor slit (matches the in-world sprite)
    shadedEllipse(p, hx, hy + 2, 9, 10.5, [c('bone', 3), c('bone', 4), c('bone', 5)], (x, y) => y > hy - 8);
    p.rect(hx - 7, ey - 1, 15, 2, c('cyan', 4)); em.rect(hx - 7, ey - 1, 15, 2, c('cyan', 4));
    p.rect(hx - 3, ey - 1, 5, 1, c('cyan', 5)); em.rect(hx - 3, ey - 1, 5, 1, c('cyan', 5));
    p.line(hx - 6, ey + 5, hx + 6, ey + 5, c('bone', 2)); p.line(hx, ey + 2, hx, ey + 8, c('bone', 3));
  }
  // nose
  if (!f.mask) { p.px(hx + 1, ey + 3, f.skin[0]); p.px(hx + 1, ey + 4, f.skin[0]); p.px(hx, ey + 4, f.skin[0]); }
  // mouth by expression
  const my = ey + 7;
  if (!f.mask) {
    if (e === 'talk1') { p.rect(hx - 2, my - 1, 4, 3, c('crimson', 1)); p.rect(hx - 1, my + 1, 2, 1, c('crimson', 2)); }
    else if (e === 'happy') { p.px(hx - 3, my - 1, c('ink', 2)); p.line(hx - 2, my, hx + 2, my, c('ink', 2)); p.px(hx + 3, my - 1, c('ink', 2)); }
    else if (e === 'sad') { p.px(hx - 3, my + 1, c('ink', 2)); p.line(hx - 2, my, hx + 2, my, c('ink', 2)); p.px(hx + 3, my + 1, c('ink', 2)); }
    else if (e === 'angry') p.line(hx - 3, my, hx + 3, my, c('ink', 1));
    else p.line(hx - 2, my, hx + 2, my, f.skin[0]);
  } else if (e === 'talk1') { p.px(hx + 4, ey + 6, c('cyan', 3)); em.px(hx + 4, ey + 6, c('cyan', 3)); }
  if (f.scar) { p.line(hx + 3, ey - 5, hx + 6, ey + 4, c('crimson', 1)); p.px(hx + 4, ey - 2, c('bone', 5)); }
  if (f.beard) { shadedEllipse(p, hx, hy + 11, 9 + (f.age ?? 0) * 0.5, 6, [c('bone', 3), c('bone', 4), c('bone', 5)], (x, y) => y > my - 2); if (e === 'talk1') p.rect(hx - 2, my, 4, 2, c('ink', 2)); }
  if (f.age) for (let k = 0; k < f.age; k++) p.px(hx - 7 + k, ey + 3 + k % 2, f.skin[0]);
  if (f.codex) { p.rect(36, 6, 9, 7, c('teal', 2)); p.rect(37, 7, 7, 5, c('bone', 4)); p.line(40, 7, 40, 11, c('bone', 2)); p.px(38, 9, c('cyan', 5)); em.px(38, 9, c('cyan', 5)); p.px(42, 9, c('cyan', 4)); em.px(42, 9, c('cyan', 4)); }
  p.outline(c('ink', 0));
  return { body: p, emi: em };
}

const cache = new Map<string, BakedSheet>();

export function getPortraitSheet(id: string): BakedSheet | null {
  const f = FACES[id];
  if (!f) return null;
  const name = 'portrait_' + id;
  const hit = cache.get(name);
  if (hit) return hit;
  const one = (es: Expr[], ms: number[], loop: boolean): Partial<Record<Facing, BakedAnim>> => {
    let v: BakedAnim | null = null;
    const per: Partial<Record<Facing, BakedAnim>> = {};
    Object.defineProperty(per, 'side', { enumerable: true, get: () => (v ??= (() => {
      const fr = es.map((e) => draw(f, e));
      return { frames: fr.map((x) => x.body.toCanvas()), emissive: fr.map((x) => x.emi.toCanvas()), durations: ms, ox: 0, oy: 0, loop };
    })()) });
    return per;
  };
  const s: BakedSheet = { name, anims: {
    neutral: one(['neutral'], [500], true), talk: one(['talk0', 'talk1'], [140, 140], true),
    happy: one(['happy'], [500], true), angry: one(['angry'], [500], true), sad: one(['sad'], [500], true),
  } };
  cache.set(name, s);
  return s;
}
