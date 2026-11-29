/**
 * Hub crew + rescued survivors (Direction v2). 48x48, origin at the feet (24, 42), facings 'down' and 'side' (right; mirror for left).
 * Anims: idle (4 frames loop), talk (4 frames loop). Built on the same Rig3D as Rook so the cast shares one style recipe:
 * rig body + coat skirt + hand-authored head maps + props (emissive where they glow).
 */
import type { BakedAnim, BakedSheet, Facing } from '@/shared/types';
import { c } from '@/art/core/palette';
import { Rig3D, FACING_YAW, type V3, type Mat } from '../hunter/rig3d';
import { ik } from '../hunter/body';

export const NPC_NAMES = ['npc_maren', 'npc_cinder', 'npc_ilo', 'npc_okoro', 'npc_juno', 'npc_survivor_a', 'npc_survivor_b', 'npc_survivor_c'];

type Ramp = [string, string, string];
interface NpcDef {
  coat: Ramp; coatInner?: Ramp; pants: Ramp; boots: Ramp; skin: Ramp; hair: Ramp;
  coatHem: number;          // hem height at the back (lower = longer coat)
  coatR: number;            // hem radius
  open?: number;
  bulk: number;             // torso width scale
  height: number;           // head height offset (+ taller)
  hunch?: number;
  head: { down: string[]; side: string[] };
  prop?: 'tablet' | 'forgeArm' | 'codex' | 'scanner' | 'wrench' | 'blanket' | 'pack' | 'cane';
}

const SK_L: Ramp = [c('bone', 3), c('bone', 4), c('bone', 5)];
const SK_D: Ramp = [c('bone', 1), c('bone', 2), c('bone', 3)];

/**
 * Head legend: d/s/S skin shadow/mid/light · k/h/H hair dark/mid/light · e eye (ink[1]) · m mouth (ink[2], talk frames only via 'M')
 * x scar (crimson[1]) · g goggles steel[2] · G goggle lens cyan[3] (emissive) · w beard bone[5] · W beard shade bone[4]
 * q/o/O hood dark/mid/light (uses coat ramp) · v hood void ink[1]
 */
