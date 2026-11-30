# Character & VFX Art — hunter, NPCs, VFX (agent notes)

Owner paths: `src/art/characters/index.ts`, `src/art/characters/hunter/**`, `src/art/characters/npcs/**`,
`src/art/vfx/**`, `gallery/characters.*`, `gallery/vfx.*`, `captures/hunter-vfx/`, this file.

## API (stable from step 0, the engine can code against it)

```ts
import { getCharacterSheet, listCharacterSheets } from '@/art/characters';
import { getVfxSheet, listVfxSheets, getSmearAnim } from '@/art/vfx';
```
- `getCharacterSheet(name)` never throws. It bakes lazily and caches. `'hunter'` gives the player, `'npc_*'` the NPCs, anything else goes to
  `getEnemySheet`/`getBossSheet` (enemy-art agent). These are picked up automatically through `import.meta.glob`, so they work before and after those
  files exist. Unknown ids return a **TEMP placeholder** (`sheet.name` starts with `'TEMP:'`, a grey block with a crimson `?`).
- `getVfxSheet(name)` never throws either. Unknown names return a TEMP placeholder in the same way. The full list of names is in the final report below.

## Style recipe (binding for everything I make, and recommended for the enemy-art agent so the cast matches)

| Rule | Value |
|---|---|
| Outline | 1 px `ink[0]`, **4-neighbour** dilation around the whole silhouette (thin, so corners touch diagonally and no double-thick stairs). Weapons and emissive tips share the outline. |
| Inner lines | Where a nearer part overlaps a farther one (an arm over the cloak, a leg over a leg), the farther part's edge pixel drops to **that material's darkest tone**. It is never `ink[0]` inside the silhouette. |
| Light | From the upper left and slightly in front. Every material gets **3 tones** (shadow / mid / light) plus an optional 1 px spec for metal, glass and emissive. Rim pixels on the upper-left silhouette edge take the light tone. |
| Clusters | Every tone cluster is at least 2 px. Isolated single pixels are removed by a cleanup pass. The only exceptions are intentional glints (visor, spec, embers), which are emissive. No noise and no dithering on characters. |
| Ramps | **Dark cloth** ink[3]/ink[4]/ink[5] (+steel[0] rim) · **light cloth/lining/leather** bone[1]/bone[2]/bone[3] · **metal** steel[0]/steel[1]/steel[2] (+steel[4] spec) · **dark armour** ink[2]/steel[0]/steel[1] · **skin** bone[2]/bone[3]/bone[4] · **stone/bronze** teal[1]/teal[3]/teal[4] · **molten (emissive)** ember[3] rim / ember[5] / ember[6] / ember[7] core · **player tech (emissive)** cyan[3]/cyan[4]/cyan[5] · **enemy intent (emissive)** crimson[3]/crimson[4]/crimson[5]. |
| Shadow | Baked into the frame under the feet: an `ink[0]` ellipse at alpha 115, roughly 0.55 × body width by width/3, with the outer ring 50 % Bayer-dithered. The origin (`ox, oy`) is the centre of the shadow, i.e. the feet. |
| Emissive | A separate canvas per frame holds only the glowing pixels (the same colours as albedo). Visor, lantern glass, molten parts, weapon edge glow and embers. Everything else is null or transparent. |
| Facings | `down`, `downSide`, `side` (faces right; the engine mirrors for left), `upSide`, `up`. |
| Timing | idle 140–200 ms, run 80–90 ms (8 frames), attacks 40–70 ms, holds of 100–160 ms on the last recovery frame. `'active'` marks the impact frame and `'step'` marks run contact frames. |

## Integration notes for the engine (draft, final version in the report)
- **Attack smears** are separate VFX sheets, **pre-baked at 16 aim angles** and natively rasterised, not rotated (rotating a 40–60 px arc in the
  low-res target produces jaggies, which ART_SPEC forbids for large sprites). Use `getSmearAnim(name, aimRad, mirrored)`. Spawn the smear at the
  hunter's feet position on the attack's `'active'` event. The arc is drawn in the ground plane at chest height, so its origin is the feet.
