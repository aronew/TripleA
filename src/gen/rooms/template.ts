/**
 * Authored room templates: ASCII format, parsing, dihedral transforms and local validation.
 *
 * LEGEND (one char = one 16 px tile). The template's bounding box INCLUDES its outer wall ring.
 *   ' ' void (outside the room; becomes wall/darkness)      '#' wall
 *   '.' floor                                              'D' door socket (bbox edge only, runs of exactly 3)
 *   '*' planet liquid: ashkar=lava (Hazard), ulun=flood (Hazard), verge=void (Pit)
 *   '~' hazard: lava (ashkar) / deep flood (ulun) / void pit (verge)         'o' pit (always a pit)
 *   '=' bridge (walkable over pit/hazard)                  'x' low cover (blocks walking, not shots)
 *   'S' preferred enemy spawn zone (floor)
 * Props (floor underneath):
 *   'P' pillar (solid; adjacent P's merge into one footprint, e.g. 2x2)   'b' brazier (solid)
 *   'c' crate (solid, destructible)   'k' console (solid)   's' statue (solid, merges)
 *   'z' sarcophagus (solid, merges)   'y' crystal (solid)   'd' debris (decal)   'w' cables (decal)
 *   'v' vent (flame/steam vent decal; treated as a hazard for spawn safety)   'n' banner (decal)
 * Markers (gameplay points; most also emit a visual prop):
 *   '@' playerStart   'C' chest (+prop chest)   'L' lore (+prop mural)   'N' npc (wounded wanderer)
 *   'H' shrine (+prop shrine)   'R' rest shrine/heal (+prop shrine v1)   'A' cursed altar (+prop altar)
 *   'M' merchant   'B' bossSpawn   'E' exit teleporter (+prop teleporter)   'Q' bossEntrance (floor)
 *
 * Wall-face rule (3/4 view): every vertical run of non-open cells that has open cells both above and
 * below must be >= MIN_WALL_RUN (3 = 1 top + 2 face) tall. Interior wall masses must be >= 3 tall.
 */
import { Cell, type PlanetId, type RoomKind } from '@/shared/types';

export const MIN_WALL_RUN = 3;
export const SOCKET_LEN = 3;

export type Side = 'n' | 's' | 'e' | 'w';
export type SizeClass = 's' | 'm' | 'l' | 'xl';
export type TransformId = 'id' | 'mx' | 'my' | 'r180' | 'r90' | 'r270' | 'tr' | 'atr';
export const ALL_TRANSFORMS: TransformId[] = ['id', 'mx', 'my', 'r180', 'r90', 'r270', 'tr', 'atr'];

export interface RoomTemplate {
  id: string;
  kinds: RoomKind[];
  /** undefined = usable on every planet */
  planets?: PlanetId[];
  size: SizeClass;
  weight?: number;
  /** 'all' = 8 dihedral variants (invalid ones are dropped), 'mirror' = id + mx, 'none' = id only */
  transforms?: 'all' | 'mirror' | 'flip' | 'none';
  /** event subtype for kind 'event' ('shrine' | 'npc' | 'lore' | 'altar') */
  eventType?: string;
  tags?: string[];
  rows: string[];
}

