/**
 * Default bindings, binding labels and conflict detection.
 * Keyboard bindings are KeyboardEvent.code strings plus 'Mouse0' (LMB), 'Mouse1' (MMB), 'Mouse2' (RMB).
 * Pad bindings are names from PAD_BUTTONS (standard Gamepad mapping order) plus the stick pseudo-bindings 'LS'/'RS'.
 */
import type { BindAction } from './types';

export type Keymap = Record<BindAction, string[]>;
export type Padmap = Record<BindAction, string[]>;

/** Index = standard Gamepad API button index. */
export const PAD_BUTTONS = [
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS', 'DUp', 'DDown', 'DLeft', 'DRight',
] as const;
export type PadButton = (typeof PAD_BUTTONS)[number];

export const BIND_ACTIONS: BindAction[] = [
  'moveUp', 'moveDown', 'moveLeft', 'moveRight', 'fire', 'altFire', 'dash', 'ability', 'melee', 'vent', 'interact', 'inventory', 'map', 'pause',
];

export const ACTION_LABEL: Record<BindAction, string> = {
  moveUp: 'Move Up', moveDown: 'Move Down', moveLeft: 'Move Left', moveRight: 'Move Right',
  fire: 'Fire', altFire: 'Alt-Fire', dash: 'Dash', ability: 'Ash Core', melee: 'Breaker Strike', vent: 'Vent', interact: 'Interact',
  inventory: 'Inventory', map: 'Map', pause: 'Pause',
};

export const DEFAULT_KEYMAP: Keymap = {
  moveUp: ['KeyW'], moveDown: ['KeyS'], moveLeft: ['KeyA'], moveRight: ['KeyD'],
  fire: ['Mouse0'], altFire: ['Mouse2'], dash: ['Space'], ability: ['KeyQ'], melee: ['KeyF'], vent: ['KeyR'],
  interact: ['KeyE'], inventory: ['Tab', 'KeyI'], map: ['KeyM'], pause: ['Escape'],
};

/** Movement on pad is the left stick ('LS' axis), aim is the right stick ('RS' axis). */
export const DEFAULT_PADMAP: Padmap = {
  moveUp: ['LS'], moveDown: ['LS'], moveLeft: ['LS'], moveRight: ['LS'],
  fire: ['RT'], altFire: ['LT'], dash: ['A'], ability: ['RB'], melee: ['B'], vent: ['X'], interact: ['Y'],
  inventory: ['Back'], map: ['DUp'], pause: ['Start'],
};

/** Actions whose bindings are fixed on a device (not shown as rebindable). */
export const PAD_FIXED: BindAction[] = ['moveUp', 'moveDown', 'moveLeft', 'moveRight'];
/** Keys reserved for UI and never bindable to gameplay (Escape stays on pause). */
export const RESERVED_KEYS = ['Escape'];

export function cloneMap<T extends Record<string, string[]>>(m: T): T {
  const o: Record<string, string[]> = {};
  for (const k of Object.keys(m)) o[k] = [...m[k]];
  return o as T;
}

export interface Conflict { binding: string; actions: BindAction[] }

/**
 * Bindings used by more than one action. On pad the four move actions all share 'LS' by design,
 * so identical stick bindings across the move group are ignored.
 */
export function findConflicts(map: Record<BindAction, string[]>): Conflict[] {
  const by = new Map<string, BindAction[]>();
  for (const a of BIND_ACTIONS) {
    for (const b of map[a] ?? []) {
      if (!by.has(b)) by.set(b, []);
      const list = by.get(b)!;
      if (!list.includes(a)) list.push(a);
    }
  }
  const out: Conflict[] = [];
  for (const [binding, actions] of by) {
    const nonMove = actions.filter((a) => !a.startsWith('move'));
    const isStickGroup = (binding === 'LS' || binding === 'RS') && nonMove.length === 0;
    if (actions.length > 1 && !isStickGroup) out.push({ binding, actions });
  }
  return out;
}

/** Actions that already use `binding`, excluding `except`. */
export function actionsUsing(map: Record<BindAction, string[]>, binding: string, except?: BindAction): BindAction[] {
  return BIND_ACTIONS.filter((a) => a !== except && (map[a] ?? []).includes(binding));
}

/**
 * Bind `binding` to `action` in slot `slot` (0 = primary, 1 = secondary). If another action uses it,
 * the two swap (the other action receives this action's previous binding in that slot, or loses it).
 * Returns the new map and the list of actions that were changed by the swap.
 */
export function rebind(
  map: Record<BindAction, string[]>, action: BindAction, binding: string, slot = 0,
): { map: Record<BindAction, string[]>; swapped: BindAction[] } {
  const next = cloneMap(map);
  const prev = next[action][slot];
  const others = actionsUsing(next, binding, action);
  for (const o of others) {
    const idx = next[o].indexOf(binding);
    if (prev && !next[o].includes(prev)) next[o][idx] = prev;
    else next[o].splice(idx, 1);
  }
  // avoid duplicates inside the same action
  const own = next[action].indexOf(binding);
  if (own >= 0 && own !== slot) next[action].splice(own, 1);
  if (slot >= next[action].length) next[action].push(binding);
  else next[action][slot] = binding;
  return { map: next, swapped: others };
}

const KEY_NAMES: Record<string, string> = {
  Space: 'SPACE', Escape: 'ESC', Tab: 'TAB', Enter: 'ENTER', Backspace: 'BKSP', ShiftLeft: 'SHIFT', ShiftRight: 'R-SHIFT',
  ControlLeft: 'CTRL', ControlRight: 'R-CTRL', AltLeft: 'ALT', AltRight: 'R-ALT', CapsLock: 'CAPS', MetaLeft: 'META',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=',
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
  Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', Mouse3: 'M4', Mouse4: 'M5', Delete: 'DEL', Insert: 'INS',
  Home: 'HOME', End: 'END', PageUp: 'PGUP', PageDown: 'PGDN',
};

/** Short cap label for a keyboard code ('KeyE' → 'E', 'Digit1' → '1', 'Space' → 'SPACE'). */
export function keyLabel(code: string): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'N' + code.slice(6);
  if (/^F\d+$/.test(code)) return code;
  return code.toUpperCase().slice(0, 6);
}

/** Label for a pad binding ('A', 'RB', 'LS', 'Start' → 'START'). */
export function padLabel(b: string): string {
  if (b === 'Start') return 'START';
  if (b === 'Back') return 'VIEW';
  if (b.startsWith('D')) return 'D-' + b.slice(1).toUpperCase();
  return b;
}
