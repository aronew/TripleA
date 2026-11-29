/** Scene manager. Scenes are registered by id (title/hub/dungeon/lab + any later ones) with a factory. */
import type { Renderer } from './render/renderer';
import type { Input } from './input';
import type { GameLoop } from './loop';

export interface EngineContext {
  renderer: Renderer;
  input: Input;
  loop: GameLoop;
  scenes: SceneManager;
  params: URLSearchParams;
}

export interface Scene {
  readonly id: string;
  enter(ctx: EngineContext, params?: Record<string, unknown>): void | Promise<void>;
  exit?(): void;
  step(dt: number, frozen: boolean): void;
  render(alpha: number, realDt: number): void;
  /** optional debug info merged into window.__game */
  debug?(): Record<string, unknown>;
}

export type SceneFactory = () => Scene;

export class SceneManager {
  private factories = new Map<string, SceneFactory>();
  current: Scene | null = null;
  private ctx!: EngineContext;
  private loading = false;

  bind(ctx: EngineContext) { this.ctx = ctx; }
  register(id: string, f: SceneFactory) { this.factories.set(id, f); }
  has(id: string) { return this.factories.has(id); }
  ids() { return [...this.factories.keys()]; }

  async go(id: string, params?: Record<string, unknown>) {
    const f = this.factories.get(id);
    if (!f) throw new Error(`unknown scene '${id}' (registered: ${this.ids().join(', ')})`);
    this.loading = true;
    this.current?.exit?.();
    this.current = null;
    const s = f();
    await s.enter(this.ctx, params);
    this.current = s;
    this.loading = false;
  }
  step(dt: number, frozen: boolean) { if (!this.loading) this.current?.step(dt, frozen); }
  render(alpha: number, realDt: number) { if (!this.loading) this.current?.render(alpha, realDt); }
}