export interface Socket {
  side: Side;
  /** local top-left of the socket run (on the bbox edge) */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LocalProp {
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  solid: boolean;
  destructible?: boolean;
  variant: number;
  markerTag?: string;
}

export interface LocalMarker {
  tag: string;
  x: number;
  y: number;
}

export interface ParsedTemplate {
  template: RoomTemplate;
  transform: TransformId;
  planet: PlanetId;
  variantKey: string;
  w: number;
  h: number;
  cells: Uint8Array;
  /** 1 where a solid prop occupies the cell */
  solid: Uint8Array;
  /** 1 where a hazard-ish decal (vent) sits */
  hazardDecal: Uint8Array;
  sockets: Socket[];
  props: LocalProp[];
  markers: LocalMarker[];
  spawnZones: Array<{ x: number; y: number }>;
}

const SOLID_PROPS: Record<string, { kind: string; destructible?: boolean; merge?: boolean }> = {
  P: { kind: 'pillar', merge: true },
  b: { kind: 'brazier' },
  c: { kind: 'crate', destructible: true },
  k: { kind: 'console' },
  s: { kind: 'statue', merge: true },
  z: { kind: 'sarcophagus', merge: true },
  y: { kind: 'crystal' },
};
const DECAL_PROPS: Record<string, string> = { d: 'debris', w: 'cables', v: 'vent', n: 'banner' };
const MARKERS: Record<string, { tag: string; prop?: string; solid?: boolean; variant?: number }> = {
  '@': { tag: 'playerStart' },
  C: { tag: 'chest', prop: 'chest_base', solid: true },
  L: { tag: 'lore', prop: 'monolith', solid: true },
  N: { tag: 'npc' },
  H: { tag: 'shrine', prop: 'shrine', solid: true },
  R: { tag: 'rest', prop: 'shrine', solid: true, variant: 1 },
  A: { tag: 'altar', prop: 'shrine', solid: true, variant: 2 },
  M: { tag: 'merchant' },
  B: { tag: 'bossSpawn' },
  E: { tag: 'exit', prop: 'circuit_gate' },
  Q: { tag: 'bossEntrance' },
};

export function isOpenCell(v: number): boolean {
  return v !== Cell.Wall && v !== Cell.Void;
}
export function isWalkableCell(v: number): boolean {
  return v === Cell.Floor || v === Cell.Door || v === Cell.Bridge || v === Cell.Hazard;
}
/** walkable without taking hazard damage */
export function isSafeWalkCell(v: number): boolean {
  return v === Cell.Floor || v === Cell.Door || v === Cell.Bridge;
}

// ------------------------------------------------------------------ transforms

export function transformRows(rows: string[], t: TransformId): string[] {
  const H = rows.length;
  const W = rows[0].length;
  const at = (x: number, y: number) => rows[y][x];
  const swap = t === 'r90' || t === 'r270' || t === 'tr' || t === 'atr';
  const nw = swap ? H : W;
  const nh = swap ? W : H;
  const out: string[] = [];
  for (let y = 0; y < nh; y++) {
    let line = '';
    for (let x = 0; x < nw; x++) {
      let ch: string;
      switch (t) {
        case 'id': ch = at(x, y); break;
        case 'mx': ch = at(W - 1 - x, y); break;
        case 'my': ch = at(x, H - 1 - y); break;
        case 'r180': ch = at(W - 1 - x, H - 1 - y); break;
        case 'tr': ch = at(y, x); break;
        case 'r90': ch = at(y, H - 1 - x); break;
        case 'r270': ch = at(W - 1 - y, x); break;
        case 'atr': ch = at(W - 1 - y, H - 1 - x); break;
      }
      line += ch;
    }
    out.push(line);
  }
  return out;
}

export function transformsFor(t: RoomTemplate): TransformId[] {
  switch (t.transforms ?? 'all') {
    case 'none': return ['id'];
    case 'mirror': return ['id', 'mx'];
    case 'flip': return ['id', 'mx', 'my', 'r180'];
    default: return ALL_TRANSFORMS;
  }
}

// ------------------------------------------------------------------ parsing

function planetLiquid(planet: PlanetId): Cell {
  return planet === 'verge' ? Cell.Pit : Cell.Hazard;
}

export function parseTemplate(tpl: RoomTemplate, transform: TransformId, planet: PlanetId): ParsedTemplate {
  const rows = transformRows(tpl.rows, transform);
  const h = rows.length;
  const w = rows[0].length;
  const cells = new Uint8Array(w * h);
  const solid = new Uint8Array(w * h);
  const hazardDecal = new Uint8Array(w * h);
  const props: LocalProp[] = [];
  const markers: LocalMarker[] = [];
  const spawnZones: Array<{ x: number; y: number }> = [];
  const socketCells: Array<{ x: number; y: number }> = [];
  const mergeSeen = new Uint8Array(w * h);

  for (let y = 0; y < h; y++) {
    if (rows[y].length !== w) throw new Error(`template ${tpl.id}: row ${y} width ${rows[y].length} != ${w}`);
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      const i = y * w + x;
      let v: Cell = Cell.Floor;
      switch (ch) {
        case ' ': v = Cell.Void; break;
        case '#': v = Cell.Wall; break;
        case 'D': v = Cell.Wall; socketCells.push({ x, y }); break;
        case '*': v = planetLiquid(planet); break;
        case '~': v = planetLiquid(planet); break; // verge: void pit, never lava
        case 'o': v = Cell.Pit; break;
        case '=': v = Cell.Bridge; break;
        case 'x': v = Cell.Low; break;
        case 'S': spawnZones.push({ x, y }); break;
        case '.': break;
        default: {
          const sp = SOLID_PROPS[ch];
          const dp = DECAL_PROPS[ch];
          const mk = MARKERS[ch];
          if (sp) {
            solid[i] = 1;
            if (sp.merge) {
              if (!mergeSeen[i]) {
                // flood the same-char component, emit one prop with its bbox
                let x0 = x, y0 = y, x1 = x, y1 = y;
                const stack = [i];
                mergeSeen[i] = 1;
                while (stack.length) {
                  const j = stack.pop()!;
                  const jx = j % w, jy = (j / w) | 0;
                  x0 = Math.min(x0, jx); x1 = Math.max(x1, jx); y0 = Math.min(y0, jy); y1 = Math.max(y1, jy);
                  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nx = jx + dx, ny = jy + dy;
                    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                    const k = ny * w + nx;
                    if (!mergeSeen[k] && rows[ny][nx] === ch) { mergeSeen[k] = 1; stack.push(k); }
                  }
                }
                const pw = x1 - x0 + 1, ph = y1 - y0 + 1;
                props.push({ kind: sp.kind, x: x0, y: y0, w: pw, h: ph, solid: true, variant: pw * ph > 1 ? 1 : 0 });
              }
            } else {
              props.push({ kind: sp.kind, x, y, w: 1, h: 1, solid: true, destructible: sp.destructible, variant: 0 });
            }
          } else if (dp) {
            props.push({ kind: dp, x, y, w: 1, h: 1, solid: false, variant: 0 });
            if (ch === 'v') hazardDecal[i] = 1;
          } else if (mk) {
            markers.push({ tag: mk.tag, x, y });
            if (mk.prop) {
              props.push({ kind: mk.prop, x, y, w: 1, h: 1, solid: !!mk.solid, variant: mk.variant ?? 0, markerTag: mk.tag });
              if (mk.solid) solid[i] = 1;
            }
          } else {
            throw new Error(`template ${tpl.id}: unknown char '${ch}' at ${x},${y}`);
          }
        }
      }
      cells[i] = v;
    }
  }

  // group socket cells into runs per edge
  const sockets: Socket[] = [];
  const used = new Set<number>();
  for (const sc of socketCells) {
    const key = sc.y * w + sc.x;
    if (used.has(key)) continue;
    let side: Side;
    if (sc.y === 0) side = 'n';
    else if (sc.y === h - 1) side = 's';
    else if (sc.x === 0) side = 'w';
    else if (sc.x === w - 1) side = 'e';
    else throw new Error(`template ${tpl.id}/${transform}: socket not on edge at ${sc.x},${sc.y}`);
    const horiz = side === 'n' || side === 's';
    let len = 0;
    while (true) {
      const cx = horiz ? sc.x + len : sc.x;
      const cy = horiz ? sc.y : sc.y + len;
      if (cx >= w || cy >= h || rows[cy][cx] !== 'D') break;
      used.add(cy * w + cx);
      len++;
    }
    if (len !== SOCKET_LEN) throw new Error(`template ${tpl.id}/${transform}: socket run of ${len} at ${sc.x},${sc.y}`);
    sockets.push({ side, x: sc.x, y: sc.y, w: horiz ? SOCKET_LEN : 1, h: horiz ? 1 : SOCKET_LEN });
  }

  return {
    template: tpl, transform, planet, variantKey: `${tpl.id}@${transform}`,
    w, h, cells, solid, hazardDecal, sockets, props, markers, spawnZones,
  };
}

