/**
 * Floor generator: room graph on a slot grid -> authored templates -> compacted placement ->
 * 3-wide corridors routed in gap bands (wall-face safe by construction) -> wrap -> doors, props,
 * spawns, encounters -> validation (retry with derived seed; never returns an invalid map).
 */
import { Cell, type DoorInfo, type LogicalMap, type PlanetId, type Point, type PropPlacement, type RoomInfo, type RoomKind } from '@/shared/types';
import { Rng, deriveSeed, seedToU32, type SeedLike } from './rng';
import { ALL_TEMPLATES, validVariants, warmTemplates, socketCells, isOpenCell, type ParsedTemplate, type Side, type Socket, type SizeClass } from './rooms';
import { planEncounter } from './encounters';
import { validateMap } from './validate';

export interface FloorOptions { planet: PlanetId; floorIndex: number; seed: SeedLike }

interface FloorConfig {
  grid: [number, number];
  main: [number, number];
  total: [number, number];
  treasure: [number, number];
  events: [number, number];
  rest: number;
  shopChance: number;
  secretChance: number;
  elite: number;
  boss: boolean;
  loops: number;
}

export function floorConfig(floorIndex: number): FloorConfig {
  if (floorIndex >= 2) return { grid: [4, 4], main: [5, 6], total: [6, 9], treasure: [0, 1], events: [0, 1], rest: 1, shopChance: 0, secretChance: 0.35, elite: 0, boss: true, loops: 0 };
  if (floorIndex === 1) return { grid: [6, 5], main: [10, 12], total: [16, 22], treasure: [1, 2], events: [1, 2], rest: 1, shopChance: 0.5, secretChance: 0.6, elite: 1, boss: false, loops: 3 };
  return { grid: [6, 5], main: [9, 11], total: [14, 18], treasure: [1, 1], events: [1, 2], rest: 1, shopChance: 0.5, secretChance: 0.6, elite: 0, boss: false, loops: 2 };
}

const DIRS: Array<{ dx: number; dy: number; side: Side; opp: Side }> = [
  { dx: 1, dy: 0, side: 'e', opp: 'w' }, { dx: -1, dy: 0, side: 'w', opp: 'e' },
  { dx: 0, dy: 1, side: 's', opp: 'n' }, { dx: 0, dy: -1, side: 'n', opp: 's' },
];
const SEALING: RoomKind[] = ['combat', 'elite', 'boss'];
export const MAX_MAP = 200;

class GenError extends Error {}

// ------------------------------------------------------------------ graph

interface GNode { id: number; gx: number; gy: number; kind: RoomKind; main: boolean; mainIndex: number; anchor: number; intensity: number; eventType?: string }
interface GEdge { a: number; b: number; secret: boolean; loop: boolean }

