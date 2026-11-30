import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { audio, SFX_IDS, TRACK_IDS, AMBIENCE_IDS, HUB_DECKS } from '@/audio';
import { SFX_DEFS, resolveSfx } from '@/audio/sfx/defs';
import { TRACKS } from '@/audio/music/tracks';
import { VoiceLimiter } from '@/audio/voices';
import { StepClock } from '@/audio/clock';
import { spatialize } from '@/audio/spatial';
import { layerWeight } from '@/audio/music/player';
import { deg, chordOf, MODES, LAST_EMBER_MOTIF, motifLengthBeats } from '@/audio/music/theory';
import { measure, limitInPlace, dbToLin } from '@/audio/dsp/analyze';

describe('API in node', () => {
  it('every call is a safe no-op before unlock / without WebAudio', () => {
    expect(() => {
      audio.unlock();
      expect(audio.play('carbine_fire', { x: 1, y: 2 })).toBeNull();
      audio.stop('rail_charge');
      audio.setListener(10, 20);
      audio.music('ashkar');
      audio.music(null);
      audio.setIntensity(2);
      audio.setIntensity(NaN);
      audio.setBusVolume('sfx', 0.5);
      audio.ambience('hangar');
      audio.ambience(null);
    }).not.toThrow();
    expect(audio.ready).toBe(false);
  });
  it('unknown ids warn once and no-op', () => {
    const w = vi.spyOn(console, 'warn').mockImplementation(() => {});
    audio.play('no_such_sound');
    audio.play('no_such_sound');
    audio.music('nope' as any);
    audio.ambience('atlantis');
    expect(w).toHaveBeenCalledTimes(3);
    w.mockRestore();
  });
});

