/**
 * DOM-free map bake: LogicalMap -> raw packed buffers (ground chunks, emissive chunks, y-sorted upper
 * strips, animated liquid frames, lights). index.ts converts the buffers to canvases.
 */
import { Cell, TILE, type LogicalMap, type LightDef, type RoomInfo, type DoorInfo } from '@/shared/types';
import { Buf } from './buf';
import { type Col, pc, shade, darken, dith, bayer } from './pal';
import { hash2 } from './noise';
import { buildLayout, cellAt, isOpen, Role, type Layout, type Run, LIP } from './layout';
import type { Style, TopEdge, Feature } from './style';
import { getStyle, HUB } from './styles';
import { getDecal, type DecalStamp } from './decals';
import { getRawProp, type RawProp } from './props';
import { dressMap } from './dress';

export const CHUNK = 256;
/** max width of a merged wall-strip upper sprite (engine asked for few, large sprites) */
export const UPPER_MAX_W = 1024;

export interface RawChunk { x: number; y: number; buf: Buf }
export interface RawSprite { x: number; y: number; sortY: number; buf: Buf; em: Buf | null; propIndex?: number }
export interface RawAnim { x: number; y: number; w: number; h: number; frames: Buf[]; em: Array<Buf | null>; frameMs: number; layer: 'ground' | 'upper'; sortY?: number }
export interface RawLayers {
  ground: RawChunk[];
  groundEm: RawChunk[];
  uppers: RawSprite[];
  lights: LightDef[];
  ambient: number;
  animated: RawAnim[];
  chunkSize: number;
  clearColor: number;
  stats: { ms: number; uppers: number; chunks: number; animated: number };
}

interface Ctx {
  map: LogicalMap;
  st: Style;
  lay: Layout;
  runAt: Int32Array; // per cell -> run index or -1
  segFeat: Map<number, { seg: { x0: number; x1: number }; feats: Feature[] }>; // key b*w+x
  roomAt: Int16Array; // per cell -> room index or -1
  doorAt: Int16Array; // per cell -> door index or -1
  rooms: RoomInfo[];
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const isFloorish = (c: Cell) => c === Cell.Floor || c === Cell.Door || c === Cell.Bridge || c === Cell.Low;
const isLiquid = (c: Cell) => c === Cell.Hazard;

export function bakeMap(map: LogicalMap): RawLayers {
  const t0 = now();
  const st = getStyle(map.biome);
  HUB.state = Math.max(0, Math.min(2, (map as LogicalMap & { hubState?: number }).hubState ?? 2));
  const lay = buildLayout(map);
  const ctx = makeCtx(map, st, lay);
  const lights: LightDef[] = [];
  const uppers: RawSprite[] = [];
  const animated: RawAnim[] = [];

  // ---- props (flat decals into ground; tall into uppers)
  const flatProps: Array<{ p: RawProp; wx: number; wy: number }> = [];
  const propShadows: Array<{ wx: number; wy: number; rx: number; ry: number }> = [];
  const allProps = map.props.length ? map.props : dressMap(map);
  allProps.forEach((pl, i) => {
    // V-021: the gate in a boss room stays dormant (dim) — the engine may swap to the active sprite when the boss dies
    const inBoss = pl.kind === 'circuit_gate' && map.rooms.some((r) => r.kind === 'boss' && pl.x >= r.x && pl.x < r.x + r.w && pl.y >= r.y && pl.y < r.y + r.h);
    const p = getRawProp(pl.kind, inBoss ? pl.variant | 1 : pl.variant, map.biome);
    if (!p) return;
    const wx = Math.round(pl.x * TILE + p.footprint.w * TILE / 2);
    const wy = Math.round(pl.y * TILE + Math.max(1, p.footprint.h) * TILE);
    if (!(map.biome === 'hub' && HUB.state === 0 && (pl.kind === 'console' || pl.kind === 'nav_table')))
      for (const l of p.lights) lights.push({ ...l, x: wx + l.x, y: wy + l.y });
    if (p.tall) {
      uppers.push({ x: wx - p.ox, y: wy - p.oy, sortY: wy - (p.sortInset ?? 0), buf: p.buf, em: p.em, propIndex: i });
      if (p.shadow) propShadows.push({ wx: wx + p.shadow.dx, wy: wy + p.shadow.dy, rx: p.shadow.rx, ry: p.shadow.ry });
    } else flatProps.push({ p, wx, wy });
    for (const a of p.anims) animated.push({ ...a, x: wx + a.x, y: wy + a.y, sortY: wy + 1, layer: 'upper' });
  });

  // ---- authored light pools baked into the floor albedo (Hades-style painted light; the engine light buffer adds on top)
  const poolLights = [...lights, ...bakeLights(ctx).filter((l) => l.radius < 420)].filter((l) => l.intensity >= 0.5);

  // ---- decals
  const decals = placeDecals(ctx);
  // clutter clusters at the feet of solid props (Eastward-style density: things gather around objects)
  const clutterKinds = st.id === 'hub' || st.id === 'lab' ? ['bolt', 'cable', 'oil', 'scuff', 'pages'] : st.id === 'ashkar' ? ['rubble', 'ash', 'slag', 'chain'] : ['rubble', 'crack'];
  allProps.forEach((pl, i) => {
    if (!pl.solid) return;
    const rp = getRawProp(pl.kind, pl.variant, map.biome);
    if (!rp || !rp.tall) return;
    for (let k = 0; k < 2; k++) {
      const h = hash2(i, k, map.seed + 77);
      if (h > 0.75) continue;
      const kind = clutterKinds[Math.floor(hash2(k, i, 3) * clutterKinds.length)];
      const stamp = getDecal(kind, i + k, st);
      if (!stamp) continue;
      const fx = (pl.x + rp.footprint.w * (k ? 1.1 : -0.1)) * TILE, fy = (pl.y + Math.max(1, rp.footprint.h) + 0.3) * TILE;
      if (!isFloorish(cellAt(map, fx >> 4, fy >> 4))) continue;
      decals.push({ x: Math.round(fx), y: Math.round(fy), stamp });
    }
  });

  // ---- ground chunks
  const ground: RawChunk[] = [];
  const groundEm: RawChunk[] = [];
  for (let cy = 0; cy < lay.H; cy += CHUNK) for (let cx = 0; cx < lay.W; cx += CHUNK) {
    const w = Math.min(CHUNK, lay.W - cx), h = Math.min(CHUNK, lay.H - cy);
    const g = new Buf(w, h), e = new Buf(w, h);
    paintGround(ctx, g, e, cx, cy);
    for (const d of decals) stampClip(g, e, d.stamp, d.x - cx, d.y - cy);
    for (const f of flatProps) stampClip(g, e, { buf: f.p.buf, em: f.p.em, ox: f.p.ox, oy: f.p.oy }, f.wx - cx, f.wy - cy);
    for (const s of propShadows) shadowEllipse(g, s.wx - cx, s.wy - cy, s.rx, s.ry, ctx, cx, cy);
    bakePools(ctx, g, cx, cy, poolLights);
    ground.push({ x: cx, y: cy, buf: g });
    if (!e.isEmpty()) groundEm.push({ x: cx, y: cy, buf: e });
    const an = bakeLiquidFrames(ctx, cx, cy, w, h);
    if (an) animated.push(an);
  }

  // ---- uppers (wall strips per owner row)
  bakeWallStrips(ctx, uppers);

  // ---- dark foreground framing for arena maps: near-camera struts standing ON the side-wall columns only
  //      (never over walkable floor — V-015), rim-lit toward the arena, fading out at the top
  const ar = ctx.rooms[0];
  if (ar && ar.templateId === 'implicit') for (const side of [0, 1]) {
    const tx = side ? ar.x + ar.w : ar.x - 1;
    if (cellAt(map, tx, ar.y + ar.h - 1) !== Cell.Wall) continue;
    const fw = 16, fh = 120, f = new Buf(fw, fh), fe = new Buf(fw, fh);
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      if (y < 24 && (y / 24) < bayer(x, y)) continue; // dithered fade at the top
      const inner = side ? x === 0 : x === fw - 1, inner2 = side ? x === 1 : x === fw - 2;
      let c = inner ? ((y >> 3) & 1 ? pc('steel', 2) : pc('ember', 2)) : inner2 ? pc('ink', 3) : (x === 5 || x === 10) ? pc('ink', 2) : pc('ink', 1);
      if (y % 30 === 12) c = pc('steel', 0); else if (y % 30 === 13) c = pc('ink', 0);
      if (y % 30 === 20 && (x === 4 || x === 11)) c = pc('steel', 2);
      f.set(x, y, c);
    }
    f.rect(6, 70, 4, 3, pc('ember', 3)); fe.rect(6, 70, 4, 3, pc('ember', 3)); f.hline(6, 9, 70, pc('ember', 5));
    uppers.push({ x: tx * TILE, y: (ar.y + ar.h) * TILE + 16 - fh, sortY: 1e6, buf: f, em: fe });
  }