- When the engine mirrors a `side`/`downSide`/`upSide` frame (aim pointing left), pass `mirrored = true` so the sweep direction matches the sprite.
- Hunter weapon overrides: prefer `<w>.idle`, `<w>.run`, `<w>.dash`, `<w>.hit` when present, and fall back to `idle`/`run`/`dash`/`hit`.

## Integration requests
- **Engine (src/game/weapons/blade.ts, player.ts):** blade smears were enlarged for V-004. Visual radii are now light1/2 r0 9 → r 29 (150° arc), heavy 9 → 37, thrust 6 → 35 (width about 8), ring 14 → 38. Please match the hitboxes (currently 26/34), or keep them slightly smaller on purpose; the visual can overshoot by about 3 px.
- **Engine:** smears play for 3×40 ms = 120 ms, which is too short to register at 60 fps (verified at a 0.15 timeScale). Please use `frameMs` 55 for lights and 65 for heavy and ring (165–260 ms total). The tails are authored to fade over those frames.
- **Engine:** as of 2026-11-29 the lab scene renders black because of a composite fragment shader compile error (`ERROR 0:67: 'a' : redefinition`). That blocks in-game art verification.

## Critique log
(rounds appended below)

### Round 1 (hunter idle): the cloak read as a blobby column with flat mid-tone, vertical fold-stripe noise, invisible tatters and no legs in front view. Fixed with an A-line cloak (topR 3.2 → hemR 7), front hem raised to u 9.4 with a 0.85 rad cut-away (boots and torso read), tatters 3.2 px deep at the back, and cloth thresholds raised for clear left-light/right-shadow planes. The lantern was moved outside the cloak edge.
### Round 2 (blade.light1 + VFX): the blade arc reads well: the windup coils behind the right shoulder, the impact frame stretches the ember edge across the body, and the follow-through drops. Sparks are crisp, and smears are clean crescents correct at all 16 angles. Weaknesses: the side-view tatters are still subtle, dust f0 is a flat steel blob, the smear trailing end is rounded rather than wispy, the `up` facing has little detail, and the cloak lining barely shows in side view. Versus Hades/Dead Cells: less secondary motion and less hand-placed accent detail per frame.

