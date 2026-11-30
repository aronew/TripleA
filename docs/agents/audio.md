# Audio — area report (owner: audio agent)

Everything is synthesised in WebAudio: oscillators, noise, filters, envelopes, waveshapers, JS-generated grain buffers, and convolution with synthesised IRs. There are no samples, and every piece of music is an original composition.
**No human listening test was possible.** All quality claims below come from offline measurement plus spectrogram review.

## Files
- `src/audio/index.ts` is the facade (`audio`). `ids.ts` is the catalog. `engine.ts` is the live graph. `fx.ts` holds the master chain and music reverb/echo. `spatial.ts`, `voices.ts` (limiter) and `clock.ts` (step clock) are pure.
- `src/audio/dsp/kit.ts` is the synth kit. `dsp/analyze.ts` does BS.1770 K-weighted loudness, the offline limiter and DC block.
- `src/audio/sfx/*` holds the designs (player, weapons, combat, world/boss/ui, guns+travel). `sfx/render.ts` does the OfflineAudioContext pre-render, loudness normalisation and true-peak guard.
- `src/audio/music/{theory,instruments,tracks,player}.ts` is the adaptive score with the lookahead scheduler. `src/audio/ambience.ts` holds the biome and deck beds. `src/audio/offline.ts` provides the gallery and tool renders.
- `gallery/audio.html|ts` has a button for every id, track and ambience, sliders for intensity and the buses, a listener pan, and a waveform plus log spectrogram of the last SFX.
- `tools/audio-render.mjs [filter] [--no-music] [--no-png]` writes WAVs, `measurements.json` and spectrogram PNGs into `captures/audio/`.
  WAVs are about 330 MB and are gitignored by `captures/audio/.gitignore`. The PNGs total about 35 MB.
- `tests/audio/audio.test.ts` has 15 tests covering node no-ops, warn-once, catalog vs ROSTER and DIRECTION v2, the voice limiter, scheduler math, theory and layers, and spatial and analysis.

## API
```ts
audio.unlock(); audio.play(id, {x?, y?, pitch?, volume?, variant?}) → {stop(ms)} | null
audio.stop(id, fadeMs?)                // extra: kill held sounds (rail_charge, *_charge)
audio.setListener(x, y); audio.music(track|null); audio.setIntensity(0..1)
audio.setBusVolume('master'|'music'|'sfx'|'ui'|'ambience', 0..1)  // perceptual v² curve
audio.ambience(id|null); audio.ready; audio.whenReady()
```
Every call is a no-op before unlock and in node. Unknown ids, tracks and biomes warn once.

## IDs (112 designs)
- **All ROSTER ids.** player 9, melee weapons 27, impacts 8, enemy 13, status 6, world 13, boss 5, ui 8.
- **DIRECTION v2 guns.** carbine_fire, carbine_alt, scatter_fire, scatter_alt, rail_fire, rail_charge, rail_beam, launcher_fire,
  launcher_detonate, arc_fire, arc_mine, shell_casing, overheat, vent, vent_perfect, ash_core_ability, melee_breaker, bullet_flyby,
  bullet_impact_metal, bullet_impact_stone.
- **Travel.** dropship_launch, dropship_land, gate_open.
- **Rarity aliases.** `pickup_item_common` … `pickup_item_legendary`, or `play('pickup_item', {variant: rarity 0..4})`.
- **Tracks.** title, hub (The Last Ember ship), lab, ashkar, ulun, verge, boss_ashkar, boss_ulun, boss_verge, death, victory.
- **Ambience.** ashkar, ulun, verge, ruins, title, hub, lab, and the decks bridge, hangar, forge, engineering, quarters, medbay, training.

## Design notes
- **Guns.** Each gun has a distinct identity:
  - carbine: tight mid "chk-pow" with 6 variants. It sits 2 dB under the impacts and its highs are tamed for sustained fire.
  - scatter: broadband boom, pellet crackle and a pump rack.
  - rail: glassy crack with a zing ring.
  - launcher: hollow tube "thoonk".
  - arc: held 90 Hz buzz chunk, low-passed at 4.5 kHz.
- **Anti-fatigue measures.** The engine pre-renders variants, adds per-play pitch, gain and start jitter from a counter hash (never the same variant twice in a row), applies per-id voice caps that steal the oldest voice, uses a per-id retrigger gate, and enforces a 40-voice global cap by priority.
- **Leitmotif.** The Last Ember motif (D dorian, 4 bars, defined in theory.ts) recurs in title, hub, lab, all planets, the boss phase-3 layers, death, victory and secret_found.
- **Ducking.** Music and ambience duck on heavy hits, explosions, boss sounds, player hurt, overheat and the ash core.