  // ---- lights
  lights.push(...bakeLights(ctx));
  if (map.biome === 'hub' && HUB.state < 2) for (const l of lights) if (l.color !== 0xf5822a) l.intensity *= HUB.state === 0 ? 0.55 : 0.8;

  // ---- hub growth: ambient, sparks at damage, near-camera framing per deck
  let ambient = st.ambient;
  if (map.biome === 'hub') {
    ambient = [0x2c2a3a, 0x403c52, 0x5a4e62][HUB.state];
    if (HUB.state === 0) {
      // emergency strobes + arcing sparks at breaches / dead lamps
      for (const [, entry] of ctx.segFeat) for (const f of entry.feats) {
        if (f.kind !== 'breach' && !(f.kind === 'lamp_off' && f.seed < 0.35)) continue;
        const seg = lay.segs.find((sg) => f.x0 >= sg.x0 * TILE && f.x1 <= (sg.x1 + 1) * TILE);
        if (!seg) continue;
        const cx = Math.round((f.x0 + f.x1) / 2), cy = seg.faceTop + 8;
        animated.push({ x: cx - 8, y: cy - 4, w: 16, h: 24, frames: sparkFrames(f.seed), em: sparkFrames(f.seed), frameMs: 70, layer: 'upper', sortY: seg.faceBot + 1 });
        lights.push({ x: cx, y: seg.faceBot + 6, radius: 44, color: 0x4fd2e6, intensity: 0.35, flicker: 0.9 });
      }
    }
    for (const room of map.rooms) {
      if (!room.templateId.startsWith('hub_')) continue;
      for (const side of [0, 1]) {
        const tx = side ? room.x + room.w : room.x - 1;
        if (cellAt(map, tx, room.y + room.h - 1) !== Cell.Wall) continue;
        const sb = strutSprite(side, HUB.state);
        uppers.push({ x: tx * TILE, y: (room.y + room.h) * TILE + 16 - sb.buf.h, sortY: 1e6, buf: sb.buf, em: sb.em });
      }
    }
  }

  const ms = now() - t0;
  return {
    ground, groundEm, uppers, lights, ambient, animated, chunkSize: CHUNK, clearColor: st.clear,
    stats: { ms, uppers: uppers.length, chunks: ground.length, animated: animated.length },
  };
}

function makeCtx(map: LogicalMap, st: Style, lay: Layout): Ctx {
  const runAt = new Int32Array(map.w * map.h).fill(-1);
  lay.runs.forEach((r, i) => { for (let y = r.a; y <= r.b; y++) runAt[y * map.w + r.x] = i; });
  const segFeat = new Map<number, { seg: { x0: number; x1: number }; feats: Feature[] }>();
  for (const s of lay.segs) {
    const feats = s.low ? [] : st.features(s.x0, s.x1, s.row, s.faceBot - s.faceTop);
    const entry = { seg: { x0: s.x0, x1: s.x1 }, feats };
    for (let x = s.x0; x <= s.x1; x++) segFeat.set(s.row * map.w + x, entry);
  }
  const roomAt = new Int16Array(map.w * map.h).fill(-1);
  const rooms = implicitRooms(map);
  rooms.forEach((r, i) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (x < 0 || y < 0 || x >= map.w || y >= map.h) continue;
      const k = y * map.w + x;
      if (roomAt[k] < 0 || rooms[roomAt[k]].kind === 'corridor') roomAt[k] = i;
    }
  });
  const doorAt = new Int16Array(map.w * map.h).fill(-1);
  map.doors.forEach((d, i) => {
    for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) if (x >= 0 && y >= 0 && x < map.w && y < map.h) doorAt[y * map.w + x] = i;
  });
  return { map, st, lay, runAt, segFeat, roomAt, doorAt, rooms };
}

