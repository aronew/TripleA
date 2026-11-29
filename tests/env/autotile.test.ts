import { describe, it, expect } from 'vitest';
import { Cell, type LogicalMap } from '@/shared/types';
import { bakeMap } from '@/art/env/bake';
import { hashBuf, Buf } from '@/art/env/buf';
import { buildLayout, Role } from '@/art/env/layout';
import { isPalette } from '@/art/env/pal';
import { fromAscii, sampleFor, sampleLab, SAMPLE_BIOMES } from '@/art/env/samples';

function hashLayers(m: LogicalMap) {
  const r = bakeMap(m);
  let h = 7;
  for (const c of r.ground) h = hashBuf(c.buf, h);
  for (const c of r.groundEm) h = hashBuf(c.buf, h);
  for (const u of r.uppers) { h = hashBuf(u.buf, h ^ u.sortY); if (u.em) h = hashBuf(u.em, h); }
  for (const a of r.animated) for (const f of a.frames) h = hashBuf(f, h);
  return { h, r };
}
function allPalette(bufs: Buf[]) {
  for (const b of bufs) for (let i = 0; i < b.data.length; i++) if (!isPalette(b.data[i])) return false;
  return true;
}

const EDGE = [
  '#.#.##',
  '.#.#..',
  '#..o#.',
  '.##o~#',
  '#L.=~.',
  '##D.##',
];

describe('env autotiler', () => {
  it('handles single walls, diagonal touches, borders, pits next to walls without crashing', () => {
    for (const b of SAMPLE_BIOMES) {
      const { r } = hashLayers(fromAscii(EDGE, b));
      expect(r.ground.length).toBeGreaterThan(0);
      expect(r.uppers.length).toBeGreaterThan(0);
    }
  });
  it('1x1 map and all-void map', () => {
    expect(() => bakeMap(fromAscii(['#'], 'ashkar'))).not.toThrow();
    expect(() => bakeMap(fromAscii(['   ', '   '], 'verge'))).not.toThrow();
  });
  it('is deterministic (same map -> identical pixel hash)', () => {
    for (const b of SAMPLE_BIOMES) expect(hashLayers(sampleFor(b)).h).toBe(hashLayers(sampleFor(b)).h);
  }, 60000);
  it('outputs master-palette colours only', () => {
    for (const b of SAMPLE_BIOMES) {
      const r = bakeMap(sampleFor(b));
      expect(allPalette([...r.ground.map((c) => c.buf), ...r.uppers.map((u) => u.buf), ...r.groundEm.map((c) => c.buf)])).toBe(true);
    }
  }, 60000);
  it('north-wall faces end exactly on the wall footprint (collision == visual)', () => {
    const m = fromAscii(['####', '####', '....'], 'lab');
    const lay = buildLayout(m);
    const y = 2 * 16 - 1; // last px row of the wall
    expect(lay.role[y * lay.W + 20]).toBe(Role.Face);
    expect(lay.role[(y + 1) * lay.W + 20]).toBe(Role.None);
    expect(lay.role[(y - 31) * lay.W + 20]).toBe(Role.Face);
  });
  it('south walls never hide more than the lip over walkable floor', () => {
    const m = fromAscii(['....', '####', '    '], 'lab');
    const lay = buildLayout(m);
    for (let y = 0; y < 16 - 6; y++) expect(lay.role[y * lay.W + 20]).toBe(Role.None);
  });
  it('sorts walls: uppers have sortY = (row+1)*16', () => {
    const r = bakeMap(sampleLab());
    for (const u of r.uppers) if (u.propIndex === undefined) expect(u.sortY % 16).toBe(0);
  });
  it('bakes a 160x160 map in reasonable time', () => {
    const w = 160, h = 160;
    const cells = new Uint8Array(w * h).fill(Cell.Floor);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x % 20 < 2 || y % 20 < 3 || x === 0 || y === 0 || x === w - 1 || y === h - 1) cells[y * w + x] = Cell.Wall;
    for (let y = 8; y < 12; y++) for (let x = 8; x < 14; x++) cells[y * w + x] = Cell.Hazard;
    const m: LogicalMap = { w, h, cells, biome: 'ashkar', seed: 3, floorIndex: 0, rooms: [], doors: [], props: [], playerStart: { x: 5, y: 5 }, bossRoomId: null, exitRoomId: null };
    const r = bakeMap(m);
    console.log('160x160 bake ms', Math.round(r.stats.ms), 'uppers', r.stats.uppers);
    expect(r.stats.ms).toBeLessThan(20000);
  }, 60000);
});
