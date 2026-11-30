import { describe, expect, it } from 'vitest';
import { SettingsStore, defaultSettings, migrateSettings, SETTINGS_KEY } from '@/ui/settings';
import { DEFAULT_KEYMAP, DEFAULT_PADMAP, findConflicts, rebind } from '@/ui/keymap';

function mem() { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }; }

describe('settings', () => {
  it('defaults match the control scheme', () => {
    const d = defaultSettings();
    expect(d.keymap.fire).toEqual(['Mouse0']);
    expect(d.keymap.altFire).toEqual(['Mouse2']);
    expect(d.keymap.dash).toEqual(['Space']);
    expect(d.keymap.ability).toEqual(['KeyQ']);
    expect(d.keymap.melee).toEqual(['KeyF']);
    expect(d.keymap.vent).toEqual(['KeyR']);
    expect(d.keymap.interact).toEqual(['KeyE']);
    expect(d.keymap.inventory).toEqual(['Tab', 'KeyI']);
    expect(d.keymap.pause).toEqual(['Escape']);
    expect(d.padmap.fire).toEqual(['RT']);
    expect(d.padmap.dash).toEqual(['A']);
    expect(d.padmap.pause).toEqual(['Start']);
    expect(d.textScale).toBe(1);
  });
  it('persists and reloads', () => {
    const st = mem();
    const a = new SettingsStore(st);
    a.set({ screenShake: 0.3, volumes: { music: 0.1 }, textScale: 2 });
    expect(JSON.parse(st.m.get(SETTINGS_KEY)!).screenShake).toBe(0.3);
    const b = new SettingsStore(st);
    expect(b.get().screenShake).toBe(0.3);
    expect(b.get().volumes.music).toBe(0.1);
    expect(b.get().volumes.master).toBe(0.8);
    expect(b.get().textScale).toBe(2);
  });
  it('notifies listeners and clamps', () => {
    const s = new SettingsStore(null);
    let n = 0;
    s.onChange(() => n++);
    s.set({ screenShake: 5 });
    expect(n).toBe(1);
    expect(s.get().screenShake).toBe(1);
  });
  it('survives corrupt storage', () => {
    const st = mem();
    st.setItem(SETTINGS_KEY, '{not json');
    expect(new SettingsStore(st).get()).toEqual(defaultSettings());
  });
  it('migrates v0 and v1 data', () => {
    const v0 = migrateSettings({ volume: 0.4, shake: false, flashes: false, bigText: true });
    expect(v0.volumes.master).toBe(0.4);
    expect(v0.screenShake).toBe(0);
    expect(v0.reduceFlashes).toBe(true);
    expect(v0.textScale).toBe(2);
    const v1 = migrateSettings({ version: 1, screenShake: true, aimAssist: false, keymap: { dash: ['ShiftLeft'] } });
    expect(v1.screenShake).toBe(1);
    expect(v1.aimAssist).toBe(0);
    expect(v1.keymap.dash).toEqual(['ShiftLeft']);
    expect(v1.keymap.fire).toEqual(['Mouse0']);
  });
});

describe('keymap', () => {
  it('defaults have no conflicts (pad stick group allowed)', () => {
    expect(findConflicts(DEFAULT_KEYMAP)).toEqual([]);
    expect(findConflicts(DEFAULT_PADMAP)).toEqual([]);
  });
  it('detects conflicts', () => {
    const m = { ...DEFAULT_KEYMAP, dash: ['KeyE'] };
    const c = findConflicts(m);
    expect(c).toHaveLength(1);
    expect(c[0].binding).toBe('KeyE');
    expect(c[0].actions.sort()).toEqual(['dash', 'interact']);
  });
  it('rebind swaps the displaced binding', () => {
    const { map, swapped } = rebind(DEFAULT_KEYMAP, 'dash', 'KeyE');
    expect(swapped).toEqual(['interact']);
    expect(map.dash[0]).toBe('KeyE');
    expect(map.interact).toEqual(['Space']);
    expect(findConflicts(map)).toEqual([]);
    expect(DEFAULT_KEYMAP.dash).toEqual(['Space']);
  });
});

describe('legacy wave-1 keymap', () => {
  it('drops removed actions and fills new ones with defaults, keeping valid custom binds', () => {
    const s = migrateSettings({ version: 2, keymap: { light: ['Mouse0'], heavy: ['Mouse2'], special: ['KeyQ'], dash: ['ShiftLeft'], interact: ['KeyG'] }, padmap: { light: ['X'] } });
    expect((s.keymap as Record<string, unknown>).light).toBeUndefined();
    expect((s.keymap as Record<string, unknown>).heavy).toBeUndefined();
    expect(s.keymap.dash).toEqual(['ShiftLeft']);
    expect(s.keymap.interact).toEqual(['KeyG']);
    expect(s.keymap.vent).toEqual(['KeyR']);
    expect(s.keymap.fire).toEqual(['Mouse0']);
    expect(s.padmap.fire).toEqual(['RT']);
  });
  it('a persisted wave-1 blob loads without throwing', () => {
    const st = mem();
    st.setItem(SETTINGS_KEY, JSON.stringify({ version: 2, keymap: { light: ['Mouse0'], special: ['KeyQ', 'ShiftLeft'] } }));
    expect(new SettingsStore(st).get().keymap.ability).toEqual(['KeyQ']);
  });
});