/** maps without RoomInfo (combat lab) get one implicit arena room over the open bounding box */
export function implicitRooms(map: LogicalMap): RoomInfo[] {
  if (map.rooms.length) return map.rooms;
  let x0 = map.w, y0 = map.h, x1 = -1, y1 = -1;
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) if (isFloorish(cellAt(map, x, y))) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 < 0) return [];
  return [{ id: 0, kind: 'arena', templateId: 'implicit', x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, depth: 0, onMainPath: true, connections: [], intensity: 0, spawnPoints: [], markers: [] }];
}

// =====================================================================================  GROUND

function runTop(map: LogicalMap, x: number, y: number, kind: Cell): number {
  let t = y;
  while (cellAt(map, x, t - 1) === kind) t--;
  return t;
}

/** px distance from (lx,ly) inside cell (tx,ty) to the nearest cell that is not `kind` (capped) */
function shoreDist(map: LogicalMap, tx: number, ty: number, lx: number, ly: number, kind: Cell, topInset: number, cap = 7): number {
  let d = cap;
  const not = (dx: number, dy: number) => cellAt(map, tx + dx, ty + dy) !== kind && cellAt(map, tx + dx, ty + dy) !== Cell.Bridge;
  if (not(-1, 0)) d = Math.min(d, lx);
  if (not(1, 0)) d = Math.min(d, 15 - lx);
  if (not(0, -1)) d = Math.min(d, ly - topInset);
  if (not(0, 1)) d = Math.min(d, 15 - ly);
  if (not(-1, -1)) d = Math.min(d, Math.max(lx, ly - topInset));
  if (not(1, -1)) d = Math.min(d, Math.max(15 - lx, ly - topInset));
  if (not(-1, 1)) d = Math.min(d, Math.max(lx, 15 - ly));
  if (not(1, 1)) d = Math.min(d, Math.max(15 - lx, 15 - ly));
  return Math.max(0, d);
}

function bridgeAlongX(map: LogicalMap, x: number, y: number): boolean {
  const gap = (c: Cell) => c === Cell.Pit || c === Cell.Hazard || c === Cell.Void;
  const ns = gap(cellAt(map, x, y - 1)) || gap(cellAt(map, x, y + 1));
  const ew = gap(cellAt(map, x - 1, y)) || gap(cellAt(map, x + 1, y));
  if (ns && !ew) return true;
  if (ew && !ns) return false;
  return cellAt(map, x - 1, y) === Cell.Bridge || cellAt(map, x + 1, y) === Cell.Bridge;
}

function doorAlongX(map: LogicalMap, d: DoorInfo): boolean {
  if (d.w !== d.h) return d.w > d.h;
  return cellAt(map, d.x - 1, d.y) === Cell.Wall || cellAt(map, d.x + d.w, d.y) === Cell.Wall;
}

function paintGround(ctx: Ctx, g: Buf, e: Buf, cx: number, cy: number) {
  const { map, st } = ctx;
  const W = g.w, H = g.h;
  const tx0 = cx >> 4, ty0 = cy >> 4, tx1 = (cx + W - 1) >> 4, ty1 = (cy + H - 1) >> 4;
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const c = cellAt(map, tx, ty);
    const ox = tx * TILE - cx, oy = ty * TILE - cy;
    const k = ty * map.w + tx;
    const room = ctx.roomAt[k] >= 0 ? ctx.rooms[ctx.roomAt[k]] : null;
    const motif = room && st.motif && room.kind !== 'corridor' ? room : null;
    for (let ly = 0; ly < TILE; ly++) for (let lx = 0; lx < TILE; lx++) {
      const x = tx * TILE + lx, y = ty * TILE + ly;
      let col: Col = 0, em: Col = 0;
      switch (c) {
        case Cell.Floor: case Cell.Low: {
          col = st.floor(x, y);
          if (st.floorEm) em = st.floorEm(x, y);
          if (motif) {
            const m = st.motif!(motif, x, y, col);
            if (m) col = m;
            if (st.motifEm) { const me = st.motifEm(motif, x, y); if (me) em = me; }
          }
          break;
        }
        case Cell.Door: {
          const di = ctx.doorAt[k];
          const along = di >= 0 ? doorAlongX(map, map.doors[di]) : cellAt(map, tx - 1, ty) === Cell.Wall;
          col = st.threshold(x, y, along);
          break;
        }
        case Cell.Bridge: {
          const along = bridgeAlongX(map, tx, ty);
          const edge = along ? Math.min(ly, 15 - ly) : Math.min(lx, 15 - lx);
          col = st.bridge(x, y, along, edge);
          // gaps under the bridge sides show the pit/liquid beneath
          if (col === 0) {
            const under = [cellAt(map, tx, ty - 1), cellAt(map, tx, ty + 1), cellAt(map, tx - 1, ty), cellAt(map, tx + 1, ty)].find((q) => q === Cell.Hazard) ? Cell.Hazard : Cell.Pit;
            if (under === Cell.Hazard) [col, em] = st.hazard(x, y, 0, 5); else col = st.pit(x, y, 30)[0];
          }
          break;
        }
        case Cell.Wall: col = pc('ink', 1); break;
        case Cell.Void: {
          const n = cellAt(map, tx, ty - 1);
          // floating platform edge: show the slab thickness under open ground
          const top = ty * TILE;
          let edgeH = 0;
          if (isFloorish(n) || n === Cell.Hazard) edgeH = 12;
          if (edgeH && y - top < edgeH) {
            const v = y - top;
            col = st.bank(x, v, edgeH);
            if (v >= edgeH - 4) col = dith(x, y, col, pc('ink', 0), (v - (edgeH - 4)) / 4);
          } else {
            col = st.voidPx(x, y);
            if (st.voidEm) em = st.voidEm(x, y);
          }
          break;
        }
        case Cell.Pit: {
          const rt = runTop(map, tx, ty, Cell.Pit);
          const depth = y - rt * TILE;
          const above = cellAt(map, tx, rt - 1);
          if (depth < st.bankPitH && above !== Cell.Void) {
            col = above === Cell.Wall ? darken(st.outer(x, depth + 8, 40), 1) : st.bank(x, depth, st.bankPitH);
            if (depth === 0 && above !== Cell.Wall) col = shade(col, 1);
          } else {
            [col, em] = st.pit(x, y, Math.max(0, depth - st.bankPitH));
          }
          // side walls of the shaft: dark outline next to non-pit
          const wN = cellAt(map, tx - 1, ty) !== Cell.Pit, eN = cellAt(map, tx + 1, ty) !== Cell.Pit;
          if ((wN && lx === 0) || (eN && lx === 15)) col = pc('ink', 0);
          else if ((wN && lx === 1) || (eN && lx === 14)) col = darken(col, 1);
          if (cellAt(map, tx, ty + 1) !== Cell.Pit && ly === 15) col = pc('ink', 0);
          break;
        }
        case Cell.Hazard: {
          const rt = runTop(map, tx, ty, Cell.Hazard);
          const depth = y - rt * TILE;
          const above = cellAt(map, tx, rt - 1);
          const bankH = above === Cell.Bridge ? 0 : st.bankLiquidH;
          if (depth < bankH) {
            col = above === Cell.Wall ? darken(st.outer(x, depth + 8, 40), 1) : st.bank(x, depth, bankH);
            if (depth === 0 && above !== Cell.Wall) col = shade(col, 1);
            if (depth === bankH - 1) col = pc('ink', 0);
          } else {
            const sd = shoreDist(map, tx, ty, lx, ly, Cell.Hazard, ty === rt ? bankH : 0);
            [col, em] = st.hazard(x, y, 0, sd);
          }
          break;
        }
      }
      g.set(ox + lx, oy + ly, col);
      if (em) e.set(ox + lx, oy + ly, em);
    }
    if (isFloorish(c)) groundShadows(ctx, g, tx, ty, ox, oy);
  }
}

