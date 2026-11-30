/**
 * Character sprite registry (owner: Character & VFX art).
 *
 *   getCharacterSheet('rook'|'rook@a1'|'rook@a2') -> player (armour tier 0..2); 'hunter' = alias of 'rook'
 *   getCharacterSheet('npc_maren' ...) -> hub NPCs     (src/art/characters/npcs)
 *   getCharacterSheet(<enemy id>)      -> enemies      (src/art/characters/enemies, enemy-art agent)
 *   getCharacterSheet(<boss id>)       -> bosses       (src/art/characters/bosses,  enemy-art agent)
 *
 * Sheets are baked lazily on first request and cached. Unknown names return a clearly marked
 * TEMP placeholder sheet (magenta-free, palette-only "?" block) so the build and the game never break.
 *
 * The enemy/boss modules are picked up through Vite's import.meta.glob (eager), which resolves to an
 * empty object when the file does not exist yet — so this registry compiles before and after the
 * enemy-art agent lands their index files.
 */
import type { BakedAnim, BakedSheet, Facing } from '@/shared/types';
import { PixelCanvas } from '@/art/core/pixel';
import { c } from '@/art/core/palette';
import { bakeHunterSheet, bakeRookSheet } from './hunter';
import { bakeNpcSheet, NPC_NAMES } from './npcs';
import { getGunSheet, GUN_ARCHES, type GunArch } from './hunter/guns';
export { getGunSheet, gunDirIndex, GUN_MUZZLE, GUN_ARCHES } from './hunter/guns';
export { ROOK_HAND_ANCHOR, ROOK_CORE_OFFSET } from './hunter';
export { getRookPreview } from './hunter/preview';
export { getWeaponIcon } from './hunter/guns';
export { getPortraitSheet, PORTRAIT_IDS } from './npcs/portraits';
import { getPortraitSheet, PORTRAIT_IDS } from './npcs/portraits';

type SheetGetter = (id: string) => BakedSheet | null;

const enemyMods = import.meta.glob('./enemies/index.ts', { eager: true }) as Record<string, { getEnemySheet?: SheetGetter; listEnemySheets?: () => string[] }>;
const bossMods = import.meta.glob('./bosses/index.ts', { eager: true }) as Record<string, { getBossSheet?: SheetGetter; listBossSheets?: () => string[] }>;

function enemyGetter(): SheetGetter | null {
  for (const m of Object.values(enemyMods)) if (typeof m.getEnemySheet === 'function') return m.getEnemySheet;
  return null;
}
function bossGetter(): SheetGetter | null {
  for (const m of Object.values(bossMods)) if (typeof m.getBossSheet === 'function') return m.getBossSheet;
  return null;
}

const cache = new Map<string, BakedSheet>();

/** Returns a baked sheet; never throws. Unknown ids get a TEMP placeholder (name prefixed 'TEMP:'). */
export function getCharacterSheet(name: string): BakedSheet {
  const hit = cache.get(name);
  if (hit) return hit;
  let sheet: BakedSheet | null = null;
  if (name === 'hunter') sheet = bakeHunterSheet();
  else if (name === 'rook' || name.startsWith('rook@a')) sheet = bakeRookSheet(name === 'rook' ? 0 : Math.max(0, Math.min(2, +name.slice(6) || 0)), name);
  else if (name.startsWith('npc_')) sheet = bakeNpcSheet(name);
  else if (name.startsWith('portrait_')) sheet = getPortraitSheet(name.slice(9));
  else if (name.startsWith('gun_')) { const [, a, t] = name.split('_'); if ((GUN_ARCHES as string[]).includes(a)) sheet = getGunSheet(a as GunArch, +(t?.slice(1) ?? 0) || 0); }
  if (!sheet) {
    const eg = enemyGetter();
    if (eg) { try { sheet = eg(name); } catch (e) { console.warn('[art] enemy sheet failed', name, e); } }
  }
  if (!sheet) {
    const bg = bossGetter();
    if (bg) { try { sheet = bg(name); } catch (e) { console.warn('[art] boss sheet failed', name, e); } }
  }
  if (!sheet) sheet = placeholderSheet(name);
  cache.set(name, sheet);
  return sheet;
}

/** All sheet names known to this registry (used by galleries). */
export function listCharacterSheets(): string[] {
  const out = ['rook', 'rook@a1', 'rook@a2', 'hunter', ...NPC_NAMES, ...PORTRAIT_IDS.map((i) => 'portrait_' + i)];
  for (const m of Object.values(enemyMods)) if (typeof m.listEnemySheets === 'function') out.push(...m.listEnemySheets());
  for (const m of Object.values(bossMods)) if (typeof m.listBossSheets === 'function') out.push(...m.listBossSheets());
  return out;
}

/** True when the sheet is a TEMP placeholder (unknown id). */
export function isPlaceholderSheet(s: BakedSheet): boolean { return s.name.startsWith('TEMP:'); }

// ------------------------------------------------------------------ TEMP placeholder
const PLACEHOLDER_KEYS = ['idle', 'move', 'run', 'windup', 'attack', 'recover', 'hit', 'death', 'dash', 'spawn'];

function placeholderSheet(name: string): BakedSheet {
  const size = 32;
  const mk = (phase: number): PixelCanvas => {
    const p = new PixelCanvas(size, size);
    // dim block body with a crimson "?" so it is obviously temp art
    p.ellipse(16, 29, 8, 2.5, c('ink', 0));
    p.rect(9, 9 - phase, 14, 18, c('steel', 1));
    p.rect(10, 10 - phase, 12, 2, c('steel', 2));
    const q = ['.###.', '#...#', '...#.', '..#..', '.....', '..#..'];
    q.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') p.px(14 + i, 12 + j - phase, c('crimson', 4)); }));
    p.outline(c('ink', 0));
    return p;
  };
  const anim = (loop: boolean): BakedAnim => ({
    frames: [mk(0).toCanvas(), mk(1).toCanvas()],
    durations: [300, 300],
    ox: 16, oy: 29, loop,
    events: { 1: 'active' },
  });
  const anims: BakedSheet['anims'] = {};
  for (const k of PLACEHOLDER_KEYS) {
    const a = anim(k !== 'death' && k !== 'hit');
    const f: Partial<Record<Facing, BakedAnim>> = { down: a, side: a, up: a };
    anims[k] = f;
  }
  return { name: 'TEMP:' + name, anims };
}
