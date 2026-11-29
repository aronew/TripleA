/**
 * Save data: versioned JSON in injectable storage (localStorage by default), with migrations, FNV checksum,
 * backup slot fallback, and export/import strings.
 * Keys: `ashcircuit.save.v{N}` (primary) and `ashcircuit.save.v{N}.bak` (previous good save).
 */
import { STARTER_KIT } from '../data/items';
import { makeBasicItem } from './items';
import { emptyProgress, emptyLifetime } from './quests';
import { hashString } from './rng';
import type { SaveData } from './types';
import { emptyWallet } from './wallet';

export const SAVE_VERSION = 1;
export const saveKey = (v = SAVE_VERSION) => `ashcircuit.save.v${v}`;
export const backupKey = (v = SAVE_VERSION) => `${saveKey(v)}.bak`;

export interface KVStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** In-memory storage for tests / when localStorage is unavailable. */
export class MemoryStorage implements KVStorage {
  map = new Map<string, string>();
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

/** Thin adapter over window.localStorage; falls back to memory if unavailable or throwing. */
export function defaultStorage(): KVStorage {
  try {
    const ls = (globalThis as { localStorage?: KVStorage }).localStorage;
    if (ls) { ls.getItem('__probe'); return ls; }
  } catch { /* blocked */ }
  return new MemoryStorage();
}

export function newSave(now = 0): SaveData {
  return {
    version: SAVE_VERSION, createdAt: now, updatedAt: now,
    wallet: emptyWallet(),
    loadout: {
      weapon: makeBasicItem(STARTER_KIT.weapon, 'starter_weapon'),
      armor: makeBasicItem(STARTER_KIT.armor, 'starter_armor'),
      charm: null,
    },
    pack: [], stash: [], meta: {}, unlocks: [], blueprints: [],
    progress: emptyProgress(), core: {}, crew: [], counter: 1, activeRun: null,
  };
}

// ---------------------------------------------------------------- migrations

export interface Migration {
  from: number;
  to: number;
  migrate(data: any): any;
}

/**
 * v0 (pre-release prototype) shape:
 *   { version: 0, ash, cores, scrap?, equipped: ItemInstance[], stash: ItemInstance[], bossKills: string[], codex?: string[] }
 */
export const MIGRATIONS: Migration[] = [
  {
    from: 0, to: 1,
    migrate(d: any) {
      const s = newSave(d.createdAt ?? 0);
      s.wallet.ash = d.ash ?? 0;
      s.wallet.cores = d.cores ?? 0;
      s.wallet.scrap = d.scrap ?? 0;
      for (const it of d.equipped ?? []) if (it?.slot) (s.loadout as any)[it.slot] = { ...it, ilvl: it.ilvl ?? 1 };
      s.stash = (d.stash ?? []).slice(0, 40).map((it: any) => ({ ...it, ilvl: it.ilvl ?? 1 }));
      s.progress.lifetime = emptyLifetime();
      for (const b of d.bossKills ?? []) s.progress.lifetime.bossKills[b as 'crucible_saint'] = 1;
      s.progress.codex = d.codex ?? [];
      // v0 had no gate calibration: grant region unlocks for bosses already killed
      if ((d.bossKills ?? []).includes('crucible_saint')) s.unlocks.push('planet:ulun');
      if ((d.bossKills ?? []).includes('choir_engine')) s.unlocks.push('planet:verge');
      return s;
    },
  },
];

/** Fill fields missing from older/partial v1 data so loading never crashes on absent keys. */
function normalize(d: SaveData): SaveData {
  const base = newSave(d.createdAt ?? 0);
  return {
    ...base, ...d,
    wallet: { ...base.wallet, ...d.wallet, materials: { ...base.wallet.materials, ...d.wallet?.materials } },
    progress: {
      ...base.progress, ...d.progress,
      quests: { ...base.progress.quests, ...d.progress?.quests },
      lifetime: { ...base.progress.lifetime, ...d.progress?.lifetime },
    },
    core: d.core ?? {}, crew: d.crew ?? [],
  };
}

export function migrate(data: any): SaveData {
  let d = data;
  let v = typeof d?.version === 'number' ? d.version : 0;
  while (v < SAVE_VERSION) {
    const m = MIGRATIONS.find((x) => x.from === v);
    if (!m) throw new Error(`no migration from v${v}`);
    d = m.migrate(d);
    v = m.to;
    d.version = v;
  }
  if (v > SAVE_VERSION) throw new Error(`save from the future: v${v}`);
  return normalize(d as SaveData);
}

// ---------------------------------------------------------------- envelope + checksum

interface Envelope { v: number; sum: string; data: string }

export function checksum(json: string): string {
  return hashString(json).toString(16).padStart(8, '0');
}

export function encode(save: SaveData): string {
  const data = JSON.stringify(save);
  const env: Envelope = { v: save.version, sum: checksum(data), data };
  return JSON.stringify(env);
}

/** Decode + verify + migrate. Throws on any corruption. */
export function decode(raw: string): SaveData {
  const env = JSON.parse(raw) as Envelope;
  if (typeof env?.data !== 'string' || typeof env.sum !== 'string') throw new Error('bad envelope');
  if (checksum(env.data) !== env.sum) throw new Error('checksum mismatch');
  return migrate(JSON.parse(env.data));
}

export type LoadStatus = 'loaded' | 'recoveredBackup' | 'migrated' | 'fresh' | 'corruptReset';

export interface LoadResult { save: SaveData; status: LoadStatus; error?: string }

/**
 * Load order: primary → backup → legacy keys (older versions, migrated) → fresh save.
 * 'corruptReset' = data existed but nothing was readable (the corrupt raw string is kept under `<key>.corrupt`).
 */
export function loadSave(storage: KVStorage = defaultStorage(), now = 0): LoadResult {
  const primary = storage.getItem(saveKey());
  let err: string | undefined;
  if (primary) {
    try { return { save: decode(primary), status: 'loaded' }; } catch (e) { err = String(e); }
  }
  const bak = storage.getItem(backupKey());
  if (bak) {
    try {
      const s = decode(bak);
      if (primary) storage.setItem(`${saveKey()}.corrupt`, primary);
      storage.setItem(saveKey(), bak);
      return { save: s, status: 'recoveredBackup', error: err };
    } catch (e) { err = err ?? String(e); }
  }
  for (let v = SAVE_VERSION - 1; v >= 0; v--) {
    const legacy = storage.getItem(saveKey(v));
    if (!legacy) continue;
    try {
      let parsed: any;
      try { parsed = JSON.parse(legacy); } catch { continue; }
      const data = typeof parsed?.data === 'string' ? JSON.parse(parsed.data) : parsed;
      const s = migrate(data);
      writeSave(s, storage, now);
      return { save: s, status: 'migrated' };
    } catch (e) { err = err ?? String(e); }
  }
  if (primary || bak) {
    if (primary) storage.setItem(`${saveKey()}.corrupt`, primary);
    return { save: newSave(now), status: 'corruptReset', error: err };
  }
  return { save: newSave(now), status: 'fresh' };
}

/** Write: the previous primary (if it verifies) becomes the backup, then the new primary is written. */
export function writeSave(save: SaveData, storage: KVStorage = defaultStorage(), now = 0): SaveData {
  const s = { ...save, version: SAVE_VERSION, updatedAt: now };
  const prev = storage.getItem(saveKey());
  if (prev) {
    try { decode(prev); storage.setItem(backupKey(), prev); } catch { /* keep the old backup */ }
  }
  storage.setItem(saveKey(), encode(s));
  return s;
}

export function deleteSave(storage: KVStorage = defaultStorage()): void {
  storage.removeItem(saveKey());
  storage.removeItem(backupKey());
}

// ---------------------------------------------------------------- export / import

const EXPORT_PREFIX = 'ASHC1:';

function toBase64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
function fromBase64(b: string): string {
  const bin = atob(b);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function exportSave(save: SaveData): string {
  return EXPORT_PREFIX + toBase64(encode(save));
}

export function importSave(str: string): { ok: true; save: SaveData } | { ok: false; error: string } {
  try {
    const t = str.trim();
    if (!t.startsWith(EXPORT_PREFIX)) return { ok: false, error: 'not an Ash Circuit save string' };
    return { ok: true, save: decode(fromBase64(t.slice(EXPORT_PREFIX.length))) };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