/** contact shadows + AO on a floor cell from its neighbours (light from the upper left) */
function groundShadows(ctx: Ctx, g: Buf, tx: number, ty: number, ox: number, oy: number) {
  const { map } = ctx;
  const N = cellAt(map, tx, ty - 1), S = cellAt(map, tx, ty + 1), Wc = cellAt(map, tx - 1, ty), E = cellAt(map, tx + 1, ty);
  const NW = cellAt(map, tx - 1, ty - 1), NE = cellAt(map, tx + 1, ty - 1);
  const tall = (c: Cell) => c === Cell.Wall;
  const low = (c: Cell) => c === Cell.Low;
  const self = cellAt(map, tx, ty);
  const any = (c: Cell) => c === Cell.Wall || c === Cell.Low || c === Cell.Pit || c === Cell.Hazard;
  if (!any(N) && !any(S) && !any(Wc) && !any(E) && !any(NW) && !any(NE)) return;
  for (let ly = 0; ly < TILE; ly++) for (let lx = 0; lx < TILE; lx++) {
    let s = 0;
    const X = ox + lx, Y = oy + ly;
    if (tall(N)) s = Math.max(s, ly < 2 ? 2 : ly < 6 ? (ly < 4 || ((X + Y) & 1) === 0 ? 1 : 0) : 0);
    // free-standing blocks cast a long drop shadow down-right (light from the upper left)
    const ob = (dx: number, dy: number) => ctx.lay.obstacle[(ty + dy) * map.w + (tx + dx)] === 1 && cellAt(map, tx + dx, ty + dy) === Cell.Wall;
    // shaped cast shadow: the block's silhouette sheared down-right (45 deg), core 2 steps next to the block
    if (ob(-1, 0) && lx < 14 - (ly >> 2)) s = Math.max(s, lx < 6 ? 3 : 2);
    if (ob(0, -1) && ly < 11 && lx > (ly >> 1) + 1) s = Math.max(s, ly < 4 ? 3 : 2);
    if (ob(-1, -1) && !ob(-1, 0) && !ob(0, -1) && lx + (ly >> 1) < 13 && ly < 11) s = Math.max(s, 2);
    if (low(N) && self !== Cell.Low) s = Math.max(s, ly < 2 ? 1 : 0);
    if (tall(Wc)) s = Math.max(s, lx < 2 ? 2 : lx < 6 ? (lx < 4 || ((X + Y) & 1) === 0 ? 1 : 0) : 0);
    if (low(Wc) && self !== Cell.Low) s = Math.max(s, lx < 3 ? 1 : 0);
    if (tall(NW) && !tall(N) && !tall(Wc)) s = Math.max(s, lx + ly < 5 ? 1 : 0);
    if (tall(E)) s = Math.max(s, lx === 15 ? 1 : 0);
    if (tall(NE) && !tall(N) && tall(E)) s = Math.max(s, 0);
    if (tall(S)) s = Math.max(s, ly >= 14 ? 1 : 0);
    // near lip of pits / liquid to the north: bright edge
    if ((N === Cell.Pit || N === Cell.Hazard) && ly === 0) { g.set(X, Y, shade(g.get(X, Y), 1)); continue; }
    if ((N === Cell.Pit || N === Cell.Hazard) && ly === 1) s = Math.max(s, 1);
    if (ctx.st.id === 'lab' || ctx.st.id === 'hub') {
      const near = (N === Cell.Pit && ly < 4) || (S === Cell.Pit && ly > 11) || (Wc === Cell.Pit && lx < 4) || (E === Cell.Pit && lx > 11)
        || (NW === Cell.Pit && lx < 4 && ly < 4) || (NE === Cell.Pit && lx > 11 && ly < 4)
        || (cellAt(map, tx - 1, ty + 1) === Cell.Pit && lx < 4 && ly > 11) || (cellAt(map, tx + 1, ty + 1) === Cell.Pit && lx > 11 && ly > 11);
      if (near && !(N === Cell.Pit && ly === 0)) { g.set(X, Y, (((X + Y) >> 2) & 1) ? pc('ember', 3) : pc('ink', 1)); continue; }
    }
    if (s) g.darkenAt(X, Y, s);
  }
}

function shadowEllipse(g: Buf, cx: number, cy: number, rx: number, ry: number, ctx: Ctx, wx0: number, wy0: number) {
  if (cx + rx < 0 || cy + ry < 0 || cx - rx > g.w || cy - ry > g.h) return;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
    const d = nx * nx + ny * ny;
    if (d > 1 || !g.inside(x, y)) continue;
    const c = cellAt(ctx.map, (x + wx0) >> 4, (y + wy0) >> 4);
    if (!isFloorish(c)) continue;
    g.darkenAt(x, y, d < 0.5 ? 3 : 2); // shaped: solid core + solid penumbra ring (V-014: visible on dark decks)
  }
}