function buildGraph(cfg: FloorConfig, rng: Rng) {
  const [GW, GH] = cfg.grid;
  const occ = new Int32Array(GW * GH).fill(-1);
  const nodes: GNode[] = [];
  const edges: GEdge[] = [];
  const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < GW && y < GH;
  const free = (x: number, y: number) => inb(x, y) && occ[y * GW + x] < 0;
  const freeN = (x: number, y: number) => DIRS.filter((d) => free(x + d.dx, y + d.dy)).length;

  const L = rng.int(cfg.main[0], cfg.main[1]);
  // self-avoiding walk with backtracking
  const path: Array<[number, number]> = [];
  const seen = new Set<number>();
  let budget = 4000;
  const dfs = (x: number, y: number, pdx: number, pdy: number): boolean => {
    if (budget-- <= 0) return false;
    path.push([x, y]); seen.add(y * GW + x);
    if (path.length === L) return true;
    const opts = DIRS.filter((d) => inb(x + d.dx, y + d.dy) && !seen.has((y + d.dy) * GW + x + d.dx));
    const w = opts.map((d) => (d.dx === pdx && d.dy === pdy ? 1 : 1.4) * (1 + freeN(x + d.dx, y + d.dy) * 0.3));
    const order: typeof opts = [];
    while (opts.length) { const i = rng.weightedIndex(w); order.push(opts[i]); opts.splice(i, 1); w.splice(i, 1); }
    for (const d of order) if (dfs(x + d.dx, y + d.dy, d.dx, d.dy)) return true;
    path.pop(); seen.delete(y * GW + x);
    return false;
  };
  if (cfg.boss) {
    const bx = rng.int(0, GW - 1);
    path.push([bx, 0]); seen.add(bx);
    if (!dfs(bx, 1, 0, 1)) throw new GenError('main walk failed');
    path.reverse();
  } else if (!dfs(rng.int(0, GW - 1), rng.int(0, GH - 1), 0, 0)) throw new GenError('main walk failed');

  const addNode = (gx: number, gy: number, kind: RoomKind, main: boolean, mainIndex: number, anchor: number) => {
    const n: GNode = { id: nodes.length, gx, gy, kind, main, mainIndex, anchor, intensity: 0 };
    nodes.push(n); occ[gy * GW + gx] = n.id; return n;
  };
  path.forEach(([x, y], i) => {
    const k: RoomKind = i === 0 ? 'start' : i === L - 1 ? (cfg.boss ? 'boss' : 'exit') : 'combat';
    const n = addNode(x, y, k, true, i, -1);
    n.intensity = Math.min(1, 0.12 + 0.8 * (i / (L - 1)) + rng.range(-0.04, 0.04));
    if (i > 0) edges.push({ a: i - 1, b: i, secret: false, loop: false });
  });
  if (cfg.boss) nodes[L - 2].kind = 'rest';
  if (cfg.elite) { const e = nodes[L - 2]; e.kind = 'elite'; e.intensity = 0.95; }

  // leaves
  let nEvents = rng.int(cfg.events[0], cfg.events[1]);
  let shopOnMain = false;
  if (!cfg.boss && L >= 9) {
    // break combat chains: an event around the middle, and (50%) the merchant on the path at ~1/3
    const i = Math.floor(L / 2) + rng.int(-1, 0);
    if (nEvents > 0 && nodes[i].kind === 'combat') { nodes[i].kind = 'event'; nEvents--; }
    if (rng.chance(cfg.shopChance)) {
      const j = Math.max(2, Math.floor(L / 3) + rng.int(0, 1));
      if (nodes[j].kind === 'combat') { nodes[j].kind = 'shop'; shopOnMain = true; }
    }
  }
  const leaves: Array<{ kind: RoomKind; win: [number, number] }> = [];
  for (let i = 0; i < rng.int(cfg.treasure[0], cfg.treasure[1]); i++) leaves.push({ kind: 'treasure', win: [0.3, 0.95] });
  if (!cfg.boss) for (let i = 0; i < cfg.rest; i++) leaves.push({ kind: 'rest', win: [0.45, 0.85] });
  if (!shopOnMain && cfg.boss === false && rng.chance(cfg.shopChance * 0.5)) leaves.push({ kind: 'shop', win: [0.25, 0.7] });
  for (let i = 0; i < nEvents; i++) leaves.push({ kind: 'event', win: [0.1, 0.9] });
  const total = rng.int(cfg.total[0], cfg.total[1]);
  const wantSecret = rng.chance(cfg.secretChance);
  let filler = Math.max(0, total - L - leaves.length - (wantSecret ? 1 : 0));
  rng.shuffle(leaves);

  const anchorsFor = (win: [number, number]) => nodes.filter((n) => {
    if (n.kind === 'exit' || n.kind === 'boss' || n.kind === 'secret' || n.kind === 'treasure' || n.kind === 'rest' || n.kind === 'shop') return false;
    const t = n.main ? n.mainIndex / (L - 1) : nodes[n.anchor].mainIndex / (L - 1);
    return t >= win[0] && t <= win[1] && freeN(n.gx, n.gy) > 0;
  });
  for (let li = 0; li < leaves.length; li++) {
    const leaf = leaves[li];
    let anchors = anchorsFor(leaf.win);
    if (!anchors.length) anchors = anchorsFor([0, 1]);
    if (!anchors.length) throw new GenError(`no anchor for ${leaf.kind}`);
    const a = rng.pick(anchors);
    const leavesLeft = leaves.length - li;
    let guards = filler > 0 ? Math.min(filler, rng.int(leaf.kind === 'treasure' ? 1 : 0, Math.max(1, Math.ceil(filler / leavesLeft)))) : 0;
    let cur = a;
    const mainAnchor = a.main ? a.id : a.anchor;
    for (let s = 0; s <= guards; s++) {
      const opts = DIRS.filter((d) => free(cur.gx + d.dx, cur.gy + d.dy));
      if (!opts.length) break;
      const d = rng.pick(opts);
      const isLeaf = s === guards || DIRS.every((q) => !free(cur.gx + d.dx + q.dx, cur.gy + d.dy + q.dy));
      const n = addNode(cur.gx + d.dx, cur.gy + d.dy, isLeaf ? leaf.kind : 'combat', false, -1, mainAnchor);
      n.intensity = Math.min(1, nodes[mainAnchor].intensity + 0.06 * (s + 1));
      edges.push({ a: cur.id, b: n.id, secret: false, loop: false });
      if (!isLeaf) filler--;
      cur = n;
      if (isLeaf) break;
    }
    if (cur.kind !== leaf.kind) {
      if (cur.id === a.id) throw new GenError(`branch for ${leaf.kind} blocked`);
      cur.kind = leaf.kind; filler++;
    }
  }
  if (wantSecret) {
    const cands = nodes.filter((n) => n.kind !== 'start' && n.kind !== 'boss' && n.kind !== 'exit' && n.kind !== 'elite' && freeN(n.gx, n.gy) > 0);
    if (cands.length) {
      const a = rng.pick(cands);
      const d = rng.pick(DIRS.filter((q) => free(a.gx + q.dx, a.gy + q.dy)));
      const n = addNode(a.gx + d.dx, a.gy + d.dy, 'secret', false, -1, a.main ? a.id : a.anchor);
      edges.push({ a: a.id, b: n.id, secret: true, loop: false });
    }
  }
  // loops between "parallel" rooms
  const adj = () => { const m = nodes.map(() => [] as number[]); for (const e of edges) { m[e.a].push(e.b); m[e.b].push(e.a); } return m; };
  const bfs = (s: number) => { const g = adj(); const d = nodes.map(() => -1); d[s] = 0; const q = [s]; while (q.length) { const u = q.shift()!; for (const v of g[u]) if (d[v] < 0) { d[v] = d[u] + 1; q.push(v); } } return d; };
  const noLoop: RoomKind[] = ['secret', 'boss', 'exit', 'start', 'treasure'];
  let loops = 0;
  const depth0 = bfs(0);
  for (const u of rng.shuffle(nodes.slice())) {
    if (loops >= cfg.loops) break;
    if (noLoop.includes(u.kind)) continue;
    for (const d of DIRS) {
      const vx = u.gx + d.dx, vy = u.gy + d.dy;
      if (!inb(vx, vy)) continue;
      const v = occ[vy * GW + vx];
      if (v < 0 || v < u.id || noLoop.includes(nodes[v].kind)) continue;
      if (edges.some((e) => (e.a === u.id && e.b === v) || (e.a === v && e.b === u.id))) continue;
      if (Math.abs(depth0[u.id] - depth0[v]) > 1 || bfs(u.id)[v] < 3) continue;
      if (!rng.chance(0.85)) continue;
      edges.push({ a: u.id, b: v, secret: false, loop: true }); loops++;
      break;
    }
  }
  if (nodes.length < cfg.total[0] || nodes.length > cfg.total[1] + 1) throw new GenError(`room count ${nodes.length}`);
  return { nodes, edges, mainLen: L };
}

