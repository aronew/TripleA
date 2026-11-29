/**
 * Hand-authored sample maps for the env gallery and tests.
 * Legend: ' ' void, '#' wall, '.' floor, 'o' pit, '~' hazard, '=' bridge, 'D' door, 'L' low cover
 * Prop markers (placed on floor): P pillar, B brazier, C console, X crate, M monolith(2x1), S statue(2x1),
 * V vent, Q crystal/coral, R sarcophagus(2x1), H shrine(2x1), K crucible(2x1), T data_stack, G halo_fragment, Z tomb
 */
import { buildHubMap } from './hubmap';
import { Cell, type BiomeId, type LogicalMap, type PropPlacement, type RoomInfo, type DoorInfo } from '@/shared/types';

const CH: Record<string, Cell> = { ' ': Cell.Void, '#': Cell.Wall, '.': Cell.Floor, 'o': Cell.Pit, '~': Cell.Hazard, '=': Cell.Bridge, 'D': Cell.Door, 'L': Cell.Low };
const PROP: Record<string, { kind: string; solid: boolean }> = {
  P: { kind: 'pillar', solid: true }, B: { kind: 'brazier', solid: true }, C: { kind: 'console', solid: true }, X: { kind: 'crate', solid: true },
  M: { kind: 'monolith', solid: true }, S: { kind: 'statue', solid: true }, V: { kind: 'vent', solid: false }, Q: { kind: 'crystal', solid: true },
  R: { kind: 'sarcophagus', solid: true }, H: { kind: 'shrine', solid: true }, K: { kind: 'crucible', solid: true }, T: { kind: 'data_stack', solid: true },
  G: { kind: 'halo_fragment', solid: true }, Z: { kind: 'tomb', solid: true }, A: { kind: 'hearth_reactor', solid: true }, U: { kind: 'shop_counter', solid: true },
  F: { kind: 'forge', solid: true }, N: { kind: 'anvil', solid: true }, Y: { kind: 'star_chart', solid: true }, I: { kind: 'ring_post', solid: true },
  W: { kind: 'banner', solid: false }, g: { kind: 'circuit_gate', solid: true }, c: { kind: 'gate_core', solid: false }, k: { kind: 'cargo', solid: true }, s: { kind: 'salvage', solid: true }, E: { kind: 'debris', solid: false }, J: { kind: 'cables', solid: false },
};

export function fromAscii(rows: string[], biome: BiomeId, rooms: Array<Omit<RoomInfo, 'id' | 'templateId' | 'depth' | 'onMainPath' | 'connections' | 'intensity' | 'spawnPoints' | 'markers'>> = [], seed = 1): LogicalMap {
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const cells = new Uint8Array(w * h);
  const props: PropPlacement[] = [];
  const doorCells: Array<[number, number]> = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const ch = row[x] ?? ' ';
      if (ch in CH) cells[y * w + x] = CH[ch];
      else if (ch in PROP) { cells[y * w + x] = Cell.Floor; props.push({ kind: PROP[ch].kind, x, y, variant: (x * 7 + y) & 3, solid: PROP[ch].solid }); }
      else cells[y * w + x] = Cell.Floor;
      if (ch === 'D') doorCells.push([x, y]);
    }
  });
  // group door cells into DoorInfos
  const doors: DoorInfo[] = [];
  const used = new Set<string>();
  for (const [x, y] of doorCells) {
    if (used.has(`${x},${y}`)) continue;
    let dw = 1, dh = 1;
    while (doorCells.some(([a, b]) => a === x + dw && b === y)) dw++;
    if (dw === 1) while (doorCells.some(([a, b]) => a === x && b === y + dh)) dh++;
    for (let j = 0; j < dh; j++) for (let i = 0; i < dw; i++) used.add(`${x + i},${y + j}`);
    doors.push({ x, y, w: dw, h: dh, rooms: [0, 0] });
  }
  return {
    w, h, cells, biome, seed, floorIndex: 0,
    rooms: rooms.map((r, i) => ({ ...r, id: i, templateId: 'sample', depth: i, onMainPath: true, connections: [], intensity: 0.5, spawnPoints: [], markers: [] })),
    doors, props, playerStart: { x: 10, y: 10 }, bossRoomId: null, exitRoomId: null,
  };
}

// 46 x 34 combat chamber + corridor + side room
const DUNGEON = [
  '                                              ',
  '  ##########################                  ',
  '  ##########################      ########### ',
  '  ##########################      ########### ',
  '  ##........................##############...# ',
  '  ##..P......B......B.....P.DDD.............# ',
  '  ##........................##############...# ',
  '  ##...........~=~~.........## #...#     #...# ',
  '  ##..........~~=~~~........## #...#     #...# ',
  '  ##..LLL.....~~=~~~~.......## #...#     #.Q.# ',
  '  ##..........~~=~~~~.......## #...#     #...# ',
  '  ##...........~=~~.........## #...#     #...# ',
  '  ##........................## #...#######...# ',
  '  ##..M.........=........S..## #.............# ',
  '  ##........................## #.......R.....# ',
  '  ##.....##.................## #.............# ',
  '  ##.....##.........ooo.....## ############### ',
  '  ##................ooooo...##                 ',
  '  ##..P.............ooooo.P.##                 ',
  '  ##.................ooo....##                 ',
  '  ##....................LLL.##                 ',
  '  ##..C.....................##                 ',
  '  ##..........K.............##                 ',
  '  ##........................##                 ',
  '  ##.....X..................##                 ',
  '  ##....XX......H...........##                 ',
  '  ############.DD.############                 ',
  '  ############....############                 ',
  '            ##....##                           ',
  '            ##....##                           ',
  '            ##....##                           ',
  '            ##....##                           ',
  '            ########                           ',
  '                                              ',
];