function stampClip(g: Buf, e: Buf, s: DecalStamp, x: number, y: number) {
  const x0 = x - s.ox, y0 = y - s.oy;
  if (x0 >= g.w || y0 >= g.h || x0 + s.buf.w <= 0 || y0 + s.buf.h <= 0) return;
  for (let j = 0; j < s.buf.h; j++) {
    const ty = y0 + j;
    if (ty < 0 || ty >= g.h) continue;
    for (let i = 0; i < s.buf.w; i++) {
      const tx = x0 + i;
      if (tx < 0 || tx >= g.w) continue;
      const v = s.buf.data[j * s.buf.w + i];
      if (v === 0) continue;
      // DARKEN_MARK (1) = darken underlying pixel one step; 2 = two steps
      if (v === 1 || v === 2) g.darkenAt(tx, ty, v); else g.set(tx, ty, v);
      if (s.em) { const ev = s.em.data[j * s.buf.w + i]; if (ev) e.set(tx, ty, ev); }
    }
  }
}

const WARM: Record<number, Col> = {};
function warmOf(c: Col): Col {
  if (c in WARM) return WARM[c];
  const pairs: Array<[Col, Col]> = [[pc('ink', 1), pc('ember', 0)], [pc('ink', 2), pc('bone', 0)], [pc('ink', 3), pc('bone', 0)], [pc('ink', 4), pc('bone', 1)], [pc('ink', 5), pc('bone', 1)], [pc('steel', 0), pc('bone', 2)], [pc('steel', 1), pc('bone', 2)], [pc('bone', 1), pc('bone', 2)], [pc('bone', 2), pc('bone', 2)], [pc('bone', 3), pc('bone', 3)], [pc('teal', 1), pc('teal', 2)], [pc('teal', 2), pc('teal', 2)]];
  let out = shade(c, 1);
  for (const [a, b] of pairs) if (a === c) out = b;
  WARM[c] = out;
  return out;
}
function coolOf(c: Col): Col {
  if (c === pc('ink', 5)) return pc('steel', 0);
  if (c === pc('steel', 0)) return pc('steel', 1);
  return shade(c, 1);
}
function bakePools(ctx: Ctx, g: Buf, cx: number, cy: number, ls: LightDef[]) {
  for (const l of ls) {
    const R = l.radius * 0.55;
    const two = !(((l.color >> 16) & 255) > ((l.color & 255) + 40));
    if (l.x + R < cx || l.y + R < cy || l.x - R > cx + g.w || l.y - R > cy + g.h) continue;
    const warm = ((l.color >> 16) & 255) > ((l.color & 255) + 40);
    for (let y = Math.max(0, Math.floor(l.y - R - cy)); y < Math.min(g.h, Math.ceil(l.y + R - cy)); y++)
      for (let x = Math.max(0, Math.floor(l.x - R - cx)); x < Math.min(g.w, Math.ceil(l.x + R - cx)); x++) {
        const d = Math.hypot(x + cx - l.x, (y + cy - l.y) * 1.25) / R;
        if (d >= 1) continue;
        const c = cellAt(ctx.map, (x + cx) >> 4, (y + cy) >> 4);
        if (!isFloorish(c)) continue;
        const t = two && l.radius > 200 ? Math.min(1, (1 - d) * 2.6) + Math.max(0, (0.7 - d) * 2.2) : Math.max(0, Math.min(1, ((1 - d) * Math.min(1.2, l.intensity) * 1.4 - 0.35) * 3));
        if (t < bayer(x + cx, y + cy)) continue;
        const v = g.get(x, y);
        g.set(x, y, warm ? warmOf(v) : two && t - 1 > bayer(x + cy, y + cx) ? coolOf(coolOf(v)) : coolOf(v));
      }
  }
}

function sparkFrames(seed: number): Buf[] {
  const out: Buf[] = [];
  for (let f = 0; f < 6; f++) {
    const b = new Buf(16, 24);
    if (f < 3 || hash2(f, 1, Math.floor(seed * 100)) > 0.5) {
      for (let k = 0; k < 5; k++) {
        let x = 8, y = 3;
        const dx = (hash2(f, k, 5) - 0.5) * 2.4;
        for (let i = 0; i < 4 + f * 2; i++) { x += dx; y += 1 + (i >> 2); b.set(Math.round(x), y, i < 2 ? pc('cyan', 5) : i < 5 ? pc('cyan', 3) : pc('ember', 4)); }
      }
      b.set(8, 3, pc('cyan', 5)); b.set(7, 3, pc('cyan', 4)); b.set(9, 3, pc('cyan', 4));
    }
    out.push(b);
  }
  return out;
}

/** near-camera framing strut (16 px, stands on a side-wall column only) */
function strutSprite(side: number, state: number): { buf: Buf; em: Buf } {
  const fw = 16, fh = 110, f = new Buf(fw, fh), fe = new Buf(fw, fh);
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    if (y < 24 && (y / 24) < bayer(x, y)) continue;
    const inner = side ? x === 0 : x === fw - 1, inner2 = side ? x === 1 : x === fw - 2;
    let c = inner ? ((y >> 3) & 1 ? pc('steel', 2) : pc('ember', 2)) : inner2 ? pc('ink', 3) : (x === 5 || x === 10) ? pc('ink', 2) : pc('ink', 1);
    if (y % 30 === 12) c = pc('steel', 0); else if (y % 30 === 13) c = pc('ink', 0);
    f.set(x, y, c);
  }
  const lamp = state === 0 ? pc('ember', 2) : pc('ember', 4);
  f.rect(6, 64, 4, 3, lamp); fe.rect(6, 64, 4, 3, lamp);
  return { buf: f, em: fe };
}

// =====================================================================================  DECALS

interface PlacedDecal { x: number; y: number; stamp: DecalStamp }

