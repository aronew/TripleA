/**
 * Floor source. Prefers procgen `generateFloor(planet, floorIndex, seed)` (src/gen); falls back to this
 * integration generator: rooms on a slot grid joined by 3-wide corridors with Door cells at each room mouth.
 * Floors 0/1: start → combat/elite rooms → exit (Circuit gate), with treasure/rest/shop/event/secret branches.
 * Floor 2: start → boss arena → exit.
 */
import { Cell, type EncounterPlan, type EncounterSpawn, type LogicalMap, type PlanetId, type RoomInfo, type RoomKind, type DoorInfo } from '../../shared/types';
import { optional } from './deps';
import { ENEMIES } from '../enemies/registry';

class R { constructor(public s: number) { this.s = s >>> 0 || 1; } next() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x >>> 0; return this.s / 4294967296; } int(a: number, b: number) { return a + Math.floor(this.next() * (b - a + 1)); } pick<T>(a: readonly T[]) { return a[Math.floor(this.next() * a.length)]; } }

export const ROSTER_BY_PLANET: Record<PlanetId, { light: string[]; heavy: string[]; boss: string }> = {
  ashkar: { light: ['cinder_husk', 'ember_mite', 'slag_spitter'], heavy: ['forge_brute'], boss: 'crucible_saint' },
  ulun: { light: ['cinder_husk', 'ember_mite', 'slag_spitter'], heavy: ['forge_brute'], boss: 'choir_engine' },
  verge: { light: ['cinder_husk', 'ember_mite', 'slag_spitter'], heavy: ['forge_brute'], boss: 'last_regent' },
};

export function generate(planet: PlanetId, floorIndex: number, seed: number): LogicalMap {
  const pg = optional<(o: { planet: PlanetId; floorIndex: number; seed: number }) => any>('generateFloor');
  if (pg) {
    try { const r = pg({ planet, floorIndex, seed }); const m = (r && r.cells ? r : r?.map) as LogicalMap; if (m?.cells && m.rooms?.length) return m; } catch (e) { console.warn('[integration] generateFloor failed, using fallback', e); }
  }
  return fallbackFloor(planet, floorIndex, seed);
}

const SW = 28, SH = 22; // slot size in tiles

