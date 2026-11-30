import { describe, it, expect } from 'vitest';
import { shapeHitsCircle, placeShape } from '../../src/engine/shapes';
import { CollisionGrid } from '../../src/engine/collision';
import { InputBuffer } from '../../src/engine/input';
import { computeDamage, applyPoise, hitstopFrames } from '../../src/game/combat/damage';
import { BLADE } from '../../src/game/weapons/blade';
import { totalMs } from '../../src/game/weapons/types';
import { Statuses } from '../../src/game/combat/status';

describe('hitbox shapes', () => {
  it('circle', () => { expect(shapeHitsCircle({ k: 'circle', x: 0, y: 0, r: 10 }, 14, 0, 5)).toBe(true); expect(shapeHitsCircle({ k: 'circle', x: 0, y: 0, r: 10 }, 16, 0, 5)).toBe(false); });
  it('sector respects arc and edges', () => {
    const s = placeShape({ k: 'sector', r: 30, arc: 90 }, 0, 0, 0);
    expect(shapeHitsCircle(s, 20, 0, 2)).toBe(true);
    expect(shapeHitsCircle(s, -20, 0, 2)).toBe(false);
    expect(shapeHitsCircle(s, 0, 20, 2)).toBe(false);
    expect(shapeHitsCircle(s, 14, 16, 3)).toBe(true); // circle straddling the 45° edge
    expect(shapeHitsCircle(s, 40, 0, 5)).toBe(false);
  });
  it('capsule, rect, ring', () => {
    const c = placeShape({ k: 'capsule', from: 4, to: 40, r: 6 }, 0, 0, Math.PI / 2);
    expect(shapeHitsCircle(c, 0, 38, 2)).toBe(true); expect(shapeHitsCircle(c, 12, 20, 2)).toBe(false);
    const r = placeShape({ k: 'rect', len: 50, hw: 5 }, 0, 0, 0);
    expect(shapeHitsCircle(r, 25, 7, 3)).toBe(true); expect(shapeHitsCircle(r, -6, 0, 3)).toBe(false);
    const g = { k: 'ring' as const, x: 0, y: 0, r0: 20, r1: 30 };
    expect(shapeHitsCircle(g, 10, 0, 3)).toBe(false); expect(shapeHitsCircle(g, 25, 0, 1)).toBe(true);
  });
});

describe('collision', () => {
  const mk = () => { const w = 10, h = 10, cells = new Uint8Array(w * h).fill(1); for (let y = 0; y < h; y++) cells[y * w + 5] = 2; cells[2 * w + 2] = 3; return new CollisionGrid(w, h, cells); };
  it('slides along walls', () => {
    const g = mk(); const r = g.move(70, 80, 5, 20, 20, 'walk');
    expect(r.x).toBeLessThanOrEqual(75.01); expect(Math.abs(r.y - 100)).toBeLessThan(1.5); expect(r.hit).toBe(true);
  });
  it('no tunnelling at dash speed', () => { const g = mk(); const r = g.move(60, 80, 5, 200, 0, 'fly'); expect(r.x).toBeLessThan(80); });
  it('pits block walking but not fly/shot', () => {
    const g = mk();
    expect(g.solid(2, 2, 'walk')).toBe(true); expect(g.solid(2, 2, 'fly')).toBe(false); expect(g.solid(2, 2, 'shot')).toBe(false);
  });
  it('unsticks', () => { const g = mk(); const p = g.nearestFree(88, 80, 5, 'walk'); expect(g.overlaps(p.x, p.y, 5, 'walk')).toBe(false); });
});

describe('input buffer + cancel windows', () => {
  it('150 ms buffer', () => {
    const b = new InputBuffer(); b.push('light', 1000);
    expect(b.has('light', 1149)).toBe(true); expect(b.has('light', 1151)).toBe(false);
    b.push('dash', 0); expect(b.consume('dash', 100)).toBe(true); expect(b.consume('dash', 101)).toBe(false);
  });
  it('sabre cancel windows are inside each move and dash opens after active', () => {
    for (const m of Object.values(BLADE.moves)) {
      expect(m.dashCancelFrom).toBeGreaterThanOrEqual(m.startup + m.active);
      expect(m.dashCancelFrom).toBeLessThan(totalMs(m));
      for (const h of m.hits) { expect(h.t0).toBeGreaterThanOrEqual(m.startup); expect(h.t1).toBeLessThanOrEqual(m.startup + m.active); }
    }
    // a light pressed 150 ms before light1's combo window is still buffered when it opens
    const b = new InputBuffer(); b.push('light', 0); expect(b.has('light', BLADE.moves.light1.comboCancelFrom - 0)).toBe(true);
  });
});

describe('damage, poise, hit-stop', () => {
  it('crit / armor / rend / stagger math', () => {
    expect(computeDamage({ base: 10, roll: 0.99 }).amount).toBe(10);
    expect(computeDamage({ base: 10, critChance: 0.5, critMult: 2, roll: 0.1 })).toEqual({ amount: 20, crit: true });
    expect(computeDamage({ base: 10, armor: 0.9, roll: 1 }).amount).toBe(4); // armor capped at 0.6
    expect(computeDamage({ base: 10, rend: true, staggered: true, roll: 1 }).amount).toBe(16);
    expect(computeDamage({ base: 0.1, roll: 1 }).amount).toBe(1);
  });
  it('light flinches on any hit, heavy only on break', () => {
    const l = { poise: 10, maxPoise: 10, heavy: false }; expect(applyPoise(l, 1)).toEqual({ flinch: true, stagger: false });
    const h = { poise: 30, maxPoise: 30, heavy: true }; expect(applyPoise(h, 20).flinch).toBe(false);
    expect(applyPoise(h, 20)).toEqual({ flinch: true, stagger: true }); expect(h.poise).toBe(30);
  });
  it('hitstop', () => { expect(hitstopFrames('light', false)).toBe(3); expect(hitstopFrames('heavy', true)).toBe(8); expect(hitstopFrames('finisher', true, 9)).toBe(12); });
  it('burn stacks cap and ticks', () => {
    const s = new Statuses(); let dmg = 0; const host = { statusTick: (_: any, d: number) => { dmg += d; }, statusProc: () => {} };
    for (let i = 0; i < 8; i++) s.apply('burn'); expect(s.burnStacks).toBe(5);
    for (let i = 0; i < 62; i++) s.update(1 / 60, host); expect(dmg).toBe(20);
  });
});

import { Camera } from '../../src/engine/camera';
describe('camera kick spring', () => {
  it('stays bounded with long frames and many kicks', () => {
    const c = new Camera();
    for (let i = 0; i < 200; i++) { c.kick(1, 0, 3); c.update(0.1); }
    const v = c.view();
    expect(Math.abs(v.x - (c.x - 320))).toBeLessThan(12);
  });
});

describe('low cover', () => {
  it('blocks projectiles but not sight; pits pass both', () => {
    const w = 6, h = 3, cells = new Uint8Array(w * h).fill(1); cells[1 * w + 3] = 7; cells[2 * w + 3] = 3;
    const g = new CollisionGrid(w, h, cells);
    expect(g.segment(8, 24, 88, 24, 'shot')).toBeGreaterThanOrEqual(0);
    expect(g.lineOfSight(8, 24, 88, 24)).toBe(true);
    expect(g.segment(8, 40, 88, 40, 'shot')).toBe(-1);
  });
});