// ------------------------------------------------------------------ local validation

const REQUIRED_MARKERS: Partial<Record<RoomKind, string[][]>> = {
  start: [['playerStart']],
  boss: [['bossSpawn'], ['exit']],
  treasure: [['chest']],
  rest: [['rest']],
  shop: [['merchant']],
  exit: [['exit']],
  event: [['shrine', 'npc', 'lore', 'altar']],
  secret: [['chest', 'rest', 'shrine', 'lore']],
};

export function socketInward(s: Socket): { dx: number; dy: number } {
  return s.side === 'n' ? { dx: 0, dy: 1 } : s.side === 's' ? { dx: 0, dy: -1 } : s.side === 'w' ? { dx: 1, dy: 0 } : { dx: -1, dy: 0 };
}

export function socketCells(s: Socket): Array<{ x: number; y: number }> {
  const out = [];
  for (let k = 0; k < SOCKET_LEN; k++) out.push(s.w > 1 ? { x: s.x + k, y: s.y } : { x: s.x, y: s.y + k });
  return out;
}

/** Returns a list of problems (empty = valid). */
export function validateParsed(p: ParsedTemplate): string[] {
  const errs: string[] = [];
  const { w, h, cells, solid } = p;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? Cell.Void : cells[y * w + x]);

  // edges must be closed
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) if (isOpenCell(at(x, y))) errs.push(`open edge ${x},${y}`);
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) if (isOpenCell(at(x, y))) errs.push(`open edge ${x},${y}`);

  // wall face rule (columns)
  for (let x = 0; x < w; x++) {
    let lastOpen = -1;
    for (let y = 0; y < h; y++) {
      if (isOpenCell(at(x, y))) {
        const run = y - lastOpen - 1;
        if (lastOpen >= 0 && run > 0 && run < MIN_WALL_RUN) errs.push(`thin wall run ${run} at col ${x} rows ${lastOpen + 1}-${y - 1}`);
        lastOpen = y;
      }
    }
  }

  // sockets: not on corners, inward 2 cells safe walkable & non-solid
  if (p.sockets.length === 0) errs.push('no sockets');
  for (const s of p.sockets) {
    const { dx, dy } = socketInward(s);
    for (const c of socketCells(s)) {
      if ((c.x === 0 || c.x === w - 1) && (c.y === 0 || c.y === h - 1)) errs.push(`socket on corner ${c.x},${c.y}`);
      for (let k = 1; k <= 2; k++) {
        const x = c.x + dx * k, y = c.y + dy * k;
        if (!isSafeWalkCell(at(x, y)) || solid[y * w + x]) errs.push(`socket ${s.side}@${s.x},${s.y} blocked at ${x},${y}`);
      }
    }
    // the cells flanking the socket on the edge must be walls (door jambs)
    const cs = socketCells(s);
    const a = cs[0], b = cs[cs.length - 1];
    const before = s.w > 1 ? { x: a.x - 1, y: a.y } : { x: a.x, y: a.y - 1 };
    const after = s.w > 1 ? { x: b.x + 1, y: b.y } : { x: b.x, y: b.y + 1 };
    for (const j of [before, after]) if (at(j.x, j.y) !== Cell.Wall) errs.push(`socket ${s.side}@${s.x},${s.y} jamb not wall`);
  }

  // connectivity of safe-walkable cells (solid props block)
  const pass = (i: number) => isSafeWalkCell(cells[i]) && !solid[i];
  const comp = new Int32Array(w * h).fill(-1);
  let ncomp = 0;
  const sizes: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!pass(i) || comp[i] >= 0) continue;
    let size = 0;
    const st = [i];
    comp[i] = ncomp;
    while (st.length) {
      const j = st.pop()!;
      size++;
      const jx = j % w, jy = (j / w) | 0;
      for (const [ddx, ddy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = jx + ddx, ny = jy + ddy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (comp[k] < 0 && pass(k)) { comp[k] = ncomp; st.push(k); }
      }
    }
    sizes.push(size);
    ncomp++;
  }
  if (ncomp > 1) errs.push(`floor split into ${ncomp} components (${sizes.join(',')})`);

  // hazards / bridges must touch the main component region (no sealed lava islands of floor)
  // markers reachable (solid markers: some 4-neighbour reachable)
  for (const m of p.markers) {
    const i = m.y * w + m.x;
    let ok = pass(i);
    if (!ok) for (const [ddx, ddy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = m.x + ddx, ny = m.y + ddy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && pass(ny * w + nx)) ok = true;
    }
    if (!ok) errs.push(`marker ${m.tag} unreachable`);
  }

  for (const k of p.template.kinds) {
    for (const group of REQUIRED_MARKERS[k] ?? []) {
      if (!p.markers.some((m) => group.includes(m.tag))) errs.push(`kind ${k} needs marker ${group.join('|')}`);
    }
  }
  return errs;
}