## Final report (wave 1)
Files: src/art/characters/index.ts, hunter/{rig3d,body,maps,anims,attacks,index}.ts, npcs/index.ts (stub), src/art/vfx/index.ts, gallery/characters.{html,ts}, gallery/vfx.{html,ts}, captures/hunter-vfx/*.png
Hunter (`getCharacterSheet('hunter')`), 48x48, origin (24,42), facings down/downSide/side/upSide/up, lazily baked per anim+facing:
idle 4f loop · run 8f loop ('step' on f0, f4) · dash 4f · hit 3f · death 10f (last frame held) · spawn 8f.
blade.light1 6f (active f2) · light2 5f (active f1) · light3 6f (active f2) · heavyCharge 4f loop · heavy 5f (active f1) · special 6f (active f2) · blade.idle/run/dash/hit.
Other weapon keys exist but are TEMP (blade poses) until wave 2. NPCs: TEMP placeholder.
VFX (`getVfxSheet`, anim 'play'/'side', never mirror): spark_normal 4f, spark_crit 5f, spark_heavy 6f, dust_step 4f, dust_dash 5f, dust_land 5f, death_burst 8f, proj_ember_wave 4f loop (faces +x, rotate in the low-res target), proj_slag_glob 3f loop, spawn_portal 8x75ms = 600 ms ('spawn' on f7).
Smears: blade_light1, blade_light2, blade_light3 (thrust), blade_heavy, blade_ring (360). Each is pre-baked at 16 angles: anims a0..a15, plus m0..m15 for a mirrored sprite. Use `getSmearAnim(name, aimRad, mirrored)`. The origin is the hunter's feet, the arc sits at chest height (-10 px), radii run 10→26 for lights, 34 for heavy and 38 for the ring, and 'active' is on f0, so spawn the smear on the hunter's 'active' event.
Emissive: the lantern, visor and the hot blade edge are in hunter emissive; all VFX are fully emissive except dust. `HUNTER_LANTERN_OFFSET[facing]` gives the LightDef position.
Ground shadow is baked into hunter frames, so the engine must not draw another.

### Round 3 (all shipped anims captured: run, dash, hit, death, spawn, blade.light2/light3/heavyCharge/heavy/special) — captures r2_* … r7_*
- Run/dash side+up read as a sliding blob because the legs were hidden. Added per-pose `cloakOpen`/`hemRaise`: run 1.25/3.4, dash 1.3/2.5, lunge/step attack poses 1.0–1.2. Boots now peek out under the hem in the side run.
- The ragged hem was invisible in side and up views. Tatters were deepened to 4 px and a hem trim band was added. The trim first used bone, but it merged with the lifted lining into a tan block, so it was switched to an ink[5]/steel[0] trim. The up facing now has a defined hem edge.
- Impact frames in the up facing hid the blade behind the body (light3, heavy, special). Full-heat frames (`wepGlow >= 1`) now draw the weapon over the body, the readability cheat top ARPGs use. The down-facing thrust was angled 20° to the weapon side so it is not a foreshortened stub.
- The spawn built top-down with a near-white rim. It now rises from the feet with a cyan[3/4] rim.
- The death's held frame was empty. It now holds on an ash mound with the guttering fallen lantern.
- The hit recoil was too subtle. Lean went from −2.4 to −3.6, with a 1.2 px root push-back and the head thrown back.
- Gameplay mock at 2×: the cloak value sat too close to the floor. A steel[0] 4th tone was added on the cloak's upper-left planes (threshold 0.68).
### VFX round 2
- dust f0 was one merged blob. It is now 6 separate puffs, each with an upper-left steel[2] highlight, thinning out on the last frame.
- Smear tails were rounded. A first fix used a per-pixel hash and produced noise, which breaks the recipe. Concentric streaks were used instead, with each radius band ending at a different point, so the trailing 30 % now reads as clean speed lines.

### Honest comparison vs Hades / Dead Cells / HLD (remaining weaknesses)
- The cloak is still a fairly uniform dark mass. HLD-level work would hand-place 2–3 bold fold clusters per facing, and here the folds come from shading.
- There is no squash/stretch on the hood and no smear frames inside the sprite; the separate VFX carries the impact. The arc is clear but less elastic than Hades.
- The down thrust (light3) and the up-facing attacks are still the weakest reads. The ash pile is small at 1×. The idle is only 4 frames, which is functional but not characterful.
- dust_step at 1× is a 4-px smudge. That is fine for its job but plain.

## Final report (wave 1, after 3 hunter rounds + 2 VFX rounds)
The API, anim keys, frame counts, active frames and integration notes are unchanged from the wave-1 report above.

### Critic V-003 / V-004 fix rounds — verified IN THE REAL GAME (/?scene=lab, 8 enemies, timeScale 0.15 via tools/hunter-vfx-ingame.mjs)
- **Hunter identity (V-003):** the shoulder mantle went from ink to an **ash-bone ramp** (bone[2..5]). The hunter is now the only light-valued figure against steel-blue floors and brown/ember enemies. The visor is 2 px cyan[5]. The lantern glass is 3×4 at ember[6/7] (emissive).
- **Blade (V-004):** the 1 px stick is now a **3 px Ember Sabre**: a steel[2] back row, a steel[4] core and an emissive molten edge (ember[5] at rest, ember[6] during the swing, ember[7] on impact frames). It is 13.5 px long, with a white-hot tip.
- **Smears (V-004):** the crescents are fuller (minimum thickness 35 % of the band) with a white-hot outer leading edge (ember[7]) and streaked tails, and the radii grew (see Integration requests). The thrust is now a spear streak with a white core and a pointed tip instead of a flat block.
- Round g1/g2 found that smears existed but lasted 120 ms, so screenshots missed them; I asked the engine to lengthen `frameMs`. Rounds g3 and g6 showed light1/light2 as large white-hot crescents and the hunter as the most readable figure in the crowd (captures/hunter-vfx/g6_review.png, g6_crowd_z.png). Round g7 showed the thrust connecting, with the brute's 1-frame white hit flash briefly masking it.
- **Remaining:** the hood and cloak are still navy, so readability now rests on the mantle, visor and blade. The lantern hides behind the body in side-left and up facings. The heavy cleave and the ring were not captured in game, only in the gallery. Smear duration depends on the engine's `frameMs` request.

### Follow-up rounds (in game vs training_dummy, tools/hunter-vfx-ingame2.mjs, right-mouse heavy/charge, timeScale 0.1–0.12)
The engine has NOT yet applied my smear `frameMs` request; blade.ts is still at 40–50 ms, so these captures needed slow motion.
- h1: no inputs registered (keyboard needs canvas focus). Switched to mouse buttons.
- h2: the heavy crescent read as huge but blew out to near-white under the engine glow, losing the ember identity. The thrust was hidden by the dummy's hit flash at 34 px. The ring landed before slow-mo started.
- h3: the smear body is now one ramp step darker, with white (ember[7]) only on the outer leading edge. The dummy sits at +58 px and the ring is sampled right on release. Result (captures/hunter-vfx/h3_review.png): the thrust is a clear ember spear streak, the heavy is a full ember crescent with a hot edge, and the ring is a thick 360° ember band that breaks into streaks as it fades.
- Lantern: it now always draws over the cloak it hangs outside of, so it shows in upSide/up. The hood's rim-light pixels are now steel[1], a cool rim, so the read no longer rests only on the mantle.
- Harsh remaining: the ring's inner edge is a flat even band with no taper or hand-shaped wisps. The thrust is short and thin next to Hades-class lunges. The hood rim is only 3–4 px.

# WAVE 2 — ROOK (Direction v2)

## Layer / compositing format (engine contract)
1. **Body + armour layer**: `getCharacterSheet('rook')` gives armour tier 0, plus `'rook@a1'` and `'rook@a2'`. `'hunter'` is an alias of `'rook'`.
   Armour is baked into the body sheet per tier, so swapping tiers swaps the sheet name; all three sheets share identical keys, frame counts and timings.
   The tiers are t0 (ceramic chest plate and knee plates), t1 (adds pauldrons with dark under-rims) and t2 (large layered pauldrons, ceramic bracers, a gorget and cyan trim pixels).
   48×48, origin (24,42), facings down/downSide/side/upSide/up (side = right, mirror for left).
2. **Gun layer**: `getGunSheet(arch, tier)` or `getCharacterSheet('gun_<arch>_t<0|1>')`, arch ∈ carbine|scatter|rail|launcher|arc.
   Anims: `a<i>` hold, `f<i>` fire recoil (3 frames, 40/50/60 ms, `'active'` on f0), `c<i>` alt-charge loop, with i = `gunDirIndex(aim)` over 16 dirs.
   Origin = the grip pivot. Draw it at feet + `ROOK_HAND_ANCHOR[facing]` (mirror x when the body is mirrored). Draw it BEHIND the body when `sin(aim) < -0.35`.
   The muzzle is at pivot + dir × `GUN_MUZZLE[arch]`. Guns are natively rasterised per angle, never rotated, and flipped across their axis when aiming left so they are never upside-down. Tier 1 adds attachments and a brighter core.
3. Order: shadow (baked in the body) → gun if aiming up → body → gun otherwise → muzzle flash (VFX).

## Rook anim keys (all facings)
idle 4 (loop) · run 8 ('step' on f0, f4) · **aim** 4 (loop, gun-hold pose) · **aim_run** 8 · **backpedal** 8 · **strafeR** 8 · **strafeL** 8 · dash 4 · hit 3 · death 10 (held) · spawn 8 ·
**fire** 3 (active f0) · **alt** 4 (active f1) · **ability** 6 (Ash Core, active f2) · **vent** 6 (active f1 = start the vent_steam VFX) · `blade.light1/2/3, heavyCharge, heavy, special, idle, run, dash, hit` (Breaker melee) · **melee** = blade.light1.
The Ash Core light is at `ROOK_CORE_OFFSET[facing]`.

## Wave-2 VFX names (all 'play'/'side' unless noted)
`muzzle_carbine|scatter|rail|launcher|arc` (16 dirs as `a<i>`, 3 frames 30/35/45 ms, origin = muzzle) · `proj_bullet`, `proj_pellet`, `proj_slug`, `proj_grenade` (4-frame spin), `rail_beam` and `arc_beam` (16 px tileable segments facing +x: repeat along the beam), `arc_chain`, `shell_casing` (4-frame tumble) — these face +x and are small, so rotate them in the low-res target ·
`scorch` (decal) · `explosion_small` (6 frames) · `explosion_large` (8 frames) · `vent_steam` (6 frames, origin at the gun) · `core_burst` (7 frames, active f1) · `afterimage_fire` (3-frame cyan dash-through-fire ghost).
Wave-1 names are unchanged: sparks, dust, death_burst, smears, ember wave, slag glob, spawn_portal.

## NPCs
`npc_maren`, `npc_cinder`, `npc_ilo`, `npc_okoro`, `npc_juno`, `npc_survivor_a|b|c`: idle 4 frames + talk 4 frames (mouth flaps, gesture), facings down and side. Same rig and style recipe as Rook.
Gallery: `/gallery/characters.html?section=npcs`, `?section=guns`, `?sheet=rook@a2`.

## Wave-2 critique rounds
- Rook R1 (gallery, 5 facings × 3 tiers, w2_tiers.png): a knee-length cloak made a red blob in side and up, there was too much bright crimson[3] (close to enemy intent), the cowl hid the core and chest plate, and the pauldrons were shapeless blobs.
  Fixed with a waist-length cloak, crimson[2]-dominant thresholds, a shorter cowl, and flat pauldrons with a dark rim (w3_tiers.png).
- Rook R2 (IN GAME, w8_crowd.png + w8_side_by_side.png vs Eastward): the crimson and pale mask pop on the blue floor and against the brown/ember enemies. The lower body read as dark noise next to Eastward's clean light clothing blocks.
  Fixed with lighter armour and trouser planes and ceramic knee plates on all tiers (w9_side_by_side.png).
- Rook R3 (IN GAME movement, w10_*): the read holds while moving and dashing. Rook is still smaller on screen than Eastward characters (head about 35 % of the body vs about 50 %), with less facial and clothing detail.
- Guns R1 (gallery, w4_guns.png): 16 angles are clean and upright, with distinct silhouettes. Tier 1 differences were too subtle, so the tier-1 core now burns brighter at rest.
- VFX R1 (w5_vfx): muzzle flashes were tiny and blocky, arc_beam was a crude step function, the explosion was a flat disc followed by a noisy donut, and the steam read as rocks.
  VFX R2 (w6_vfx): the explosion is rebuilt from clustered puffs (flash with spikes → billowing fireball → rising smoke), the lightning jitter is finer, the flashes are 1.5× larger with white cores, and the steam is lighter with highlights.

## Honest status / open issues
- **The engine has NOT integrated the gun layer yet.** player.ts still uses 'hunter' + blade anims, so the gun, aim, strafe, fire, alt, ability and vent anims and the gun VFX were verified in the gallery only, not in game. This is the next blocking integration request.
- Rook's crimson sits close in hue to the pink enemy telegraph sector. Value and motion separate them, but a critic should check.
- Juno's ember-orange jumpsuit is saturated. The NPCs were judged in the gallery only (one round).
- Guns are rect-built: silhouettes read, but they lack hand-placed detail such as bevels, vents and decals compared with Dreadhunter's guns.

## Integration requests (wave 2)
- **Engine:** composite the Rook layers as described above. Use 'rook@a<tier>' from the equipped armour, the gun overlay from the equipped gun's archetype and tier, aim/aim_run/backpedal/strafe while firing, and fire/alt/ability/vent anims with muzzle_* + proj_* + shell_casing VFX.

## Wave-2 follow-up rounds
- **Guns R2** (g2_guns_row.png): added panel seams every 4 px on charcoal bodies, vent slots on ceramic shrouds, and specular steel[4] ticks plus a steel[1] top bevel on metal and dark parts. The tiers now differ clearly.
  Vs Dreadhunter: its in-play guns are tiny 3D meshes and it reads through big effects, so our pixel guns are more legible at play scale. The remaining gap is hand-placed decals and asymmetric bevel shapes.
- **Rook vs telegraph hue (IN GAME, n_crimson_cmp.png before/after):** crimson[3] lit planes sat right next to the pink hatched enemy sector. The light tone is now rust ember[2] (hood, cowl, cloak). Rook still reads as a deep red hood but no longer competes with the pink telegraph.
- **NPC R2:** Juno's jumpsuit was too saturated (ember[3] everywhere). It is now ember[1..2] with a bone[3] light tone and charcoal trousers.
  Faces vs Eastward remain the main gap: Eastward heads are about 50 % of body height with expressive eyes and mouths, while ours are 8 px heads with 1 px eyes. That is a deliberate scale choice for 48 px frames, but a larger-head NPC variant would be the next step.
- **Engine gun-layer verification (IN GAME, k1_fire1.png):** the engine now composites `rook@a<tier>` + `gun_<arch>_t<tier>` at ROOK_HAND_ANCHOR, plays muzzle_* and shell casings, and selects aim_run/backpedal/strafeR/strafeL/vent by aim-relative movement (player.ts:429–459).
  Firing is verified on screen: gun in hand, cyan muzzle flash, cyan tracers. Strafe, backpedal and vent are wired in code, but my captures failed to frame Rook (the camera doesn't keep the player centred), so they are NOT yet visually verified in game. They are verified in the gallery only.
- **Not done:** a usable Unsighted character crop comparison. The automatic crop missed the character, so it needs a manual crop region.

## UI art API (for the UI agent)
```ts
import { getRookPreview, getWeaponIcon, getPortraitSheet, PORTRAIT_IDS } from '@/art/characters';
getRookPreview(armorTier: 0|1|2, weaponArch: 'carbine'|'scatter'|'rail'|'launcher'|'arc'|null, weaponTier: 0|1, facing?: Facing): HTMLCanvasElement // 48x48, cached
getWeaponIcon(arch, tier, size = 48): { canvas, emissive }   // native 2x-detail render, tilted 20°, tier 1 = attachments + lit core
getPortraitSheet(id) / getCharacterSheet('portrait_<id>')     // 48x48 dialogue bust, faces right (mirror for a right-side box)
```
- The preview composites body + armour + gun with the engine's rules (gun behind the body when facing up), with emissive merged in. Upscale it by an integer factor with nearest sampling.
- Portrait ids: `rook, maren, cinder, ilo, okoro, juno, survivor_a, survivor_b, survivor_c`. Anims (facing 'side'): `neutral` (1 frame), `talk` (2 frames × 140 ms loop), `happy`, `angry`, `sad`. Origin is the top-left. Glowing bits (Rook's visor, goggles, the codex, the forge arm) are in the emissive layer.
- Gallery: `/gallery/characters.html?section=ui`.

## Gap-closing round (in game, clipped at Rook's live screen position: tools/hunter-vfx-ingame3.mjs → k4_review.png)
- Screen position = (player − world.camera) × 2 + (640, 360). The script clips 240×200 there.
- **Verified in game:** fire, strafe (firing while moving across the aim), backpedal (moving away from the aim, legs reversed, cloak trailing forward), alt-fire (heavier flash + tracer), and the vent pose (gun lowered, heat bar draining).
- The first attempt strafed up into the north wall console, so only the engine's correct cyan x-ray outline showed. The test now strafes down.
- **Defects found (engine side):** (1) `vent_steam` is never spawned on vent, so the vent has no steam. (2) The Q ability plays my `ability` anim, but the gun overlay and a white blade-like line draw over it, and `core_burst` is never spawned.
  Request: spawn `vent_steam` at the muzzle on the vent's 'active' frame and `core_burst` at Rook's feet on ability 'active'. Hide the gun overlay during `ability` (the arms are flung wide).
- The page dies (window.__game lost) on some runs, from HMR reloads while other agents edit, so the capture script needs retries.
- **Unsighted comparison** (k4_vs_unsighted.png, unsighted_02.jpg Alma crop at matched scale): Rook and Alma are the same on-screen size (about 26–30 px) and both read instantly.
  Alma has more value variety in the body (white hair, blue suit, skin), while Rook's lower body is the weakest part (charcoal). Unsighted_01 (menu portrait) was the reference for the portraits.
- **Portraits critique:** next to Unsighted's hand-painted bust, ours are template faces built from shaded ellipses. They have distinct hair, skin, accessories and 5 expressions, but less painterly detail. Fixed: Rook's portrait now has the hood peak, cowl and ceramic pauldrons (it read as a round helmet), and survivor_a's long hair no longer wraps under the chin like a beard.

## V-022 (gun feedback too small, Rook static while firing, lost over lava) — fix rounds
**Art changes**
- `muzzle_*` is about 1.8× larger (sheet 60×60, origin = muzzle), with a white-hot bloom disc on f0 and a cyan[1] outline on f0–f1. Lengths: carbine 17 px, scatter 18, rail 26 (+ ring), launcher bloom r10, arc 15 + core.
- `proj_bullet` is now 18×7 with a 3 px core (white tip + cyan halo); it was a 1 px line. `proj_pellet` is 10×6.
- `spark_normal` radius 7 → 11, star arms 9 px, 2 px particles.
- Gun recoil frames `f<i>` now kick 4 / 2 / 0.8 px (were 2.5 / 1.2 / 0).
- Rook's `fire` anim is a visible cycle: f0 leans back 2 px, root −0.8, bob +1, head thrown back, cloak and cowl flick; f1 is half that; f2 settles.
- Lava readability: Rook now has a pale bone[3] rim on the upper-left silhouette edge of the hood, cowl and cloak, so the warm crimson doesn't melt into lava glow.

**Engine requests**
- **Play the body `fire` anim on every shot**, restarting it per shot (each lasts 150 ms). The motion-sheet problem is that the body stays on `aim`/`aim_run` while only the gun recoils. When moving, overlay `fire` or skip it; the gun recoil carries the motion.
- Muzzle `frameMs` 35 is fine (3 frames, about 105 ms). Use `spark_normal` for gun impacts on every hit.

**Verification (IN GAME, Ashkar dungeon seed 7)**: `v1_review.png` (held fire and strafe) shows large cyan muzzle blooms, bold 3 px tracers and the pale hood rim. `v2_review.png` (Rook beside a lava pool, firing) shows the silhouette, tracers and sparks reading against lava.
- Not yet verified: the body `fire` cycle in game (it depends on the engine request), and Rook standing directly ON a lava tile (my teleport placed Rook beside the pool, behind a wall).