function placeDecals(ctx: Ctx): PlacedDecal[] {
  const { map, st } = ctx;
  const out: PlacedDecal[] = [];
  const total = st.decals.reduce((a, d) => a + d.weight, 0);
  if (!total) return out;
  const B = 3; // one candidate per 3x3 block
  const seed = map.seed * 31 + 7;
  for (let by = 0; by < map.h; by += B) for (let bx = 0; bx < map.w; bx += B) {
    if (hash2(bx, by, seed) > 0.62) continue;
    const tx = bx + Math.floor(hash2(bx, by, seed + 1) * B), ty = by + Math.floor(hash2(bx, by, seed + 2) * B);
    const c = cellAt(map, tx, ty);
    if (c !== Cell.Floor) continue;
    const nearWall = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => cellAt(map, tx + dx, ty + dy) === Cell.Wall);
    const nearLiquid = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]].some(([dx, dy]) => cellAt(map, tx + dx, ty + dy) === Cell.Hazard);
    const opts = st.decals.filter((d) => d.where === 'any' || (d.where === 'wall' && nearWall) || (d.where === 'open' && !nearWall) || (d.where === 'liquid' && nearLiquid));
    const sum = opts.reduce((a, d) => a + d.weight, 0);
    if (!sum) continue;
    let r = hash2(tx, ty, seed + 3) * sum;
    let kind = opts[0].kind;
    for (const d of opts) { r -= d.weight; if (r <= 0) { kind = d.kind; break; } }
    const variant = Math.floor(hash2(tx, ty, seed + 4) * 8);
    const stamp = getDecal(kind, variant, st);
    if (!stamp) continue;
    const px = tx * TILE + 8 + Math.floor((hash2(tx, ty, seed + 5) - 0.5) * 8);
    const py = ty * TILE + 8 + Math.floor((hash2(tx, ty, seed + 6) - 0.5) * 8);
    out.push({ x: px, y: py, stamp });
  }
  // storytelling decals: at most one per non-corridor room, rare
  map.rooms.forEach((room, i) => {
    if (room.kind === 'corridor' || room.w < 6 || room.h < 6) return;
    if (hash2(room.x, room.y, seed + 11) > 0.55) return;
    for (let attempt = 0; attempt < 6; attempt++) {
      const tx = room.x + 2 + Math.floor(hash2(i, attempt, seed + 12) * (room.w - 4));
      const ty = room.y + 2 + Math.floor(hash2(i, attempt, seed + 13) * (room.h - 4));
      if (cellAt(map, tx, ty) !== Cell.Floor || cellAt(map, tx + 1, ty) !== Cell.Floor || cellAt(map, tx, ty + 1) !== Cell.Floor) continue;
      const kinds = ['fallen_hunter', 'broken_machine', 'mural_slab'];
      const kind = kinds[Math.floor(hash2(i, attempt, seed + 14) * kinds.length)];
      const stamp = getDecal(kind, i, st);
      if (stamp) out.push({ x: tx * TILE + 8, y: ty * TILE + 8, stamp });
      break;
    }
  });
  return out;
}

// =====================================================================================  LIQUID ANIMATION

function bakeLiquidFrames(ctx: Ctx, cx: number, cy: number, w: number, h: number): RawAnim | null {
  const { map, st } = ctx;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let ty = cy >> 4; ty <= (cy + h - 1) >> 4; ty++) for (let tx = cx >> 4; tx <= (cx + w - 1) >> 4; tx++) {
    if (cellAt(map, tx, ty) !== Cell.Hazard) continue;
    x0 = Math.min(x0, tx); y0 = Math.min(y0, ty); x1 = Math.max(x1, tx); y1 = Math.max(y1, ty);
  }
  if (x1 < 0) return null;
  const fw = (x1 - x0 + 1) * TILE, fh = (y1 - y0 + 1) * TILE;
  const frames: Buf[] = [], ems: Array<Buf | null> = [];
  const N = st.hazardFrames;
  for (let f = 0; f < N; f++) {
    const fb = new Buf(fw, fh), eb = new Buf(fw, fh);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (cellAt(map, tx, ty) !== Cell.Hazard) continue;
      const rt = runTop(map, tx, ty, Cell.Hazard);
      const above = cellAt(map, tx, rt - 1);
      const bankH = above === Cell.Bridge ? 0 : st.bankLiquidH;
      for (let ly = 0; ly < TILE; ly++) {
        const y = ty * TILE + ly;
        if (y - rt * TILE < bankH) continue;
        for (let lx = 0; lx < TILE; lx++) {
          const x = tx * TILE + lx;
          const sd = shoreDist(map, tx, ty, lx, ly, Cell.Hazard, ty === rt ? bankH : 0);
          const [c, e] = st.hazard(x, y, f / N, sd);
          fb.set(x - x0 * TILE, y - y0 * TILE, c);
          if (e) eb.set(x - x0 * TILE, y - y0 * TILE, e);
        }
      }
    }
    frames.push(fb);
    ems.push(eb.isEmpty() ? null : eb);
  }
  return { x: x0 * TILE, y: y0 * TILE, w: fw, h: fh, frames, em: ems, frameMs: st.hazardFrameMs, layer: 'ground' };
}

// =====================================================================================  WALL STRIPS

function topEdge(lay: Layout, px: number, py: number, want: Role): TopEdge {
  const { W, H, role } = lay;
  const scan = (dx: number, dy: number) => {
    let d = 0;
    for (; d < 4; d++) {
      const x = px + dx * (d + 1), y = py + dy * (d + 1);
      if (x < 0 || y < 0 || x >= W || y >= H) break;
      if (role[y * W + x] !== want) break;
    }
    return d;
  };
  const below = py + 1 < H ? role[(py + 1) * W + px] : Role.None;
  const above = py > 0 ? role[(py - 1) * W + px] : Role.None;
  return { n: scan(0, -1), s: scan(0, 1), w: scan(-1, 0), e: scan(1, 0), faceBelow: below === Role.Face || below === Role.LowFace, lip: above === Role.Lip };
}