// ------------------------------------------------------------------ templates

function pickTemplates(nodes: GNode[], edges: GEdge[], planet: PlanetId, floorIndex: number, rng: Rng): ParsedTemplate[] {
  const usage = new Map<string, number>();
  return nodes.map((n) => {
    const sides = new Set<Side>();
    for (const e of edges) {
      const o = e.a === n.id ? nodes[e.b] : e.b === n.id ? nodes[e.a] : null;
      if (!o) continue;
      sides.add(DIRS.find((d) => d.dx === o.gx - n.gx && d.dy === o.gy - n.gy)!.side);
    }
    const kind = n.kind;
    const sizeW = (s: SizeClass): number => {
      if (kind === 'combat') {
        const t = n.intensity;
        // twin-stick: bias toward roomier arenas as the floor escalates
        if (!n.main) return s === 's' ? 0.35 : s === 'm' ? 0.5 : 0.35;
        // twin-stick: main-path fights never use the cramped small arenas
        return t < 0.35 ? (s === 's' ? 0 : s === 'm' ? 0.55 : 0.45) : t < 0.7 ? (s === 's' ? 0 : s === 'm' ? 0.4 : 0.6) : (s === 's' ? 0 : s === 'm' ? 0.3 : 0.7);
      }
      return 1;
    };
    const cands: Array<{ v: ParsedTemplate; w: number }> = [];
    for (const t of ALL_TEMPLATES) {
      if (!t.kinds.includes(kind)) continue;
      if (t.planets && !t.planets.includes(planet)) continue;
      const used = usage.get(t.id) ?? 0;
      const cap = kind === 'combat' ? 2 : 1;
      let w = (t.weight ?? 1) * sizeW(t.size) * (used >= cap ? 0.02 : 1 / (1 + used * 2)) * (t.planets ? 1.6 : 1);
      if (kind === 'event' && n.eventType && t.eventType !== n.eventType) w *= 0.3;
      if (w <= 0) continue;
      const vs = validVariants(t, planet).filter((v) => [...sides].every((s) => v.sockets.some((k) => k.side === s)));
      for (const v of vs) cands.push({ v, w: w / vs.length });
    }
    if (!cands.length) throw new GenError(`no template for ${kind} sides ${[...sides].join('')}`);
    const pick = rng.weighted(cands, (c) => c.w).v;
    usage.set(pick.template.id, (usage.get(pick.template.id) ?? 0) + 1);
    if (kind === 'event') n.eventType = pick.template.eventType;
    return pick;
  });
}

// ------------------------------------------------------------------ main

interface Placed { node: GNode; tpl: ParsedTemplate; x: number; y: number }