// ------------------------------------------------------------------ variant cache

const cache = new Map<string, ParsedTemplate | null>();
const errCache = new Map<string, string[]>();

/** Parsed + validated variant, or null when that transform breaks a rule (e.g. wall faces). */
export function getVariant(tpl: RoomTemplate, t: TransformId, planet: PlanetId): ParsedTemplate | null {
  const key = `${tpl.id}@${t}@${planet}`;
  let v = cache.get(key);
  if (v !== undefined) return v;
  let parsed: ParsedTemplate | null = null;
  try {
    parsed = parseTemplate(tpl, t, planet);
    const errs = validateParsed(parsed);
    if (errs.length) { errCache.set(key, errs); parsed = null; }
  } catch (e) {
    errCache.set(key, [String((e as Error).message)]);
    parsed = null;
  }
  cache.set(key, parsed);
  return parsed;
}

export function variantErrors(tpl: RoomTemplate, t: TransformId, planet: PlanetId): string[] {
  getVariant(tpl, t, planet);
  return errCache.get(`${tpl.id}@${t}@${planet}`) ?? [];
}

export function validVariants(tpl: RoomTemplate, planet: PlanetId): ParsedTemplate[] {
  const out: ParsedTemplate[] = [];
  for (const t of transformsFor(tpl)) {
    const v = getVariant(tpl, t, planet);
    if (v) out.push(v);
  }
  return out;
}

/** Parse + validate every variant for a planet up front (moves the ~100-250 ms first-call cost to load time). */
export function warmTemplates(templates: RoomTemplate[], planet: PlanetId): number {
  let n = 0;
  for (const t of templates) if (!t.planets || t.planets.includes(planet)) n += validVariants(t, planet).length;
  return n;
}
