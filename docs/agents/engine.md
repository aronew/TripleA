# Engine & Combat — agent notes (wave 1: Combat Lab)

## Run / inspect
- `npx vite --port 5101` then open `/?scene=lab` (default scene). `&perf=high|low|auto` (default auto: if <50 fps for 2 s the
  canvas drops to a 640×360 backing store upscaled by CSS `image-rendering:pixelated`; loses sub-pixel camera smoothing).
- Controls: WASD, mouse aim, LMB light (3-hit), RMB hold heavy (charge), Space dash, Q/Shift special (50 ember), F1/` dev panel, F2 hitbox overlay.
- Dev panel: spawn any enemy / waves 1-3 / clear, godmode, full ember, time ×0.25/0.5/1, hitboxes, live frame data (move, t, S/A/R, cancel windows), fps + timing, DPS.
- `window.__game`: `player, counts, fps, timing, stats, log, enemies(), spawn(id,x?,y?), wave(n), clear(), godmode(v), setWeapon(id), timeScale(s), hitboxes(v), teleport(x,y), key(code,down), world(), panel()`.
  `window.__engine`: `renderer, input, loop, scenes` (`renderer.passes`, `renderer.profile`).
- Tests: `npx vitest run tests/engine` (13 tests). Probes: `node tools/engine-probe.mjs [url]` (measurements JSON),
  `node tools/engine-perf.mjs w h n`, `node tools/engine-video.mjs <name> [timeScale]` (webm into captures/engine/).

## Files
src/engine: math, rng, loop (fixed 60 Hz, hit-stop, time-scale, slow-mo), scene (SceneManager), camera (follow+look-ahead, kick spring, trauma shake),
input (action map, remap from settings.keymap, pad, 150 ms game-time buffer, device detect), collision (circle vs tile grid, swept, walk/fly/shot modes),
shapes (circle/sector/capsule/rect/ring hit tests), render/{renderer,atlas,batch,shaders}.
src/game: world (damage pipeline, hitboxes, projectiles+lobs, areas, telegraphs, fx, tokens), entity (Actor), player, anim (facing/fallback/time-warp),
vfx (procedural fallback smears/projectiles), stats (DEFAULT StatBlock), combat/{damage,status,triggers}, weapons/{types,blade},
enemies/{base,ashkar,registry}, scenes/lab. src/main.ts. tools/engine-{probe,perf,video}.mjs. tests/engine/core.test.ts.

## Measured (headless Chromium, SwiftShader software GL, Intel Xeon 2.1 GHz ×4, 1280×720 viewport)
- Move: top speed 132 px/s; 95 % top speed in 5 sim frames = 83 ms (≤100 ✓); stop (<5 %) in 3 frames = 50 ms (≤80 ✓; rAF sampler at 50 fps reads 67–83 ms).
- Dash: 200 ms (12 frames), i-frames frames at stateMs 33→167 ms (spec 30–170), perfect-dodge window 30–130 ms → 0.25 s slow-mo ×0.3, +20 ember, sfx. Probe: perfect dodge through a husk lunge triggered, 0 damage.
- Sabre combo (game time): light1 hit +83 ms, light2 started +150 ms after light1 (combo window 150), hit +67; light3 +117 hit. Per-move frame data in src/game/weapons/blade.ts header.
- Kill times (probe bot, godmode): husk 0.7 s, spitter 1.0 s, mite 0.3 s, brute 7.7 s (240 hp, 30 % armour, poise 110).
- FPS 20 enemies: auto/low-res output 52–60 fps (frame ~17–20 ms); perf=high (full-res final blit) 40–42 fps. JS cost (sim+render submit) ≈2 ms/frame;
  the rest is SwiftShader fill. Biggest GPU items: albedo sprites (env stub emits ~190 per-tile upper sprites), final 1280×720 blit, emissive pass.

## Combat rules (summary)
damage = base × stat mults × crit(critMult) × rend 1.2 × staggered 1.3 × (1−armor≤0.6), min 1. Light enemies flinch on any hit (cancels windup); heavies only on poise break → stagger (1.2 s, +30 % dmg).
Hit-stop frames light 3 / heavy 6 / finisher 8 / +2 crit / cap 12 (+2 on player hurt). Kick along hit dir; shake only heavy/explosive; both × settings.screenShake.
Knockback = impulse px/s with exponential friction k=11 (distance v/k); knockback uses 'fly' mode so enemies can be knocked into pits (die). Player pit fall = 8 dmg + respawn at last safe spot.
Statuses per ROSTER (src/game/combat/status.ts). Attack tokens: cap 3 cost units (brute 2); enemies never start attacks off-screen; husks without a token orbit at ~80 px.

## Public API for other agents
- **Entity**: extend `Actor` (src/game/entity.ts): set team/r/hurtR/hp/poise/heavy; implement `update(w,dt)`, `draw(w,alpha)`; call `this.physics(w,dt)` for vx/vy + knockback with collision. Hooks: `onFlinch, onDeath, onFall, invulnerable, armored`.
- **Enemies**: extend `Enemy` (src/game/enemies/base.ts), declare `def: EnemyDef` and `EnemyAttack`s {windup/active/recovery/cooldown ms, range, tokenCost, anim keys, tele(e)→DecalOpts, onActive(e,w), onActiveStep, trackUntil}; implement `think(w,dt)` and call `this.tryAttack(w, atk)` (handles token, on-screen, telegraph, sfx). Register: `registerEnemy(id, (x,y)=>new X(x,y))` (enemies/registry.ts); spawn: `createEnemy(id,x,y)` + `world.add(e)`.
- **World** (src/game/world.ts): `add(actor)`, `damage(target, DamageInfo)→DamageResult`, `addHitbox({team, shape:()=>Shape, info, life, rehit?, onHit?})`, `applyStatus(t,id,stacks)`, `spawnProjectile({...})`, `lob(team,sx,sy,tx,ty,dur,info,splashR,onLand?)` (auto landing telegraph), `addArea({x,y,r,team,life,tick,dmg,status?,scheme,pull?})`, `telegraph({kind:'circle'|'sector'|'lane'|'ring', x,y,r,r0?,angle?,half?,dur})` (fills with progress; `.done=true` cancels), `explode(x,y,r,dmg,kb,status?,team)`, `chain(...)`, `hitstop(frames)`, `kick(dx,dy,px)`, `shake(0..1)`, `sfx(id,x?,y?,opts)`, `burst/spark/ring/addFx`, `requestToken/releaseToken`, `camera`, `grid` (CollisionGrid: move/segment/lineOfSight/nearestFree/doorsSolid).
- **Triggers**: `world.triggers.set(TriggerEffect[])`; executors for all shared/types effects in combat/triggers.ts; add with `registerExecutor(effect, fn)`.
- **Weapons**: `WeaponDef`/`MoveDef` (weapons/types.ts); Sabre in weapons/blade.ts. Other archetypes not implemented (wave 2).
- **Scenes**: implement `Scene` (engine/scene.ts) and `scenes.register(id, () => new MyScene())` in main.ts; scene owns a World, calls `input.beginStep(loop.gameMs)` in step, and in render: `world.stepReal`, `camera.update`, push draws, `renderer.render(view.x, view.y)`.
- **Renderer**: `drawSprite(canvas, emissive, x, y, {flip,flash,alpha,tint,rot,layer,sortY,glow,additive,noOcclude})`, `drawRect`, `decal(...)`, `light(x,y,r,color,intensity)`, `setGround(chunks, emissiveChunks)`, `ambient`, `uiCtx` (640×360 Canvas2D composited last), `screenToLogical`.
- **Audio/UI hooks**: all sfx via `world.sfx` → `audio.play` (ROSTER ids; layered impact: swing at active start + hit_flesh/metal/stone + hit_heavy + crit). HUD via `drawHUD(uiCtx, HudView)` from src/ui (fallback TEMP bars on throw). Settings read: screenShake, damageNumbers, reduceFlashes, highContrastTelegraphs, keymap.

## Art integration decisions
Hunter `blade.*` anims with facing fallback; attack anims time-warped so the `'active'` frame = active window. Smears via `getSmearAnim` (blade_light1/2/3, blade_heavy, blade_ring) at feet; Sabre hitbox radii matched to smear radii (light 31, heavy 38–40, ring 43, thrust capsule 4→38). VFX sheet sparks/death_burst used; procedural fallbacks in game/vfx.ts. No engine blob shadow under actors (baked in art); engine shadows only for lobbed projectiles.

## Critique log
- R1 (video frames_r1, stills): world nearly black (env ambient used raw) → ambient exposure normalised to 0.78 max channel. Crit numbers at 2× covered targets → 1× with '!'. Telegraph active fill read as solid magenta disc → dimmer fill, bright edge only on active. Smear confirmed via freeze-frame (s3c.png).
- R2 (frames_r2): telegraphs (lane/circle/sector/expanding shockwave ring) readable with moving hatch; fx "ring" bursts drew as filled discs → hollow fading ring. Perf: emissive black occluders for static uppers removed (+~10 fps); bayer array → bit math; half-res light buffer; 4-tap glow; 1024² atlas layers (smaller re-uploads); auto low-res output.
- R3 (sheet_r3): stacked damage numbers overlapped → vertical stacking; full-white flash erased brute silhouette → heavies flash at 65 %; hunter overlapped brute art → brute body r 14.

## Critic fixes (G-001..G-008)
MRT single scene pass, baked static lights, 1-pass glow, auto low-res (<56 fps/2 s) → default 60 fps median with 20 enemies (perf=high 42–44).
Slam telegraphs full ring travel (thin 5 px band, 0.3 s); sweep = high-contrast sector; spitter aim line + muzzle glow; clear() removes lobs/puddles/hitboxes/statuses;
perfect dodge requires the attack to activate after the dash began; accel 67 ms / stop 50 ms (engine log); aim verified player-relative.
Probes: tools/engine-dodge.mjs (frame-exact dodge table → captures/engine/dodge_probe.jsonl), tools/engine-perf.mjs (per-pass GPU ms), tools/engine-critic-rerun*.mjs.
Enemies get a cool rim light for silhouette separation (G-009 support; env owns the floor fix).

## Round 3 (perf / G-010 / env + vfx requests)
Default output is fixed (no auto switching): 640×360 canvas, direct composite, no bloom, UI uploaded at 30 Hz. `?perf=high` = full-res + sub-pixel camera + bloom.
Perf (tools/engine-perf.mjs [default|high] [trials] [burn], logs loadavg): load 3.2–4.5 → 20 enemies 60 median/58 min, waves 60; +3 busy procs → 48–52 / 56–60.
Lab: 3-row north wall, env `dressMap()` props with colliders (grid.propSolid). Sabre: smears 55 ms/frame (lights), 65 (heavy/ring), drawn above actors;
hitboxes = smear outer radius + ~2 px (light 31, thrust capsule →35 r7, heavy 39, ring 40); hit flash 1 frame.

## Known defects
- S3: full-res output (perf=high) is 42–44 fps on SwiftShader with 20 enemies (final 1280×720 blit ~8 ms); default auto mode drops to 640×360 CSS-upscaled output and holds 60 median.
- S3: perfect-dodge probe/fight bot is crude; the scripted fight bot takes damage (AI is not a skill measure).
- S3: hurtboxes sit at the feet plane (hitboxes too) — consistent, but hits on tall sprites' heads don't count.
- S3: atlas growth re-uploads a whole 4 MB layer when a new frame is first drawn (possible 1-frame hitch on first use of an anim).
- S3: dev panel is DOM (not pixel UI); M menus/pause not wired (Esc unused).
- S4: input `glyph()` labels are basic; pad aim assist not implemented.

## Integration requests
- env-art: merge contiguous wall uppers into fewer/larger UpperSprites (perf on software GL); provide lab lights in MapLayers.lights.
- hunter-vfx: optional `smear_<weapon>_<move>` naming for wave-2 weapons; a 'perfect_dodge' flash sheet would help.
- systems: hook `computeStats()` into `player.stats` (currently `defaultStats()` in src/game/stats.ts) and `world.triggers.set(augmentEffects)`.


# WAVE 2 — Twin-stick (Direction v2)
## Controls (engine action map, src/engine/input.ts)
fire LMB / RT (hold) · alt RMB / LT · dash Space / A · core (Ash Core ability = Sabre special/Ember Wave) Q / RB · melee Breaker F / B
(Sabre combo; HOLD F through light1 rolls into the charged heavy) · vent R / X · interact E / Y · lab: 1–5 guns, F1 panel, F2 hitboxes.
UI settings keymap names map: light→fire, heavy→alt, special→core. Aim: mouse world pos (player-relative) or right stick.

## Gun framework (src/game/guns/)
- `types.ts` FireDef/GunDef (modes auto|semi|burst|charge|beam|lob|remote|mine; rate, dmg, speed, bloom, heat, recoil, kick, hitstop, tracer, shells, muzzle).
- `defs.ts` CARBINE, SCATTER, RAIL, LAUNCHER, ARC + `GUNS`, `GUN_ORDER`.
- `gun.ts` GunRuntime: heat (heatMax × stats.heatCapacity/100, cooling coolRate × stats.coolRate/35 after coolDelay), overheat → forced
  vent (1.25× long), active vent R (bar; R again in `sweet` = perfect vent: heat 0 + damage buff + trigger 'perfectVent'; miss = 1.35× longer),
  bloom (× stats.spread), fire rate (× stats.fireRate), projectile speed (× stats.projectileSpeed), pierce (+ stats.pierce).
  Fires triggers 'overheat' / 'perfectVent'. Damage kinds: primary → lightMult, alt → heavyMult, core → specialMult, melee → meleeMult.
- World feel helpers: `muzzleFlash` (hunter-vfx muzzle_<arch> sheet, fallback procedural), `ejectShell` (pooled, bounce + rest),
  `impact` (sparks + ground decal), `scorch`, `beamFx`, `arcFx`, `explode` (explosion_small/large VFX + light). Projectiles are pooled
  (`spawnProjectile` recycles dead ones). Player bullets render as tracers (kind 'bullet', fields tracer/color/width/z).
- Dash i-frames pass through bullets (projectile continues); perfect dodge vs projectiles via `activeAt` at overlap.
- Collision: `Cell.Low` now blocks projectiles ('shot') but not line of sight ('sight' mode); pits pass both.
- Player: `setGun(id)`, `applyBuild(world, computeBuild(...))`, `setStats(stats)`, `armorTier` (rook@a<tier>), `gunTier`.

## Rook rendering
Body+armour sheet `rook` / `rook@a1` / `rook@a2`; gun layer `getGunSheet(arch, tier)` hold a<i>/fire f<i>/charge c<i> at
`ROOK_HAND_ANCHOR[facing]`, behind the body when sin(aim) < −0.35; body anims aim / aim_run / backpedal / strafeR / strafeL while firing,
vent during a vent, ability for the core move. Muzzle = hand anchor + aim × gun muzzleDist (matches GUN_MUZZLE).

## Probes (wave 2)
- `tools/engine-serve.sh` — (re)start the probe server on :5101 with HMR/watch off (other agents' edits can't reload pages mid-probe;
  restart it after your own edits).
- `tools/engine-guns.mjs [prefix] [ids]` — per gun: primary + alt at a target group, screenshots + heat/shots/damage.
- `tools/engine-bullets.mjs` — 250 live projectiles + 10 enemies, fps + loadavg + step/render ms.
- M1 probes: NOTE LMB is now fire; melee moved to F, so older critic probes that click LMB for the Sabre now test the carbine.

## Wave-2 measurements & critique
- Gun probe (captures/engine/g1_sheet.png, g2_sheet.png, g3_sheet.png): all five guns fire, heat/vent, damage (primary+alt dealt 91–255 on a 5-enemy group).
  R1: tracers invisible, arc beam too short-lived, tick numbers spammed → 2 px tracers, 0.11 s arcs, tick numbers merge per target.
  R2: camera kick spring exploded under slow frames (view jumped hundreds of px) → semi-implicit 1/240 s substeps + 10 px clamp (unit test).
  R3: Rook holds the art gun layer, aims/strafes, muzzle_<arch> VFX + explosion VFX in; launcher landing telegraph dimmed.
- Bullets (tools/engine-bullets.mjs, 220–260 live projectiles + 10 enemies): machine loadavg was 12–17 from other agents during every
  run, so absolute fps (13–15) is not meaningful; same-session comparison: 260 bullets cost 0.89× the no-bullet fps after cutting to one
  quad per projectile (was 2–3). Needs a re-run on a quiet box.
- Slam dodge sweep re-run at load ~19 showed hits at 125/150 ms leads — almost certainly rAF starvation delaying the probe's dash
  trigger (5 fps); not re-verified at low load.
## Queued (not started): atmosphere layer (env request: haze/dust warming near fire lights, light shafts, emissive glow within budget).

## Enemy-AI requests (done)
- `Actor.blocks?(world, info): boolean` — called in `world.damage` before any damage (not for ticks/falls) with `info.dirX/dirY` = hit
  direction (from the source if absent). Return true to block: no damage, `DamageResult.blocked = true`, shield_block sfx + spark, 1-frame
  hit-stop for player hits. Projectiles count a block as a hit (they stop unless piercing) — no need to delete bullets yourself.
- Lab HUD passes `boss: getBossBar(world)`; the lab camera follows `getBossCinematic(world)` while it is non-null.

## HUD / audio / atmosphere (wave 2)
- Lab HUD passes heat, overheated, ventWindow, vent, perfectVentT, gunRender (gun sheet right-facing hold frame), gunName, altName,
  altCooldown → the UI weapon/heat stack. Placeholder heat bar removed. emberSegments 4 (the UI's 2-segment layout overlaps
  'ASH CORE'/'DASH' labels — UI integration request).
- Audio per docs/agents/audio.md: unlock on first pointer/key (main.ts), setListener each frame, intensity heuristic eased at 0.5/s,
  low_hp every 1.2 s under 25 % HP, bullet_flyby for enemy shots within 40 px (once per shot), rail_charge / blade_charge stopped on
  release (`world.sfxStop`), arc_fire per beam tick, player gun sounds non-spatial, bus volumes mirrored from settings.
- `src/game/atmosphere.ts`: ~70 drifting dust motes (warm to ember near warm lights) + up to 4 additive light shafts under strong warm map
  lights (sway off with reduceFlashes). Emissive bloom remains a `?perf=high` feature (extra pass) to protect the 60 fps default budget.

## Close-out measurements (wave 2)
- Bullets (tools/engine-bullets.mjs, 225+ live projectiles, 10 enemies, load 4.8–6.1): 22.5 fps with AND without bullets in the same
  session — bullets add no measurable cost after the one-quad change; the lab baseline itself is load-bound (captures/engine/bullets_final.jsonl).
- 20 enemies default mode, load 5.5–5.9: median 44.5 (min 25); waves 2/3: 54 / 40 (captures/engine/perf_atmo.jsonl). Not 60 at this load.
- Atmosphere: first version (70 motes, 4×4 shaft bands) cost ~17 fps (33 vs 50, load 5.5) → cut to 40 motes, 2 shafts × 2 bands;
  alternating on/off at load ~8 is within noise (21–32 vs 24–26).
- Slam dodge sweep (dash, leads 0–350 ms, load ~9): every row where the dash fired took 0 damage (50–125 perfect); the 4 hit rows are rows
  where the probe never fired the dash (no 'dash' in the log — rAF starvation). captures/engine/dodge_slam_w2.jsonl
- Critic probes (tools/critic-*.mjs, engine-critic-rerun*.mjs, engine-probe.mjs): melee clicks remapped to KeyF (RMB heavy → hold F).
- hunter-vfx fixes: vent_steam spawns every 0.3 s while venting (at the gun); core_burst at the Ash Core ability's active frame; the
  special's blade smear removed (it was the white line over the ability anim; the gun is already hidden during melee/ability).
