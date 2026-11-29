/** Offline renders for the gallery + tools/audio-render.mjs (measurement harness). */
import { SFX_DEFS } from './sfx/defs';
import { renderSfx } from './sfx/render';
import { buildMaster, buildMusicFx } from './fx';
import { TrackPlayer } from './music/player';
import { AmbiencePlayer } from './ambience';

export async function offlineSfx(id: string, variant = 0, sr = 48000): Promise<AudioBuffer> {
  return renderSfx(id, SFX_DEFS[id], variant, sr);
}

/** Music through the real music fx + master chain. */
export async function offlineMusic(track: string, intensity: number, secs = 30, sr = 44100): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(secs * sr), sr);
  const master = buildMaster(ctx, ctx.destination);
  const bus = ctx.createGain(); bus.connect(master);
  const fx = buildMusicFx(ctx, bus);
  const p = new TrackPlayer(ctx, bus, fx, track, 0.05, intensity);
  p.scheduleUntil(secs);
  return ctx.startRendering();
}

export async function offlineAmbience(id: string, secs = 20, sr = 44100): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(secs * sr), sr);
  const master = buildMaster(ctx, ctx.destination);
  const a = new AmbiencePlayer(ctx, master, id, 0, 0.5);
  a.scheduleUntil(secs);
  return ctx.startRendering();
}

/** Combat stress: many SFX in rapid succession through the master chain (clipping check). */
export async function offlineStress(secs = 10, sr = 44100): Promise<AudioBuffer> {
  const ids = ['carbine_fire', 'scatter_fire', 'hit_flesh', 'hit_metal', 'hit_heavy', 'kill', 'crit', 'explosion_small', 'launcher_detonate', 'enemy_windup', 'shell_casing', 'bullet_impact_stone', 'player_hurt', 'enemy_shoot', 'explosion_large'];
  const bufs = new Map<string, AudioBuffer>();
  for (const id of ids) bufs.set(id, await renderSfx(id, SFX_DEFS[id], 0, sr));
  const ctx = new OfflineAudioContext(2, Math.ceil(secs * sr), sr);
  const master = buildMaster(ctx, ctx.destination);
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let t = 0; t < secs - 1; t += 0.06) {
    const id = t % 0.12 < 0.06 ? 'carbine_fire' : ids[Math.floor(rnd() * ids.length)];
    const s = ctx.createBufferSource(); s.buffer = bufs.get(id)!;
    const p = ctx.createStereoPanner(); p.pan.value = rnd() * 1.4 - 0.7;
    s.connect(p).connect(master); s.start(t);
  }
  return ctx.startRendering();
}

export function toB64(buf: AudioBuffer): { sr: number; ch: string[] } {
  const ch: string[] = [];
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const u8 = new Uint8Array(buf.getChannelData(c).slice().buffer);
    let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    ch.push(btoa(s));
  }
  return { sr: buf.sampleRate, ch };
}

import { measure } from './dsp/analyze';
/** JS metrics: peakLoud = max K-weighted 150 ms window (what SFX are normalised to). */
export function metrics(buf: AudioBuffer) {
  const ch = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  const m = measure(ch, buf.sampleRate);
  return { peakLoud: +m.peakLoud.toFixed(1), samplePeak: +m.peakDb.toFixed(2) };
}
export async function withMetrics(p: Promise<AudioBuffer>) { const b = await p; return { ...toB64(b), m: metrics(b) }; }
