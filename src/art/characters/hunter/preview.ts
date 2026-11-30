/**
 * UI preview of Rook in a given loadout (Armory / Forge / equipment screens).
 * getRookPreview(armorTier, weaponArch, weaponTier, facing='down') -> 48x48 canvas: body+armour ('aim' frame 0) + gun layer
 * composited with the same rules the engine uses (gun at ROOK_HAND_ANCHOR, behind the body when aiming up), emissive merged in.
 * Scale it by an integer factor (nearest) in the UI.
 */
import type { Facing } from '@/shared/types';
import { makeCanvas } from '@/art/core/pixel';
import { bakeRookSheet, ROOK_HAND_ANCHOR } from './index';
import { getGunSheet, type GunArch } from './guns';

const AIM_FOR: Record<Facing, number> = { down: 4, downSide: 2, side: 0, upSide: 14, up: 12 };
const sheets = new Map<number, ReturnType<typeof bakeRookSheet>>();
const cache = new Map<string, HTMLCanvasElement>();

export function getRookPreview(armorTier = 0, weaponArch: GunArch | null = 'carbine', weaponTier = 0, facing: Facing = 'down'): HTMLCanvasElement {
  const key = `${armorTier}|${weaponArch}|${weaponTier}|${facing}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const t = Math.max(0, Math.min(2, armorTier));
  let sh = sheets.get(t);
  if (!sh) { sh = bakeRookSheet(t, t ? `rook@a${t}` : 'rook'); sheets.set(t, sh); }
  const body = sh.anims.aim[facing]!;
  const cv = makeCanvas(48, 48);
  const ctx = cv.getContext('2d')!;
  const drawGun = () => {
    if (!weaponArch) return;
    const ga = getGunSheet(weaponArch, weaponTier).anims['a' + AIM_FOR[facing]].side!;
    const anc = ROOK_HAND_ANCHOR[facing];
    const gx = body.ox + anc.x - ga.ox, gy = body.oy + anc.y - ga.oy;
    ctx.drawImage(ga.frames[0] as HTMLCanvasElement, gx, gy);
    if (ga.emissive?.[0]) ctx.drawImage(ga.emissive[0] as HTMLCanvasElement, gx, gy);
  };
  const behind = facing === 'up' || facing === 'upSide';
  if (behind) drawGun();
  ctx.drawImage(body.frames[0] as HTMLCanvasElement, 0, 0);
  if (body.emissive?.[0]) ctx.drawImage(body.emissive[0] as HTMLCanvasElement, 0, 0);
  if (!behind) drawGun();
  cache.set(key, cv);
  return cv;
}
