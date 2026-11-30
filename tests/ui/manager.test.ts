import { describe, expect, it } from 'vitest';
import { Screen, UIManager } from '@/ui/manager';
import { emptyNav, type Ctx2D, type UINav } from '@/ui/types';

class S extends Screen<{ n: number }> {
  readonly id = 'pause' as const;
  updates = 0;
  override update(_dt: number, nav: UINav) { this.updates++; if (nav.confirm) this.emit({ type: 'pause.resume' }); if (nav.back) this.close(); }
  draw(_c: Ctx2D) {}
}

describe('UIManager', () => {
  it('push/pop and top-only input', () => {
    const ui = new UIManager();
    const a = new S({ n: 1 }), b = new S({ n: 2 });
    ui.push(a); ui.push(b);
    expect(ui.top()).toBe(b);
    ui.update(0.016, emptyNav());
    expect(a.updates).toBe(0);
    expect(b.updates).toBe(1);
    expect(ui.pop()).toBe(b);
    expect(ui.top()).toBe(a);
    expect(ui.active).toBe(true);
    ui.clear();
    expect(ui.active).toBe(false);
  });
  it('emits and drains actions, close emits close', () => {
    const ui = new UIManager();
    const seen: string[] = [];
    ui.onAction((x) => seen.push(x.type));
    ui.push(new S({ n: 1 }));
    ui.update(0.016, { ...emptyNav(), confirm: true });
    ui.update(0.016, { ...emptyNav(), back: true });
    expect(ui.drain().map((x) => x.type)).toEqual(['pause.resume', 'close']);
    expect(ui.drain()).toEqual([]);
    expect(seen).toEqual(['pause.resume', 'close']);
    expect(ui.active).toBe(false);
  });
  it('routes sfx', () => {
    const ui = new UIManager();
    const s: string[] = [];
    ui.setSfxHandler((id) => s.push(id));
    ui.sfx('ui_move');
    expect(s).toEqual(['ui_move']);
  });
});
