/**
 * Deterministic encounter planning: budgeted waves of roster enemies per planet.
 * planEncounter(room, planet, floorIndex, rng) -> EncounterPlan | undefined
 */
import type { EncounterPlan, EncounterSpawn, EncounterWave, PlanetId, Point, RoomInfo } from '@/shared/types';
import type { Rng } from './rng';

export type EnemyRole = 'melee' | 'ranged' | 'heavy' | 'swarm' | 'elite';
export interface EnemyDef { id: string; role: EnemyRole; cost: number; pack?: [number, number] }

export const ENEMY_ROSTER: Record<PlanetId, EnemyDef[]> = {
  ashkar: [
    { id: 'cinder_husk', role: 'melee', cost: 2 },
    { id: 'slag_spitter', role: 'ranged', cost: 3 },
    { id: 'forge_brute', role: 'heavy', cost: 7 },
    { id: 'ember_mite', role: 'swarm', cost: 1.5, pack: [3, 4] },
    { id: 'censer_knight', role: 'elite', cost: 12 },
  ],
  ulun: [
    { id: 'drowned_scribe', role: 'melee', cost: 3 },
    { id: 'lantern_eel', role: 'ranged', cost: 3 },
    { id: 'archive_warden', role: 'heavy', cost: 7 },
    { id: 'polyp_swarm', role: 'swarm', cost: 2, pack: [2, 3] },
  ],
  verge: [
    { id: 'hollow_votary', role: 'melee', cost: 3 },
    { id: 'halo_sentinel', role: 'ranged', cost: 4 },
    { id: 'grave_colossus', role: 'heavy', cost: 8 },
    { id: 'rift_wisp', role: 'swarm', cost: 1, pack: [3, 4] },
  ],
};
export const BOSS_IDS: Record<PlanetId, string> = { ashkar: 'crucible_saint', ulun: 'choir_engine', verge: 'last_regent' };

const ROLE_W: Record<EnemyRole, number> = { melee: 3, ranged: 2.4, swarm: 1.4, heavy: 1, elite: 0 };

function roomSize(r: RoomInfo): 's' | 'm' | 'l' {
  const a = r.w * r.h;
  return a < 260 ? 's' : a < 440 ? 'm' : 'l';
}

function entranceDist(r: RoomInfo, p: Point): number {
  let d = 99;
  for (const e of r.entrances ?? []) {
    const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
    d = Math.min(d, Math.hypot(p.x + 0.5 - cx, p.y + 0.5 - cy));
  }
  return d;
}

function composeWave(defs: EnemyDef[], budget: number, floorIndex: number, intensity: number, maxCount: number, rng: Rng): EnemyDef[] {
  const out: EnemyDef[] = [];
  let left = budget;
  let heavy = 0, swarmPacks = 0, ranged = 0;
  const maxHeavy = floorIndex === 0 ? (intensity >= 0.45 ? 1 : 0) : 2;
  const byRole = (r: EnemyRole) => defs.find((d) => d.role === r);
  const add = (d: EnemyDef) => {
    if (d.pack) {
      const n = Math.min(rng.int(d.pack[0], d.pack[1]), Math.max(1, Math.floor(left / d.cost)), Math.max(1, maxCount - out.length));
      for (let i = 0; i < n; i++) out.push(d);
      left -= n * d.cost; swarmPacks++;
    } else { out.push(d); left -= d.cost; }
    if (d.role === 'heavy') heavy++;
    if (d.role === 'ranged') ranged++;
  };
  // mix rule: one melee + one ranged first when affordable
  const m = byRole('melee')!, rr = byRole('ranged')!;
  if (left >= m.cost) add(m);
  if (left >= rr.cost) add(rr);
  let guard = 0;
  while (left > 0 && out.length < maxCount && guard++ < 40) {
    const cands = defs.filter((d) => {
      const c = d.pack ? d.cost * d.pack[0] : d.cost;
      if (c > left || d.role === 'elite') return false;
      if (d.role === 'heavy' && heavy >= maxHeavy) return false;
      if (d.role === 'swarm' && swarmPacks >= 1) return false;
      if (d.role === 'ranged' && ranged + 1 > Math.ceil((out.length + 1) / 2)) return false;
      return true;
    });
    if (!cands.length) break;
    add(rng.weighted(cands, (d) => ROLE_W[d.role]));
  }
  return out;
}