function bakeWallStrips(ctx: Ctx, out: RawSprite[]) {
  const { map, lay, st } = ctx;
  const { W, H, role, owner } = lay;
  const UP = 2 * TILE + LIP + 4, DOWN = 2 * TILE + 2;
  const SH = TILE + UP + DOWN;
  const strip = new Buf(W, SH), emStrip = new Buf(W, SH);
  for (let r = 0; r < map.h; r++) {
    // which tile columns have runs covering row r
    const cols: number[] = [];
    for (let x = 0; x < map.w; x++) if (ctx.runAt[r * map.w + x] >= 0) cols.push(x);
    if (!cols.length) continue;
    { const fx0 = Math.max(0, cols[0] * TILE), fx1 = Math.min(W, (cols[cols.length - 1] + 1) * TILE);
      for (let y = 0; y < SH; y++) { strip.data.fill(0, y * W + fx0, y * W + fx1); emStrip.data.fill(0, y * W + fx0, y * W + fx1); } }
    const sy0 = r * TILE - UP;
    for (const tx of cols) {
      const run = lay.runs[ctx.runAt[r * map.w + tx]];
      const yA = Math.max(0, sy0), yB = Math.min(H, sy0 + SH);
      for (let py = yA; py < yB; py++) {
        const rowI = py * W;
        for (let lx = 0; lx < TILE; lx++) {
          const px = tx * TILE + lx;
          const i = rowI + px;
          if (owner[i] !== r || ((role[i] === Role.None))) continue;
          // the pixel must belong to this column's run
          const [c, e] = wallPixel(ctx, run, role[i] as Role, px, py);
          strip.set(px, py - sy0, c);
          if (e) emStrip.set(px, py - sy0, e);
        }
      }
    }
    // cut into segments of contiguous columns, max CHUNK wide
    let i = 0;
    while (i < cols.length) {
      let j = i;
      while (j + 1 < cols.length && cols[j + 1] - cols[j] <= 16 && (cols[j + 1] - cols[i] + 1) * TILE <= UPPER_MAX_W) j++;
      const x0 = cols[i] * TILE, wpx = (cols[j] - cols[i] + 1) * TILE;
      // vertical extent
      let top = SH, bot = -1;
      for (let y = 0; y < SH; y++) {
        const row = y * W;
        for (let x = x0; x < x0 + wpx; x++) if (strip.data[row + x] !== 0) { if (y < top) top = y; bot = y; break; }
      }
      if (bot >= 0) {
        const buf = strip.crop(x0, top, wpx, bot - top + 1);
        const eb = emStrip.crop(x0, top, wpx, bot - top + 1);
        out.push({ x: x0, y: sy0 + top, sortY: (r + 1) * TILE, buf, em: eb.isEmpty() ? null : eb });
      }
      i = j + 1;
    }
  }
}

function doorNeighbour(map: LogicalMap, tx: number, ty: number, dx: number): boolean {
  return cellAt(map, tx + dx, ty) === Cell.Door;
}

function wallPixel(ctx: Ctx, run: Run, ro: Role, px: number, py: number): [Col, Col] {
  const { st, lay, map } = ctx;
  const tx = px >> 4, lx = px & 15;
  switch (ro) {
    case Role.Top: {
      const e = topEdge(lay, px, py, Role.Top);
      let c = st.top(px, py, e);
      let em = st.topEm ? st.topEm(px, py, e) : 0;
      if (e.w === 0 || e.e === 0 || (e.n === 0 && !e.lip)) c = st.outline;
      // door jamb caps
      const fr = (py >> 4);
      if ((doorNeighbour(map, tx, fr, 1) && lx >= 12) || (doorNeighbour(map, tx, fr, -1) && lx <= 3)) {
        if (c !== st.outline) c = (lx === 12 || lx === 3) ? st.doorFrame.c : st.doorFrame.b;
      }
      if (cellAt(map, tx, run.b + 1) === Cell.Door && !run.hasFace && py >= run.faceBot - 3) c = st.doorFrame.b;
      return [c, em];
    }
    case Role.Lip: {
      const v = py - run.visTop;
      const base = st.top(px, run.topStart + 3, { n: 4, s: 4, w: 4, e: 4, faceBelow: false, lip: false });
      let c: Col;
      if (v === 0) c = st.outline;
      else if (v === 1) c = shade(base, 1);
      else if (v === LIP - 1) c = darken(base, 2);
      else c = darken(base, 1);
      const L = lay.role;
      const left = px > 0 ? L[py * lay.W + px - 1] : 0, right = px + 1 < lay.W ? L[py * lay.W + px + 1] : 0;
      if (left !== Role.Lip && left !== Role.Top || right !== Role.Lip && right !== Role.Top) c = st.outline;
      if (cellAt(map, tx, run.a - 1) === Cell.Door) c = v === 0 ? st.outline : v === 1 ? st.doorFrame.c : st.doorFrame.a;
      return [c, 0];
    }
    case Role.Face: {
      const seg = ctx.segFeat.get(run.b * map.w + tx);
      const v = py - run.faceTop, h = run.faceBot - run.faceTop;
      const sx0 = seg ? seg.seg.x0 * TILE : tx * TILE, sx1 = seg ? (seg.seg.x1 + 1) * TILE : tx * TILE + TILE;
      let feat: Feature | null = null;
      if (seg) for (const f of seg.feats) if (px >= f.x0 && px < f.x1) { feat = f; break; }
      let [c, em] = st.face({ x: px, v, h, feat, segX0: sx0, segX1: sx1, y: py });
      // corners: inner (side wall top in front) vs outer (open)
      const L = lay.role, Wd = lay.W;
      const lRole = px > 0 ? L[py * Wd + px - 1] : Role.None, rRole = px + 1 < Wd ? L[py * Wd + px + 1] : Role.None;
      const dl = px - sx0, dr = sx1 - 1 - px;
      if (dl < 3 && lRole !== Role.Face) {
        if (lRole === Role.Top) c = darken(c, dl === 0 ? 2 : 1);
        else c = dl === 0 ? st.outline : dl === 1 ? shade(c, 1) : c;
      }
      if (dr < 3 && rRole !== Role.Face) {
        if (rRole === Role.Top) c = darken(c, dr === 0 ? 2 : 1);
        else c = dr === 0 ? st.outline : dr < 2 ? darken(c, 1) : c;
      }
      // door jambs on faces that end at a door
      const fr = run.b;
      if ((doorNeighbour(map, tx, fr, 1) && lx >= 11) || (doorNeighbour(map, tx, fr, -1) && lx <= 4)) {
        const d = doorNeighbour(map, tx, fr, 1) ? 15 - lx : lx;
        c = d === 0 ? st.outline : d === 1 ? st.doorFrame.c : d === 4 ? darken(st.doorFrame.a, 1) : (v & 7) === 0 ? st.doorFrame.c : st.doorFrame.a;
        if (d === 2 && v > 4 && v < h - 6 && (v % 6) === 3) em = st.doorFrame.glow;
      }
      if (cellAt(map, tx, run.b + 1) === Cell.Door && !doorNeighbour(map, tx, fr, 1) && !doorNeighbour(map, tx, fr, -1)) {
        // wall end above a vertical door: lintel face
        if (v < 3) c = v === 0 ? st.doorFrame.c : st.doorFrame.a;
      }
      // contact line at the base
      if (v === h - 1) c = darken(c, 1);
      return [c, em];
    }
    case Role.Outer: {
      const v = py - run.faceBot, h = run.outerBot - run.faceBot;
      let c = st.outer(px, v, WALLH_OUTER);
      const t = v / Math.max(1, h);
      if (t > 0.35) c = dith(px, py, c, pc('ink', 0), (t - 0.35) * 1.6);
      const L = lay.role, Wd = lay.W;
      const lRole = px > 0 ? L[py * Wd + px - 1] : Role.None, rRole = px + 1 < Wd ? L[py * Wd + px + 1] : Role.None;
      if (lRole !== Role.Outer || rRole !== Role.Outer) c = darken(c, 1);
      return [c, 0];
    }
    case Role.LowTop: {
      const e = topEdge(lay, px, py, Role.LowTop);
      let c = st.lowTop(px, py, e);
      if (e.w === 0 || e.e === 0 || e.n === 0) c = st.outline;
      return [c, 0];
    }
    case Role.LowFace: {
      const v = py - run.faceTop, h = run.faceBot - run.faceTop;
      let c = st.lowFace(px, v, h);
      const L = lay.role, Wd = lay.W;
      const lRole = px > 0 ? L[py * Wd + px - 1] : Role.None, rRole = px + 1 < Wd ? L[py * Wd + px + 1] : Role.None;
      if (lRole !== Role.LowFace && lRole !== Role.LowTop) c = st.outline;
      if (rRole !== Role.LowFace && rRole !== Role.LowTop) c = st.outline;
      if (v === h - 1) c = st.outline;
      return [c, 0];
    }
  }
  return [0, 0];
}
const WALLH_OUTER = 32;

