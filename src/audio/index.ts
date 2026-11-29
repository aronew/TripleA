/**
 * ASH CIRCUIT audio facade (contract: docs/ROSTER.md "Audio contract").
 *
 *   import { audio } from '@/audio';
 *   audio.unlock()  // on first user gesture
 *   audio.play('blade_light', { x, y })
 *
 * Every method is a safe no-op before unlock() and in non-browser environments (node tests).
 * Unknown ids / tracks / biomes warn once and do nothing.
 */
import { BUS_IDS, SFX_IDS, EXTRA_SFX_IDS, TRACK_IDS, AMBIENCE_IDS, type BusId, type TrackId } from './ids';

export * from './ids';

export interface PlayOpts {
  /** world px; omit for non-positional (UI / player-centred) sounds */
  x?: number;
  y?: number;
  /** playback-rate multiplier (1 = natural) */
  pitch?: number;
  /** linear gain multiplier (1 = designed level) */
  volume?: number;
  /** explicit variant / sub-type (e.g. pickup_item rarity 0..4). Omit for automatic round-robin. */
  variant?: number;
}

/** Returned by play(); callers may ignore it (contract says void). */
export interface VoiceHandle {
  stop(fadeMs?: number): void;
}

export interface AudioBackend {
  play(id: string, opts?: PlayOpts): VoiceHandle | null;
  stop(id: string, fadeMs?: number): void;
  setListener(x: number, y: number): void;
  music(track: TrackId | null): void;
  setIntensity(v: number): void;
  setBusVolume(bus: BusId, v: number): void;
  ambience(biome: string | null): void;
}

const warned = new Set<string>();
export function warnOnce(key: string, msg: string): void {
  if (warned.has(key)) return;
  warned.add(key);
  // eslint-disable-next-line no-console
  console.warn(`[audio] ${msg}`);
}

const SFX_SET = new Set<string>([...SFX_IDS, ...EXTRA_SFX_IDS]);
const TRACK_SET = new Set<string>(TRACK_IDS);
const BUS_SET = new Set<string>(BUS_IDS);
const AMB_SET = new Set<string>(AMBIENCE_IDS);

export function isBrowserAudio(): boolean {
  return typeof window !== 'undefined' && (typeof AudioContext !== 'undefined' || typeof (window as any).webkitAudioContext !== 'undefined');
}

class AudioFacade {
  private backend: AudioBackend | null = null;
  private loading: Promise<void> | null = null;
  // state remembered before unlock, applied once the backend exists
  private pending = {
    listener: { x: 0, y: 0 },
    track: null as TrackId | null,
    intensity: 0,
    biome: null as string | null,
    buses: {} as Partial<Record<BusId, number>>,
  };

  /** true once the WebAudio graph exists */
  get ready(): boolean {
    return this.backend !== null;
  }

  /** Call from the first user gesture (pointerdown/keydown). Idempotent. */
  unlock(): void {
    if (!isBrowserAudio()) return;
    if (this.backend) {
      (this.backend as any).resume?.();
      return;
    }
    if (this.loading) return;
    this.loading = import('./engine')
      .then(({ AudioEngine }) => {
        const eng = new AudioEngine();
        this.backend = eng;
        const p = this.pending;
        for (const [b, v] of Object.entries(p.buses)) eng.setBusVolume(b as BusId, v as number);
        eng.setListener(p.listener.x, p.listener.y);
        eng.setIntensity(p.intensity);
        if (p.track) eng.music(p.track);
        if (p.biome) eng.ambience(p.biome);
      })
      .catch((e) => {
        warnOnce('init', `audio init failed: ${e?.message ?? e}`);
      });
  }

  play(id: string, opts?: PlayOpts): VoiceHandle | null {
    if (!SFX_SET.has(id)) {
      warnOnce(`sfx:${id}`, `unknown sfx id "${id}"`);
      return null;
    }
    return this.backend ? this.backend.play(id, opts) : null;
  }

  /** Optional extra: stop all live voices of an id (e.g. a heavy charge released early). */
  stop(id: string, fadeMs = 60): void {
    this.backend?.stop(id, fadeMs);
  }

  setListener(x: number, y: number): void {
    this.pending.listener.x = x;
    this.pending.listener.y = y;
    this.backend?.setListener(x, y);
  }

  music(track: TrackId | null): void {
    if (track !== null && !TRACK_SET.has(track)) {
      warnOnce(`track:${track}`, `unknown music track "${track}"`);
      return;
    }
    this.pending.track = track;
    this.backend?.music(track);
  }

  setIntensity(v: number): void {
    const c = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
    this.pending.intensity = c;
    this.backend?.setIntensity(c);
  }

  setBusVolume(bus: BusId, v: number): void {
    if (!BUS_SET.has(bus)) {
      warnOnce(`bus:${bus}`, `unknown bus "${bus}"`);
      return;
    }
    const c = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
    this.pending.buses[bus] = c;
    this.backend?.setBusVolume(bus, c);
  }

  ambience(biome: string | null): void {
    if (biome !== null && !AMB_SET.has(biome)) {
      warnOnce(`amb:${biome}`, `no ambience for biome "${biome}"`);
      biome = null;
    }
    this.pending.biome = biome;
    this.backend?.ambience(biome);
  }

  /** Debug/gallery access to the live engine (null before unlock). */
  get engine(): AudioBackend | null {
    return this.backend;
  }

  /** Resolves when the engine has been created (after unlock()). */
  whenReady(): Promise<void> {
    return this.loading ?? Promise.resolve();
  }
}

export const audio = new AudioFacade();
export type { AudioFacade };
