/**
 * Input: keyboard + mouse + Gamepad API behind an action map with remapping, a 150 ms input buffer
 * measured in *game* time (so presses made during hit-stop are kept), and automatic device detection.
 */
export type Action =
  | 'up' | 'down' | 'left' | 'right'
  | 'fire' | 'alt' | 'melee' | 'heavy' | 'dash' | 'core' | 'vent' | 'interact'
  | 'inventory' | 'map' | 'pause'
  | 'devPanel' | 'devHitbox'
  | 'w1' | 'w2' | 'w3' | 'w4' | 'w5';
export type Device = 'kbm' | 'pad';

export const BUFFER_MS = 150;

export const DEFAULT_KEYMAP: Record<Action, string[]> = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  fire: ['Mouse0'], alt: ['Mouse2'], melee: ['KeyF'], heavy: [], dash: ['Space'], core: ['KeyQ'], vent: ['KeyR'],
  interact: ['KeyE'], inventory: ['Tab', 'KeyI'], map: ['KeyM'], pause: ['Escape'],
  devPanel: ['F1', 'Backquote'], devHitbox: ['F2'],
  w1: ['Digit1'], w2: ['Digit2'], w3: ['Digit3'], w4: ['Digit4'], w5: ['Digit5'],
};
/** Standard-mapping gamepad button indices. */
export const DEFAULT_PADMAP: Partial<Record<Action, number[]>> = {
  fire: [7], alt: [6], melee: [1], dash: [0], core: [5], vent: [2], interact: [3], pause: [9], inventory: [8], map: [],
  up: [12], down: [13], left: [14], right: [15],
};

/** Pure buffer: remembers the last press time per action; consumed within the window. Unit tested. */
export class InputBuffer {
  private t = new Map<string, number>();
  constructor(public windowMs = BUFFER_MS) {}
  push(a: string, now: number) { this.t.set(a, now); }
  has(a: string, now: number): boolean {
    const p = this.t.get(a);
    return p !== undefined && now - p <= this.windowMs;
  }
  consume(a: string, now: number): boolean {
    if (!this.has(a, now)) { this.t.delete(a); return false; }
    this.t.delete(a);
    return true;
  }
  clear(a?: string) { if (a) this.t.delete(a); else this.t.clear(); }
  age(a: string, now: number): number { const p = this.t.get(a); return p === undefined ? Infinity : now - p; }
}

const DEADZONE = 0.22;

export class Input {
  keymap: Record<Action, string[]> = structuredClone(DEFAULT_KEYMAP);
  padmap: Partial<Record<Action, number[]>> = structuredClone(DEFAULT_PADMAP);
  device: Device = 'kbm';
  /** mouse position in CSS pixels relative to the canvas element */
  mouseX = 0; mouseY = 0;
  mouseMovedAt = 0;
  readonly buffer = new InputBuffer();

  private rawHeld = new Set<string>();
  private pendingPress = new Set<string>();
  private pendingRelease = new Set<string>();
  private pressedNow = new Set<Action>();
  private releasedNow = new Set<Action>();
  private heldNow = new Set<Action>();
  private heldSince = new Map<Action, number>();
  private padPrev: boolean[] = [];
  private padAxes: number[] = [0, 0, 0, 0];
  /** set by tests / probes to drive the game without real devices */
  virtual = new Set<string>();
  enabled = true;
  onAnyKey: ((code: string) => void) | null = null;

