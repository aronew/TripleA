import { describe, it, expect } from 'vitest';
import { generateFloor, mapHash, floorConfig, validateMap } from '@/gen';
import { Cell, type PlanetId } from '@/shared/types';

const PLANETS: PlanetId[] = ['ashkar', 'ulun', 'verge'];
const N = Number((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.GEN_SEEDS ?? 500);

describe('floor generation', () => {
  it('is deterministic (same seed -> identical hash, numeric == string seed)', () => {
    for (const p of PLANETS) for (const f of [0, 1, 2]) {
      expect(mapHash(generateFloor({ planet: p, floorIndex: f, seed: 'abc' }))).toBe(mapHash(generateFloor({ planet: p, floorIndex: f, seed: 'abc' })));
    }
    expect(mapHash(generateFloor({ planet: 'ashkar', floorIndex: 0, seed: 42 }))).toBe(mapHash(generateFloor({ planet: 'ashkar', floorIndex: 0, seed: '42' })));
    expect(mapHash(generateFloor({ planet: 'ashkar', floorIndex: 0, seed: 1 }))).not.toBe(mapHash(generateFloor({ planet: 'ashkar', floorIndex: 0, seed: 2 })));
  }, 120000);

  it('perf: warm generation under 50 ms per floor (avg)', () => {
    for (const p of PLANETS) for (const f of [0, 1, 2]) for (let s = 0; s < 8; s++) generateFloor({ planet: p, floorIndex: f, seed: 'warm' + s });
    const t0 = performance.now();
    for (let s = 0; s < 30; s++) generateFloor({ planet: PLANETS[s % 3], floorIndex: 1, seed: 1000 + s });
    const avg = (performance.now() - t0) / 30;
    console.log(`perf avg floor1 ${avg.toFixed(2)} ms`);
    expect(avg).toBeLessThan(50);
  }, 120000);

  for (const p of PLANETS) for (const f of [0, 1, 2]) {
    it(`${N} seeds valid: ${p} floor ${f}`, () => {
      const cfg = floorConfig(f);
      let retries = 0;
      for (let s = 0; s < N; s++) {
        const m = generateFloor({ planet: p, floorIndex: f, seed: s });
        retries += m.gen!.attempts - 1;
        expect(validateMap(m).ok).toBe(true);
        const k = (kind: string) => m.rooms.filter((r) => r.kind === kind).length;
        expect(m.w).toBeLessThanOrEqual(200); expect(m.h).toBeLessThanOrEqual(200);
        expect(k('start')).toBe(1);
        if (f === 2) {
          expect(k('boss')).toBe(1);
          expect(m.bossRoomId).toBe(m.rooms.find((r) => r.kind === 'boss')!.id);
          expect(m.rooms[m.mainPath![m.mainPath!.length - 2]].kind).toBe('rest');
        } else {
          expect(k('exit')).toBe(1); expect(k('boss')).toBe(0);
          expect(m.rooms.length).toBeGreaterThanOrEqual(cfg.total[0]); expect(m.rooms.length).toBeLessThanOrEqual(cfg.total[1] + 1);
          expect(k('treasure')).toBeGreaterThanOrEqual(cfg.treasure[0]); expect(k('treasure')).toBeLessThanOrEqual(cfg.treasure[1]);
          expect(k('rest')).toBe(1); expect(k('secret')).toBeLessThanOrEqual(1); expect(k('shop')).toBeLessThanOrEqual(1);
          expect(k('event')).toBeGreaterThanOrEqual(1); expect(k('event')).toBeLessThanOrEqual(2);
          expect(k('elite')).toBe(f === 1 ? 1 : 0);
        }
        for (const r of m.rooms) {
          if (r.kind === 'combat' || r.kind === 'elite' || r.kind === 'boss') {
            expect(r.encounter?.waves.length).toBeGreaterThan(0);
            for (const w of r.encounter!.waves) for (const sp of w.spawns) {
              const c = m.cells[Math.floor(sp.y) * m.w + Math.floor(sp.x)];
              expect(c === Cell.Floor || c === Cell.Bridge).toBe(true);
            }
          }
        }
      }
      expect(retries / N).toBeLessThan(0.5);
    }, 300000);
  }
});
