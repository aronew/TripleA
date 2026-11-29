/** Debug helpers: stable hash, ASCII dump, RGBA render (no DOM; used by tools/gen-dump.mjs and gallery/gen.ts). */
import { Cell, type LogicalMap } from '@/shared/types';

export function mapHash(m: LogicalMap): string {
  let h = 0x811c9dc5;
  const mix = (n: number) => { h ^= n & 0xff; h = Math.imul(h, 0x01000193); };
  for (const c of m.cells) mix(c);
  const s = JSON.stringify({ r: m.rooms, d: m.doors, p: m.props, s: m.playerStart, w: m.w, h: m.h });
  for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
  return (h >>> 0).toString(16).padStart(8, '0');
}

const CH: Record<number, string> = { [Cell.Void]: ' ', [Cell.Floor]: '.', [Cell.Wall]: '#', [Cell.Pit]: 'o', [Cell.Hazard]: '~', [Cell.Door]: '+', [Cell.Bridge]: '=', [Cell.Low]: 'x' };
export function mapToAscii(m: LogicalMap): string {
  const g: string[][] = [];
  for (let y = 0; y < m.h; y++) { const row: string[] = []; for (let x = 0; x < m.w; x++) row.push(CH[m.cells[y * m.w + x]] ?? '?'); g.push(row); }
  for (const d of m.doors) if (d.secret) for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) g[y][x] = '$';
  for (const p of m.props) if (p.solid) g[p.y][p.x] = 'P';
  for (const r of m.rooms) for (const s of r.spawnPoints) g[s.y][s.x] = 's';
  g[m.playerStart.y][m.playerStart.x] = '@';
  return g.map((r) => r.join('')).join('\n');
}

const COL: Record<number, number> = { [Cell.Void]: 0x05070c, [Cell.Floor]: 0x2a3550, [Cell.Wall]: 0x6c84a6, [Cell.Pit]: 0x000000, [Cell.Hazard]: 0xcf5114, [Cell.Door]: 0xffb45c, [Cell.Bridge]: 0x8c7f6c, [Cell.Low]: 0x4f9e8f };
const KIND_COL: Record<string, number> = { start: 0x4fd2e6, combat: 0x7d1427, elite: 0xe5484d, treasure: 0xffb45c, event: 0x9a6ad0, secret: 0xd2b4f5, rest: 0x78bfa9, shop: 0x97abc6, boss: 0xff8a7d, exit: 0xe8feff };
// 3x5 font
const F: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', X: '101101010101101', Y: '101101010010010', W: '101101111111101',
  0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001110', ':': '000010000010000', '-': '000000111000000', ' ': '000000000000000',
};
export function renderMapRGBA(m: LogicalMap, scale = 4): { w: number; h: number; data: Uint8ClampedArray } {
  const W = m.w * scale, H = m.h * scale;
  const data = new Uint8ClampedArray(W * H * 4);
  const px = (x: number, y: number, c: number, a = 1) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    data[i] = data[i] * (1 - a) + ((c >> 16) & 255) * a; data[i + 1] = data[i + 1] * (1 - a) + ((c >> 8) & 255) * a; data[i + 2] = data[i + 2] * (1 - a) + (c & 255) * a; data[i + 3] = 255;
  };
  const rect = (x: number, y: number, w: number, h: number, c: number, a = 1) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) px(xx, yy, c, a); };
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const v = m.cells[y * m.w + x];
    let c = COL[v] ?? 0xff00ff;
    if (v === Cell.Hazard && m.biome === 'ulun') c = 0x1fa3c2;
    if (v === Cell.Floor && m.roomOf && m.roomOf[y * m.w + x] === -2) c = 0x1c2a46;
    rect(x * scale, y * scale, scale, scale, c);
  }
  for (const r of m.rooms) rect(r.x * scale, r.y * scale, r.w * scale, r.h * scale, KIND_COL[r.kind] ?? 0xffffff, 0.18);
  for (const d of m.doors) rect(d.x * scale, d.y * scale, d.w * scale, d.h * scale, d.secret ? 0xd2b4f5 : 0xffb45c);
  for (const p of m.props) rect(p.x * scale + 1, p.y * scale + 1, (p.w ?? 1) * scale - 2, (p.h ?? 1) * scale - 2, p.solid ? 0xe3d7bd : 0x5f554b);
  for (const r of m.rooms) for (const s of r.spawnPoints) rect(s.x * scale + 1, s.y * scale + 1, scale - 2, scale - 2, 0xff2040);
  // main path
  const cen = (id: number) => { const r = m.rooms[id]; return [(r.x + r.w / 2) * scale, (r.y + r.h / 2) * scale]; };
  const mp = m.mainPath ?? [];
  for (let i = 1; i < mp.length; i++) {
    const [x0, y0] = cen(mp[i - 1]), [x1, y1] = cen(mp[i]);
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let k = 0; k <= n; k += 1) rect(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n), 2, 2, 0x4fd2e6, 0.8);
  }
  rect(m.playerStart.x * scale, m.playerStart.y * scale, scale, scale, 0x00ffff);
  const text = (s: string, x: number, y: number, c: number) => {
    let cx = x;
    for (const ch of s.toUpperCase()) {
      const g = F[ch] ?? F[' '];
      rect(cx - 1, y - 1, 5, 7, 0x000000, 0.7);
      for (let i = 0; i < 15; i++) if (g[i] === '1') rect(cx + (i % 3), y + ((i / 3) | 0), 1, 1, c);
      cx += 4;
    }
  };
  const ab: Record<string, string> = { start: 'ST', combat: 'C', elite: 'EL', treasure: 'TR', event: 'EV', secret: 'SE', rest: 'RE', shop: 'SH', boss: 'BOSS', exit: 'EXIT' };
  for (const r of m.rooms) text(`${r.id}${ab[r.kind] ?? r.kind}${r.encounter ? ' ' + Math.round(r.intensity * 9) : ''}`, r.x * scale + 3, r.y * scale + 3, KIND_COL[r.kind] ?? 0xffffff);
  return { w: W, h: H, data };
}