  attach(el: HTMLElement) {
    const down = (code: string) => {
      if (!this.rawHeld.has(code)) this.pendingPress.add(code);
      this.rawHeld.add(code);
      this.device = 'kbm';
      this.onAnyKey?.(code);
    };
    const up = (code: string) => { this.rawHeld.delete(code); this.pendingRelease.add(code); };
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (['Tab', 'Space', 'F1', 'F2', 'Backquote', 'ArrowUp', 'ArrowDown', 'KeyF'].includes(e.code) || e.code.startsWith('Digit')) e.preventDefault();
      down(e.code);
    });
    window.addEventListener('keyup', (e) => up(e.code));
    window.addEventListener('blur', () => { for (const c of this.rawHeld) this.pendingRelease.add(c); this.rawHeld.clear(); });
    el.addEventListener('mousedown', (e) => { down('Mouse' + e.button); e.preventDefault(); });
    window.addEventListener('mouseup', (e) => up('Mouse' + e.button));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      const r = el.getBoundingClientRect();
      this.mouseX = e.clientX - r.left; this.mouseY = e.clientY - r.top;
      this.mouseMovedAt = performance.now();
      this.device = 'kbm';
    });
  }

  /** Apply a keymap from settings (partial; strings or arrays). */
  applyKeymap(km: Record<string, string | string[]> | undefined | null) {
    if (!km) return;
    for (const [a, v] of Object.entries(km)) {
      if (a in this.keymap) this.keymap[a as Action] = Array.isArray(v) ? [...v] : [v];
    }
  }
  applyPadmap(pm: Record<string, number | number[]> | undefined | null) {
    if (!pm) return;
    for (const [a, v] of Object.entries(pm)) this.padmap[a as Action] = Array.isArray(v) ? [...v] : [v];
  }

  private pollPad(): { pressed: Set<number>; held: Set<number> } {
    const pressed = new Set<number>(), held = new Set<number>();
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { pad = p; break; }
    if (!pad) { this.padAxes = [0, 0, 0, 0]; return { pressed, held }; }
    pad.buttons.forEach((b, i) => {
      const on = b.pressed || b.value > 0.5;
      if (on) held.add(i);
      if (on && !this.padPrev[i]) { pressed.add(i); this.device = 'pad'; }
      this.padPrev[i] = on;
    });
    this.padAxes = [pad.axes[0] ?? 0, pad.axes[1] ?? 0, pad.axes[2] ?? 0, pad.axes[3] ?? 0];
    if (this.padAxes.some((v) => Math.abs(v) > 0.5)) this.device = 'pad';
    return { pressed, held };
  }

  /** Call once per simulation step, before game logic. `now` = game time in ms. */
  beginStep(now: number) {
    const pad = this.pollPad();
    this.pressedNow.clear(); this.releasedNow.clear();
    const prevHeld = new Set(this.heldNow);
    this.heldNow.clear();
    for (const a of Object.keys(this.keymap) as Action[]) {
      const codes = this.keymap[a];
      const pbtn = this.padmap[a] ?? [];
      const isHeld = codes.some((c) => this.rawHeld.has(c) || this.virtual.has(c)) || pbtn.some((b) => pad.held.has(b));
      const wasPressed = codes.some((c) => this.pendingPress.has(c)) || pbtn.some((b) => pad.pressed.has(b));
      if (!this.enabled) continue;
      if (isHeld) this.heldNow.add(a);
      if (wasPressed || (isHeld && !prevHeld.has(a))) {
        this.pressedNow.add(a);
        this.buffer.push(a, now);
        this.heldSince.set(a, now);
      }
      if (prevHeld.has(a) && !isHeld) this.releasedNow.add(a);
      // tap pressed+released within one step: counts as press and release
      if (wasPressed && !isHeld) this.releasedNow.add(a);
    }
    this.pendingPress.clear(); this.pendingRelease.clear();
  }

  pressed(a: Action) { return this.pressedNow.has(a); }
  released(a: Action) { return this.releasedNow.has(a); }
  held(a: Action) { return this.heldNow.has(a); }
  heldMs(a: Action, now: number) { return this.heldNow.has(a) ? now - (this.heldSince.get(a) ?? now) : 0; }

  /** Movement vector, length <= 1. */
  move(): { x: number; y: number } {
    let x = 0, y = 0;
    if (this.held('left')) x -= 1;
    if (this.held('right')) x += 1;
    if (this.held('up')) y -= 1;
    if (this.held('down')) y += 1;
    const ax = this.padAxes[0], ay = this.padAxes[1];
    const al = Math.hypot(ax, ay);
    if (al > DEADZONE) {
      const m = Math.min(1, (al - DEADZONE) / (1 - DEADZONE));
      return { x: (ax / al) * m, y: (ay / al) * m };
    }
    const l = Math.hypot(x, y);
    return l > 0 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
  }

  /** Right-stick aim direction, or null when the stick is centred. */
  stickAim(): { x: number; y: number } | null {
    const x = this.padAxes[2], y = this.padAxes[3];
    const l = Math.hypot(x, y);
    return l > 0.35 ? { x: x / l, y: y / l } : null;
  }

  /** Glyph label for prompts, depending on the active device. */
  glyph(a: Action): string {
    if (this.device === 'pad') {
      const b = this.padmap[a]?.[0];
      return ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS', 'Up', 'Down', 'Left', 'Right'][b ?? -1] ?? '?';
    }
    const c = this.keymap[a]?.[0] ?? '?';
    return c === 'Mouse0' ? 'LMB' : c === 'Mouse2' ? 'RMB' : c.replace(/^Key|^Digit/, '');
  }
}