// =====================================================================================  LIGHTS

function bakeLights(ctx: Ctx): LightDef[] {
  const { map, st, lay } = ctx;
  const out: LightDef[] = [];
  // face features (sconces, alcove lamps, windows)
  if (st.featureLight) {
    const seen = new Set<object>();
    for (const [, entry] of ctx.segFeat) {
      if (seen.has(entry)) continue;
      seen.add(entry);
      for (const f of entry.feats) {
        // find face bottom for this feature
        const tx = (f.x0 + f.x1) >> 5;
        let faceBot = -1;
        for (const s of lay.segs) if (tx >= s.x0 && tx <= s.x1 && f.x0 >= s.x0 * TILE && f.x1 <= (s.x1 + 1) * TILE) { faceBot = s.faceBot; break; }
        if (faceBot < 0) continue;
        const l = st.featureLight(f, faceBot);
        if (l) out.push({ x: (f.x0 + f.x1) / 2 + l.dx, y: faceBot + l.dy, radius: l.radius, color: l.color, intensity: l.intensity, flicker: l.flicker });
      }
    }
  }
  // room fill lights keep combat floors readable
  for (const room of ctx.rooms) {
    if (room.kind === 'corridor') continue;
    if (room.templateId === 'implicit') {
      // arena: warm key light at centre + cool fill grid
      out.push({ x: (room.x + room.w / 2) * TILE, y: (room.y + room.h / 2) * TILE, radius: Math.min(room.w, room.h) * TILE * 0.95, color: 0xc7d4e6, intensity: 0.6 });
      continue;
    }
    let open = 0;
    for (let y = room.y; y < room.y + room.h; y++) for (let x = room.x; x < room.x + room.w; x++) if (isFloorish(cellAt(map, x, y))) open++;
    if (open < 12) continue;
    out.push({ x: (room.x + room.w / 2) * TILE, y: (room.y + room.h / 2) * TILE, radius: Math.max(room.w, room.h) * TILE * 0.62, color: st.fill.color, intensity: st.fill.intensity });
  }
  // maps without room info (e.g. the combat lab): a coarse grid of fill lights over open floor
  if (!map.rooms.some((r) => r.kind !== 'corridor')) {
    const B = 10;
    for (let by = 0; by < map.h; by += B) for (let bx = 0; bx < map.w; bx += B) {
      let n = 0;
      for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) if (isFloorish(cellAt(map, x, y))) n++;
      if (n < 30) continue;
      out.push({ x: (bx + B / 2) * TILE, y: (by + B / 2) * TILE, radius: B * TILE * 0.85, color: st.fill.color, intensity: st.fill.intensity });
    }
  }
  // liquids glow: one light per ~3x3 block of hazard cells
  const lc = liquidLight(st);
  if (lc) {
    const B = 3;
    for (let by = 0; by < map.h; by += B) for (let bx = 0; bx < map.w; bx += B) {
      let n = 0, sx = 0, sy = 0;
      for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) if (cellAt(map, x, y) === Cell.Hazard) { n++; sx += x; sy += y; }
      if (n < 2) continue;
      out.push({ x: (sx / n + 0.5) * TILE, y: (sy / n + 0.5) * TILE, radius: 34 + n * 3, color: lc.color, intensity: lc.intensity * Math.min(1, n / 6 + 0.4), flicker: lc.flicker });
    }
  }
  // pit glow (ashkar foundry shafts)
  const pg = pitLight(st);
  if (pg) {
    const B = 4;
    for (let by = 0; by < map.h; by += B) for (let bx = 0; bx < map.w; bx += B) {
      let n = 0, sx = 0, sy = 0;
      for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) if (cellAt(map, x, y) === Cell.Pit) { n++; sx += x; sy += y; }
      if (n < 3) continue;
      out.push({ x: (sx / n + 0.5) * TILE, y: (sy / n + 0.5) * TILE, radius: st.id === 'lab' ? 64 : 40, color: pg.color, intensity: pg.intensity, flicker: 0.1 });
    }
  }
  return out;
}

function liquidLight(st: Style): { color: number; intensity: number; flicker: number } | null {
  switch (st.id) {
    case 'ashkar': return { color: 0xcf5114, intensity: 0.6, flicker: 0.18 };
    case 'ulun': return { color: 0x1fa3c2, intensity: 0.55, flicker: 0.08 };
    case 'verge': return { color: 0x9a6ad0, intensity: 0.6, flicker: 0.12 };
    case 'lab': case 'hub': return { color: 0xcf5114, intensity: 0.6, flicker: 0.1 };
  }
  return null;
}
function pitLight(st: Style): { color: number; intensity: number } | null {
  if (st.id === 'ashkar') return { color: 0x93300d, intensity: 0.45 };
  if (st.id === 'lab') return { color: 0xcf5114, intensity: 0.7 };
  if (st.id === 'verge') return { color: 0x3f2466, intensity: 0.5 };
  return null;
}

export type { RoomInfo };
