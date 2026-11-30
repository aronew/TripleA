/**
 * Bridge to character art (hunter-vfx exports). Call installArt() once at boot to plug real renders into the UI:
 *   - Rook gear preview (Armory/Forge/Hangar) via setRookRenderer, upscaled 2× nearest
 *   - weaponRender(item) / gunRender(arch, rarity) → 48 px renders for ItemView.render and HudView.gunRender
 *   - portraitFrame(id, mood, t) → animated 48×48 dialogue bust for DialogueView.portrait
 */
import { getPortraitSheet, getRookPreview, getWeaponIcon } from '@/art/characters';
import type { Rarity, WeaponArchetype } from '@/shared/types';
import { setRookRenderer } from './screens/items';
import type { ItemView } from './types';

type Gun = 'carbine' | 'scatter' | 'rail' | 'launcher' | 'arc';
const GUNS: Gun[] = ['carbine', 'scatter', 'rail', 'launcher', 'arc'];
const tierOf = (r: Rarity) => (r === 'common' || r === 'uncommon' ? 0 : r === 'rare' ? 1 : 2);

const cache = new Map<string, HTMLCanvasElement>();
function memo(key: string, f: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = cache.get(key);
  if (!c) { c = f(); cache.set(key, c); }
  return c;
}
export function scaled(src: HTMLCanvasElement, k: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width * k; c.height = src.height * k;
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  x.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** 48 px weapon render (albedo + emissive merged). Tier 1 (attachments + lit core) from rare upward. */
export function gunRender(arch: WeaponArchetype | undefined, rarity: Rarity = 'common'): HTMLCanvasElement | null {
  if (!arch || !GUNS.includes(arch as Gun)) return null;
  const t = Math.min(1, tierOf(rarity));
  return memo(`gun:${arch}:${t}`, () => {
    const { canvas, emissive } = getWeaponIcon(arch as Gun, t, 48);
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    const x = c.getContext('2d')!;
    x.drawImage(canvas, 0, 0);
    if (emissive) x.drawImage(emissive, 0, 0);
    return c;
  });
}

/** Attach real renders to item views (weapons only; armour/charms keep icons). */
export function withRender<T extends ItemView | null>(it: T): T {
  if (!it || it.slot !== 'weapon') return it;
  return { ...it, render: gunRender(it.archetype, it.rarity) } as T;
}

/** Animated dialogue bust. mood: neutral|talk|happy|angry|sad. t in seconds. */
export function portraitFrame(id: string, mood = 'neutral', t = 0): HTMLCanvasElement | null {
  const sh = getPortraitSheet(id);
  const a = sh?.anims[mood]?.side ?? sh?.anims.neutral?.side;
  if (!a) return null;
  const total = a.durations.reduce((p, d) => p + d, 0);
  let ms = (t * 1000) % Math.max(1, total);
  let i = 0;
  while (i < a.durations.length - 1 && ms >= a.durations[i]) { ms -= a.durations[i]; i++; }
  const f = a.frames[i] as HTMLCanvasElement;
  const e = a.emissive?.[i] as HTMLCanvasElement | null | undefined;
  if (!e) return f;
  return memo(`pt:${id}:${mood}:${i}`, () => {
    const c = document.createElement('canvas');
    c.width = f.width; c.height = f.height;
    const x = c.getContext('2d')!;
    x.drawImage(f, 0, 0); x.drawImage(e, 0, 0);
    return c;
  });
}

/** Plug the real layered Rook into the gear previews (drawn at integer scale by drawRookPreview). */
export function installArt() {
  setRookRenderer((armor, weapon) => {
    const at = armor ? (tierOf(armor.rarity) as 0 | 1 | 2) : 0;
    const arch = weapon?.archetype && GUNS.includes(weapon.archetype as Gun) ? (weapon.archetype as Gun) : null;
    const wt = weapon ? Math.min(1, tierOf(weapon.rarity)) : 0;
    return getRookPreview(at, arch, wt, 'down');
  });
}