function generateOnce(opts: FloorOptions, seed: number): LogicalMap {
  const rng = new Rng(seed);
  const cfg = floorConfig(opts.floorIndex);
  const { nodes, edges } = buildGraph(cfg, rng.fork('graph'));
  const tpls = pickTemplates(nodes, edges, opts.planet, opts.floorIndex, rng.fork('tpl'));
  const lr = rng.fork('layout');

  // compacted grid
  const gxs = nodes.map((n) => n.gx), gys = nodes.map((n) => n.gy);
  const c0 = Math.min(...gxs), c1 = Math.max(...gxs), r0 = Math.min(...gys), r1 = Math.max(...gys);
  const NC = c1 - c0 + 1, NR = r1 - r0 + 1;
  const colW = new Array(NC).fill(0), rowH = new Array(NR).fill(0);
  nodes.forEach((n, i) => { colW[n.gx - c0] = Math.max(colW[n.gx - c0], tpls[i].w); rowH[n.gy - r0] = Math.max(rowH[n.gy - r0], tpls[i].h); });
  const M = 4;
  const colX: number[] = [], rowY: number[] = [];
  let acc = M;
  for (let c = 0; c < NC; c++) { colX.push(acc); acc += colW[c] + (c < NC - 1 ? lr.int(5, 9) : 0); }
  const W = acc + M;
  acc = M;
  for (let r = 0; r < NR; r++) { rowY.push(acc); acc += rowH[r] + (r < NR - 1 ? lr.int(7, 10) : 0); }
  const H = acc + M;
  if (W > MAX_MAP || H > MAX_MAP) throw new GenError(`map too large ${W}x${H}`);

  const placed: Placed[] = nodes.map((n, i) => {
    const c = n.gx - c0, r = n.gy - r0;
    const sx = colW[c] - tpls[i].w, sy = rowH[r] - tpls[i].h;
    return { node: n, tpl: tpls[i], x: colX[c] + lr.int(0, sx), y: rowY[r] + lr.int(0, sy) };
  });
  const slack = (p: Placed) => ({ c: p.node.gx - c0, r: p.node.gy - r0 });

  // connection geometry helpers
  const sockAbs = (p: Placed, s: Socket) => ({ x: p.x + s.x, y: p.y + s.y });
  const bestPair = (A: Placed, B: Placed, horiz: boolean) => {
    const sa = A.tpl.sockets.filter((s) => s.side === (horiz ? 'e' : 's'));
    const sb = B.tpl.sockets.filter((s) => s.side === (horiz ? 'w' : 'n'));
    let best = { a: sa[0], b: sb[0], d: 1e9 };
    for (const a of sa) for (const b of sb) {
      const pa = sockAbs(A, a), pb = sockAbs(B, b);
      const d = horiz ? Math.abs(pa.y - pb.y) : Math.abs(pa.x - pb.x);
      if (d < best.d) best = { a, b, d };
    }
    return best;
  };
  const conn = edges.map((e) => {
    let A = placed[e.a], B = placed[e.b];
    const horiz = A.node.gy === B.node.gy;
    if ((horiz && A.node.gx > B.node.gx) || (!horiz && A.node.gy > B.node.gy)) [A, B] = [B, A];
    return { e, A, B, horiz };
  });
  // coordinate descent on in-slot offsets to straighten corridors
  const roomCost = (p: Placed) => {
    let c = 0;
    for (const k of conn) {
      if (k.A !== p && k.B !== p) continue;
      const bp = bestPair(k.A, k.B, k.horiz);
      c += (bp.d > 0 ? 4 : 0) + bp.d + 0.5 * (k.horiz ? k.B.x - (k.A.x + k.A.tpl.w) : k.B.y - (k.A.y + k.A.tpl.h));
    }
    return c;
  };
  for (let pass = 0; pass < 3; pass++) {
    for (const p of placed) {
      const { c, r } = slack(p);
      const sx = colW[c] - p.tpl.w, sy = rowH[r] - p.tpl.h;
      if (sx === 0 && sy === 0) continue;
      const xs = new Set([0, sx, sx >> 1, p.x - colX[c]]), ys = new Set([0, sy, sy >> 1, p.y - rowY[r]]);
      for (const k of conn) {
        const o = k.A === p ? k.B : k.B === p ? k.A : null;
        if (!o) continue;
        const bp = bestPair(k.A, k.B, k.horiz);
        const mine = k.A === p ? bp.a : bp.b, theirs = k.A === p ? bp.b : bp.a;
        if (k.horiz) ys.add(o.y + theirs.y - mine.y - rowY[r]); else xs.add(o.x + theirs.x - mine.x - colX[c]);
      }
      let best = { x: p.x, y: p.y, cost: roomCost(p) };
      for (const ox of xs) for (const oy of ys) {
        if (ox < 0 || oy < 0 || ox > sx || oy > sy) continue;
        p.x = colX[c] + ox; p.y = rowY[r] + oy;
        const cc = roomCost(p) + lr.range(0, 0.3);
        if (cc < best.cost) best = { x: p.x, y: p.y, cost: cc };
      }
      p.x = best.x; p.y = best.y;
    }
  }

  // ---- carve
  const cells = new Uint8Array(W * H);
  const roomOf = new Int16Array(W * H).fill(-1);
  const solid = new Uint8Array(W * H);
  const hz = new Uint8Array(W * H);
  const props: PropPlacement[] = [];
  for (const p of placed) {
    const t = p.tpl;
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
      const v = t.cells[y * t.w + x];
      if (v === Cell.Void) continue;
      const i = (p.y + y) * W + p.x + x;
      cells[i] = v;
      if (isOpenCell(v)) roomOf[i] = p.node.id;
      if (t.solid[y * t.w + x]) solid[i] = 1;
      if (t.hazardDecal[y * t.w + x]) hz[i] = 1;
    }
    for (const lp of t.props) props.push({ kind: lp.kind, x: p.x + lp.x, y: p.y + lp.y, w: lp.w, h: lp.h, variant: lp.variant, solid: lp.solid, destructible: lp.destructible, roomId: p.node.id, markerTag: lp.markerTag });
  }
  const corridors: NonNullable<LogicalMap['corridors']> = [];
  const doors: DoorInfo[] = [];
  const entrances = new Map<number, NonNullable<RoomInfo['entrances']>>();
  const fillRect = (x: number, y: number, w: number, h: number) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      const i = yy * W + xx;
      if (roomOf[i] >= 0) throw new GenError(`corridor overlaps room ${roomOf[i]} at ${xx},${yy}`);
      cells[i] = Cell.Floor; roomOf[i] = -2;
    }
  };
  const openSocket = (p: Placed, s: Socket, other: number, secretDoor: boolean, secretLink: boolean) => {
    const sealing = SEALING.includes(p.node.kind);
    for (const c of socketCells(s)) {
      const i = (p.y + c.y) * W + p.x + c.x;
      cells[i] = secretDoor ? Cell.Wall : sealing ? Cell.Door : Cell.Floor;
      roomOf[i] = secretDoor ? -1 : p.node.id;
    }
    const d = { x: p.x + s.x, y: p.y + s.y, w: s.w, h: s.h };
    if (secretDoor || sealing) doors.push({ ...d, rooms: [p.node.id, other], side: s.side, ...(secretDoor ? { secret: true } : {}) });
    const list = entrances.get(p.node.id) ?? [];
    list.push({ ...d, side: s.side, to: other, ...(secretLink ? { secret: true } : {}) });
    entrances.set(p.node.id, list);
  };
  for (const k of conn) {
    const { A, B, horiz, e } = k;
    const bp = bestPair(A, B, horiz);
    const pa = sockAbs(A, bp.a), pb = sockAbs(B, bp.b);
    const rects: Array<{ x: number; y: number; w: number; h: number }> = [];
    if (horiz) {
      const x0 = A.x + A.tpl.w, x1 = B.x - 1;
      if (pa.y === pb.y) rects.push({ x: x0, y: pa.y, w: x1 - x0 + 1, h: 3 });
      else {
        const c = A.node.gx - c0, gx0 = colX[c] + colW[c], gx1 = colX[c + 1] - 1;
        const m = lr.int(gx0 + 1, gx1 - 3);
        rects.push({ x: x0, y: pa.y, w: m + 3 - x0, h: 3 }, { x: m, y: Math.min(pa.y, pb.y), w: 3, h: Math.abs(pa.y - pb.y) + 3 }, { x: m, y: pb.y, w: x1 - m + 1, h: 3 });
      }
    } else {
      const y0 = A.y + A.tpl.h, y1 = B.y - 1;
      if (pa.x === pb.x) rects.push({ x: pa.x, y: y0, w: 3, h: y1 - y0 + 1 });
      else {
        const r = A.node.gy - r0, gy0 = rowY[r] + rowH[r], gy1 = rowY[r + 1] - 1;
        const j = lr.int(gy0 + 2, gy1 - 4);
        rects.push({ x: pa.x, y: y0, w: 3, h: j + 3 - y0 }, { x: Math.min(pa.x, pb.x), y: j, w: Math.abs(pa.x - pb.x) + 3, h: 3 }, { x: pb.x, y: j, w: 3, h: y1 - j + 1 });
      }
    }
    for (const r of rects) if (r.w > 0 && r.h > 0) fillRect(r.x, r.y, r.w, r.h);
    const secretA = e.secret && placed[e.a] === A, secretB = e.secret && placed[e.a] === B;
    openSocket(A, bp.a, B.node.id, secretA, e.secret);
    openSocket(B, bp.b, A.node.id, secretB, e.secret);
    corridors.push({ rooms: [A.node.id, B.node.id], rects: rects.filter((r) => r.w > 0 && r.h > 0), ...(e.secret ? { secret: true } : {}) });
  }

  // ---- corridor vignettes: small side alcoves with a prop on long straight runs
  const vr = rng.fork('vignette');
  const canCarve = (x: number, y: number, w: number, h: number) => {
    if (x < 2 || y < 4 || x + w > W - 2 || y + h > H - 2) return false;
    for (let yy = y - 1; yy <= y + h; yy++) for (let xx = x - 1; xx <= x + w; xx++) if (roomOf[yy * W + xx] >= 0) return false;
    for (let xx = x; xx < x + w; xx++) {
      for (const [start, dir] of [[y - 1, -1], [y + h, 1]] as const) {
        let run = 0, yy = start;
        while (run < 4 && yy >= 0 && yy < H && !isOpenCell(cells[yy * W + xx])) { run++; yy += dir; }
        if (run > 0 && run < 3 && yy >= 0 && yy < H && isOpenCell(cells[yy * W + xx])) return false;
      }
    }
    return true;
  };
  const vigKinds = opts.planet === 'ashkar' ? ['brazier', 'statue', 'crate'] : opts.planet === 'ulun' ? ['data_stack', 'coral', 'statue'] : ['tomb', 'halo_fragment', 'statue'];
  for (const cor of corridors) {
    if (cor.secret) continue;
    for (const r of cor.rects.slice()) {
      const long = Math.max(r.w, r.h);
      if (long < 9 || !vr.chance(0.55)) continue;
      const vert = r.h > r.w;
      const mid = vert ? r.y + (r.h >> 1) - 1 : r.x + (r.w >> 1) - 1;
      const opts2 = vert ? [{ x: r.x - 2, y: mid, w: 2, h: 3 }, { x: r.x + 3, y: mid, w: 2, h: 3 }] : [{ x: mid, y: r.y - 2, w: 3, h: 2 }, { x: mid, y: r.y + 3, w: 3, h: 2 }];
      for (const a of vr.shuffle(opts2)) {
        if (!canCarve(a.x, a.y, a.w, a.h)) continue;
        fillRect(a.x, a.y, a.w, a.h); cor.rects.push(a);
        const px = vert ? (a.x < r.x ? a.x : a.x + 1) : a.x + 1, py = vert ? a.y + 1 : (a.y < r.y ? a.y : a.y + 1);
        props.push({ kind: vr.pick(vigKinds), x: px, y: py, w: 1, h: 1, variant: vr.int(0, 3), solid: true });
        solid[py * W + px] = 1;
        // dress the nook: a decal beside the prop and a banner/cables on the corridor wall
        const dx2 = vert ? px : px + (vr.chance(0.5) ? -1 : 1), dy2 = vert ? py + (vr.chance(0.5) ? -1 : 1) : py;
        props.push({ kind: vr.pick(['debris', 'cables']), x: dx2, y: dy2, w: 1, h: 1, variant: vr.int(0, 3), solid: false });
        break;
      }
    }
  }

  // ---- wrap: walls around all open cells, 3 rows above for faces
  const secretDoorCell = new Uint8Array(W * H);
  for (const d of doors) if (d.secret) for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) secretDoorCell[y * W + x] = 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = cells[y * W + x];
    if (!isOpenCell(v) && !secretDoorCell[y * W + x]) continue;
    for (let dy = -3; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dy < -1 && dx !== 0) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (cells[ny * W + nx] === Cell.Void) cells[ny * W + nx] = Cell.Wall;
    }
  }

  // ---- rooms
  const rooms: RoomInfo[] = placed.map((p) => ({
    id: p.node.id, kind: p.node.kind, templateId: p.tpl.variantKey,
    x: p.x + 1, y: p.y + 1, w: p.tpl.w - 2, h: p.tpl.h - 2,
    depth: 0, onMainPath: p.node.main, connections: [], intensity: +p.node.intensity.toFixed(3),
    spawnPoints: [], markers: p.tpl.markers.map((m) => ({ tag: m.tag, x: p.x + m.x, y: p.y + m.y })),
    entrances: entrances.get(p.node.id) ?? [],
    ...(p.node.eventType ? { eventType: p.node.eventType } : {}),
    ...(p.tpl.template.tags ? { tags: p.tpl.template.tags } : {}),
  }));
  for (const e of edges) { rooms[e.a].connections.push(e.b); rooms[e.b].connections.push(e.a); }
  { const d = rooms.map(() => -1); d[0] = 0; const q = [0]; while (q.length) { const u = q.shift()!; for (const v of rooms[u].connections) if (d[v] < 0) { d[v] = d[u] + 1; q.push(v); } } rooms.forEach((r, i) => (r.depth = d[i])); }

  // ---- dressing (per biome; non-blocking spots only)
  const dr = rng.fork('dress');
  const nearSocket = (r: RoomInfo, x: number, y: number, rad: number) => (r.entrances ?? []).some((e) => x >= e.x - rad && x < e.x + e.w + rad && y >= e.y - rad && y < e.y + e.h + rad);
  const pOcc = new Uint8Array(W * H);
  const markP = (p: PropPlacement) => { for (let yy = p.y; yy < p.y + (p.h ?? 1); yy++) for (let xx = p.x; xx < p.x + (p.w ?? 1); xx++) pOcc[yy * W + xx] = 1; };
  props.forEach(markP);
  const origPush = props.push.bind(props);
  props.push = (...ps: PropPlacement[]) => { ps.forEach(markP); return origPush(...ps); };
  const freeFloor = (x: number, y: number) => cells[y * W + x] === Cell.Floor && !solid[y * W + x] && !pOcc[y * W + x];
  const northKind = opts.planet === 'ashkar' ? 'brazier' : 'banner';
  for (const r of rooms) {
    const big = r.w * r.h >= 300;
    // north wall: braziers (ashkar, solid, light) or banners
    const cand: number[] = [];
    for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
      const y = r.y;
      if (cells[(y - 1) * W + x] === Cell.Wall && freeFloor(x, y) && freeFloor(x, y + 1) && !nearSocket(r, x, y, 2)) cand.push(x);
    }
    const nN = Math.min(cand.length, big ? 4 : 2);
    for (let k = 0; k < nN; k++) {
      const x = cand[Math.floor(((k + 0.5) / nN) * cand.length)];
      const isSolid = northKind === 'brazier';
      props.push({ kind: northKind, x, y: r.y, w: 1, h: 1, variant: dr.int(0, 3), solid: isSolid, roomId: r.id });
      if (isSolid) solid[r.y * W + x] = 1;
    }
    // pillar pairs flanking entrances in larger rooms
    if (big) for (const e of r.entrances ?? []) {
      if (e.secret) continue;
      const pts = e.w > 1
        ? [{ x: e.x - 1, y: e.side === 'n' ? e.y + 2 : e.y - 2 }, { x: e.x + e.w, y: e.side === 'n' ? e.y + 2 : e.y - 2 }]
        : [{ x: e.side === 'w' ? e.x + 2 : e.x - 2, y: e.y - 1 }, { x: e.side === 'w' ? e.x + 2 : e.x - 2, y: e.y + e.h }];
      if (pts.every((q) => freeFloor(q.x, q.y) && roomOf[q.y * W + q.x] === r.id)) for (const q of pts) { props.push({ kind: 'pillar', x: q.x, y: q.y, w: 1, h: 1, variant: 2, solid: true, roomId: r.id }); solid[q.y * W + q.x] = 1; }
    }
    // biome clutter in interior corners (solid, out of the way)
    const corner = opts.planet === 'ashkar' ? ['crate', 'debris'] : opts.planet === 'ulun' ? ['data_stack', 'coral'] : ['tomb', 'halo_fragment'];
    for (const [cx, cy] of [[r.x, r.y], [r.x + r.w - 1, r.y], [r.x, r.y + r.h - 1], [r.x + r.w - 1, r.y + r.h - 1]]) {
      if (!dr.chance(0.45) || !freeFloor(cx, cy) || nearSocket(r, cx, cy, 2)) continue;
      const kind = dr.pick(corner);
      const s = kind !== 'debris';
      props.push({ kind, x: cx, y: cy, w: 1, h: 1, variant: dr.int(0, 3), solid: s, roomId: r.id });
      if (s) solid[cy * W + cx] = 1;
    }
    // ashkar: vents next to lava
    if (opts.planet === 'ashkar') {
      let n = 0;
      for (let y = r.y; y < r.y + r.h && n < 2; y++) for (let x = r.x; x < r.x + r.w && n < 2; x++) {
        if (freeFloor(x, y) && cells[y * W + x + 1] === Cell.Hazard && dr.chance(0.08)) { props.push({ kind: 'vent', x, y, w: 1, h: 1, variant: 0, solid: false, roomId: r.id }); hz[y * W + x] = 1; n++; }
      }
    }
    // debris decals
    for (let k = 0; k < (big ? 4 : 2); k++) {
      const x = dr.int(r.x, r.x + r.w - 1), y = dr.int(r.y, r.y + r.h - 1);
      if (freeFloor(x, y)) props.push({ kind: 'debris', x, y, w: 1, h: 1, variant: dr.int(0, 3), solid: false, roomId: r.id });
    }
  }
  // landmark: crucible in the largest ashkar combat room if a free 2x2 centre exists
  if (opts.planet === 'ashkar') {
    const big = rooms.filter((r) => r.kind === 'combat' && r.w * r.h >= 400).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    if (big) {
      const cx = big.x + (big.w >> 1) - 1, cy = big.y + (big.h >> 1) - 1;
      const ok = [0, 1].every((dy) => [0, 1].every((dx) => freeFloor(cx + dx, cy + dy)));
      if (ok) { props.push({ kind: 'crucible', x: cx, y: cy, w: 2, h: 2, variant: 0, solid: true, roomId: big.id }); for (const dy of [0, 1]) for (const dx of [0, 1]) solid[(cy + dy) * W + cx + dx] = 1; }
    }
  }

  // ---- reachability (strict: floor/door/bridge, solid props block, secret doors pass)
  const secretCell = new Uint8Array(W * H);
  for (const d of doors) if (d.secret) for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) secretCell[y * W + x] = 1;
  const start = rooms[0].markers.find((m) => m.tag === 'playerStart')!;
  const reach = floodReach(cells, solid, secretCell, W, H, start);

  // ---- spawn points
  for (const r of rooms) {
    if (!(SEALING.includes(r.kind) || r.eventType === 'altar')) continue;
    const ent: Point[] = [];
    for (const e of r.entrances ?? []) for (let y = e.y; y < e.y + e.h; y++) for (let x = e.x; x < e.x + e.w; x++) ent.push({ x, y });
    const cands: Point[] = [];
    const tplS = new Set(placed[r.id].tpl.spawnZones.map((s) => `${placed[r.id].x + s.x},${placed[r.id].y + s.y}`));
    const pref: Point[] = [];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (!isSafeSpawn(cells, solid, hz, reach, roomOf, W, x, y, r.id, ent)) continue;
      (tplS.has(`${x},${y}`) ? pref : cands).push({ x, y });
    }
    const n = Math.max(5, Math.min(14, Math.round((r.w * r.h) / 22)));
    const chosen: Point[] = pref.slice(0, n);
    const all = [...pref, ...cands];
    if (!chosen.length && all.length) chosen.push(all[dr.int(0, all.length - 1)]);
    // incremental farthest-point sampling: O(candidates * n)
    const md = new Float64Array(all.length).fill(1e9);
    const upd = (q: Point) => { for (let k = 0; k < all.length; k++) { const d = (all[k].x - q.x) ** 2 + (all[k].y - q.y) ** 2; if (d < md[k]) md[k] = d; } };
    chosen.forEach(upd);
    while (chosen.length < n && chosen.length < all.length) {
      let bi = -1, bd = 0;
      for (let k = 0; k < all.length; k++) if (md[k] > bd) { bd = md[k]; bi = k; }
      if (bi < 0) break;
      chosen.push(all[bi]); upd(all[bi]);
    }
    r.spawnPoints = chosen;
  }
  const er = rng.fork('enc');
  for (const r of rooms) { const enc = planEncounter(r, opts.planet, opts.floorIndex, er.fork(r.id)); if (enc) r.encounter = enc; }

  const mainPath = nodes.filter((n) => n.main).sort((a, b) => a.mainIndex - b.mainIndex).map((n) => n.id);
  const boss = rooms.find((r) => r.kind === 'boss');
  const exit = boss ?? rooms.find((r) => r.kind === 'exit')!;
  return {
    w: W, h: H, cells, biome: opts.planet, seed: seedToU32(opts.seed), floorIndex: opts.floorIndex,
    rooms, doors, props, playerStart: { x: start.x, y: start.y },
    bossRoomId: boss ? boss.id : null, exitRoomId: exit.id,
    roomOf, mainPath, corridors,
  };
}

