/**
 * Atmosphere layer (env request; benchmark: REPLACED / The Last Night):
 *  - drifting haze/dust motes in view (pooled, ~70), 1 px, dim cool; they warm to ember and brighten near warm lights
 *  - additive light shafts under strong warm map lights (max 2, two stepped bands, slow sway; static if reduceFlashes)
 * Budget: ~44 quads per frame (measured: the first 70-mote / 4×4-band version cost ~17 fps on software GL) on the default pipeline. Emissive bloom stays a ?perf=high feature (one extra pass).
 */
import type { Renderer } from '../engine/render/renderer';
import { Layer } from '../engine/render/renderer';
import { LOGICAL_W, LOGICAL_H, type LightDef } from '../shared/types';
import { Rng } from '../engine/rng';

interface Mote { x: number; y: number; vx: number; vy: number; ph: number; size: number }

const warm = (c: number) => { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255; return r > b + 40 && r > 120; };

export class Atmosphere {
  private motes: Mote[] = [];
  private rng = new Rng(4242);
  private shafts: LightDef[] = [];
  private warmLights: LightDef[] = [];
  t = 0;
  enabled = true;
  count = 40;

  constructor(lights: LightDef[]) {
    this.warmLights = lights.filter((l) => warm(l.color));
    this.shafts = this.warmLights.filter((l) => l.radius >= 70 && l.intensity >= 0.45).sort((a, b) => b.intensity - a.intensity).slice(0, 2);
  }

  update(dt: number, viewX: number, viewY: number) {
    this.t += dt;
    while (this.motes.length < this.count) this.motes.push({ x: viewX + this.rng.range(0, LOGICAL_W), y: viewY + this.rng.range(0, LOGICAL_H), vx: this.rng.range(2, 7), vy: this.rng.range(-3, 1), ph: this.rng.range(0, 6.28), size: this.rng.chance(0.15) ? 2 : 1 });
    for (const m of this.motes) {
      m.x += (m.vx + Math.sin(this.t * 0.7 + m.ph) * 3) * dt;
      m.y += (m.vy + Math.cos(this.t * 0.5 + m.ph) * 2) * dt;
      // wrap inside the view so density stays constant while the camera moves
      if (m.x < viewX - 4) m.x += LOGICAL_W + 8; else if (m.x > viewX + LOGICAL_W + 4) m.x -= LOGICAL_W + 8;
      if (m.y < viewY - 4) m.y += LOGICAL_H + 8; else if (m.y > viewY + LOGICAL_H + 4) m.y -= LOGICAL_H + 8;
    }
  }

  draw(R: Renderer, reduceFlashes: boolean) {
    if (!this.enabled) return;
    // light shafts: a stack of 4 widening, fading additive bands angled down-right from the light (upper-left light convention)
    for (const L of this.shafts) {
      const sway = reduceFlashes ? 0 : Math.sin(this.t * 0.4 + L.x) * 0.04;
      const ang = 1.15 + sway;
      const len = L.radius * 1.6;
      for (let k = 0; k < 2; k++) {
        const w = 8 + k * 10, a = 0.07 - k * 0.025;
        R.drawRect(L.x - len / 2 + Math.cos(ang) * len / 2, L.y - w / 2 + Math.sin(ang) * len / 2, len, w, L.color, { rot: ang, layer: Layer.Over, additive: true, alpha: a * L.intensity });
      }
    }
    // dust motes: cool and dim by default; within a warm light they warm to ember and brighten with proximity
    for (const m of this.motes) {
      let heat = 0;
      for (const L of this.warmLights) { const d = Math.hypot(m.x - L.x, m.y - L.y); if (d < L.radius) heat = Math.max(heat, (1 - d / L.radius) * L.intensity); }
      const tw = 0.6 + 0.4 * Math.sin(this.t * 2 + m.ph * 3);
      const col = heat > 0.15 ? (heat > 0.5 ? 0xffb45c : 0xcf5114) : 0x6c84a6;
      R.drawRect(m.x, m.y, m.size, m.size, col, { layer: Layer.Over, additive: true, alpha: (0.18 + heat * 0.7) * tw });
    }
  }
}