describe('catalog completeness', () => {
  it('every contract SFX id (ROSTER + DIRECTION v2) has a design', () => {
    const roster = readFileSync('docs/ROSTER.md', 'utf8').split('## Audio contract')[1].split('## UI contract')[0];
    const ids = new Set<string>();
    for (const line of roster.split('\n').filter((l) => l.startsWith('- ')))
      for (const m of line.split(':').slice(1).join(':').matchAll(/`([^`]+)`/g))
      for (const id of m[1].split(',').map((x) => x.trim()).filter((x) => /^[a-z_<>]+$/.test(x))) {
        if (id.includes('<w>')) for (const w of ['blade', 'glaive', 'maul', 'coil', 'fangs']) ids.add(id.replace('<w>', w));
        else ids.add(id);
      }
    expect(ids.size).toBeGreaterThan(80);
    for (const id of ids) expect(SFX_IDS, id).toContain(id);
    const v2 = ['carbine_fire', 'carbine_alt', 'scatter_fire', 'scatter_alt', 'rail_fire', 'rail_charge', 'rail_beam', 'launcher_fire', 'launcher_detonate', 'arc_fire', 'arc_mine', 'shell_casing', 'overheat', 'vent', 'vent_perfect', 'ash_core_ability', 'melee_breaker', 'bullet_flyby', 'bullet_impact_metal', 'bullet_impact_stone', 'dropship_launch', 'dropship_land', 'gate_open'];
    for (const id of v2) expect(SFX_IDS).toContain(id);
    for (const id of SFX_IDS) expect(SFX_DEFS[id], id).toBeDefined();
    expect(resolveSfx('pickup_item_legendary')?.variant).toBe(4);
  });
  it('every track and ambience id is implemented', () => {
    for (const t of TRACK_IDS) expect(TRACKS[t], t).toBeDefined();
    for (const d of HUB_DECKS) expect(AMBIENCE_IDS).toContain(d);
  });
  it('defs are sane', () => {
    for (const [id, d] of Object.entries(SFX_DEFS)) {
      expect(d.dur, id).toBeGreaterThan(0.03);
      expect(d.level, id).toBeLessThan(-8);
      expect(d.level, id).toBeGreaterThan(-36);
    }
  });
});

describe('voice limiter', () => {
  it('steals the oldest voice of the same id over the per-id cap', () => {
    const L = new VoiceLimiter<string>(10);
    L.add('a', 'a1', 0, 5); L.add('a', 'a2', 1, 5);
    const r = L.admit('a', 2, 2);
    expect(r.ok).toBe(true);
    expect(r.steal.map((v) => v.handle)).toEqual(['a1']);
    expect(L.count('a')).toBe(1);
  });
  it('global cap steals lowest priority oldest, rejects when all outrank', () => {
    const L = new VoiceLimiter<string>(2);
    L.add('x', 'hi', 0, 9, 5); L.add('y', 'lo', 1, 9, 1);
    const r = L.admit('z', 4, 2, 3);
    expect(r.steal.map((v) => v.handle)).toEqual(['lo']);
    L.add('z', 'z', 2, 9, 3);
    expect(L.admit('w', 4, 3, 0).ok).toBe(false);
  });
  it('prunes ended voices and gates retriggers', () => {
    const L = new VoiceLimiter<string>(2);
    L.add('a', 'a', 0, 1);
    L.prune(1.5);
    expect(L.count()).toBe(0);
    expect(L.gate('hit', 0, 0.03)).toBe(true);
    expect(L.gate('hit', 0.01, 0.03)).toBe(false);
    expect(L.gate('hit', 0.05, 0.03)).toBe(true);
  });
});

describe('scheduler timing math', () => {
  it('step / bar times', () => {
    const c = new StepClock(120, 4, 10);
    expect(c.stepDur).toBeCloseTo(0.125);
    expect(c.barDur).toBeCloseTo(2);
    expect(c.timeOfStep(16)).toBeCloseTo(12);
    expect(c.timeOfBar(3)).toBeCloseTo(16);
    expect(c.barAt(15.99)).toBe(2);
  });
  it('windows contain each step exactly once across contiguous lookahead slices', () => {
    const c = new StepClock(137, 4, 0.3);
    const seen: number[] = [];
    for (let t = 0; t < 20; t += 0.025) seen.push(...c.stepsInWindow(t, t + 0.025));
    expect(seen).toEqual(Array.from({ length: seen.length }, (_, i) => i));
    expect(c.barsInWindow(0, 0.31)).toEqual([0]);
  });
  it('swing delays odd steps only', () => {
    const c = new StepClock(120, 4, 0, 4, 0.5);
    expect(c.timeOfStep(2)).toBeCloseTo(0.25);
    expect(c.timeOfStep(1)).toBeCloseTo(0.125 + 0.03125);
  });
});

describe('music theory + adaptive layers', () => {
  it('scale degrees and chords', () => {
    const D = { root: 62, mode: MODES.dorian };
    expect(deg(D, 0)).toBe(62);
    expect(deg(D, 7)).toBe(74);
    expect(deg(D, -3)).toBe(57); // low A
    expect(chordOf(D, 3)).toEqual([67, 71, 74]); // G major in D dorian
    expect(motifLengthBeats(LAST_EMBER_MOTIF)).toBe(16);
  });
  it('intensity windows crossfade explore → combat', () => {
    expect(layerWeight({ name: 'a', gain: 1, on: [0.2, 0.6], bar: () => [] }, 0)).toBe(0);
    expect(layerWeight({ name: 'a', gain: 1, on: [0.2, 0.6], bar: () => [] }, 1)).toBe(1);
    expect(layerWeight({ name: 'a', gain: 1, off: [0.3, 0.6], bar: () => [] }, 1)).toBe(0);
  });
});

describe('spatial + analysis', () => {
  it('pans by x, attenuates and darkens with distance, culls far', () => {
    expect(spatialize(0, 0, 0, 0)).toMatchObject({ pan: 0, gain: 1 });
    expect(spatialize(300, 0, 0, 0).pan).toBeGreaterThan(0.5);
    expect(spatialize(-300, 0, 0, 0).pan).toBeLessThan(-0.5);
    expect(spatialize(600, 0, 0, 0).gain).toBeLessThan(0.5);
    expect(spatialize(600, 0, 0, 0).cutoff).toBeLessThan(18000);
    expect(spatialize(1200, 0, 0, 0).gain).toBe(0);
  });
  it('measure + limiter', () => {
    const sr = 48000, x = new Float32Array(sr);
    for (let i = 0; i < sr; i++) x[i] = Math.sin((2 * Math.PI * 1000 * i) / sr) * 1.5;
    const ceil = dbToLin(-2);
    limitInPlace([x], sr, ceil);
    expect(measure([x], sr).peak).toBeLessThanOrEqual(ceil + 1e-6);
    const s = new Float32Array(sr); for (let i = 0; i < sr; i++) s[i] = Math.sin((2 * Math.PI * 1000 * i) / sr) * 0.5;
    expect(measure([s], sr).integrated).toBeGreaterThan(-12);
    expect(measure([s], sr).integrated).toBeLessThan(-6);
  });
});
