/**
 * AUTOTILER LAYOUT — turns the Cell grid into a pixel-exact 3/4-oblique wall plan.
 *
 * Model: every Wall cell is a 32 px tall block. Each column of the map is split into vertical
 * runs of consecutive Wall cells. A run's visual is a TOP surface followed (when the cell south of the
 * run is open ground) by a 32 px SOUTH FACE ending exactly on the run's southern footprint edge, so
 * collision == visual for every face actors can touch.
 *   - Runs with Void above grow their top up into the void (up to 32 px) → the whole exterior silhouette
 *     is shifted up uniformly, like a real 32 px tall mass.
 *   - Small free-standing wall blocks (obstacles) borrow up to 32 px over the floor north of them
 *     (true projection: they occlude actors behind them).
 *   - Structural walls with floor to the north (south walls of rooms) are a "cutaway": the top stays on
 *     the footprint with a 6 px parapet lip rising over the floor (occludes feet of actors hugging it),
 *     and an OUTER face hangs into the void below.
 *   - Thin walls between two rooms shrink their face (never cover walkable floor).
 * Low cover: 12 px blocks (top + face), true projection.
 * Every visual pixel records an OWNER row; the upper sprite for that row has sortY = (row+1)*16.
 */
import { Cell, TILE, type LogicalMap } from '@/shared/types';

export const WALL_H = 32;
export const LOW_H = 12;
export const LIP = 6;

export const enum Role { None = 0, Top = 1, Face = 2, Lip = 3, Outer = 4, LowTop = 5, LowFace = 6 }

export interface Run {
  x: number; a: number; b: number; // tile column, first/last row
  low: boolean;
  obstacle: boolean;
  visTop: number; // px y where the visual starts (incl. lip)
  topStart: number; // px y where the top surface starts (after lip)
  faceTop: number; // px y where the face starts (== faceBot when no face)
  faceBot: number; // px y end of face / top (exclusive)
  outerBot: number; // px y end of outer face hanging into void (== faceBot when none)
  lip: boolean;
  hasFace: boolean;
}

export interface FaceSeg { x0: number; x1: number; row: number; faceTop: number; faceBot: number; low: boolean }

export interface Layout {
  W: number; H: number; // px
  role: Uint8Array; // W*H
  owner: Int16Array; // W*H owner row, -1 none
  runs: Run[];
  segs: FaceSeg[];
  obstacle: Uint8Array; // per cell: 1 if wall cell belongs to an obstacle block
}

export function cellAt(map: LogicalMap, x: number, y: number): Cell {
  if (x < 0 || y < 0 || x >= map.w || y >= map.h) return Cell.Void;
  return map.cells[y * map.w + x] as Cell;
}
export const isOpen = (c: Cell) => c === Cell.Floor || c === Cell.Door || c === Cell.Bridge || c === Cell.Hazard || c === Cell.Pit || c === Cell.Low;
export const isWalkable = (c: Cell) => c === Cell.Floor || c === Cell.Door || c === Cell.Bridge || c === Cell.Hazard;

function findObstacles(map: LogicalMap): Uint8Array {
  const out = new Uint8Array(map.w * map.h);
  const seen = new Uint8Array(map.w * map.h);
  const stack: number[] = [];
  for (let i = 0; i < map.cells.length; i++) {
    if (seen[i] || map.cells[i] !== Cell.Wall) continue;
    const comp: number[] = [];
    let touchesVoid = false;
    let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
    stack.push(i); seen[i] = 1;
    while (stack.length) {
      const k = stack.pop()!;
      comp.push(k);
      const x = k % map.w, y = (k / map.w) | 0;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        const c = cellAt(map, nx, ny);
        if (c === Cell.Void) { touchesVoid = true; continue; }
        const nk = ny * map.w + nx;
        if (c === Cell.Wall && !seen[nk]) { seen[nk] = 1; stack.push(nk); }
      }
    }
    if (!touchesVoid && comp.length <= 20 && maxX - minX < 5 && maxY - minY < 5) for (const k of comp) out[k] = 1;
  }
  return out;
}

