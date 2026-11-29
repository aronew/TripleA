/**
 * Ground decals (stamps). Pixel value 1 = darken underlying one step, 2 = two steps (palette-safe
 * shadows/scorch); any other value is a palette colour.
 */
import { Buf } from './buf';
import { pc, type Col } from './pal';
import { hash2 } from './noise';
import type { Style } from './style';

export interface DecalStamp { buf: Buf; em: Buf | null; ox: number; oy: number }

const cache = new Map<string, DecalStamp | null>();
const K = pc;

export function getDecal(kind: string, variant: number, st: Style): DecalStamp | null {
  const key = `${st.id}:${kind}:${variant & 7}`;
  if (cache.has(key)) return cache.get(key)!;
  const d = make(kind, variant & 7, st);
  cache.set(key, d);
  return d;
}

export const DECAL_KINDS = ['scuff', 'stripes', 'bolt', 'cable', 'crack', 'oil', 'rubble', 'ash', 'scorch', 'slag', 'chain', 'bones', 'glyph', 'puddle', 'coral', 'pages', 'shard', 'fallen_hunter', 'broken_machine', 'mural_slab'];

function make(kind: string, v: number, st: Style): DecalStamp | null {
  const s = v * 13 + 7;
  const R = (i: number) => hash2(i, v, 991);
  const b = (w: number, h: number) => new Buf(w, h);
  const done = (buf: Buf, em: Buf | null = null): DecalStamp => ({ buf, em: em && !em.isEmpty() ? em : null, ox: buf.w >> 1, oy: buf.h >> 1 });
  switch (kind) {
    case 'scuff': { const g = b(14, 8); for (let i = 0; i < 10; i++) g.set(Math.floor(R(i) * 14), Math.floor(R(i + 30) * 8), 1); g.line(1, 5, 9, 3, 1); return done(g); }
    case 'crack': {
      const g = b(20, 16); let x = 2, y = 2 + Math.floor(R(0) * 10);
      for (let i = 0; i < 16; i++) { g.set(x, y, 2); if (R(i + 5) > 0.5) g.set(x, y + 1, 1); x++; y += R(i) > 0.66 ? 1 : R(i) < 0.33 ? -1 : 0; y = Math.max(0, Math.min(15, y)); if (i === 7) { let bx = x, by = y; for (let k = 0; k < 5; k++) { by++; bx += R(k + 50) > 0.5 ? 1 : 0; g.set(bx, by, 2); } } }
      return done(g);
    }
    case 'stripes': { const g = b(16, 6); for (let y = 0; y < 6; y++) for (let x = 0; x < 16; x++) g.set(x, y, ((x + y) >> 2) & 1 ? K('ember', 2) : K('ink', 2)); if (v & 1) for (let x = 0; x < 16; x += 3) g.set(x, (x * 7) % 6, 1); return done(g); }
    case 'bolt': { const g = b(5, 5); g.rect(1, 1, 3, 3, K('steel', 0)); g.set(1, 1, K('steel', 2)); g.set(3, 3, K('ink', 2)); return done(g); }
    case 'cable': {
      const g = b(30, 10); let y = 3;
      for (let x = 0; x < 30; x++) { y += Math.round(Math.sin((x + v * 3) * 0.3) * 0.6); y = Math.max(1, Math.min(7, y)); g.set(x, y, K('ink', 1)); g.set(x, y + 1, 1); g.set(x, y - 1, v & 1 ? K('ember', 1) : K('steel', 0)); }
      return done(g);
    }
    case 'oil': { const g = b(16, 10); g.ellipse(8, 5, 7, 4, 1); g.ellipse(7, 4, 4, 2, 2); g.set(5, 3, K('steel', 0)); return done(g); }
    case 'rubble': case 'shard': {
      const g = b(18, 12); const col = kind === 'shard' ? K('bone', 3) : st.id === 'ulun' ? K('teal', 3) : st.id === 'verge' ? K('bone', 3) : K('steel', 0);
      for (let i = 0; i < 6; i++) { const x = 2 + Math.floor(R(i) * 13), y = 2 + Math.floor(R(i + 9) * 7), r = 1 + Math.floor(R(i + 3) * 2); g.ellipse(x + 1, y + 1, r, r * 0.8, 1); g.ellipse(x, y, r, r * 0.8, col); g.set(x - 1, y - 1, K('steel', 2)); }
      return done(g);
    }
    case 'ash': { const g = b(20, 12); for (let i = 0; i < 40; i++) { const a = R(i) * 6.28, r = R(i + 40) * 9; g.set(10 + Math.cos(a) * r, 6 + Math.sin(a) * r * 0.6, R(i + 80) > 0.5 ? K('bone', 2) : K('bone', 1)); } return done(g); }
    case 'scorch': { const g = b(24, 16); g.ellipse(12, 8, 11, 7, (x, y) => (hash2(x, y, s) > 0.5 ? 1 : 0) as Col); g.ellipse(12, 8, 6, 4, 2); for (let i = 0; i < 12; i++) g.set(Math.floor(R(i) * 24), Math.floor(R(i + 12) * 16), 1); return done(g); }
    case 'slag': { const g = b(16, 10), e = b(16, 10); g.ellipse(8, 5, 7, 4, K('ink', 2)); g.ellipse(7, 4, 4, 2, K('ink', 3)); for (let i = 0; i < 4; i++) { const x = 3 + Math.floor(R(i) * 10), y = 3 + Math.floor(R(i + 4) * 4); g.set(x, y, K('ember', 3)); e.set(x, y, K('ember', 2)); } return done(g, e); }
    case 'chain': { const g = b(26, 8); for (let x = 0; x < 26; x++) { const y = 4 + Math.round(Math.sin(x * 0.25 + v) * 2); g.set(x, y, (x % 4) < 2 ? K('steel', 1) : K('steel', 0)); g.set(x, y + 1, 1); } return done(g); }
    case 'bones': { const g = b(16, 10); g.line(2, 6, 11, 3, K('bone', 4)); g.line(2, 7, 11, 4, K('bone', 2)); g.ellipse(13, 4, 2.5, 2, K('bone', 4)); g.set(12, 4, K('ink', 1)); g.set(14, 4, K('ink', 1)); g.line(4, 8, 8, 9, K('bone', 3)); return done(g); }
    case 'glyph': {
      const g = b(14, 14), e = b(14, 14);
      const col = st.id === 'ulun' ? K('cyan', 1) : st.id === 'verge' ? K('void', 2) : K('ember', 2);
      g.ellipse(7, 7, 6.5, 6.5, (x, y) => { const d = Math.hypot(x - 6.5, y - 6.5); return (d > 5.3 ? col : 0) as Col; });
      for (let i = 0; i < 4; i++) { const a = R(i) * 6.28; g.line(7, 7, 7 + Math.cos(a) * 4, 7 + Math.sin(a) * 4, col); }
      for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) if (g.get(x, y) && hash2(x, y, s) > 0.6) e.set(x, y, col);
      return done(g, e);
    }
    case 'puddle': {
      // irregular shallow pool: dark wet rim, teal film, two reflection streaks (light from upper left)
      const g = b(24, 12);
      for (let y = 0; y < 12; y++) for (let x = 0; x < 24; x++) {
        const nx = (x - 12) / 11, ny = (y - 6) / 5;
        const r = nx * nx + ny * ny + (hash2(x >> 2, y >> 1, s) - 0.5) * 0.5;
        if (r < 0.55) g.set(x, y, K('teal', 1)); else if (r < 0.95) g.set(x, y, 1);
      }
      g.hline(7, 11, 4, K('teal', 3)); g.hline(13, 14, 4, K('teal', 3)); g.hline(10, 13, 7, K('teal', 2));
      if (v & 1) g.set(15, 6, K('cyan', 1));
      return done(g);
    }
    case 'coral': { const g = b(14, 10), e = b(14, 10); for (let i = 0; i < 5; i++) { const x = 2 + Math.floor(R(i) * 10), y = 2 + Math.floor(R(i + 5) * 6); g.ellipse(x, y, 2, 1.5, K('bone', 3)); g.set(x, y - 1, K('teal', 5)); if (R(i + 2) > 0.6) { g.set(x, y, K('cyan', 3)); e.set(x, y, K('cyan', 2)); } } return done(g, e); }
    case 'pages': { const g = b(16, 10); for (let i = 0; i < 4; i++) { const x = Math.floor(R(i) * 11), y = Math.floor(R(i + 4) * 6); g.rect(x, y, 4, 3, K('bone', 3)); g.hline(x, x + 3, y + 3, 1); g.set(x + 1, y + 1, K('bone', 1)); } return done(g); }
    case 'fallen_hunter': {
      // a dead hunter's cloak, cracked helm and broken blade (storytelling)
      const g = b(32, 18);
      g.ellipse(14, 10, 11, 6, 1);
      g.poly([[4, 9], [16, 4], [24, 8], [21, 15], [8, 15]], K('ink', 3));
      g.poly([[6, 10], [16, 6], [21, 9], [18, 13], [9, 13]], K('ink', 4));
      g.line(9, 14, 20, 14, K('bone', 2));
      g.ellipse(24, 6, 3, 2.5, K('steel', 1)); g.set(23, 5, K('steel', 3)); g.set(25, 7, K('cyan', 0));
      g.line(2, 3, 11, 6, K('steel', 3)); g.line(2, 4, 11, 7, K('steel', 1)); g.set(13, 7, K('ember', 2));
      g.line(26, 14, 30, 12, K('steel', 2));
      return done(g);
    }
    case 'broken_machine': {
      const g = b(30, 18), e = b(30, 18);
      g.ellipse(15, 12, 13, 5, 1);
      g.rect(4, 5, 14, 8, K('steel', 0)); g.rect(5, 6, 12, 6, K('ink', 4)); g.hline(4, 17, 5, K('steel', 2));
      g.ellipse(22, 10, 5, 4, K('steel', 1)); g.ellipse(22, 10, 2, 2, K('ink', 1)); g.set(21, 9, K('steel', 3));
      g.line(17, 13, 28, 16, K('ink', 1)); g.set(8, 8, K('cyan', 1)); e.set(8, 8, K('cyan', 0));
      for (let i = 0; i < 5; i++) g.set(3 + Math.floor(R(i) * 24), 14 + Math.floor(R(i + 5) * 3), K('steel', 0));
      return done(g, e);
    }
    case 'mural_slab': {
      const g = b(32, 20); const a = st.id === 'ulun' ? K('teal', 2) : st.id === 'verge' ? K('bone', 2) : st.id === 'ashkar' ? K('teal', 1) : K('steel', 0);
      const l = st.id === 'verge' ? K('bone', 4) : st.id === 'ulun' ? K('teal', 4) : K('teal', 3);
      g.rect(1, 1, 30, 18, a);
      for (let x = 0; x < 32; x++) { g.set(x, 0, K('ink', 1)); g.set(x, 19, K('ink', 1)); } for (let y = 0; y < 20; y++) { g.set(0, y, K('ink', 1)); g.set(31, y, K('ink', 1)); }
      // carved figure kneeling before a sun/planet
      g.ellipse(22, 8, 4, 4, l); g.ellipse(22, 8, 2, 2, a);
      g.line(8, 15, 10, 9, l); g.ellipse(10, 7, 1.5, 1.5, l); g.line(10, 10, 15, 9, l); g.line(8, 15, 12, 15, l);
      g.line(3, 4, 6, 4, l); g.line(25, 15, 29, 15, l);
      g.line(20, 2, 30, 18, 2);
      return done(g);
    }
  }
  return null;
}