const DEFS: Record<string, NpcDef> = {
  npc_maren: {
    coat: [c('teal', 1), c('teal', 2), c('teal', 3)], coatInner: [c('bone', 1), c('bone', 2), c('bone', 2)], pants: [c('ink', 1), c('ink', 2), c('ink', 3)], boots: [c('bone', 0), c('bone', 1), c('bone', 2)],
    skin: SK_L, hair: [c('ink', 1), c('ink', 3), c('ink', 4)], coatHem: 4, coatR: 6.4, open: 0.5, bulk: 1.1, height: 0,
    head: {
      down: ['..kkkk...', '.khHHhk..', 'khhhhhhk.', 'kdSsssdk.', '.SesSesd.', '.SsxssSd.', '..sMMsd..', '...dd....'],
      side: ['.kkkk....', 'khhHHk...', 'khhhhhk..', 'khhdSSs..', 'kkdSSes..', '.kxSSSSs.', '..dsMs...', '...dd....'],
    },
    prop: 'tablet',
  },
  npc_cinder: {
    coat: [c('bone', 0), c('bone', 1), c('bone', 2)], pants: [c('ink', 2), c('ink', 3), c('steel', 0)], boots: [c('steel', 0), c('steel', 1), c('steel', 2)],
    skin: SK_L, hair: [c('bone', 3), c('bone', 4), c('bone', 5)], coatHem: 6, coatR: 6.8, open: 0.0, bulk: 1.35, height: -1,
    head: {
      down: ['...sss...', '..SSsss..', '.gGgsgGg.', '.dSsssSd.', '.wWwwwWw.', '.wwMMwww.', '..wwwww..', '...www...'],
      side: ['..sss....', '.SSsss...', '.SsgGGg..', '.dSssss..', '.wwwwWs..', '.wwwMww..', '..wwww...', '...ww....'],
    },
    prop: 'forgeArm',
  },
  npc_ilo: {
    coat: [c('teal', 2), c('teal', 3), c('teal', 4)], coatInner: [c('ink', 2), c('ink', 3), c('ink', 3)], pants: [c('ink', 2), c('ink', 3), c('ink', 3)], boots: [c('ink', 2), c('ink', 3), c('ink', 4)],
    skin: SK_L, hair: [c('ink', 2), c('ink', 3), c('ink', 4)], coatHem: 1.2, coatR: 6.6, open: 0, bulk: 0.95, height: 1,
    head: {
      down: ['...oOo...', '..oOOoo..', '.oOoooqq.', '.oqvvvqq.', '.ovsSsvq.', '.oveMevq.', '..qvvvq..', '...qqq...'],
      side: ['..oOo....', '.oOOooq..', '.oOoooqq.', '.ooqqvvq.', '.oqqvSs..', '.oqqvMe..', '..qqqv...', '...qq....'],
    },
    prop: 'codex',
  },
  npc_okoro: {
    coat: [c('bone', 3), c('bone', 4), c('bone', 5)], coatInner: [c('teal', 1), c('teal', 2), c('teal', 2)], pants: [c('teal', 1), c('teal', 2), c('teal', 3)], boots: [c('ink', 2), c('ink', 3), c('ink', 4)],
    skin: SK_D, hair: [c('ink', 0), c('ink', 1), c('ink', 2)], coatHem: 3.5, coatR: 6.0, open: 0.55, bulk: 1.0, height: 0.5,
    head: {
      down: ['..kkkkk..', '.khhHhhk.', '.khhhhhk.', '.kdSssdk.', '..SesSe..', '..sssss..', '..dsMsd..', '...ddd...'],
      side: ['.kkkkk...', 'khhHhhk..', 'khhhhhSs.', 'khhdSSes.', '.kdSSSss.', '..dssMs..', '..dsss...', '...dd....'],
    },
    prop: 'scanner',
  },
  npc_juno: {
    coat: [c('ember', 1), c('ember', 2), c('ember', 3)], pants: [c('ember', 1), c('ember', 2), c('ember', 3)], boots: [c('ink', 2), c('ink', 3), c('steel', 0)],
    skin: SK_L, hair: [c('bone', 2), c('bone', 3), c('bone', 4)], coatHem: 9.5, coatR: 4.6, open: 0, bulk: 0.95, height: -0.5,
    head: {
      down: ['..hhhhh..', '.gGghGgg.', '.hhhhhhh.', '.kdSsSdk.', '..SesSe..', '..sssss..', '..dsMsd..', '...ddd...'],
      side: ['.hhhhh...', 'hhgGGgh..', 'hhhhhhSs.', 'hhkdSSes.', '.kdSSSss.', '..dssMs..', '..dsss...', '...dd....'],
    },
    prop: 'wrench',
  },
  npc_survivor_a: {
    coat: [c('bone', 1), c('bone', 2), c('bone', 3)], pants: [c('ink', 2), c('ink', 3), c('ink', 3)], boots: [c('bone', 0), c('bone', 1), c('bone', 1)],
    skin: SK_L, hair: [c('ember', 1), c('ember', 2), c('ember', 3)], coatHem: 3, coatR: 6.2, open: 0, bulk: 1.0, height: -1, hunch: 1.2,
    head: {
      down: ['..hhhhh..', '.hhHhhhh.', '.hhhhhhh.', '.hdSssdh.', '.hSesSeh.', '..sssss..', '..dsMsd..', '...ddd...'],
      side: ['.hhhhh...', 'hhHhhhh..', 'hhhhhhSs.', 'hhhdSSes.', 'hhdSSSss.', '.hdssMs..', '..dsss...', '...dd....'],
    },
    prop: 'blanket',
  },
  npc_survivor_b: {
    coat: [c('steel', 0), c('steel', 1), c('steel', 2)], pants: [c('bone', 1), c('bone', 2), c('bone', 2)], boots: [c('ink', 2), c('ink', 3), c('ink', 3)],
    skin: SK_D, hair: [c('ink', 1), c('ink', 2), c('ink', 3)], coatHem: 10, coatR: 4.6, open: 0, bulk: 0.9, height: -2,
    head: {
      down: ['...kkk...', '..khhhk..', '.khhHhhk.', '.kdSssdk.', '..SesSe..', '..sssss..', '..dsMsd..', '...ddd...'],
      side: ['..kkk....', '.khhhk...', 'khhHhhSs.', 'khhdSSes.', '.kdSSSss.', '..dssMs..', '..dsss...', '...dd....'],
    },
    prop: 'pack',
  },
  npc_survivor_c: {
    coat: [c('ink', 3), c('ink', 4), c('ink', 5)], pants: [c('bone', 0), c('bone', 1), c('bone', 2)], boots: [c('bone', 0), c('bone', 1), c('bone', 1)],
    skin: SK_L, hair: [c('steel', 2), c('steel', 3), c('steel', 4)], coatHem: 4, coatR: 5.8, open: 0.4, bulk: 1.0, height: -1.5, hunch: 2.2,
    head: {
      down: ['...hhh...', '..hHhhh..', '.hsssssh.', '.hdSssdh.', '..SesSe..', '..wwwww..', '..wwMww..', '...www...'],
      side: ['..hhh....', '.hHhhh...', 'hhhsssSs.', 'hhdSSSes.', '.hdSSwww.', '..dwwMw..', '..dwww...', '...ww....'],
    },
    prop: 'cane',
  },
};

