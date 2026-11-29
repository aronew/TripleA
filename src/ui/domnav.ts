/**
 * DomNavSource — builds UINav from DOM keyboard/mouse events (gallery + optional engine use).
 * Directions auto-repeat (350 ms delay, 90 ms rate). Mouse coords map to logical 640×360 via the canvas rect.
 */
import type { UINav } from './types';
import { emptyNav } from './types';

const DIRS: Record<string, 'up' | 'down' | 'left' | 'right'> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
};

export class DomNavSource {
  private held = new Map<string, number>();
  private edges = new Set<string>();
  private raw: string | null = null;
  private mouse = { x: -1, y: -1, down: false, clicked: false, rightClicked: false, wheel: 0, moved: false };
  constructor(private canvas: HTMLCanvasElement, target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) { this.raw = e.code; this.edges.add(e.code); this.held.set(e.code, 0); }
    });
    target.addEventListener('keyup', (e) => this.held.delete(e.code));
    const pos = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = Math.floor(((e.clientX - r.left) / r.width) * 640);
      this.mouse.y = Math.floor(((e.clientY - r.top) / r.height) * 360);
    };
    canvas.addEventListener('mousemove', (e) => { pos(e); this.mouse.moved = true; });
    canvas.addEventListener('mousedown', (e) => { pos(e); if (e.button === 0) { this.mouse.down = true; this.mouse.clicked = true; } if (e.button === 2) this.mouse.rightClicked = true; });
    window.addEventListener('mouseup', () => (this.mouse.down = false));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); });
  }
  poll(dt: number): UINav {
    const n = emptyNav('kbm');
    for (const [code, t] of this.held) {
      const d = DIRS[code];
      const nt = t + dt;
      this.held.set(code, nt);
      if (d && t >= 0.35 && Math.floor((nt - 0.35) / 0.09) > Math.floor((t - 0.35) / 0.09)) n[d] = true;
    }
    for (const c of this.edges) {
      if (DIRS[c]) n[DIRS[c]] = true;
      if (c === 'Enter' || c === 'Space') n.confirm = true;
      if (c === 'Escape' || c === 'Backspace') n.back = true;
      if (c === 'KeyQ' || c === 'PageUp') n.tabL = true;
      if (c === 'KeyE' || c === 'PageDown') n.tabR = true;
      if (c === 'KeyX') n.alt = true;
    }
    n.rawKey = this.raw;
    n.mouse = { ...this.mouse };
    this.edges.clear();
    this.raw = null;
    this.mouse.clicked = false; this.mouse.rightClicked = false; this.mouse.wheel = 0; this.mouse.moved = false;
    return n;
  }
}