export function floodReach(cells: Uint8Array, solid: Uint8Array, secret: Uint8Array, W: number, H: number, s: Point): Uint8Array {
  const reach = new Uint8Array(W * H);
  const pass = (i: number) => (secret[i] === 1) || ((cells[i] === Cell.Floor || cells[i] === Cell.Door || cells[i] === Cell.Bridge) && !solid[i]);
  const st = [s.y * W + s.x];
  reach[st[0]] = 1;
  while (st.length) {
    const i = st.pop()!;
    const x = i % W;
    for (const j of [x + 1 < W ? i + 1 : -1, x > 0 ? i - 1 : -1, i + W < W * H ? i + W : -1, i - W]) {
      if (j >= 0 && !reach[j] && pass(j)) { reach[j] = 1; st.push(j); }
    }
  }
  return reach;
}

export function isSafeSpawn(cells: Uint8Array, solid: Uint8Array, hz: Uint8Array, reach: Uint8Array, roomOf: Int16Array, W: number, x: number, y: number, roomId: number, ent: Point[]): boolean {
  const i = y * W + x;
  if (cells[i] !== Cell.Floor || solid[i] || !reach[i] || roomOf[i] !== roomId) return false;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const j = (y + dy) * W + x + dx;
    const v = cells[j];
    if (v === Cell.Hazard || v === Cell.Pit || hz[j]) return false;
  }
  for (const e of ent) if ((e.x - x) ** 2 + (e.y - y) ** 2 < 25) return false;
  return true;
}

