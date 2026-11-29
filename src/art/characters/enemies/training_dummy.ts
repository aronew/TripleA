/**
 * training_dummy — lab target (48×48, origin 24,42). Scrap-metal effigy on an iron post:
 * riveted drum torso, pipe crossbar arms, bucket helm with a chalk target, rag strip.
 * idle sway, hit wobble (lean back, overshoot, settle), death collapse, rebuild (reverse).
 */
import type { BakedSheet } from '@/shared/types';
import { Frame, R, K, sEllipse, sCapsule, sPoly, finish, sideSheet, shatter, type AnimDef } from './lib';

const W = 48, OX = 24, OY = 42;
const IRON = R(['ink', 2], ['steel', 0], ['steel', 1]);
const POST = R(['ink', 1], ['ink', 3], ['bone', 1]);
const RAG = R(['bone', 1], ['bone', 2], ['bone', 3]);

function drawDummy(lean: number, rag = 0): Frame {
  const f = new Frame(W, W);
  const top = (dy: number) => 24 + lean * (OY - (OY - dy)) * 0; // unused helper guard
  void top;
  const tx = (y: number) => OX + lean * (OY - y) * 0.12; // post bends from the base
  f.part((L) => sPoly(L, [[OX - 6, OY], [OX - 5, OY - 3], [OX + 5, OY - 3], [OX + 6, OY]], POST, { bias: 0.1 }));
  f.part((L) => sCapsule(L, OX, OY - 3, tx(14), 14, 1.6, 1.4, POST));
  f.part((L) => sCapsule(L, tx(24) - 9, 22 + lean * 0.3, tx(24) + 9, 22 - lean * 0.3, 1.4, 1.4, IRON)); // crossbar
  const drum = f.part((L) => sEllipse(L, tx(26), 26, 6, 7, IRON, { bias: 0.05 }));
  for (const y of [22, 27, 31]) { const x = Math.round(tx(y)) - 3; if (drum.isSet(x, y)) f.a.px(x, y, K('steel', 3)); }
  f.part((L) => sPoly(L, [[tx(14) - 4, 11], [tx(14) + 4, 11], [tx(14) + 3.5, 18], [tx(14) - 3.5, 18]], IRON, { bias: 0.1 }));
  // chalk target on the drum (bone, not crimson: decoration)
  const cx = Math.round(tx(26)) + 1;
  for (const [dx, dy] of [[0, -2], [2, 0], [0, 2], [-2, 0], [0, 0]]) f.a.px(cx + dx, 26 + dy, K('bone', 4));
  f.part((L) => sPoly(L, [[tx(22) - 8, 23], [tx(22) - 6, 23], [tx(22) - 7 - rag, 31], [tx(22) - 9 - rag, 30]], RAG));
  // scrap crown of bent nails + hanging chain tag: gives the effigy character
  for (const dx of [-3, 0, 3]) f.part((L) => sCapsule(L, tx(11) + dx, 11, tx(8) + dx * 1.4, 7, 0.8, 0.5, IRON));
  f.part((L) => sCapsule(L, tx(22) + 8, 22, tx(22) + 8.5 + rag * 0.5, 29, 0.6, 0.6, POST));
  f.part((L) => sPoly(L, [[tx(22) + 7, 29], [tx(22) + 10, 29], [tx(22) + 10, 32], [tx(22) + 7, 32]], RAG));
  finish(f, { shadow: { cx: OX, cy: OY, rx: 8, ry: 2.5 } });
  return f;
}

export function bakeTrainingDummy(): BakedSheet {
  const idle: AnimDef = { frames: [drawDummy(0, 0), drawDummy(0.15, 1), drawDummy(0, 1), drawDummy(-0.15, 0)], dur: 200, loop: true };
  const hit: AnimDef = { frames: [-1.6, 1.0, -0.5, 0.2].map((l, i) => drawDummy(l, i % 2)), dur: [60, 80, 90, 110], loop: false };
  const base = drawDummy(-1);
  const parts = [0.1, 0.25, 0.4, 0.55, 0.7].map((t) => shatter(base, t, { seed: 5, cell: 5, cx: 24, cy: 22, groundY: OY + 1, power: 10, lift: 6, dissolveFrom: 0.99 }));
  const death: AnimDef = { frames: [drawDummy(-1.8), ...parts], dur: [80, 80, 90, 100, 120, 400], loop: false };
  const rebuild: AnimDef = { frames: [...parts].reverse().concat([drawDummy(0.4), drawDummy(0)]), dur: [120, 90, 80, 70, 60, 90, 120], loop: false };
  const still: AnimDef = { frames: [drawDummy(0)], dur: 200, loop: true };
  return sideSheet('training_dummy', OX, OY, { idle, hit, death, rebuild, move: still, windup: still, attack: still, recover: still });
}