const SIGNATURE: Record<string, Record<string, string>> = {
  ashkar: { Q: 'V', R: 'K', H: 'H' },
  ulun: { K: 'T', R: 'T', M: 'M' },
  verge: { K: 'Z', R: 'G', S: 'S' },
  lab: { K: 'C', M: 'I', S: 'I', R: 'X', H: 'X' },
  hub: {},
};

export function sampleDungeon(biome: BiomeId): LogicalMap {
  const sub = SIGNATURE[biome] ?? {};
  const rows = DUNGEON.map((r) => r.replace(/[A-Z]/g, (ch) => (ch === 'D' || ch === 'L' ? ch : sub[ch] ?? ch)));
  return fromAscii(rows, biome, [
    { kind: 'combat', x: 4, y: 4, w: 24, h: 22 },
    { kind: 'corridor', x: 28, y: 4, w: 14, h: 3 },
    { kind: 'treasure', x: 31, y: 4, w: 13, h: 12 },
    { kind: 'corridor', x: 14, y: 26, w: 4, h: 6 },
  ], biome.length * 17);
}

const HUB = [
  '                                                  ',
  '  ##############################################  ',
  '  ##############################################  ',
  '  ##############################################  ',
  '  ##........U.............##......Y.........###  ',
  '  ##......................##..................##  ',
  '  ##.....................DD...................##  ',
  '  ##..X.........................................##',
  '  ##..XX.........A..............................##',
  '  ##............................I.....I.......##  ',
  '  ##..........................................##  ',
  '  ##..F..N......................I.....I.......##  ',
  '  ##..........................................##  ',
  '  ##.....J.......................C.......X....##  ',
  '  ##..........................................##  ',
  '  ##############......####################..####  ',
  '  ##############......####################..####  ',
  '              ##......##                ##..##    ',
  '              ##......##                ##..##    ',
  '              ##########                ######    ',
  '                                                  ',
];

export function sampleHub(): LogicalMap {
  return fromAscii(HUB, 'hub', [{ kind: 'hub', x: 4, y: 4, w: 22, h: 11 }, { kind: 'shop', x: 26, y: 4, w: 20, h: 11 }], 5);
}

/** Copy of the engine combat lab arena (src/game/scenes/lab.ts) for offline checks */
export function sampleLab(): LogicalMap {
  const w = 40, h = 24;
  const cells = new Uint8Array(w * h).fill(Cell.Floor);
  const set = (x: number, y: number, v: Cell) => { cells[y * w + x] = v; };
  for (let x = 0; x < w; x++) { set(x, 0, Cell.Wall); set(x, 1, Cell.Wall); set(x, h - 1, Cell.Wall); }
  for (let y = 0; y < h; y++) { set(0, y, Cell.Wall); set(w - 1, y, Cell.Wall); }
  for (const [px, py] of [[9, 6], [29, 6], [9, 16], [29, 16]]) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) set(px + i, py + j, Cell.Wall);
  for (let x = 17; x <= 22; x++) set(x, 5, Cell.Low);
  for (let y = 10; y <= 13; y++) set(4, y, Cell.Low);
  for (let y = 17; y <= 19; y++) for (let x = 18; x <= 21; x++) set(x, y, Cell.Pit);
  return { w, h, cells, biome: 'lab', seed: 1, floorIndex: 0, rooms: [], doors: [], props: [], playerStart: { x: 12, y: 12 }, bossRoomId: null, exitRoomId: null };
}

export const SAMPLE_BIOMES: BiomeId[] = ['lab', 'hub', 'ashkar', 'ulun', 'verge'];
export function sampleFor(b: BiomeId): LogicalMap { return b === 'hub' ? buildHubMap(2) : sampleDungeon(b); }

/** End-of-floor Circuit gate chamber (abandoned foundry colony) with readable low cover lanes and a gate-core boss pad */
const GATE = [
  '                                  ',
  '  ##############################  ',
  '  ##############################  ',
  '  ##############################  ',
  '  ##..B.......g...........B...##  ',
  '  ##..........................##  ',
  '  ##..P....................P..##  ',
  '  ##..........................##  ',
  '  ##....LLL............LLL....##  ',
  '  ##..........................##  ',
  '  ##~~~.........c.........~~~.##  ',
  '  ##~~~...................~~~.##  ',
  '  ##..........................##  ',
  '  ##....LLL...k.....s..LLL....##  ',
  '  ##..........................##  ',
  '  ##..P..........X.........P..##  ',
  '  ##..........................##  ',
  '  ############.DD.##############  ',
  '  ############....##############  ',
  '            ##....##              ',
  '            ########              ',
  '                                  ',
];
export function sampleGate(biome: BiomeId = 'ashkar'): LogicalMap {
  return fromAscii(GATE, biome, [{ kind: 'boss', x: 4, y: 4, w: 26, h: 13 }, { kind: 'corridor', x: 14, y: 17, w: 4, h: 3 }], 99);
}
