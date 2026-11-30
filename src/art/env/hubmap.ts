/**
 * THE LAST EMBER — hand-authored hub LogicalMap (7 connected decks). For the hub scene (src/game/scenes/hub.ts).
 *
 *   buildHubMap(hubState) → LogicalMap & { hubState }
 *     hubState 0 = damaged/dark (dead lamps, breached hull plates, debris, tarped dropship)
 *              1 = partly repaired · 2 = restored (all lamps, rugs, crew comforts)
 *   HUB_DECKS: deck name → RoomInfo index; also exposed as RoomInfo.markers (npc / interact spots, tile coords).
 *
 * Layout (tiles, 78 x 58):           [ BRIDGE ]
 *                     [ARMORY&FORGE]-[ENGINEERING]-[MEDBAY]
 *                     [QUARTERS&MESS]-[ HANGAR ]-[TRAINING]
 * Corridors are 3 tiles wide; every deck has a 3-row north wall so its 32 px face + top reads fully.
 */
import { hash2 } from '@/art/core/pixel';
import { Cell, type LogicalMap, type PropPlacement, type RoomInfo, type RoomKind } from '@/shared/types';

export type HubDeck = 'bridge' | 'armory' | 'engineering' | 'medbay' | 'quarters' | 'hangar' | 'training';
export type HubMap = LogicalMap & { hubState: number };

const W = 78, H = 58;
interface DeckDef { id: HubDeck; x: number; y: number; w: number; h: number; kind: RoomKind; markers: Array<{ tag: string; x: number; y: number }> }

export const DECKS: DeckDef[] = [
  { id: 'bridge', x: 29, y: 4, w: 22, h: 12, kind: 'hub', markers: [{ tag: 'npc_ilo', x: 44, y: 10 }, { tag: 'star_chart', x: 40, y: 10 }] },
  { id: 'armory', x: 4, y: 21, w: 20, h: 12, kind: 'shop', markers: [{ tag: 'npc_maren', x: 9, y: 29 }, { tag: 'npc_cinder', x: 18, y: 25 }, { tag: 'forge', x: 18, y: 23 }] },
  { id: 'engineering', x: 29, y: 21, w: 22, h: 13, kind: 'hub', markers: [{ tag: 'npc_juno', x: 46, y: 27 }, { tag: 'hearth', x: 40, y: 26 }] },
  { id: 'medbay', x: 56, y: 21, w: 17, h: 12, kind: 'rest', markers: [{ tag: 'npc_okoro', x: 61, y: 28 }, { tag: 'core_scanner', x: 63, y: 25 }] },
  { id: 'quarters', x: 4, y: 40, w: 20, h: 12, kind: 'event', markers: [{ tag: 'survivors', x: 12, y: 47 }] },
  { id: 'hangar', x: 28, y: 40, w: 24, h: 15, kind: 'start', markers: [{ tag: 'dropship', x: 40, y: 48 }, { tag: 'player_start', x: 40, y: 51 }] },
  { id: 'training', x: 57, y: 40, w: 16, h: 12, kind: 'arena', markers: [{ tag: 'training_entry', x: 64, y: 46 }] },
];

// corridors: [x, y, w, h] floor rectangles carved through the walls
const CORRIDORS: Array<[number, number, number, number]> = [
  [38, 16, 4, 5], // bridge ↔ engineering
  [24, 25, 5, 3], // armory ↔ engineering
  [51, 25, 5, 3], // engineering ↔ medbay
  [38, 34, 4, 6], // engineering ↔ hangar
  [12, 33, 3, 7], // armory ↔ quarters
  [24, 45, 4, 3], // quarters ↔ hangar
  [52, 45, 5, 3], // hangar ↔ training
];

