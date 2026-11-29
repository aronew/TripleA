/** Scales, chords and the Last Ember leitmotif (pure). */
export const MODES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  locrian: [0, 1, 3, 5, 6, 8, 10],
} as const;

export interface Key {
  /** midi of the tonic in a middle register (e.g. 62 = D4) */
  root: number;
  mode: readonly number[];
}

/** midi for scale degree d (0-based; negative / >6 wrap octaves). */
export function deg(key: Key, d: number): number {
  const n = key.mode.length;
  const o = Math.floor(d / n);
  const i = ((d % n) + n) % n;
  return key.root + o * 12 + key.mode[i];
}

/** Stacked-thirds chord on degree d within the mode. */
export function chordOf(key: Key, d: number, size = 3): number[] {
  const out: number[] = [];
  for (let i = 0; i < size; i++) out.push(deg(key, d + i * 2));
  return out;
}

/**
 * THE LAST EMBER — shared leitmotif. [scale degree, length in beats]. 4 bars of 4/4.
 * In D dorian: D F E D | A(low) C D E | A — G F E | D (held).
 * Rising minor third, a fall to the low fifth, then a climb that only resolves at the end:
 * "the station keeps its fire".
 */
export const LAST_EMBER_MOTIF: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [2, 1], [1, 1], [0, 1],
  [-3, 1.5], [-1, 0.5], [0, 1], [1, 1],
  [4, 2], [3, 0.5], [2, 0.5], [1, 1],
  [0, 4],
];

/** The motif's first two bars only (used for quotes in stings / boss tracks). */
export const MOTIF_HEAD = LAST_EMBER_MOTIF.slice(0, 8);

export function motifLengthBeats(m: ReadonlyArray<readonly [number, number]>): number {
  return m.reduce((s, [, b]) => s + b, 0);
}

export const smoothstep = (a: number, b: number, x: number) => {
  if (a === b) return x >= b ? 1 : 0;
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
