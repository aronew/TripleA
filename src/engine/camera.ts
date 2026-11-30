/**
 * Camera: smooth follow with aim look-ahead, directional kick (spring) and trauma shake.
 * x/y is the CENTRE in world px (float). Kick + shake are scaled by `shakeScale` (settings.screenShake).
 */
import { LOGICAL_W, LOGICAL_H } from '../shared/types';
import { expK } from './math';

export class Camera {
  x = 0; y = 0;
  tx = 0; ty = 0;
  private kx = 0; private ky = 0; private kvx = 0; private kvy = 0;
  private trauma = 0;
  private t = 0;
  shakeScale = 1;
  followK = 9;
  bounds: { x0: number; y0: number; x1: number; y1: number } | null = null;
  /** framing subject (e.g. a boss): keep [top..bottom] below `topInset` px of HUD band while the follow target stays visible */
  subject: { top: number; bottom: number } | null = null;
  topInset = 46;

  snap(x: number, y: number) { this.x = this.tx = x; this.y = this.ty = y; }
  follow(x: number, y: number) { this.tx = x; this.ty = y; }

  /** Directional kick in px along (dx,dy) direction. */
  kick(dx: number, dy: number, px: number) {
    const l = Math.hypot(dx, dy) || 1;
    const s = px * this.shakeScale;
    this.kvx += (dx / l) * s * 28;
    this.kvy += (dy / l) * s * 28;
  }
  /** Shake: amount 0..1 trauma (heavy/explosive only). */
  shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount * this.shakeScale); }

  /** Real-time update (runs during hit-stop too, so kick/shake read even when frozen). */
  update(realDt: number) {
    this.t += realDt;
    this.x += (this.tx - this.x) * expK(this.followK, realDt);
    this.y += (this.ty - this.y) * expK(this.followK, realDt);
    if (this.subject) {
      // raise the view until the subject's top clears the HUD band, but never push the follow target off the bottom edge
      const want = this.subject.top - this.topInset - 6 + LOGICAL_H / 2;
      const floorY = this.ty - LOGICAL_H / 2 + 28;
      const goal = Math.max(Math.min(this.y, want), floorY);
      this.y += (goal - this.y) * expK(12, realDt);
    }
    if (this.bounds) {
      const hw = LOGICAL_W / 2, hh = LOGICAL_H / 2, b = this.bounds;
      this.x = b.x1 - b.x0 < LOGICAL_W ? (b.x0 + b.x1) / 2 : Math.max(b.x0 + hw, Math.min(b.x1 - hw, this.x));
      this.y = b.y1 - b.y0 < LOGICAL_H ? (b.y0 + b.y1) / 2 : Math.max(b.y0 + hh, Math.min(b.y1 - hh, this.y));
    }
    // critically-damped-ish spring for kick
    // stiff spring: integrate in fixed 1/240 s substeps (semi-implicit) so long frames on slow machines can't blow it up
    const k = 520, d = 34;
    let left = Math.min(realDt, 0.1);
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 240);
      this.kvx += (-k * this.kx - d * this.kvx) * h; this.kvy += (-k * this.ky - d * this.kvy) * h;
      this.kx += this.kvx * h; this.ky += this.kvy * h;
      left -= h;
    }
    const km = Math.hypot(this.kx, this.ky);
    if (km > 10) { this.kx *= 10 / km; this.ky *= 10 / km; }
    this.trauma = Math.max(0, this.trauma - realDt * 2.2);
  }

  get shakeOffset(): { x: number; y: number } {
    const s = this.trauma * this.trauma * 5;
    if (s < 0.01) return { x: 0, y: 0 };
    const t = this.t * 60;
    return { x: s * (Math.sin(t * 1.7) * 0.6 + Math.sin(t * 3.1 + 1) * 0.4), y: s * (Math.sin(t * 2.3 + 2) * 0.6 + Math.sin(t * 3.7) * 0.4) };
  }

  /** Top-left of the view in world px (float, includes kick + shake). */
  view(): { x: number; y: number } {
    const sh = this.shakeOffset;
    return { x: this.x - LOGICAL_W / 2 + this.kx + sh.x, y: this.y - LOGICAL_H / 2 + this.ky + sh.y };
  }
  inView(x: number, y: number, margin = 0): boolean {
    const v = this.view();
    return x >= v.x + margin && x <= v.x + LOGICAL_W - margin && y >= v.y + margin && y <= v.y + LOGICAL_H - margin;
  }
}