## Measurements (final round; ffmpeg ebur128 true-peak + JS 150 ms K-weighted "sl")
| Category | Short-window loudness (sl), LUFS | Notes |
|---|---|---|
| boss | -12.5..-10 | |
| travel | -14 | |
| impacts | -20..-13 | hit_heavy -13 |
| guns | heavy -16..-12, carbine -20.5 | shell_casing -32 |
| melee swings | -22..-16 | |
| enemy windups | -17 / -15 | |
| footstep | -28 | |
| UI | -27..-22 | |
| rarity pickups | -22 → -16 | rising with rarity |

- **Peaks.** Every SFX is at or below -1.4 dBTP after the final guard. crit, coil_special and shock_chain were re-measured at -1.5/-1.5/-1.4. Sample peaks are ≤ -2.3 dBFS.
- **No silent outputs.** |DC| ≤ 0.004 (about -48 dB).
- **Combat stress mix.** 10 s with 15 SFX every 60 ms through the master measured -15.7 LUFS and -1.6 dBTP, so there is no clipping.
- **Music, integrated over 30 s, round 3 (i0 → i1).**

  | Track | i0 | i1 |
  |---|---|---|
  | title | -16.3 | |
  | hub | -15.9 | |
  | lab | -20.5 | -17.5 |
  | ashkar | -18.7 | -16.5 |
  | ulun | -15.5 | -15.4 |
  | verge | -17.0 | -15.9 |
  | bosses | -17..-16 | -15..-14.5 (then lowered 1.5 dB) |
  | stings | -17.4 | |

- **Ambience.** -24.7..-19.5 LUFS, then lowered 3 dB so the beds sit under the music.
- **Iterations.**
  1. Short-file metric and the true-peak ceiling were fixed.
  2. Swing and carbine levels were rebalanced, rarity levels added, and music and ambience gains calibrated.
  3. Arc and carbine HF fatigue fixes, the final true-peak guard, and boss and ambience trims. The full table from round 3 is in `measurements.json`; re-measure with `node tools/audio-render.mjs`.
- **Spectrogram review** (sheet_guns.png, sheet_impacts.png and png/*). Layering is clear (transient → body → tail), there is no clip smear, and material reads distinctly: metal shows partial lines, stone shows grains, and kill shows the ember shower.

## Known limitations
- No human listening has been done. Musical quality and "feel" are unverified.
- Pre-rendering takes about 14 s in headless software (combat ids are ready in under 0.7 s). A sound requested before its render finishes plays late, but only if the render lands within 150 ms; otherwise it is dropped.
- The SFX cache is mono for most ids and uses roughly 20–30 MB.
- Live music builds nodes per note. Background tabs throttle the 25 ms timer (lookahead 0.3 s), so music may stutter while the tab is hidden.
- The final trims (boss -1.5 dB, ambience -3 dB) are not yet re-measured as a full set.

## Integration notes (engine/game/UI)
- **unlock and listener.** Call `audio.unlock()` on the first pointerdown or keydown, globally in main.ts. Call `setListener(player.x, player.y)` every frame.
- **Positional sounds.** Pass `{x, y}` for world sounds. Omit it for player-centric sounds, which are non-spatial by design.
- **Holding sounds.** For `*_charge` and `rail_charge`, play on hold start and call `audio.stop(id)` on release. Play `arc_fire` about every 70 ms while the trigger is held, and `low_hp` about every 1.2 s while HP < 25%.
- **Windups.** `enemy_windup` lasts 0.35 s and `enemy_windup_heavy` lasts 0.7 s. Play them at windup start.
- **Bullet sounds.** Play `shell_casing` per carbine shot (it is quiet). Play `bullet_flyby` for enemy shots passing within about 40 px.
- **Intensity heuristic.** Use `clamp(0.15*aliveEnemies + 0.3*(recent damage taken or dealt in 3 s) + (elite ? 0.3 : 0), 0, 1)` and ease toward the target at about 0.5/s.
- **Bosses.** Set intensity 0.3 for P1, 0.6 for P2 and 1.0 for P3. Call `music('death' | 'victory')` for the stings.
- **Hub and expedition.** In the hub, call `music('hub')` and `ambience(deckId)` per deck. On expedition, call `music(planet)` and `ambience(planet)`.
- **Settings.** Mirror the bus volumes from settings.onChange into `setBusVolume`.

## Integration requests
- **Lead.** Please add the DIRECTION v2 gun, travel and deck ids above to the ROSTER audio contract. The catalog and tests already include them.
