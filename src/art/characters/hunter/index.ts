/**
 * The Hunter (player) sheet. 48x48 frames, origin at the feet (24, 42), facings down/downSide/side/upSide/up.
 * Anim keys: idle, run, dash, hit, death, spawn, and per weapon <w>.idle|run|dash|hit|light1|light2|light3|heavyCharge|heavy|special.
 */
import type { BakedAnim, BakedSheet, Facing, WeaponArchetype } from '@/shared/types';
import { drawHunter, ORIGIN_X, ORIGIN_Y, type Pose } from './body';
import { idleFrames, runFrames, dashFrames, hitFrames, deathFrames, spawnFrames, type AnimDef } from './anims';
import { weaponAnims } from './attacks';

export const HUNTER_FACINGS: Facing[] = ['down', 'downSide', 'side', 'upSide', 'up'];
export const WEAPONS: WeaponArchetype[] = ['blade', 'glaive', 'maul', 'coil', 'fangs'];

/** Lantern position relative to the feet origin, per facing (for the engine's LightDef). side = facing right. */
export const HUNTER_LANTERN_OFFSET: Record<Facing, { x: number; y: number }> = {
  down: { x: -5, y: -9 }, downSide: { x: -2, y: -7 }, side: { x: 1, y: -6 }, upSide: { x: 5, y: -8 }, up: { x: 5, y: -10 },
};

export function bakeAnim(def: AnimDef, facing: Facing, weapon: WeaponArchetype | null): BakedAnim {
  const frames: HTMLCanvasElement[] = [];
  const emissive: Array<HTMLCanvasElement | null> = [];
  const events: Record<number, string> = {};
  def.frames.forEach((f, i) => {
    const { body, emissive: e } = drawHunter(f.pose, facing, { weapon });
    frames.push(body.toCanvas());
    emissive.push(e ? e.toCanvas() : null);
    if (f.event) events[i] = f.event;
  });
  return { frames, emissive, durations: def.frames.map((f) => f.ms), ox: ORIGIN_X, oy: ORIGIN_Y, loop: def.loop, events };
}

export function hunterAnimDefs(): Array<{ key: string; def: AnimDef; weapon: WeaponArchetype | null }> {
  const out: Array<{ key: string; def: AnimDef; weapon: WeaponArchetype | null }> = [
    { key: 'idle', def: idleFrames(), weapon: null },
    { key: 'run', def: runFrames(), weapon: null },
    { key: 'dash', def: dashFrames(), weapon: null },
    { key: 'hit', def: hitFrames(), weapon: null },
    { key: 'death', def: deathFrames(), weapon: null },
    { key: 'spawn', def: spawnFrames(), weapon: null },
  ];
  for (const w of WEAPONS) for (const [k, def] of Object.entries(weaponAnims(w))) out.push({ key: `${w}.${k}`, def, weapon: w });
  return out;
}

/** Lazily-baked sheet: each anim/facing is baked on first access (getter), so startup cost stays small. */
export function bakeHunterSheet(): BakedSheet {
  const anims: BakedSheet['anims'] = {};
  for (const { key, def, weapon } of hunterAnimDefs()) {
    const per: Partial<Record<Facing, BakedAnim>> = {};
    for (const f of HUNTER_FACINGS) {
      let cached: BakedAnim | null = null;
      Object.defineProperty(per, f, { enumerable: true, configurable: true, get: () => (cached ??= bakeAnim(def, f, weapon)) });
    }
    anims[key] = per;
  }
  return { name: 'hunter', anims };
}

export type { Pose };
