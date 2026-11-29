/**
 * Live WebAudio engine.
 * Graph: voices → sfx/ui buses ─┐
 *        music players → musicDuck → music bus ─┼→ master (glue comp → limiter → safety clip) → out
 *        ambience → ambDuck → ambience bus ─┘
 * SFX are pre-rendered at unlock (OfflineAudioContext, cached AudioBuffers); playback = buffer source + gain + filter + pan.
 */
import type { AudioBackend, PlayOpts, VoiceHandle } from './index';
import { warnOnce } from './index';
import type { BusId, TrackId } from './ids';
import { SFX_DEFS, resolveSfx, type SfxDef } from './sfx/defs';
import { renderSfx } from './sfx/render';
import { VoiceLimiter } from './voices';
import { hashStr, unit } from './rng';
import { buildMaster, buildMusicFx } from './fx';
import { TrackPlayer, type MusicFx } from './music/player';
import { AmbiencePlayer } from './ambience';
import { spatialize } from './spatial';

/** Render order: what combat needs first. */
const PRIORITY = ['ui_', 'carbine', 'step', 'dash', 'hit_', 'bullet', 'enemy_', 'kill', 'crit', 'player_', 'shell', 'scatter', 'rail', 'launcher', 'arc', 'overheat', 'vent'];

interface LiveVoice { src: AudioBufferSourceNode; gain: GainNode; id: string }

export class AudioEngine implements AudioBackend {
  readonly ctx: AudioContext;
  readonly buses: Record<BusId, GainNode>;
  private musicDuck: GainNode;
  private ambDuck: GainNode;
  private fx: MusicFx;
  readonly cache = new Map<string, AudioBuffer[]>();
  private pending = new Map<string, Promise<void>>();
  private limiter = new VoiceLimiter<LiveVoice>(40);
  private counters = new Map<string, { n: number; last: number; lastT: number }>();
  private lx = 0; ly = 0;
  private track: TrackPlayer | null = null;
  private trackId: TrackId | null = null;
  private intensity = 0;
  private amb: AmbiencePlayer | null = null;
  private duckUntil = 0; private duckDepth = 1;
  private timer: ReturnType<typeof setInterval>;
  /** debug: last played buffer (gallery visualisation) */
  lastBuffer: AudioBuffer | null = null;
  lastId = '';
  readonly analyser: AnalyserNode;

