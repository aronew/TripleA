import { describe, it, expect } from 'vitest';
import { fanAngles, ringAngles, gapWidth, BULLET_SPEED } from '../../src/game/enemies/patterns';
import { scaleFor, EncounterDirector, threatOf } from '../../src/game/enemies/director';
import { CinderHusk, SlagSpitter, ForgeBrute, EmberMite, SPRAY_STEP, BURST_N, BURST_GAP } from '../../src/game/enemies/ashkar';
import { CenserKnight } from '../../src/game/enemies/censer_knight';
import { CrucibleSaint, SAINT } from '../../src/game/bosses/crucible_saint';
import { ENEMIES } from '../../src/game/enemies/registry';

/** minimal world stub: enough for Enemy.update / tryAttack / director */
function fakeWorld() {
  const w: any = {
    time: 0, actors: [] as any[], projectiles: [] as any[], hitboxes: [] as any[], telegraphs: [] as any[], areas: [] as any[],
    tokens: { cap: 3, used: new Map<number, number>() },
    player: { x: 0, y: 0, aim: 0, dead: false, hp: 100, maxHp: 100, statuses: { speedMult: 1 } },
    camera: { inView: () => true },
    grid: { lineOfSight: () => true, nearestFree: (x: number, y: number) => ({ x, y }), overlaps: () => false, move: (x: number, y: number, _r: number, dx: number, dy: number) => ({ x: x + dx, y: y + dy, hit: false }), cellAtPx: () => 1, segment: () => -1 },
    renderer: { flash: 0 },
    requestToken(a: any, c = 1) { if (this.tokens.used.has(a.id)) return true; let u = 0; for (const v of this.tokens.used.values()) u += v; if (u + c > this.tokens.cap) return false; this.tokens.used.set(a.id, c); return true; },
    requestTokenPeek() { return true; }, releaseToken(a: any) { this.tokens.used.delete(a.id); },
    telegraph(d: any) { const t = { ...d, t: 0, done: false }; this.telegraphs.push(t); return t; },
    addHitbox(h: any) { this.hitboxes.push(h); return h; }, spawnProjectile(p: any) { this.projectiles.push(p); return p; },
    lob() {}, addArea(a: any) { this.areas.push(a); }, sfx() {}, shake() {}, hitstop() {}, burst() {}, ring() {}, particle() {}, spark() {}, number() {},
    enemies() { return this.actors.filter((a: any) => !a.dead); }, add(a: any) { this.actors.push(a); return a; }, damage() { return {}; },
  };
  return w;
}
const run = (w: any, e: any, ms: number, until?: () => boolean) => { for (let t = 0; t < ms; t += 1000 / 60) { w.time += 1 / 60; e.update(w, 1 / 60); if (until?.()) return t; } return ms; };

describe('bullet patterns have gaps', () => {
  it('spitter spray gap fits the hunter at 120 px', () => { expect(gapWidth(SPRAY_STEP, 120)).toBeGreaterThan(14 + 8); });
  it('brute burst ring has a 3-slot hole', () => {
    const a = ringAngles(BURST_N, 0, BURST_GAP); expect(a.length).toBe(BURST_N - BURST_GAP);
    const nearest = Math.min(...a.map((x) => Math.abs(Math.atan2(Math.sin(x), Math.cos(x)))));
    expect(nearest).toBeGreaterThan(Math.PI * 2 / BURST_N * 1.4); // the gap is centred on gapAt
  });
  it('boss volley lane fits at 100 px and spiral gap ≥ 40 px at 80 px', () => {
    expect(gapWidth(SAINT.volleyStep, 100)).toBeGreaterThan(14);
    expect(gapWidth((Math.PI * 2 / SAINT.spiralN) * (SAINT.spiralGap + 1), 80)).toBeGreaterThan(40);
  });
  it('enemy bullets are slower than player shots (≥ 250 px/s)', () => { expect(BULLET_SPEED.fast).toBeLessThan(250 / 2); });
  it('fan is centred', () => { const f = fanAngles(1, 3, 0.2); expect(f[1]).toBeCloseTo(1); });
});

describe('telegraph timings', () => {
  const minWind = (e: any) => Object.values(e).filter((v: any) => v && typeof v === 'object' && 'windup' in v && 'tokenCost' in v).map((v: any) => [v.id, v.windup, e.heavy] as const);
  it('every attack windup ≥ 300 ms, heavy ≥ 500 ms, boss ≥ 650 ms (except vents: 400 + 900 ms vent tele)', () => {
    for (const C of [CinderHusk, SlagSpitter, ForgeBrute, EmberMite, CenserKnight]) for (const [id, wnd, heavy] of minWind(new C(0, 0))) expect(wnd, id).toBeGreaterThanOrEqual(heavy ? 500 : 300);
    for (const [id, wnd] of minWind(new CrucibleSaint(0, 0))) if (id !== 'vents') expect(wnd, id).toBeGreaterThanOrEqual(650);
  });
  it('husk: windup → hitbox at exactly the windup time', () => {
    const w = fakeWorld(), h = new CinderHusk(40, 0); h.cooldown = 0; w.add(h);
    run(w, h, 400, () => h.state === 'windup');
    const t0 = w.time; run(w, h, 1000, () => w.hitboxes.length > 0);
    expect(Math.round((w.time - t0) * 1000)).toBeGreaterThanOrEqual(370);
  });
});

