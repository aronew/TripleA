/**
 * ROOK (player) sheets. 48x48 frames, origin at the feet (24, 42), facings down/downSide/side/upSide/up ('side' faces right).
 * Sheet names: 'rook' (armour tier 0) · 'rook@a1' · 'rook@a2'. 'hunter' is an alias of 'rook' (engine compatibility).
 * The equipped gun is a separate overlay layer: see ./guns.ts (getGunSheet) and ROOK_HAND_ANCHOR.
 */
import type { BakedAnim, BakedSheet, Facing } from '@/shared/types';
import { drawHunter, ORIGIN_X, ORIGIN_Y } from './body';
import type { AnimDef } from './anims';
import { rookAnimDefs } from './rook';

export const HUNTER_FACINGS: Facing[] = ['down', 'downSide', 'side', 'upSide', 'up'];
export const ROOK_ARMOR_TIERS = [0, 1, 2];

/** Kept for compatibility (old lantern light). Rook's light is the Ash Core on the chest: use ROOK_CORE_OFFSET. */
export const HUNTER_LANTERN_OFFSET: Record<Facing, { x: number; y: number }> = {
  down: { x: 0, y: -15 }, downSide: { x: 2, y: -15 }, side: { x: 3, y: -15 }, upSide: { x: 1, y: -15 }, up: { x: 0, y: -15 },
};
export const ROOK_CORE_OFFSET = HUNTER_LANTERN_OFFSET;

/**
 * Where the engine draws the gun overlay pivot (the two-handed grip) relative to the feet origin, per facing ('side' = right;
 * mirror x for left). Draw the gun BEHIND the body when the aim points up (sin(aim) < -0.35), otherwise in front.
 */
export const ROOK_HAND_ANCHOR: Record<Facing, { x: number; y: number }> = {
  down: { x: -1, y: -11 }, downSide: { x: 2, y: -12 }, side: { x: 3, y: -13 }, upSide: { x: 2, y: -14 }, up: { x: 1, y: -15 },
};

export function bakeAnim(def: AnimDef, facing: Facing, weapon: string | null, armorTier = 0): BakedAnim {
  const frames: HTMLCanvasElement[] = [];
  const emissive: Array<HTMLCanvasElement | null> = [];
  const events: Record<number, string> = {};
  def.frames.forEach((f, i) => {
    const w = f.pose.showWeapon ? weapon : null;
    const { body, emissive: e } = drawHunter(f.pose, facing, { weapon: w, look: 'rook', armorTier });
    frames.push(body.toCanvas());
    emissive.push(e ? e.toCanvas() : null);
    if (f.event) events[i] = f.event;
  });
  return { frames, emissive, durations: def.frames.map((f) => f.ms), ox: ORIGIN_X, oy: ORIGIN_Y, loop: def.loop, events };
}

/** Lazily-baked Rook sheet for an armour tier: each anim/facing bakes on first access. */
export function bakeRookSheet(armorTier = 0, name = 'rook'): BakedSheet {
  const anims: BakedSheet['anims'] = {};
  for (const [key, def] of Object.entries(rookAnimDefs())) {
    const per: Partial<Record<Facing, BakedAnim>> = {};
    for (const f of HUNTER_FACINGS) {
      let cached: BakedAnim | null = null;
      Object.defineProperty(per, f, { enumerable: true, configurable: true, get: () => (cached ??= bakeAnim(def, f, key.startsWith('blade.') || key === 'melee' ? 'blade' : null, armorTier)) });
    }
    anims[key] = per;
  }
  return { name, anims };
}

/** compatibility */
export function bakeHunterSheet(): BakedSheet { return bakeRookSheet(0, 'hunter'); }
