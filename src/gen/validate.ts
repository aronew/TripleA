/**
 * Map validation. validateMap(map) -> { ok, errors, stats }.
 * Checks: dims, closure (no open cell touching void/border), wall-face runs >= 3, strict
 * connectivity from playerStart (floor/door/bridge; solid props block; secret doors pass),
 * no unreachable floor pockets, rooms/doors/markers/spawns reachable, room bbox overlaps,
 * door jambs, spawn safety, kind counts, and path stats.
 */
import { Cell, type LogicalMap } from '@/shared/types';

export interface ValidationResult { ok: boolean; errors: string[]; stats: Record<string, number> }
export const MIN_WALL_RUN = 3;

export function validateMap(map: LogicalMap): ValidationResult {
  const errors: string[] = [];
  const { w: W, h: H, cells } = map;
  const err = (s: string) => { if (errors.length < 50) errors.push(s); };
  if (cells.length !== W * H) return { ok: false, errors: ['cells length mismatch'], stats: {} };

  const secret = new Uint8Array(W * H);
  for (const d of map.doors) if (d.secret) for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) secret[y * W + x] = 1;
  const solid = new Uint8Array(W * H);
  for (const p of map.props) if (p.solid) for (let y = p.y; y < p.y + (p.h ?? 1); y++) for (let x = p.x; x < p.x + (p.w ?? 1); x++) {
    const v = cells[y * W + x];
    if (v !== Cell.Floor) err(`solid prop ${p.kind} on non-floor ${x},${y}`);
    solid[y * W + x] = 1;
  }
  const open = (i: number) => secret[i] === 1 || (cells[i] !== Cell.Wall && cells[i] !== Cell.Void);

  // closure + border
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!open(i)) continue;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) { err(`open border ${x},${y}`); continue; }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (cells[i + dy * W + dx] === Cell.Void) err(`open cell next to void ${x},${y}`);
    if (y < 3 || cells[i - W] === Cell.Void || (cells[i - W] === Cell.Wall && !open(i - W) && (cells[i - 2 * W] === Cell.Void || cells[i - 3 * W] === Cell.Void))) err(`north wall too thin to void at ${x},${y}`);
  }
  // wall face runs
  let thin = 0;
  for (let x = 0; x < W; x++) {
    let last = -1;
    for (let y = 0; y < H; y++) if (open(y * W + x)) {
      const run = y - last - 1;
      if (last >= 0 && run > 0 && run < MIN_WALL_RUN) { thin++; if (thin < 5) err(`thin wall run ${run} at ${x},${last + 1}`); }
      last = y;
    }
  }

  // connectivity
  const pass = (i: number) => secret[i] === 1 || ((cells[i] === Cell.Floor || cells[i] === Cell.Door || cells[i] === Cell.Bridge) && !solid[i]);
  const dist = new Int32Array(W * H).fill(-1);
  const s0 = map.playerStart.y * W + map.playerStart.x;
  if (!pass(s0)) err('playerStart not walkable');
  const q = new Int32Array(W * H);
  let qh = 0, qt = 0;
  dist[s0] = 0; q[qt++] = s0;
  while (qh < qt) {
    const i = q[qh++];
    const x = i % W;
    const ns = [x + 1 < W ? i + 1 : -1, x > 0 ? i - 1 : -1, i + W < W * H ? i + W : -1, i - W];
    for (const j of ns) if (j >= 0 && dist[j] < 0 && pass(j)) { dist[j] = dist[i] + 1; q[qt++] = j; }
  }
  const reach = (x: number, y: number) => dist[y * W + x] >= 0;
  const nearReach = (x: number, y: number) => reach(x, y) || reach(x + 1, y) || reach(x - 1, y) || reach(x, y + 1) || reach(x, y - 1);
  let pockets = 0, floorTiles = 0, corridorTiles = 0;
  for (let i = 0; i < W * H; i++) {
    if (pass(i)) { floorTiles++; if (dist[i] < 0) { pockets++; if (pockets < 4) err(`unreachable floor ${i % W},${(i / W) | 0}`); } }
    if (map.roomOf && map.roomOf[i] === -2 && open(i)) corridorTiles++;
  }

  // rooms
  const kinds: Record<string, number> = {};
  for (const r of map.rooms) {
    kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
    let any = false;
    for (let y = r.y; y < r.y + r.h && !any; y++) for (let x = r.x; x < r.x + r.w; x++) if (reach(x, y)) { any = true; break; }
    if (!any) err(`room ${r.id} ${r.kind} unreachable`);
    for (const m of r.markers) if (!nearReach(m.x, m.y)) err(`room ${r.id} marker ${m.tag} unreachable`);
    for (const p of r.spawnPoints) {
      const i = p.y * W + p.x;
      if (cells[i] !== Cell.Floor || solid[i] || !reach(p.x, p.y)) err(`room ${r.id} spawn ${p.x},${p.y} not reachable floor`);
      if (p.x < r.x || p.y < r.y || p.x >= r.x + r.w || p.y >= r.y + r.h) err(`room ${r.id} spawn outside room`);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = cells[i + dy * W + dx]; if (v === Cell.Hazard || v === Cell.Pit) err(`room ${r.id} spawn next to hazard ${p.x},${p.y}`); }
      for (const e of r.entrances ?? []) for (let y = e.y; y < e.y + e.h; y++) for (let x = e.x; x < e.x + e.w; x++) if ((x - p.x) ** 2 + (y - p.y) ** 2 < 25) err(`room ${r.id} spawn within 5 of entrance`);
    }
    if ((r.kind === 'combat' || r.kind === 'elite') && r.spawnPoints.length < 3) err(`room ${r.id} has only ${r.spawnPoints.length} spawns`);
    for (const o of map.rooms) if (o.id > r.id && r.x - 1 < o.x + o.w + 1 && o.x - 1 < r.x + r.w + 1 && r.y - 1 < o.y + o.h + 1 && o.y - 1 < r.y + r.h + 1) err(`rooms ${r.id} and ${o.id} overlap`);
  }
  if ((kinds.start ?? 0) !== 1) err(`start rooms: ${kinds.start ?? 0}`);
  if (map.floorIndex >= 2) { if ((kinds.boss ?? 0) !== 1) err(`boss rooms: ${kinds.boss ?? 0}`); }
  else if ((kinds.exit ?? 0) !== 1) err(`exit rooms: ${kinds.exit ?? 0}`);
  const goal = map.rooms.find((r) => r.id === (map.bossRoomId ?? map.exitRoomId));
  const gm = goal?.markers.find((m) => m.tag === 'exit');
  if (!goal || !gm || !nearReach(gm.x, gm.y)) err('exit/boss not reachable');

  // doors
  for (const d of map.doors) {
    for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) {
      const v = cells[y * W + x];
      if (d.secret ? v !== Cell.Wall : v !== Cell.Door) err(`door cell ${x},${y} is ${v}`);
      if (!reach(x, y)) err(`door ${x},${y} unreachable`);
    }
    const jambs = d.w > 1 ? [[d.x - 1, d.y], [d.x + d.w, d.y]] : [[d.x, d.y - 1], [d.x, d.y + d.h]];
    for (const [x, y] of jambs) if (cells[y * W + x] !== Cell.Wall || secret[y * W + x]) err(`door jamb ${x},${y} not wall`);
  }

  const gl = gm ? dist[gm.y * W + gm.x] : -1;
  const goalDist = gm ? Math.max(gl, ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => dist[(gm.y + dy) * W + gm.x + dx])) : -1;
  const stats = {
    w: W, h: H, rooms: map.rooms.length, doors: map.doors.length, props: map.props.length,
    floorTiles, corridorTiles, corridorPct: +(100 * corridorTiles / Math.max(1, floorTiles)).toFixed(1),
    pathToGoal: goalDist, mainPathRooms: map.mainPath?.length ?? 0, thinWalls: thin, pockets,
    loops: map.rooms.reduce((a, r) => a + r.connections.length, 0) / 2 - (map.rooms.length - 1),
    ...Object.fromEntries(Object.entries(kinds).map(([k, v]) => [`n_${k}`, v])),
  };
  return { ok: errors.length === 0, errors, stats };
}
