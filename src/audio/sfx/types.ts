import type { Kit } from '../dsp/kit';

export interface Duck {
  /** attenuation applied to music + ambience (dB, negative) */
  db: number;
  hold: number;
  release: number;
}

export interface SfxDef {
  bus: 'sfx' | 'ui';
  /** render length in seconds (including tail) */
  dur: number;
  /** target loudness: max K-weighted 150 ms window, LUFS. Peak is capped at -1.5 dBFS after this. */
  level: number;
  /** optional per-variant level override (e.g. rarity tiers get louder) */
  levels?: number[];
  /** pre-rendered variants (seeded designs). Default 2. */
  variants?: number;
  /** max concurrent voices for this id (oldest stolen). Default 4. */
  max?: number;
  /** min seconds between starts of this id (extra requests dropped). Default 0.03. */
  gap?: number;
  /** runtime playback-rate jitter (fraction). Default 0.03. */
  pj?: number;
  /** runtime start-time jitter, seconds. Default 0.004 (0 for UI). */
  tj?: number;
  /** voice-steal priority: higher survives. Default 1. */
  priority?: number;
  duck?: Duck;
  /** positional (pan + distance) when opts.x/y given. Default true for 'sfx'. */
  spatial?: boolean;
  stereo?: boolean;
  /** 'random' (default, never the same twice in a row) or 'sequence' (ascending, resets after resetMs idle) */
  rr?: 'random' | 'sequence';
  resetMs?: number;
  /** opts.variant selects a design sub-type (e.g. pickup_item rarity). Default false. */
  explicit?: boolean;
  build(k: Kit, v: number): void;
}

export type SfxTable = Record<string, SfxDef>;