export function fallbackFloor(planet: PlanetId, floorIndex: number, seed: number): LogicalMap {
  const rng = new R((seed * 7919 + floorIndex * 104729 + planet.length * 31) >>> 0);
  const boss = floorIndex >= 2;
  const GW = 5, GH = 4;
  // main path: random self-avoiding walk
  const pathLen = boss ? 3 : 6;
  let path: Array<[number, number]> = [];
  for (let tries = 0; tries < 200 && path.length < pathLen; tries++) {
    path = [[rng.int(0, GW - 1), rng.int(0, GH - 1)]];
    while (path.length < pathLen) {
      const [cx, cy] = path[path.length - 1];
      const opts = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([dx, dy]) => [cx + dx, cy + dy] as [number, number])
        .filter(([x, y]) => x >= 0 && y >= 0 && x < GW && y < GH && !path.some(([px, py]) => px === x && py === y));
      if (!opts.length) break;
      path.push(rng.pick(opts));
    }
  }
  const slots: Array<{ gx: number; gy: number; kind: RoomKind; parent: number }> = path.map(([gx, gy], i) => ({ gx, gy, kind: 'combat' as RoomKind, parent: i - 1 }));
  slots[0].kind = 'start'; slots[slots.length - 1].kind = 'exit';
  if (boss) slots[1].kind = 'boss';
  else { slots[3].kind = 'elite'; }
  const branchKinds: RoomKind[] = boss ? ['rest'] : ['treasure', rng.next() < 0.5 ? 'shop' : 'rest', 'event', 'secret'];
  for (const k of branchKinds) {
    for (let t = 0; t < 40; t++) {
      const pi = rng.int(1, path.length - 2 < 1 ? 1 : path.length - 2);
      const p = slots[pi]; const [dx, dy] = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]] as const);
      const gx = p.gx + dx, gy = p.gy + dy;
      if (gx < 0 || gy < 0 || gx >= GW || gy >= GH || slots.some((s) => s.gx === gx && s.gy === gy)) continue;
      slots.push({ gx, gy, kind: k, parent: pi }); break;
    }
  }
  const w = GW * SW, h = GH * SH;
  const cells = new Uint8Array(w * h);
  const roomOf = new Int16Array(w * h).fill(-1);
  const set = (x: number, y: number, v: Cell) => { if (x >= 0 && y >= 0 && x < w && y < h) cells[y * w + x] = v; };
  const rooms: RoomInfo[] = [];
  slots.forEach((s, id) => {
    const big = s.kind === 'boss' || s.kind === 'elite';
    const rw = s.kind === 'boss' ? 24 : big ? 20 : s.kind === 'combat' ? rng.int(15, 20) : rng.int(10, 13);
    const rh = s.kind === 'boss' ? 16 : big ? 14 : s.kind === 'combat' ? rng.int(10, 13) : rng.int(8, 10);
    const cx = s.gx * SW + (SW >> 1), cy = s.gy * SH + (SH >> 1) + 1;
    const x = cx - (rw >> 1), y = cy - (rh >> 1);
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) { set(x + i, y + j, Cell.Floor); roomOf[(y + j) * w + x + i] = id; }
    // dressing: pillars / low cover / pits in combat rooms
    if (s.kind === 'combat' || s.kind === 'elite' || s.kind === 'boss') {
      const n = s.kind === 'boss' ? 4 : rng.int(1, 3);
      for (let k = 0; k < n; k++) {
        const px = x + rng.int(3, rw - 5), py = y + rng.int(3, rh - 5);
        if (Math.abs(px - cx) < 3 && Math.abs(py - cy) < 3) continue;
        const t = rng.next();
        if (t < 0.45) { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) set(px + i, py + j, Cell.Wall); }
        else if (t < 0.8) { for (let i = 0; i < 3; i++) set(px + i, py, Cell.Low); }
        else if (s.kind !== 'boss') { for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) set(px + i, py + j, Cell.Pit); }
      }
    }
    const intensity = Math.min(1, (floorIndex * 0.35) + (s.parent >= 0 ? id / Math.max(1, path.length) * 0.5 : 0));
    const spawnPoints: Array<{ x: number; y: number }> = [];
    for (let k = 0; k < 40 && spawnPoints.length < 10; k++) {
      const sx = x + rng.int(2, rw - 3), sy = y + rng.int(2, rh - 3);
      if (cells[sy * w + sx] === Cell.Floor) spawnPoints.push({ x: sx, y: sy });
    }
    const markers: RoomInfo['markers'] = [];
    const mk = { treasure: 'chest', shop: 'shop', rest: 'rest', event: 'shrine', secret: 'chest', exit: 'gate', boss: 'bossSpawn' } as Partial<Record<RoomKind, string>>;
    if (mk[s.kind]) markers.push({ x: cx, y: s.kind === 'exit' ? y + 2 : cy, tag: mk[s.kind]! });
    rooms.push({ id, kind: s.kind, templateId: 'integration:' + s.kind, x, y, w: rw, h: rh, depth: s.parent < 0 ? 0 : (id < path.length ? id : rooms[s.parent].depth + 1), onMainPath: id < path.length, connections: [], intensity, spawnPoints, markers });
  });
  // corridors + doors
  const doors: DoorInfo[] = [];
  const corridors: NonNullable<LogicalMap['corridors']> = [];
  slots.forEach((s, id) => {
    if (s.parent < 0) return;
    const a = rooms[s.parent], b = rooms[id];
    a.connections.push(id); b.connections.push(s.parent);
    const secret = s.kind === 'secret';
    const horiz = slots[s.parent].gy === s.gy;
    const rects: Array<{ x: number; y: number; w: number; h: number }> = [];
    if (horiz) {
      const [L, Rr] = a.x < b.x ? [a, b] : [b, a];
      const cy = Math.round(Math.min(L.y + L.h, Rr.y + Rr.h) / 2 + Math.max(L.y, Rr.y) / 2) - 1;
      const x0 = L.x + L.w, x1 = Rr.x - 1;
      for (let x = x0; x <= x1; x++) for (let j = 0; j < 3; j++) { set(x, cy + j, Cell.Floor); roomOf[(cy + j) * w + x] = -2; }
      for (let j = 0; j < 3; j++) { set(x0, cy + j, Cell.Door); set(x1, cy + j, Cell.Door); }
      rects.push({ x: x0, y: cy, w: x1 - x0 + 1, h: 3 });
      doors.push({ x: x0, y: cy, w: 1, h: 3, rooms: [L.id, Rr.id], side: 'e', secret }, { x: x1, y: cy, w: 1, h: 3, rooms: [Rr.id, L.id], side: 'w', secret });
    } else {
      const [T, B] = a.y < b.y ? [a, b] : [b, a];
      const cx = Math.round(Math.max(T.x, B.x) / 2 + Math.min(T.x + T.w, B.x + B.w) / 2) - 1;
      const y0 = T.y + T.h, y1 = B.y - 1;
      for (let y = y0; y <= y1; y++) for (let i = 0; i < 3; i++) { set(cx + i, y, Cell.Floor); roomOf[y * w + cx + i] = -2; }
      for (let i = 0; i < 3; i++) { set(cx + i, y0, Cell.Door); set(cx + i, y1, Cell.Door); }
      rects.push({ x: cx, y: y0, w: 3, h: y1 - y0 + 1 });
      doors.push({ x: cx, y: y0, w: 3, h: 1, rooms: [T.id, B.id], side: 's', secret }, { x: cx, y: y1, w: 3, h: 1, rooms: [B.id, T.id], side: 'n', secret });
    }
    corridors.push({ rooms: [s.parent, id], rects, secret });
  });
  // walls: ring of 1 around open cells, 3 tall on the north side (wall faces)
  const open = (v: number) => v !== Cell.Void && v !== Cell.Wall;
  const orig = cells.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (orig[y * w + x] !== Cell.Void) continue;
    let near = false;
    for (let dy = -1; dy <= 3 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && open(orig[ny * w + nx])) near = true;
    }
    if (near) cells[y * w + x] = Cell.Wall;
  }
  // encounters
  const ros = ROSTER_BY_PLANET[planet];
  for (const r of rooms) {
    if (r.kind === 'combat' || r.kind === 'elite') r.encounter = plan(rng, r, ros, floorIndex, r.kind === 'elite');
    if (r.kind === 'boss') r.encounter = { kind: 'boss', trigger: 'enter', sealDoors: true, budget: 0, cost: 0, waves: [{ trigger: 'enter', delayMs: 600, spawns: [{ enemy: ros.boss, x: r.x + r.w / 2, y: r.y + r.h / 2 - 2, boss: true }] }] };
  }
  const start = rooms[0];
  return {
    w, h, cells, biome: planet, seed, floorIndex, rooms, doors, props: [],
    playerStart: { x: start.x + (start.w >> 1), y: start.y + (start.h >> 1) },
    bossRoomId: rooms.find((r) => r.kind === 'boss')?.id ?? null, exitRoomId: rooms.find((r) => r.kind === 'exit')!.id,
    roomOf, mainPath: path.map((_, i) => i), corridors, gen: { attempts: 1, usedSeed: seed, failures: [], ms: 0, stats: {} },
  };
}

