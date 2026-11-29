/**
 * Save adapter: prefers systems save.ts (saveGame/loadGame) when it exists; otherwise versioned JSON in
 * localStorage under `ashcircuit.save.v1` (integration fallback). All access is try/catch-guarded.
 */
import type { SaveData } from '../../systems/types';
import { optional } from './deps';
import { newSave, SAVE_VERSION } from './persistence';

const KEY = `ashcircuit.save.v${SAVE_VERSION}`;
let mem: SaveData | null = null;

export function hasSave(): boolean {
  const sys = optional<() => boolean>('hasSave', '/src/systems/save.ts');
  if (sys) try { return sys(); } catch { /* fall through */ }
  try { return !!localStorage.getItem(KEY); } catch { return !!mem; }
}

export function loadSave(): SaveData | null {
  const sys = optional<() => SaveData | null>('loadGame', '/src/systems/save.ts');
  if (sys) try { const s = sys(); if (s) return s; } catch { /* fall through */ }
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return mem;
    const s = JSON.parse(raw) as SaveData;
    if (typeof s.version !== 'number' || s.version > SAVE_VERSION) return null;
    return { ...newSave(), ...s };
  } catch { return mem; }
}

export function writeSave(s: SaveData): void {
  s.updatedAt = Date.now();
  mem = s;
  const sys = optional<(s: SaveData) => void>('saveGame', '/src/systems/save.ts');
  if (sys) try { sys(s); return; } catch { /* fall through */ }
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable: in-memory only */ }
}

export function wipeSave(): void { mem = null; try { localStorage.removeItem(KEY); } catch { /* */ } }