export function buildLayout(map: LogicalMap): Layout {
  const W = map.w * TILE, H = map.h * TILE;
  const role = new Uint8Array(W * H);
  const owner = new Int16Array(W * H).fill(-1);
  const obstacle = findObstacles(map);
  const runs: Run[] = [];

  for (let x = 0; x < map.w; x++) {
    let y = 0;
    while (y < map.h) {
      const c = cellAt(map, x, y);
      if (c !== Cell.Wall && c !== Cell.Low) { y++; continue; }
      const low = c === Cell.Low;
      const a = y;
      while (y < map.h && cellAt(map, x, y) === c) y++;
      const b = y - 1;
      const north = cellAt(map, x, a - 1), south = cellAt(map, x, b + 1);
      if (low) {
        const topStart = a * TILE - LOW_H;
        const faceBot = (b + 1) * TILE;
        runs.push({ x, a, b, low, obstacle: true, visTop: topStart, topStart, faceTop: faceBot - LOW_H, faceBot, outerBot: faceBot, lip: false, hasFace: true });
        continue;
      }
      const obst = obstacle[a * map.w + x] === 1;
      let voidAbove = 0;
      while (voidAbove < 2 && cellAt(map, x, a - 1 - voidAbove) === Cell.Void) voidAbove++;
      let borrow = 0;
      if (voidAbove > 0) borrow = voidAbove * TILE;
      else if (obst && isOpen(north)) borrow = cellAt(map, x, a - 2) === Cell.Wall ? TILE : 2 * TILE;
      const lip = borrow === 0 && isOpen(north) && north !== Cell.Low;
      const topStart = a * TILE - borrow;
      const visTop = topStart - (lip ? LIP : 0);
      const faceBot = (b + 1) * TILE;
      let faceTop = faceBot, outerBot = faceBot, hasFace = false;
      if (isOpen(south)) {
        const total = faceBot - topStart;
        // free-standing blocks: foreshortened top, taller face, so they read as standing masses in 3/4
        const topH = obst ? Math.max(12, Math.min(total - 40, 24)) : Math.max(8, total - WALL_H);
        faceTop = topStart + topH;
        hasFace = faceTop < faceBot;
      } else if (south === Cell.Void) {
        let vb = 0;
        while (vb < 2 && cellAt(map, x, b + 1 + vb) === Cell.Void) vb++;
        outerBot = faceBot + Math.min(WALL_H, vb * TILE);
      }
      runs.push({ x, a, b, low, obstacle: obst, visTop, topStart, faceTop, faceBot, outerBot, lip, hasFace });
    }
  }

  // fill in south-most-last order so nearer runs win overlaps
  const order = runs.slice().sort((r, s) => r.b - s.b || r.a - s.a || r.x - s.x);
  for (const r of order) {
    const x0 = r.x * TILE;
    const yEnd = Math.max(r.faceBot, r.outerBot);
    for (let py = Math.max(0, r.visTop); py < Math.min(H, yEnd); py++) {
      let ro: Role;
      if (r.low) ro = py < r.faceTop ? Role.LowTop : Role.LowFace;
      else if (py < r.topStart) ro = Role.Lip;
      else if (py < r.faceTop) ro = Role.Top;
      else if (py < r.faceBot) ro = Role.Face;
      else ro = Role.Outer;
      // outer faces never paint over non-void ground (only into the void)
      if (ro === Role.Outer && cellAt(map, r.x, (py / TILE) | 0) !== Cell.Void) continue;
      const own = Math.max(r.a, Math.min(r.b, (py / TILE) | 0));
      const row = py * W + x0;
      for (let i = 0; i < TILE; i++) { role[row + i] = ro; owner[row + i] = own; }
    }
  }

  // face segments (horizontal runs of identical faces) for architectural features
  const segs: FaceSeg[] = [];
  const faceRuns = runs.filter((r) => r.hasFace).sort((r, s) => r.b - s.b || r.x - s.x);
  let cur: FaceSeg | null = null;
  for (const r of faceRuns) {
    if (cur && cur.row === r.b && cur.x1 === r.x - 1 && cur.faceTop === r.faceTop && cur.faceBot === r.faceBot && cur.low === r.low) cur.x1 = r.x;
    else { cur = { x0: r.x, x1: r.x, row: r.b, faceTop: r.faceTop, faceBot: r.faceBot, low: r.low }; segs.push(cur); }
  }
  return { W, H, role, owner, runs, segs, obstacle };
}