  constructor() {
    const AC: typeof AudioContext = (window as any).AudioContext ?? (window as any).webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });
    const c = this.ctx;
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 2048;
    const masterIn = buildMaster(c, this.analyser);
    this.analyser.connect(c.destination);
    const mk = (dest: AudioNode) => { const g = c.createGain(); g.connect(dest); return g; };
    const master = mk(masterIn);
    const music = mk(master), sfx = mk(master), ui = mk(master), ambience = mk(master);
    this.buses = { master, music, sfx, ui, ambience };
    this.musicDuck = mk(music);
    this.ambDuck = mk(ambience);
    this.fx = buildMusicFx(c, this.musicDuck);
    this.timer = setInterval(() => this.tick(), 25);
    void this.prerenderAll();
  }

  resume(): void { if (this.ctx.state !== 'running') void this.ctx.resume(); }

  private async prerenderAll(): Promise<void> {
    const ids = Object.keys(SFX_DEFS).sort((a, b) => rank(a) - rank(b));
    let i = 0;
    const worker = async () => { while (i < ids.length) await this.ensure(ids[i++]); };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  ensure(id: string): Promise<void> {
    if (this.cache.has(id)) return Promise.resolve();
    let p = this.pending.get(id);
    if (!p) {
      const def = SFX_DEFS[id];
      p = Promise.all(Array.from({ length: def.variants ?? 2 }, (_, v) => renderSfx(id, def, v, this.ctx.sampleRate)))
        .then((b) => void this.cache.set(id, b))
        .catch((e) => warnOnce(`render:${id}`, `render failed ${id}: ${e}`));
      this.pending.set(id, p);
    }
    return p;
  }

  private pickVariant(id: string, def: SfxDef, opts?: PlayOpts, forced?: number): number {
    const n = def.variants ?? 2;
    if (forced !== undefined) return Math.max(0, Math.min(n - 1, forced));
    if (def.explicit) return Math.max(0, Math.min(n - 1, opts?.variant ?? 0));
    if (opts?.variant !== undefined) return ((opts.variant % n) + n) % n;
    const st = this.counters.get(id) ?? { n: 0, last: -1, lastT: -1e9 };
    const now = this.ctx.currentTime;
    let v: number;
    if (def.rr === 'sequence') {
      v = now - st.lastT > (def.resetMs ?? 800) / 1000 ? 0 : (st.last + 1) % n;
    } else {
      v = Math.floor(unit(hashStr(id), st.n) * n);
      if (n > 1 && v === st.last) v = (v + 1) % n;
    }
    st.n++; st.last = v; st.lastT = now;
    this.counters.set(id, st);
    return v;
  }

  play(id: string, opts?: PlayOpts): VoiceHandle | null {
    const r = resolveSfx(id);
    if (!r) return null;
    const { def, base } = r;
    const bufs = this.cache.get(base);
    if (!bufs) {
      // not rendered yet: render now, play if it arrives within 150 ms
      const asked = this.ctx.currentTime;
      void this.ensure(base).then(() => { if (this.ctx.currentTime - asked < 0.15) this.play(id, opts); });
      return null;
    }
    const now = this.ctx.currentTime;
    if (!this.limiter.gate(base, now, def.gap ?? 0.03)) return null;
    const pri = def.priority ?? 1;
    const adm = this.limiter.admit(base, def.max ?? 4, now, pri);
    for (const s of adm.steal) fadeOut(s.handle, now, 0.03);
    if (!adm.ok) return null;
    const v = this.pickVariant(base, def, opts, r.variant);
    const buf = bufs[v];
    const c = this.ctx;
    const n = this.counters.get(base)?.n ?? 0;
    const h = hashStr(base);
    const pj = def.pj ?? 0.03;
    const rate = (opts?.pitch ?? 1) * (1 + (unit(h, n * 3 + 1) * 2 - 1) * pj);
    const gj = Math.pow(10, ((unit(h, n * 3 + 2) * 2 - 1) * 1.0) / 20);
    const tj = (def.tj ?? (def.bus === 'ui' ? 0 : 0.004)) * unit(h, n * 3 + 3);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = c.createGain();
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    const pan = c.createStereoPanner();
    let att = 1, cutoff = 18000 * (1 - 0.15 * unit(h, n * 3 + 4)), p = 0;
    if ((def.spatial ?? def.bus === 'sfx') && opts?.x !== undefined && opts?.y !== undefined) {
      const sp = spatialize(opts.x, opts.y, this.lx, this.ly);
      if (sp.gain <= 0.001) { return null; }
      att = sp.gain; cutoff = Math.min(cutoff, sp.cutoff); p = sp.pan;
    }
    gain.gain.value = (opts?.volume ?? 1) * gj * att;
    lp.frequency.value = cutoff;
    pan.pan.value = p;
    src.connect(lp).connect(gain).connect(pan).connect(this.buses[def.bus]);
    const t0 = now + tj;
    src.start(t0);
    const voice: LiveVoice = { src, gain, id: base };
    const end = t0 + buf.duration / rate;
    this.limiter.add(base, voice, t0, end, pri);
    src.onended = () => { this.limiter.releaseHandle(voice); try { pan.disconnect(); } catch { /* */ } };
    if (def.duck) this.duck(def.duck.db, def.duck.hold, def.duck.release);
    this.lastBuffer = buf; this.lastId = id;
    return { stop: (ms = 60) => fadeOut(voice, this.ctx.currentTime, ms / 1000) };
  }

  stop(id: string, fadeMs = 60): void {
    for (const v of this.limiter.byId(resolveSfx(id)?.base ?? id)) { fadeOut(v.handle, this.ctx.currentTime, fadeMs / 1000); this.limiter.remove(v); }
  }

  private duck(db: number, hold: number, release: number): void {
    const now = this.ctx.currentTime;
    const depth = Math.pow(10, db / 20);
    const active = now < this.duckUntil;
    const d = active ? Math.min(depth, this.duckDepth) : depth;
    this.duckDepth = d;
    this.duckUntil = Math.max(this.duckUntil, now + hold);
    for (const g of [this.musicDuck, this.ambDuck]) {
      const p = g.gain;
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
      p.setTargetAtTime(d, now, 0.012);
      p.setTargetAtTime(1, this.duckUntil, release / 3);
    }
  }

  setListener(x: number, y: number): void { this.lx = x; this.ly = y; }

  music(track: TrackId | null): void {
    if (track === this.trackId && this.track && !this.track.stopped) return;
    const now = this.ctx.currentTime;
    const sting = track === 'death' || track === 'victory';
    if (this.track) this.track.stop(now, sting ? 0.4 : 1.5);
    this.trackId = track;
    this.track = track ? new TrackPlayer(this.ctx, this.fx === null ? this.musicDuck : this.musicDuck, this.fx, track, now + 0.08, this.intensity, sting ? 0 : 1.2) : null;
  }

  setIntensity(v: number): void {
    this.intensity = v;
    this.track?.setIntensity(v, this.ctx.currentTime);
  }

  setBusVolume(bus: BusId, v: number): void {
    const p = this.buses[bus].gain;
    p.setTargetAtTime(v * v, this.ctx.currentTime, 0.03);
  }

  ambience(biome: string | null): void {
    if (this.amb?.id === biome) return;
    const now = this.ctx.currentTime;
    this.amb?.stop(now, 1.5);
    this.amb = biome ? new AmbiencePlayer(this.ctx, this.ambDuck, biome, now + 0.05) : null;
  }

  private tick(): void {
    if (this.ctx.state !== 'running') return;
    const ahead = this.ctx.currentTime + 0.3;
    this.track?.scheduleUntil(ahead);
    if (this.track && this.ctx.currentTime > this.track.endTime) this.track = null;
    this.amb?.scheduleUntil(ahead);
    this.limiter.prune(this.ctx.currentTime);
  }

  dispose(): void { clearInterval(this.timer); void this.ctx.close(); }
}

function rank(id: string): number { const i = PRIORITY.findIndex((p) => id.startsWith(p)); return i < 0 ? 99 : i; }

function fadeOut(v: LiveVoice, now: number, sec: number): void {
  try {
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setValueAtTime(v.gain.gain.value, now);
    v.gain.gain.linearRampToValueAtTime(0, now + sec);
    v.src.stop(now + sec + 0.01);
  } catch { /* already stopped */ }
}
