/**
 * Player settings, persisted separately from the save (localStorage 'ashcircuit.settings').
 * settings.get() / settings.set(patch) / settings.onChange(cb). Versioned with migrations.
 */
import { BIND_ACTIONS, DEFAULT_KEYMAP, DEFAULT_PADMAP, cloneMap, type Keymap, type Padmap } from './keymap';

export const SETTINGS_KEY = 'ashcircuit.settings';
export const SETTINGS_VERSION = 2;

export type AudioBus = 'master' | 'music' | 'sfx' | 'ui' | 'ambience';
export const AUDIO_BUSES: AudioBus[] = ['master', 'music', 'sfx', 'ui', 'ambience'];

export interface Settings {
  version: number;
  volumes: Record<AudioBus, number>; // 0..1
  /** 0..1 multiplier on all camera shake / kick */
  screenShake: number;
  reduceFlashes: boolean;
  damageNumbers: boolean;
  textScale: 1 | 2;
  highContrastTelegraphs: boolean;
  /** 0..1 strength of pad aim assist (0 = off) */
  aimAssist: number;
  keymap: Keymap;
  padmap: Padmap;
}

export function defaultSettings(): Settings {
  return {
    version: SETTINGS_VERSION,
    volumes: { master: 0.8, music: 0.7, sfx: 0.8, ui: 0.7, ambience: 0.6 },
    screenShake: 1,
    reduceFlashes: false,
    damageNumbers: true,
    textScale: 1,
    highContrastTelegraphs: false,
    aimAssist: 0.5,
    keymap: cloneMap(DEFAULT_KEYMAP),
    padmap: cloneMap(DEFAULT_PADMAP),
  };
}

export interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem?(k: string): void }

const clamp01 = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(1, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

function sanitizeMap<T extends Record<string, string[]>>(raw: unknown, def: T): T {
  const out = cloneMap(def);
  if (raw && typeof raw === 'object') {
    for (const a of BIND_ACTIONS) {
      const v = (raw as Record<string, unknown>)[a];
      if (Array.isArray(v) && v.every((s) => typeof s === 'string')) (out as Record<string, string[]>)[a] = [...(v as string[])];
    }
  }
  return out;
}

/**
 * Migrate any older/partial settings object to the current version.
 * v0 (pre-release prototype): { volume: number, shake: boolean, flashes: boolean, bigText: boolean }
 * v1: same as v2 but screenShake was a boolean and aimAssist a boolean.
 */
export function migrateSettings(raw: unknown): Settings {
  const d = defaultSettings();
  if (!raw || typeof raw !== 'object') return d;
  const r = { ...(raw as Record<string, unknown>) };
  const ver = typeof r.version === 'number' ? r.version : 0;
  if (ver < 1) {
    if (typeof r.volume === 'number') r.volumes = { ...d.volumes, master: r.volume };
    if (typeof r.shake === 'boolean') r.screenShake = r.shake ? 1 : 0;
    if (typeof r.flashes === 'boolean') r.reduceFlashes = !r.flashes;
    if (typeof r.bigText === 'boolean') r.textScale = r.bigText ? 2 : 1;
  }
  if (ver < 2) {
    if (typeof r.screenShake === 'boolean') r.screenShake = r.screenShake ? 1 : 0;
    if (typeof r.aimAssist === 'boolean') r.aimAssist = r.aimAssist ? 0.5 : 0;
  }
  const vols = { ...d.volumes };
  if (r.volumes && typeof r.volumes === 'object') {
    for (const b of Object.keys(vols) as AudioBus[]) vols[b] = clamp01((r.volumes as Record<string, unknown>)[b], vols[b]);
  }
  return {
    version: SETTINGS_VERSION,
    volumes: vols,
    screenShake: clamp01(r.screenShake, d.screenShake),
    reduceFlashes: bool(r.reduceFlashes, d.reduceFlashes),
    damageNumbers: bool(r.damageNumbers, d.damageNumbers),
    textScale: r.textScale === 2 ? 2 : 1,
    highContrastTelegraphs: bool(r.highContrastTelegraphs, d.highContrastTelegraphs),
    aimAssist: clamp01(r.aimAssist, d.aimAssist),
    keymap: sanitizeMap(r.keymap, d.keymap),
    padmap: sanitizeMap(r.padmap, d.padmap),
  };
}

export type SettingsPatch = Partial<Omit<Settings, 'version' | 'volumes'>> & { volumes?: Partial<Record<AudioBus, number>> };
type Listener = (s: Readonly<Settings>, patch: SettingsPatch) => void;

export class SettingsStore {
  private cur: Settings;
  private listeners = new Set<Listener>();
  constructor(private storage: StorageLike | null, private key = SETTINGS_KEY) {
    this.cur = this.load();
  }

  private load(): Settings {
    if (!this.storage) return defaultSettings();
    try {
      const txt = this.storage.getItem(this.key);
      if (!txt) return defaultSettings();
      return migrateSettings(JSON.parse(txt));
    } catch {
      return defaultSettings();
    }
  }

  get(): Readonly<Settings> { return this.cur; }

  set(patch: SettingsPatch): void {
    const next: Settings = {
      ...this.cur, ...patch,
      volumes: { ...this.cur.volumes, ...(patch.volumes ?? {}) },
      keymap: patch.keymap ? cloneMap(patch.keymap) : this.cur.keymap,
      padmap: patch.padmap ? cloneMap(patch.padmap) : this.cur.padmap,
      version: SETTINGS_VERSION,
    } as Settings;
    this.cur = migrateSettings(next); // clamps & validates
    this.save();
    for (const l of this.listeners) l(this.cur, patch);
  }

  reset(part: 'all' | 'keymap' | 'padmap' = 'all'): void {
    const d = defaultSettings();
    if (part === 'all') this.set({ ...d });
    else if (part === 'keymap') this.set({ keymap: d.keymap });
    else this.set({ padmap: d.padmap });
  }

  onChange(cb: Listener): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private save() {
    if (!this.storage) return;
    try { this.storage.setItem(this.key, JSON.stringify(this.cur)); } catch { /* quota / private mode */ }
  }
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Global settings store used by the game and the UI. */
export const settings = new SettingsStore(defaultStorage());