function plan(rng: R, r: RoomInfo, ros: { light: string[]; heavy: string[] }, floor: number, elite: boolean): EncounterPlan {
  const has = (id: string) => ENEMIES.has(id);
  const light = ros.light.filter(has), heavy = ros.heavy.filter(has);
  const waves = elite ? 2 : 1 + (r.intensity > 0.4 ? 1 : 0);
  const out: EncounterPlan = { kind: elite ? 'elite' : 'normal', trigger: 'enter', sealDoors: true, budget: 0, cost: 0, waves: [] };
  const pts = r.spawnPoints.slice();
  for (let wv = 0; wv < waves; wv++) {
    const n = 2 + floor + rng.int(0, 2) + wv;
    const spawns: EncounterSpawn[] = [];
    for (let i = 0; i < n && pts.length; i++) {
      const p = pts[(i + wv * 3) % pts.length];
      const useHeavy = heavy.length && ((elite && i === 0 && wv === 0) || rng.next() < 0.1 * (floor + 1));
      spawns.push({ enemy: useHeavy ? rng.pick(heavy) : rng.pick(light), x: p.x + 0.5, y: p.y + 0.5, elite: elite && i === 0 && wv === 0 });
    }
    out.waves.push({ spawns, trigger: wv === 0 ? 'enter' : 'remaining', remaining: 1, delayMs: wv === 0 ? 450 : 300 });
  }
  return out;
}
