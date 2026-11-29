/** Small math helpers shared by engine + game. World: +y down, angle 0 = +x, PI/2 = +y. */
export const TAU = Math.PI * 2;

export interface Vec2 { x: number; y: number }

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const len = (x: number, y: number) => Math.sqrt(x * x + y * y);
export const dist = (ax: number, ay: number, bx: number, by: number) => len(bx - ax, by - ay);
export const dist2 = (ax: number, ay: number, bx: number, by: number) => (bx - ax) ** 2 + (by - ay) ** 2;

/** Wrap angle to (-PI, PI]. */
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}
export const angleDiff = (a: number, b: number) => wrapAngle(b - a);

/** Frame-rate independent exponential approach: returns factor for one step. */
export const expK = (k: number, dt: number) => 1 - Math.exp(-k * dt);

export function normalize(x: number, y: number): Vec2 {
  const l = len(x, y);
  return l > 1e-9 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}

/** Ease helpers */
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
export const easeInCubic = (t: number) => t * t * t;
export const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t);

/** Hex 0xRRGGBB -> [r,g,b] 0..1 */
export function hexRgb(c: number): [number, number, number] {
  return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
}
export function cssToNum(css: string): number { return parseInt(css.slice(1), 16); }
