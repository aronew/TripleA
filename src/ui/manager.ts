/**
 * UIManager — a stack of screens drawn into the 640×360 UI canvas.
 *   ui.update(dt, nav)   — only the top screen receives input
 *   ui.draw(ctx, frame?) — draws HUD (if given and not covered by an opaque screen) then the stack
 *   ui.push(screen) / ui.pop() / ui.replace(screen) / ui.clear()
 *   ui.drain()           — actions emitted since the last drain (or subscribe with ui.onAction)
 */
import { drawHUD } from './hud';
import type { Ctx2D, HudView, ScreenId, UIAction, UINav, UISfx } from './types';

export interface UIFrame { hud?: HudView | null }

export abstract class Screen<V = unknown> {
  abstract readonly id: ScreenId;
  /** opaque screens hide everything below them (and the HUD) */
  opaque = false;
  /** dim the world/HUD below with an ink veil */
  dimBelow = true;
  /** seconds since the screen was pushed */
  t = 0;
  /** seconds since pop() was requested (exit animation), or -1 */
  leaving = -1;
  manager: UIManager | null = null;
  constructor(public view: V) {}
  setView(v: V) { this.view = v; }
  /** exit animation length (s) */
  exitTime = 0.12;
  update(_dt: number, _nav: UINav): void {}
  abstract draw(ctx: Ctx2D): void;
  onEnter(): void {}
  onExit(): void {}
  emit(a: UIAction) { this.manager?.emit(a); }
  sfx(id: UISfx) { this.manager?.sfx(id); }
  /** close this screen (with exit animation) and emit a close action */
  close() {
    if (!this.manager) return;
    this.manager.remove(this);
    this.emit({ type: 'close', screen: this.id });
  }
  /** 0..1 eased enter progress */
  enter(dur = 0.18): number {
    const k = Math.min(1, this.t / dur);
    const e = 1 - (1 - k) * (1 - k) * (1 - k);
    if (this.leaving >= 0) return e * Math.max(0, 1 - this.leaving / this.exitTime);
    return e;
  }
}

export class UIManager {
  readonly stack: Screen[] = [];
  private leavingScreens: Screen[] = [];
  private queue: UIAction[] = [];
  private listeners = new Set<(a: UIAction) => void>();
  private sfxHandler: (id: UISfx) => void = () => {};
  time = 0;

  push(s: Screen) {
    s.manager = this;
    s.t = 0;
    s.leaving = -1;
    this.stack.push(s);
    s.onEnter();
  }

  /** pop the top screen (animated) */
  pop(): Screen | undefined {
    const s = this.stack[this.stack.length - 1];
    if (s) this.remove(s);
    return s;
  }

  remove(s: Screen) {
    const i = this.stack.indexOf(s);
    if (i < 0) return;
    this.stack.splice(i, 1);
    s.leaving = 0;
    s.onExit();
    this.leavingScreens.push(s);
  }

  replace(s: Screen) {
    this.pop();
    this.push(s);
  }

  clear() {
    while (this.stack.length) this.pop();
  }

  top(): Screen | undefined { return this.stack[this.stack.length - 1]; }
  has(id: ScreenId): boolean { return this.stack.some((s) => s.id === id); }
  find<T extends Screen>(id: ScreenId): T | undefined { return this.stack.find((s) => s.id === id) as T | undefined; }
  /** true while any screen is open (the game should pause world input) */
  get active(): boolean { return this.stack.length > 0; }

  emit(a: UIAction) {
    this.queue.push(a);
    for (const l of this.listeners) l(a);
  }
  drain(): UIAction[] {
    const q = this.queue;
    this.queue = [];
    return q;
  }
  onAction(cb: (a: UIAction) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  setSfxHandler(fn: (id: UISfx) => void) { this.sfxHandler = fn; }
  sfx(id: UISfx) { this.sfxHandler(id); }

  update(dt: number, nav: UINav) {
    this.time += dt;
    for (const s of this.stack) s.t += dt;
    for (const s of this.leavingScreens) s.leaving += dt;
    this.leavingScreens = this.leavingScreens.filter((s) => s.leaving < s.exitTime);
    const top = this.top();
    if (top) top.update(dt, nav);
  }

  draw(ctx: Ctx2D, frame: UIFrame = {}) {
    ctx.imageSmoothingEnabled = false;
    let first = 0;
    for (let i = this.stack.length - 1; i >= 0; i--) if (this.stack[i].opaque) { first = i; break; }
    const covered = this.stack.some((s) => s.opaque);
    if (frame.hud && !covered) drawHUD(ctx, frame.hud);
    const list = [...this.stack.slice(first), ...this.leavingScreens.filter((s) => this.stack.indexOf(s) < 0)];
    for (const s of list) {
      ctx.save();
      s.draw(ctx);
      ctx.restore();
    }
  }
}
