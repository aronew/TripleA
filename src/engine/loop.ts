/**
 * Fixed 60 Hz simulation with render interpolation, global hit-stop (in sim frames) and time-scale.
 * Time-scale slows the *rate* of fixed steps (dt stays exactly 1/60), so frame data stays deterministic
 * in ticks at any time-scale; interpolation keeps slow-mo smooth.
 */
import { SIM_HZ } from '../shared/types';

export const STEP = 1 / SIM_HZ;
export const STEP_MS = 1000 / SIM_HZ;
export const HITSTOP_CAP = 12;

export interface LoopHooks {
  /** frozen = true during hit-stop: only input buffering / real-time effects should run */
  step(dt: number, frozen: boolean): void;
  render(alpha: number, realDt: number): void;
}

export class GameLoop {
  /** user/dev time scale (lab 0.25/0.5/1) */
  timeScale = 1;
  /** temporary slow-mo (perfect dodge), multiplies timeScale; duration in real seconds */
  private slowScale = 1;
  private slowLeft = 0;
  hitstopFrames = 0;
  /** game clock in ms: advances only on non-frozen steps */
  gameMs = 0;
  frame = 0;
  private acc = 0;
  private last = 0;
  private running = false;
  private raf = 0;
  /** stats */
  fps = 60;
  frameMs = 0;
  stepMs = 0;
  renderMs = 0;
  private fpsAcc = 0; private fpsN = 0;
  paused = false;

  constructor(private hooks: LoopHooks) {}

  /** Request hit-stop; keeps the larger of current/new, capped. */
  hitstop(frames: number) { this.hitstopFrames = Math.min(HITSTOP_CAP, Math.max(this.hitstopFrames, Math.round(frames))); }
  slowmo(scale: number, realSeconds: number) { this.slowScale = Math.min(this.slowScale, scale); this.slowLeft = Math.max(this.slowLeft, realSeconds); }
  get effectiveScale() { return this.timeScale * this.slowScale; }
  get slowActive() { return this.slowLeft > 0; }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(tick);
      this.advance(now);
    };
    this.raf = requestAnimationFrame(tick);
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }

  /** One rAF frame. Exposed for probes that want to step manually. */
  advance(now: number) {
    const t0 = performance.now();
    let realDt = (now - this.last) / 1000;
    this.last = now;
    if (realDt > 0.1) realDt = 0.1;
    if (realDt < 0) realDt = 0;
    if (this.slowLeft > 0) { this.slowLeft -= realDt; if (this.slowLeft <= 0) { this.slowScale = 1; this.slowLeft = 0; } }
    if (!this.paused) this.acc += realDt * this.effectiveScale;
    let n = 0;
    while (this.acc >= STEP && n < 5) {
      this.acc -= STEP;
      this.stepOnce();
      n++;
    }
    if (n === 5) this.acc = Math.min(this.acc, STEP);
    const t1 = performance.now();
    this.hooks.render(this.hitstopFrames > 0 ? 1 : this.acc / STEP, realDt);
    const t2 = performance.now();
    this.stepMs = t1 - t0; this.renderMs = t2 - t1;
    this.fpsAcc += realDt; this.fpsN++;
    if (this.fpsAcc >= 0.5) { this.fps = this.fpsN / this.fpsAcc; this.frameMs = (this.fpsAcc / this.fpsN) * 1000; this.fpsAcc = 0; this.fpsN = 0; }
  }

  stepOnce() {
    const frozen = this.hitstopFrames > 0;
    if (frozen) this.hitstopFrames--;
    else { this.gameMs += STEP * 1000; this.frame++; }
    this.hooks.step(STEP, frozen);
  }
}