function assign(defs: EnemyDef[], room: RoomInfo, rng: Rng, extra?: Partial<EncounterSpawn>): EncounterSpawn[] {
  const pts = room.spawnPoints.slice().sort((a, b) => entranceDist(room, b) - entranceDist(room, a));
  if (!pts.length) return [];
  const far = pts.slice(0, Math.max(1, Math.ceil(pts.length / 2)));
  const used = new Map<Point, number>();
  const spawns: EncounterSpawn[] = [];
  let packPt: Point | null = null;
  for (const d of defs) {
    let p: Point;
    if (d.role === 'swarm') p = packPt ??= rng.pick(pts);
    else {
      const pool = (d.role === 'ranged' ? far : pts).slice().sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0));
      const least = used.get(pool[0]) ?? 0;
      p = rng.pick(pool.filter((q) => (used.get(q) ?? 0) === least));
    }
    const n = used.get(p) ?? 0;
    used.set(p, n + 1);
    const off = d.role === 'swarm' || n > 0;
    spawns.push({ enemy: d.id, x: p.x + 0.5 + (off ? rng.range(-0.4, 0.4) : 0), y: p.y + 0.5 + (off ? rng.range(-0.4, 0.4) : 0), ...extra });
  }
  return spawns;
}

export function planEncounter(room: RoomInfo, planet: PlanetId, floorIndex: number, rng: Rng): EncounterPlan | undefined {
  const defs = ENEMY_ROSTER[planet];
  if (room.kind === 'boss') {
    const b = room.markers.find((m) => m.tag === 'bossSpawn') ?? { x: room.x + room.w / 2, y: room.y + room.h / 3 };
    return {
      kind: 'boss', trigger: 'enter', sealDoors: true, budget: 0, cost: 0,
      waves: [{ trigger: 'enter', delayMs: 1200, spawns: [{ enemy: BOSS_IDS[planet], x: b.x + 0.5, y: b.y + 0.5, boss: true }] }],
    };
  }
  const isAltar = room.kind === 'event' && room.eventType === 'altar';
  if (room.kind !== 'combat' && room.kind !== 'elite' && !isAltar) return undefined;
  const size = roomSize(room);
  const sizeMul = size === 's' ? 0.8 : size === 'm' ? 1 : 1.25;
  const maxCount = size === 's' ? 4 : size === 'm' ? 6 : 8;
  const I = room.intensity;
  const budget = Math.round(((6 + 3 * floorIndex) + I * (12 + 3 * floorIndex)) * sizeMul * (isAltar ? 0.8 : 1));
  // pacing: early and side-branch fights are a single wave; 3 waves only for late, large main-path rooms
  const nWaves = isAltar || !room.onMainPath || I < 0.4 ? 1
    : I < 0.75 || size !== 'l' || floorIndex === 0 ? Math.min(2, budget < 12 ? 1 : 2) : 3;
  const split = nWaves === 1 ? [1] : nWaves === 2 ? [0.45, 0.55] : [0.3, 0.33, 0.37];
  const waves: EncounterWave[] = [];
  let cost = 0;
  for (let w = 0; w < nWaves; w++) {
    let wb = Math.max(3, Math.round(budget * split[w]));
    const lead: EnemyDef[] = [];
    if (room.kind === 'elite' && w === 0) {
      const el = defs.find((d) => d.role === 'elite') ?? defs.find((d) => d.role === 'heavy')!;
      lead.push(el);
      wb = Math.max(3, wb - Math.round(el.cost * 0.6));
    }
    const comp = composeWave(defs, wb, floorIndex, I, maxCount - lead.length, rng);
    const spawns = [
      ...assign(lead, room, rng, { elite: true }),
      ...assign(comp, room, rng),
    ];
    for (const d of [...lead, ...comp]) cost += d.cost;
    waves.push(w === 0
      ? { trigger: 'enter', delayMs: 350, spawns }
      : { trigger: 'remaining', remaining: w === nWaves - 1 ? 0 : 1, delayMs: 700, spawns });
  }
  return { kind: isAltar ? 'ambush' : room.kind === 'elite' ? 'elite' : 'normal', trigger: isAltar ? 'interact' : 'enter', sealDoors: true, budget, cost, waves };
}