export function buildHubMap(hubState = 2): HubMap {
  const s = Math.max(0, Math.min(2, hubState | 0));
  const cells = new Uint8Array(W * H); // Void
  const set = (x: number, y: number, c: Cell) => { if (x >= 0 && y >= 0 && x < W && y < H) cells[y * W + x] = c; };
  const get = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? Cell.Void : cells[y * W + x]);
  for (const d of DECKS) for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) set(x, y, Cell.Floor);
  for (const [x0, y0, w, h] of CORRIDORS) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, Cell.Floor);
  // walls: 3 rows above every floor, 1 cell around otherwise
  const floor = cells.slice();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (floor[y * W + x] !== Cell.Floor) continue;
    for (let dy = -3; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (get(x + dx, y + dy) === Cell.Void) set(x + dx, y + dy, Cell.Wall);
  }
  // hangar: a reactor-coolant trench is NOT walkable decoration -> keep decks clean; low cover in training deck
  for (let x = 60; x <= 62; x++) set(x, 43, Cell.Low);
  for (let x = 67; x <= 69; x++) set(x, 48, Cell.Low);
  // engineering: maintenance pit in front of the reactor (railed by hazard stripes)
  if (s < 2) for (let y = 31; y <= 32; y++) for (let x = 31; x <= 33; x++) set(x, y, Cell.Pit);

  const P: PropPlacement[] = [];
  const add = (kind: string, x: number, y: number, solid = true, variant = 0) => P.push({ kind, x, y, variant, solid });
  // BRIDGE
  add('viewport', 40, 3, false, 0);
  add('nav_table', 38, 9);
  add('console', 31, 4, true, 1); add('console', 32, 4, true, 2); add('console', 47, 4, true, 3); add('console', 48, 4, true, 1);
  if (s >= 1) { add('floor_lamp', 30, 13); add('floor_lamp', 49, 13); }
  // ARMORY & FORGE
  add('weapon_rack', 5, 21); add('weapon_rack', 8, 21);
  add('forge', 17, 21); add('anvil', 16, 25);
  add('shop_counter', 7, 27);
  add('crate', 22, 21, true, 1); add('crate', 22, 22, true, 2);
  if (s >= 1) add('brazier', 13, 21);
  // ENGINEERING
  add('hearth_reactor', 38, 24, true, s === 0 ? 1 : 0);
  add('console', 30, 21, true, 0); add('console', 49, 21, true, 2);
  add('cables', 33, 29, false, 0); add('cables', 44, 30, false, 1); add('vent', 47, 32, false, 0);
  if (s === 0) { add('salvage', 44, 22, true, 1); add('debris', 32, 26, false, 2); }
  // MEDBAY
  add('med_scanner', 62, 23); add('console', 58, 21, true, 1); add('crate', 71, 21, true, 3);
  if (s >= 1) add('med_scanner', 67, 23, true, 1);
  // QUARTERS & MESS
  add('bunk', 5, 40, true, 0); add('bunk', 8, 40, true, 1); if (s >= 1) add('bunk', 11, 40, true, 0); if (s >= 2) add('bunk', 14, 40, true, 1);
  add('mess_table', 9, 46); if (s >= 1) add('mess_table', 15, 46, true, 1);
  add('banner', 21, 41, false, 0);
  if (s >= 2) add('floor_lamp', 20, 48);
  // HANGAR
  add('dropship', 36, 44, true, s === 0 ? 1 : 0);
  add('cargo', 29, 40, true, 0); add('cargo', 31, 40, true, 1); add('cargo', 49, 50, true, 0);
  add('salvage', 46, 40, true, s); add('lift', 30, 51, false, 0);
  add('cargo', 29, 48, true, 1); add('crate', 31, 49, true, 2); add('crate', 31, 48, true, 0);
  add('cables', 46, 50, false, 1); add('cables', 33, 50, false, 0); add('console', 48, 44, true, 1);
  add('weapon_rack', 49, 40, true, 0);
  if (s >= 1) { add('floor_lamp', 34, 42); add('floor_lamp', 46, 52); }
  if (s >= 2) add('cargo', 47, 50, true, 1);
  if (s === 0) { add('debris', 34, 50, false, 1); add('crate', 50, 41, true, 0); }
  // TRAINING (the combat lab) — ring posts
  add('ring_post', 58, 41); add('ring_post', 71, 41); add('ring_post', 58, 50); add('ring_post', 71, 50);
  add('console', 64, 40, true, 2);

  // furniture density per deck: lockers/shelves along north walls, planters (restored) or collapsed debris (damaged)
  const WALLSET: Partial<Record<HubDeck, string[]>> = {
    bridge: ['shelf'], armory: ['locker', 'locker', 'shelf'], engineering: ['shelf', 'locker'], medbay: ['shelf', 'locker'],
    quarters: ['locker', 'locker', 'shelf'], hangar: ['shelf', 'locker', 'locker'], training: ['locker', 'locker'],
  };
  const taken = new Set<string>();
  for (const p of P) { const w = p.kind === 'dropship' ? 8 : p.kind === 'hearth_reactor' ? 4 : 3; for (let i = -1; i < w; i++) for (let j = -1; j < 2; j++) taken.add(`${p.x + i},${p.y + j}`); }
  const freeAt = (x: number, y: number, w: number) => { for (let i = 0; i < w; i++) if (get(x + i, y) !== Cell.Floor || taken.has(`${x + i},${y}`)) return false; return true; };
  DECKS.forEach((d, di) => {
    const kinds = WALLSET[d.id] ?? [];
    let k = 0;
    for (let x = d.x + 1; x < d.x + d.w - 2 && kinds.length; x++) {
      const kind = kinds[k % kinds.length], w = kind === 'shelf' ? 2 : 1;
      if (!freeAt(x, d.y, w) || hash2(x, di, 21) < 0.35) continue;
      add(kind, x, d.y, true, s === 0 ? 1 : 0);
      for (let i = -1; i <= w; i++) taken.add(`${x + i},${d.y}`), taken.add(`${x + i},${d.y + 1}`);
      x += w; k++;
    }
    // state dressing in the open floor
    const extra = s === 0 ? ['debris_heap', 'debris_heap', 'debris'] : s === 2 ? ['planter', 'planter'] : ['planter'];
    extra.forEach((kind, ei) => {
      for (let t = 0; t < 10; t++) {
        const x = d.x + 1 + Math.floor(hash2(di, ei * 10 + t, 31) * (d.w - 3)), y = d.y + 2 + Math.floor(hash2(ei * 10 + t, di, 32) * (d.h - 3));
        if (!freeAt(x, y, 2)) continue;
        add(kind, x, y, kind !== 'debris', ei);
        for (let i = -1; i <= 2; i++) for (let j = -1; j <= 1; j++) taken.add(`${x + i},${y + j}`);
        break;
      }
    });
  });

  // hand-placed small items (Eastward-style density): per-deck item palettes scattered on free floor,
  // biased toward walls and around furniture; deterministic.
  const DECK_ITEMS: Record<HubDeck, number[]> = {
    bridge: [2, 2, 1, 4, 5], armory: [0, 6, 6, 5, 3], engineering: [0, 5, 5, 6, 4], medbay: [3, 2, 1, 7],
    quarters: [1, 1, 2, 3, 7, 7], hangar: [0, 5, 4, 6, 3], training: [3, 6, 4],
  };
  const occupied = new Set(P.map((p) => `${p.x},${p.y}`));
  const H2 = (a: number, b: number, c: number) => hash2(a, b, c);
  DECKS.forEach((d, di) => {
    const items = DECK_ITEMS[d.id];
    // anchors: furniture in this deck + a few wall-side spots; items cluster in 1–3s around them
    const anchors = P.filter((p) => p.solid && p.x >= d.x && p.x < d.x + d.w && p.y >= d.y && p.y < d.y + d.h).map((p) => ({ x: p.x, y: p.y + 1 }));
    const extra = 3 + s * 2;
    for (let k = 0; k < extra; k++) anchors.push({ x: d.x + Math.floor(H2(di, k, 11) * d.w), y: H2(di, k, 12) < 0.5 ? d.y : d.y + d.h - 1 });
    anchors.forEach((an, ai) => {
      const count = 1 + Math.floor(H2(di, ai, 13) * 3);
      for (let k = 0; k < count; k++) {
        const x = an.x + Math.floor(H2(ai, k, 14 + di) * 3) - 1, y = an.y + Math.floor(H2(k, ai, 15 + di) * 2);
        if (get(x, y) !== Cell.Floor || occupied.has(`${x},${y}`)) continue;
        occupied.add(`${x},${y}`);
        P.push({ kind: 'clutter', x, y, variant: items[Math.floor(H2(x, y, 16) * items.length)], solid: false });
      }
    });
  });

  const rooms: RoomInfo[] = DECKS.map((d, i) => ({
    id: i, kind: d.kind, templateId: `hub_${d.id}`, x: d.x, y: d.y, w: d.w, h: d.h, depth: 0, onMainPath: true,
    connections: [], intensity: 0, spawnPoints: [], markers: d.markers,
  }));
  return {
    w: W, h: H, cells, biome: 'hub', seed: 77, floorIndex: 0, rooms, doors: [], props: P,
    playerStart: { x: 40, y: 51 }, bossRoomId: null, exitRoomId: null, hubState: s,
  };
}

export const HUB_DECKS: Record<HubDeck, number> = Object.fromEntries(DECKS.map((d, i) => [d.id, i])) as Record<HubDeck, number>;
