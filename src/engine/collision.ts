/**
 * Tile-grid collision for circle actors. Swept (sub-stepped) movement means fast dashes never tunnel,
 * closest-point resolution gives smooth wall sliding and corner rounding.
 *
 * Move modes:
 *  - 'walk'  : Wall, Low, Pit, Void, closed Door are solid (normal locomotion)
 *  - 'fly'   : Wall, Low, Void, closed Door solid; Pits are crossable (dash, knockback -> can fall in)
 *  - 'shot'  : Wall, Void, closed Door, Low cover solid; Pits let projectiles through
 *  - 'sight' : Wall, Void, closed Door solid (line of sight: low cover and pits don't block it)
 */
import { Cell, TILE } from '../shared/types';

export type MoveMode = 'walk' | 'fly' | 'shot' | 'sight';

export interface MoveResult { x: number; y: number; hit: boolean; nx: number; ny: number }

export class CollisionGrid {
  doorsSolid = false;
  /** extra solid tiles from props (tile index -> true) */
  readonly propSolid = new Set<number>();
  constructor(readonly w: number, readonly h: number, readonly cells: Uint8Array) {}

  cell(tx: number, ty: number): number {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return Cell.Void;
    return this.cells[ty * this.w + tx];
  }
  cellAtPx(x: number, y: number): number { return this.cell(Math.floor(x / TILE), Math.floor(y / TILE)); }

  solid(tx: number, ty: number, mode: MoveMode): boolean {
    const c = this.cell(tx, ty);
    if (c === Cell.Wall || c === Cell.Void) return true;
    if (c === Cell.Door) return this.doorsSolid;
    if (this.propSolid.has(ty * this.w + tx)) return mode !== 'sight';
    if (c === Cell.Low) return mode !== 'sight';
    if (mode === 'shot' || mode === 'sight') return false;
    if (c === Cell.Pit) return mode === 'walk';
    return false;
  }
  solidPx(x: number, y: number, mode: MoveMode) { return this.solid(Math.floor(x / TILE), Math.floor(y / TILE), mode); }

  /** Push a circle out of solid tiles. Returns accumulated normal (0,0 if free). */
  resolve(p: { x: number; y: number }, r: number, mode: MoveMode): { nx: number; ny: number; hit: boolean } {
    let hit = false, nxs = 0, nys = 0;
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      const tx0 = Math.floor((p.x - r) / TILE), tx1 = Math.floor((p.x + r) / TILE);
      const ty0 = Math.floor((p.y - r) / TILE), ty1 = Math.floor((p.y + r) / TILE);
      for (let ty = ty0; ty <= ty1; ty++)
        for (let tx = tx0; tx <= tx1; tx++) {
          if (!this.solid(tx, ty, mode)) continue;
          const bx0 = tx * TILE, by0 = ty * TILE, bx1 = bx0 + TILE, by1 = by0 + TILE;
          const qx = p.x < bx0 ? bx0 : p.x > bx1 ? bx1 : p.x;
          const qy = p.y < by0 ? by0 : p.y > by1 ? by1 : p.y;
          let dx = p.x - qx, dy = p.y - qy;
          const d2 = dx * dx + dy * dy;
          if (d2 >= r * r) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-6) {
            // centre inside the tile: push out along the shallowest axis toward a free neighbour
            const cand = [
              { nx: -1, ny: 0, pen: p.x - bx0 + r, free: !this.solid(tx - 1, ty, mode) },
              { nx: 1, ny: 0, pen: bx1 - p.x + r, free: !this.solid(tx + 1, ty, mode) },
              { nx: 0, ny: -1, pen: p.y - by0 + r, free: !this.solid(tx, ty - 1, mode) },
              { nx: 0, ny: 1, pen: by1 - p.y + r, free: !this.solid(tx, ty + 1, mode) },
            ].sort((a, b) => (a.free === b.free ? a.pen - b.pen : a.free ? -1 : 1));
            const c = cand[0];
            p.x += c.nx * c.pen; p.y += c.ny * c.pen;
            nxs += c.nx; nys += c.ny;
          } else {
            dx /= d; dy /= d;
            const pen = r - d;
            p.x += dx * (pen + 1e-4); p.y += dy * (pen + 1e-4);
            nxs += dx; nys += dy;
          }
          moved = true; hit = true;
        }
      if (!moved) break;
    }
    const l = Math.hypot(nxs, nys);
    return { nx: l > 0 ? nxs / l : 0, ny: l > 0 ? nys / l : 0, hit };
  }

  /** Swept circle move. Sub-steps at most r/2 per step so nothing tunnels through a 16px wall. */
  move(x: number, y: number, r: number, dx: number, dy: number, mode: MoveMode): MoveResult {
    const dl = Math.hypot(dx, dy);
    const maxStep = Math.max(1, r * 0.5);
    const n = Math.max(1, Math.ceil(dl / maxStep));
    const sx = dx / n, sy = dy / n;
    const p = { x, y };
    let hit = false, nx = 0, ny = 0;
    for (let i = 0; i < n; i++) {
      p.x += sx; p.y += sy;
      const res = this.resolve(p, r, mode);
      if (res.hit) { hit = true; nx = res.nx; ny = res.ny; }
    }
    return { x: p.x, y: p.y, hit, nx, ny };
  }

  /** Is the circle overlapping anything solid? */
  overlaps(x: number, y: number, r: number, mode: MoveMode): boolean {
    const tx0 = Math.floor((x - r) / TILE), tx1 = Math.floor((x + r) / TILE);
    const ty0 = Math.floor((y - r) / TILE), ty1 = Math.floor((y + r) / TILE);
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        if (!this.solid(tx, ty, mode)) continue;
        const qx = Math.max(tx * TILE, Math.min(x, tx * TILE + TILE));
        const qy = Math.max(ty * TILE, Math.min(y, ty * TILE + TILE));
        if ((x - qx) ** 2 + (y - qy) ** 2 < r * r - 1e-3) return true;
      }
    return false;
  }

  /** Segment blocked test (DDA over tiles). Returns the fraction 0..1 where it hits, or -1 if clear. */
  segment(x0: number, y0: number, x1: number, y1: number, mode: MoveMode): number {
    const dx = x1 - x0, dy = y1 - y0;
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) return this.solidPx(x0, y0, mode) ? 0 : -1;
    const steps = Math.ceil(l / 4);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (this.solidPx(x0 + dx * t, y0 + dy * t, mode)) return t;
    }
    return -1;
  }

  lineOfSight(x0: number, y0: number, x1: number, y1: number): boolean { return this.segment(x0, y0, x1, y1, 'sight') < 0; }

  /** Nearest tile centre (BFS) where a circle of radius r fits for `mode`. Used to unstick actors. */
  nearestFree(x: number, y: number, r: number, mode: MoveMode): { x: number; y: number } {
    if (!this.overlaps(x, y, r, mode)) return { x, y };
    const sx = Math.floor(x / TILE), sy = Math.floor(y / TILE);
    const seen = new Set<number>();
    const q: Array<[number, number]> = [[sx, sy]];
    seen.add(sy * this.w + sx);
    while (q.length) {
      const [tx, ty] = q.shift()!;
      const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
      if (!this.overlaps(cx, cy, r, mode)) return { x: cx, y: cy };
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = tx + ox, ny = ty + oy;
        if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        const k = ny * this.w + nx;
        if (seen.has(k)) continue;
        seen.add(k);
        q.push([nx, ny]);
      }
      if (seen.size > 4000) break;
    }
    return { x, y };
  }
}