interface NpcPose { bob: number; talk: boolean; gesture: number; sway: number; t: number }

function drawNpc(d: NpcDef, facing: Facing, pose: NpcPose) {
  const rig = new Rig3D(48, 48, 24, 42);
  rig.setYaw(FACING_YAW[facing]);
  const m = (x: Mat) => rig.addMat(x);
  const coat = m({ tones: d.coat, th: [0.1, 0.5, 2], inner: d.coatInner ?? d.coat, line: d.coat[0], fold: 4 });
  const pants = m({ tones: d.pants, line: c('ink', 1) });
  const boots = m({ tones: d.boots, line: c('ink', 1) });
  const sleeve = m({ tones: d.coat, th: [0.05, 0.5, 2], line: d.coat[0] });
  const skin = m({ tones: d.skin, line: d.skin[0] });
  const steel = m({ tones: [c('steel', 1), c('steel', 2), c('steel', 3)], line: c('steel', 0) });
  const ember = m({ tones: [c('ember', 4), c('ember', 5), c('ember', 6)], emissive: true });
  const cyan = m({ tones: [c('cyan', 3), c('cyan', 4), c('cyan', 5)], emissive: true });
  const bone = m({ tones: [c('bone', 1), c('bone', 2), c('bone', 3)], line: c('bone', 0) });

  const hunch = d.hunch ?? 0;
  const pel: V3 = [0, 0, 10.2 + pose.bob * 0.4];
  const chest: V3 = [hunch * 0.6, 0, 17 + pose.bob + d.height * 0.6 - hunch * 0.5];
  for (const s of [-1, 1]) {
    const hip: V3 = [0, s * 1.8 * d.bulk, pel[2]];
    const [knee, ank] = ik(hip, [s * 0.2, s * 2.0 * d.bulk, 1], 5.3, 5.0, [1, 0, 0]);
    rig.tube(hip, knee, 1.5, 1.35, pants, 1 + (s > 0 ? 1 : 0));
    rig.tube(knee, ank, 1.35, 1.3, boots, 1 + (s > 0 ? 1 : 0));
    rig.tube(ank, [ank[0] + 2, ank[1], 0.6], 1.2, 1.0, boots, 1 + (s > 0 ? 1 : 0));
  }
  rig.ellipsoid([chest[0] * 0.6 + 0.2, 0, 14], 2.6 * d.bulk, 3.3 * d.bulk, 4.6, coat, 3);
  rig.skirt({
    top: [chest[0] - 0.2, 0, chest[2] + 0.6], topR: 3.4 * d.bulk, hemR: d.coatR * d.bulk,
    hemU: (phi) => d.coatHem + 1.6 * (0.5 + 0.5 * Math.cos(phi)) + pose.bob * 0.3,
    trail: [0.2 * pose.sway, 0.3 * pose.sway], open: d.open, mat: coat, part: 4, curve: 1.5,
  });
  // arms
  const sh = (s: number): V3 => [chest[0], s * 3.5 * d.bulk, chest[2] - 0.6];
  const handFor = (s: number): V3 => {
    if (s < 0 && (d.prop === 'tablet' || d.prop === 'scanner')) return [3.2, -1.6, 12.4 + (pose.talk ? pose.gesture * 0.4 : 0)];
    if (s > 0 && pose.talk && d.prop !== 'cane') return [3.0 + pose.gesture, 3.4, 13 + pose.gesture * 1.6];
    if (s > 0 && d.prop === 'cane') return [3.0, 4.2, 9.6];
    if (d.prop === 'blanket') return [3.2, s * 1.2, 14.6];
    return [0.6, s * 4.4 * d.bulk, 10.8 + pose.bob * 0.5];
  };
  for (const s of [-1, 1]) {
    const hand = handFor(s);
    const [elb, wr] = ik(sh(s), hand, 4.4, 4.3, [-0.6, s, -0.6]);
    const forge = d.prop === 'forgeArm' && s > 0;
    rig.tube(sh(s), elb, forge ? 1.9 : 1.45, forge ? 1.7 : 1.3, forge ? steel : sleeve, 6 + (s > 0 ? 1 : 0));
    rig.tube(elb, wr, forge ? 1.7 : 1.3, forge ? 1.6 : 1.15, forge ? ember : sleeve, 6 + (s > 0 ? 1 : 0));
    rig.ellipsoid(wr, forge ? 1.6 : 1.1, forge ? 1.6 : 1.1, forge ? 1.6 : 1.1, forge ? steel : skin, 6 + (s > 0 ? 1 : 0));
  }
  // props
  const hl = handFor(-1), hr = handFor(1);
  switch (d.prop) {
    case 'tablet':
      rig.tube([hl[0] + 0.6, hl[1] - 0.6, hl[2] + 1.2], [hl[0] + 0.6, hl[1] + 1.6, hl[2] + 1.2], 1.3, 1.3, steel, 9);
      rig.mark([hl[0] + 1.8, hl[1] + 0.4, hl[2] + 1.4], c('cyan', 4), 9, 3, 3); rig.mark([hl[0] + 1.8, hl[1] + 1.2, hl[2] + 1.4], c('cyan', 3), 9, 3, 3);
      break;
    case 'scanner': rig.mark([hl[0] + 0.6, hl[1], hl[2] + 1.0], pose.t % 2 ? c('cyan', 5) : c('cyan', 3), 9, 3, 3); break;
    case 'wrench': rig.line3([hr[0], hr[1], hr[2]], [hr[0] + 0.6, hr[1] + 0.4, hr[2] - 6], c('steel', 2), steel, 9, 2, 0.5); rig.mark([hr[0] + 0.6, hr[1] + 0.4, hr[2] - 6.4], c('steel', 3), 9, 2, 2); break;
    case 'cane': rig.line3([hr[0], hr[1], hr[2]], [hr[0] + 1.6, hr[1] + 0.6, 0.2], c('bone', 2), bone, 9, 2, 0.5); break;
    case 'pack': rig.ellipsoid([chest[0] - 3.2, 0, chest[2] - 3], 1.8, 2.8, 3.2, bone, 9); break;
    case 'blanket': rig.skirt({ top: [chest[0], 0, chest[2] + 2.4], topR: 2.6, hemR: 5.4, hemU: () => 11 + pose.bob * 0.5, trail: [0, 0], mat: bone, part: 9 }); break;
    case 'forgeArm': rig.mark([hr[0] + 1.2, hr[1], hr[2] + 0.4], c('ember', 7), 9, 3, 3); break;
    case 'codex': {
      const cp: V3 = [2.6, -6.6, 19 + Math.sin(pose.t * Math.PI / 2) * 1.2];
      const [sx, sy, dd] = rig.project(cp);
      const book = ['bbbbb', 'bpgpb', 'bpppb', 'bbbbb'];
      rig.stamp(book, { b: c('teal', 2), p: c('bone', 4), g: [c('cyan', 5), 3] }, Math.round(sx) - 2, Math.round(sy) - 2, dd + 3, bone, 9);
      rig.splat(Math.round(sx), Math.round(sy) + 4, dd + 3, c('cyan', 2), cyan, 9, 3);
      break;
    }
  }
  // head
  const hp: V3 = [chest[0] + 0.4 + hunch * 0.6, 0, chest[2] + 4.4 + (pose.talk ? (pose.t % 2) * 0.4 : 0)];
  const [sx, sy, dd] = rig.project(hp);
  const map = facing === 'side' ? d.head.side : d.head.down;
  const mouthOpen = pose.talk && pose.t % 2 === 1;
  const legend: Record<string, string | [string, number]> = {
    d: d.skin[0], s: d.skin[1], S: d.skin[2], k: d.hair[0], h: d.hair[1], H: d.hair[2], e: [c('ink', 1), 2], x: c('crimson', 1),
    g: c('steel', 2), G: [c('cyan', 3), 3], w: c('bone', 5), W: c('bone', 4), q: d.coat[0], o: d.coat[1], O: d.coat[2], v: [c('ink', 1), 2],
    M: mouthOpen ? [c('ink', 1), 2] : d.skin[1],
  };
  rig.stamp(map, legend, Math.round(sx) - 4, Math.round(sy) - 5, dd + 4, skin, 8);
  rig.innerLines(2.0);
  rig.cleanup(1);
  return rig.toPixelCanvases({ shadow: { cx: 24, cy: 42.5, rx: 7 * d.bulk, ry: 2.5 } });
}