const warmed = new Set<PlanetId>();
/** Pre-parse all template variants for a planet (call behind a loading screen). */
export function warmGenerator(planet: PlanetId): void { if (!warmed.has(planet)) { warmTemplates(ALL_TEMPLATES, planet); warmed.add(planet); } }

/** Generate a validated floor. Same (planet, floorIndex, seed) -> identical map. */
export function generateFloor(opts: FloorOptions): LogicalMap {
  if (!warmed.has(opts.planet)) { warmTemplates(ALL_TEMPLATES, opts.planet); warmed.add(opts.planet); }
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const base = deriveSeed(seedToU32(opts.seed), `${opts.planet}/${opts.floorIndex}`);
  const failures: Array<{ seed: number; reason: string }> = [];
  for (let attempt = 0; attempt < 64; attempt++) {
    const s = attempt === 0 ? base : deriveSeed(base, `retry${attempt}`);
    let map: LogicalMap;
    try { map = generateOnce(opts, s); } catch (e) {
      if (!(e instanceof GenError)) throw e;
      failures.push({ seed: s, reason: e.message }); continue;
    }
    const v = validateMap(map);
    if (!v.ok) { failures.push({ seed: s, reason: v.errors.slice(0, 3).join('; ') }); continue; }
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const use = new Map<string, number>();
    for (const r of map.rooms) { const id = r.templateId.split('@')[0]; use.set(id, (use.get(id) ?? 0) + 1); }
    const stats = { ...v.stats, distinctTemplates: use.size, maxTemplateRepeat: Math.max(...use.values()) };
    map.gen = { attempts: attempt + 1, usedSeed: s, failures, ms: +(t1 - t0).toFixed(2), stats };
    return map;
  }
  throw new Error(`generateFloor: no valid map after 64 attempts (${opts.planet}/${opts.floorIndex}/${opts.seed}): ${failures.slice(-3).map((f) => f.reason).join(' | ')}`);
}