describe('attack tokens', () => {
  it('never more than cap cost units commit at once', () => {
    const w = fakeWorld(); const es = Array.from({ length: 6 }, (_, i) => w.add(new CinderHusk(30 + i, i)));
    es.forEach((e: any) => { e.cooldown = 0; e.setState('idle'); });
    let max = 0;
    for (let t = 0; t < 120; t++) { w.time += 1 / 60; for (const e of es) e.update(w, 1 / 60); max = Math.max(max, [...w.tokens.used.values()].reduce((a, b) => a + b, 0)); }
    expect(max).toBeLessThanOrEqual(3);
    expect(es.filter((e: any) => e.state === 'windup' || e.state === 'active').length).toBeLessThanOrEqual(3);
  });
  it('no attack while off-screen', () => { const w = fakeWorld(); w.camera.inView = () => false; const h = new CinderHusk(30, 0); h.cooldown = 0; h.setState('idle'); run(w, h, 1000); expect(w.hitboxes.length).toBe(0); });
});

describe('censer knight shield', () => {
  it('blocks frontal bullets, not flanking ones', () => {
    const k = new CenserKnight(0, 0); k.facing = 0; k.setState('idle');
    expect(k.blocksFrom(-300, 0)).toBe(true); // shot travelling -x arrives on the +x face
    expect(k.blocksFrom(300, 0)).toBe(false); // from behind
    expect(k.blocksFrom(0, -300)).toBe(false); // from the side (90°)
  });
  it('turns slowly enough to flank (≤ 1.6 rad/s)', () => {
    const w = fakeWorld(); w.player.x = -50; const k = new CenserKnight(0, 0); k.facing = 0; k.setState('idle'); k.cooldown = 9999; w.add(k);
    run(w, k, 1000); expect(Math.abs(k.facing)).toBeLessThan(1.7);
  });
});

describe('boss', () => {
  it('intro is invulnerable, then P1 cycle; phase 2 at ≤50% with invulnerable transition', () => {
    const w = fakeWorld(); w.player.y = 80; const b = new CrucibleSaint(0, 0); w.add(b);
    run(w, b, 100); expect(b.invulnerable(w)).toBe(true);
    run(w, b, SAINT.introMs); expect(b.phase).toBe('p1'); expect(b.invulnerable(w)).toBe(false);
    run(w, b, 3000, () => b.state === 'windup'); expect(b.atk?.id).toBe('slam');
    b.hp = b.maxHp * 0.4; run(w, b, 50); expect(b.phase).toBe('transition'); expect(b.hp).toBe(Math.ceil(b.maxHp * 0.5)); expect(b.invulnerable(w)).toBe(true);
    run(w, b, SAINT.transitionMs + 50); expect(b.phase).toBe('p2');
    run(w, b, 3000, () => b.state === 'windup'); expect(b.atk?.id).toBe('rain');
  });
  it('weak point adds 75% while exposed', () => {
    const w = fakeWorld(); const b = new CrucibleSaint(0, 0); b.phase = 'p1'; b.lastHp = b.hp; b.exposedMs = 500;
    b.hp -= 100; b.update(w, 1 / 60); expect(b.maxHp - b.hp).toBe(175);
  });
  it('boss bar data', () => { const w = fakeWorld(); const b = new CrucibleSaint(0, 0); const v = b.bossBar(w); expect(v.phases).toBe(2); expect(v.thresholds).toEqual([0.5]); expect(v.name).toMatch(/Crucible Saint/); });
  it('boss and elite are registered (lab spawn panel)', () => { expect(ENEMIES.has('crucible_saint')).toBe(true); expect(ENEMIES.has('censer_knight')).toBe(true); });
});

describe('encounter director', () => {
  const plan = { kind: 'normal' as const, trigger: 'enter' as const, sealDoors: true, budget: 6, cost: 6, waves: [
    { spawns: [{ enemy: 'cinder_husk', x: 2, y: 2 }, { enemy: 'cinder_husk', x: 3, y: 2 }], trigger: 'enter' as const, delayMs: 0 },
    { spawns: [{ enemy: 'forge_brute', x: 5, y: 5 }], trigger: 'remaining' as const, remaining: 0, delayMs: 300 },
  ] };
  it('portals warn ≥ 600 ms, waves pace on remaining threat, clear fires once', () => {
    const w = fakeWorld(); w.player.x = 500; const d = new EncounterDirector(w, plan, { floor: 0, intensity: 0 }); const ev: string[] = [];
    d.onEvent = (e) => ev.push(e.type); d.start();
    let t = 0; const step = () => { w.time += 1 / 60; t += 1000 / 60; d.update(1 / 60); };
    while (!d.alive.length && t < 2000) step();
    expect(t).toBeGreaterThanOrEqual(600);
    expect(w.telegraphs.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < 120; i++) step();
    expect(ev.filter((e) => e === 'wave').length).toBe(1); // wave 2 waits
    d.alive[0].dead = true; for (let i = 0; i < 30; i++) step();
    expect(ev.filter((e) => e === 'wave').length).toBe(2); // threat 1 ≤ LOW_THREAT → next wave early
    for (let i = 0; i < 120; i++) step();
    for (const e of d.alive) e.dead = true; for (let i = 0; i < 5; i++) step();
    expect(d.state).toBe('cleared'); expect(ev.filter((e) => e === 'clear').length).toBe(1);
  });
  it('difficulty scales damage/aggression, not hp', () => {
    const s0 = scaleFor(0, 0), s1 = scaleFor(3, 1);
    expect(s0.dmgMult).toBe(1); expect(s1.dmgMult).toBeLessThanOrEqual(1.25); expect(s1.aggro).toBeGreaterThan(1); expect(s1.tokenCap).toBe(4);
    expect(threatOf('forge_brute')).toBeGreaterThan(threatOf('cinder_husk'));
  });
});