function bake(d: NpcDef, facing: Facing, talk: boolean): BakedAnim {
  const frames: HTMLCanvasElement[] = [], em: Array<HTMLCanvasElement | null> = [];
  const bobs = [0, 0, -1, -1];
  for (let i = 0; i < 4; i++) {
    const r = drawNpc(d, facing, { bob: bobs[i], talk, gesture: talk ? [0, 1, 0.4, 1.2][i] : 0, sway: Math.sin(i * Math.PI / 2), t: i });
    frames.push(r.body.toCanvas()); em.push(r.emissive ? r.emissive.toCanvas() : null);
  }
  return { frames, emissive: em, durations: talk ? [130, 130, 130, 130] : [220, 220, 220, 220], ox: 24, oy: 42, loop: true };
}

export function bakeNpcSheet(name: string): BakedSheet | null {
  const d = DEFS[name];
  if (!d) return null;
  const anims: BakedSheet['anims'] = {};
  for (const key of ['idle', 'talk']) {
    const per: Partial<Record<Facing, BakedAnim>> = {};
    for (const f of ['down', 'side'] as Facing[]) {
      let v: BakedAnim | null = null;
      Object.defineProperty(per, f, { enumerable: true, get: () => (v ??= bake(d, f, key === 'talk')) });
    }
    anims[key] = per;
  }
  return { name, anims };
}
