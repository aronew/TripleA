# Enemy & Boss Art — agent notes

Owner: enemy/boss art director/animator.
Paths: `src/art/characters/enemies/**`, `src/art/characters/bosses/**`, `gallery/enemies.html|ts`, `captures/enemies-art/`.

## API (live now)
- `src/art/characters/enemies/index.ts`: `getEnemySheet(id): BakedSheet | null`, `listEnemySheets()`, `ENEMY_META` (role, frame size, suggested hurtbox).
- `src/art/characters/bosses/index.ts`: `getBossSheet(id): BakedSheet | null`, `listBossSheets()`, `BOSS_META`.
- Lazy bake + cache. Ids without finished art return a TEMP sheet whose name starts with `TEMP:`, with every standard key present.
- Gallery: `/gallery/enemies.html` (`?strip=1`, `?id=a,b`, `?section=sil|lineup|sheets`, `?mode=emissive|albedo`, `?bg=grey`).

## Status
(updated as work lands — see Final report at the bottom)

## Integration requests
- **enemy-ai (crucible_saint P2, V-020)**: the AI currently plays the P1 keys in every phase, so the P2 form never shows. The sheet now has a P2 variant of EVERY key, `<key>2` (e.g. `idle2`, `move2`, `hit2`, `recover2`, `windup_slam2`, `attack_slam2`, `windup_pour2`, `attack_volley2`, ...), plus `phase2` (the transform, non-loop, 1000 ms). Request: in `CrucibleSaint.animKeys()` play `phase2` during `phase === 'transition'`, and when `phase === 'p2'` try `k + '2'` before `k` for every key (`resolveAnim` already falls back). Same frame counts and 'active' frames as the P1 keys.

## Critique log
### Wave 1 critique (Tier 1)
- cinder_husk R1: upright blob, confetti seams, floating eye bar. R2: pitched rig (hump wedge, low head), connected molten cracks, club forearm + 3 talons; windup claw curled scorpion-style over head; attack claw no longer clipped. Remaining: head detail weak at 1x; mid-tone dominant.
- ember_mite R1: plates hid the core, read as a beetle. R2: smaller parting plates, larger glowing core; fuse ring + crimson swell reads strongly. Remaining: core shading flat.
- slag_spitter R1: steel-blue shell read as a robot, sac window looked like a lantern. R2: basalt shell, branching vein cracks, enlarged gland. Remaining: legs nearly invisible (intentional low profile), smoke pixel-y.
- forge_brute R1: strong top-heavy silhouette with stacks and fists; slam/sweep windups read. Remaining: the iron ramp is too uniformly blue (needs warmer rust and more value range); overhead arms overlap the helm; the vented weak point is small.
- training_dummy R1: simple post/drum/bucket effigy; wobble and shatter/rebuild work. Remaining: plain, little character.
- Lineup vs hunter: scale is correct (small ≈ hunter height, brute ≈ 2x).

## Final report (wave 1)
Sheets (side facing only; the engine mirrors):
- training_dummy 48², origin (24,42): idle4 loop, hit4, death6, rebuild7; move/windup/attack/recover = 1-frame still aliases. Hurtbox r8 @12.
- cinder_husk 32², (16,28): idle4L, move6L (step 0,3), windup4 350ms, attack3 active@1, recover4 ~480ms, hit2, death10. r7 @9.
- slag_spitter 32², (16,28): idle4L, move6L, windup5 560ms, attack3 active@0 (spit frame; spawn the glob from the mouth ~(+7,-14) of the origin), recover4, hit2, death9. r8 @8.
- ember_mite 32², (16,27): idle4L, move4L 60ms, windup6 500ms (fuse), attack6 active@0 (burst, ends empty), recover3 (fuse snuffed), hit2, death7. r5 @5.
- forge_brute 64², (32,58): idle4L, move6L, windup_slam5 720ms, attack_slam4 active@1, windup_sweep4 600ms, attack_sweep4 active@1, windup/attack = slam aliases, recover5 ~780ms (furnace vented = emissive weak point on the chest), hit2, death10. r14 @18.
Every death ends on an empty frame. Emissive uses the same colours as the albedo (hunter recipe). Baked shadow at the origin.
TEMP: all Tier 2–4 enemies and all bosses (palette blobs, every key present).
Gallery: /gallery/enemies.html (?strip=1&s=4&id=..., ?section=sil|lineup). Captures are in captures/enemies-art/.

### Wave 1 round 2/3 (after lead correction)
- forge_brute R2: iron ramp now warm (ink2/bone1/steel1) with a brown furnace barrel and brighter rust; overhead slam fists moved forward of the helm (no overlap); vented weak point enlarged to a 5×5 white-hot core. Remaining: the plate still reads somewhat blue on the lit side (intentional cold edge); the sweep windup fist hides partly behind the torso.
- training_dummy R2: added a scrap-nail crown and a hanging chain tag, so the silhouette has a crown/arms/post read. Remaining: no idle personality beyond the sway.
- cinder_husk R3: higher contrast on the torso (k 1.6), an ash spec on the hump, a brighter head so it separates from the body.
- ember_mite R3: the core is shaded in two tones (rim/bright) rather than flat.
- slag_spitter R3: smoke is smaller and darker (ink ramp), and no longer looks like blue pixel noise.
- Silhouette test captured (captures/enemies-art/sil_r1.png): dummy = upright cross/post; husk = forward wedge + claw; spitter = round sac + tube; brute = tall top-heavy block with stacks/fists; mite = tiny flat dome (round ball + ring in fuse). All five roles are distinguishable in black on grey. Weakest pair: husk idle vs spitter idle at 1× (similar mass), but they are separated by the tube vs the claw.

### V-007 / Ashkar identity (crowd in the real lab, 5 overlapping brutes + husks)
- R1 (crowd_r1.png): switched all Ashkar ramps off steel-blue to warm basalt/rust (ink/ember0/bone), added molten seam bands on brute plate joins, and a `topRim` pass (lib) giving each sprite a bone[4] top-plane edge. Brutes separated, but read beige/bleached on the warm lab floor.
- R2 (crowd_r2.png): darkened the iron mid to ember0 and the barrel to ink. Each stacked brute now separates by the bone rim on its top edge, the ink outline and two glowing seam bands per body. Husks are dark crust with orange cracks. Hue family is warm, clearly apart from the cool hunter. Remaining: the stack is still a dense row at heavy overlap (gameplay separation steering would help); the seam bands are similar on every brute (no per-instance variation).

## WAVE 2 (DIRECTION v2: twin-stick, waking Circuit machines)
### Ashkar recast (ids unchanged)
- All Ashkar enemies are waking colony/foundry machines: dim cyan[0..1] dormant Circuit nodes (husk hump, brute breastplate). New lib FX: `machineBurst` (spark streaks + outlined tumbling bolts/plates) is on every Ashkar death; `hitSparks` (bright ember spark fan) is on hit frames so hits read under bullet spam.
- The spitter is the ranged unit: its throat is the muzzle. Spawn the glob on `attack` frame 0 at about (+7,-14) from the origin. The muzzle flash is baked in.

### censer_knight (elite, 64², origin 32,58) — rounds
- R1: read as a shielded knight, but the shield was narrow (7px), the censer small, and the smear started behind the head. R2: slab shield 11×34 with a bone front rim (switches to crimson during the charge); censer r5. The `block` loop shows sparks bursting off the shield face plus a rim flare, so it reads as "stops bullets". Remaining: the attack smear still starts behind the helm; in recover the shield swings aside and covers part of the reactor.
- Anims: idle4L, move6L, windup4 (600ms censer whirl) / attack3 active@1, windup_charge4 (520ms) / attack_charge4 LOOP active@0 (hold while charging), block2 LOOP, recover4 (~610ms, back reactor exposed = weak point at about (-9,-30) from the origin), hit2, death9 (shatter + machine parts).
- Hurtbox r13 @18. AI: bullets from the front 120° should be blocked while not in recover or windup; play `block` on blocked hits.

### crucible_saint (boss, 160², origin 80,150) — 3 rounds
- R1: tiny hammer hanging at the hip, a lampshade grid of robe seams, a flat blue plate for a crucible, a carrot-orange solid mitre. R2: the hammer is held upright as a sceptre with a 26×17 head, two irregular robe seams, a deeper crucible with a visible molten surface, an iron mitre with a gilt band. R3: the slam windup hammer was hidden over the crown, so it is now raised clear above the halo; the slam impact was clipped at the frame edge, so it now lands at about x 120; the P2 transform gets a core flash; molten-rain globs were spawning off-frame (fixed); summon runes enlarged.
- Remaining: the robe is a large flat dark triangle (needs plate detail); in P1 the chest core reads as an "M" glyph; the crucible bowl is still steel-grey; the halo is static (no rotation frames).
- Anims (side): idle4L, idle2 4L (P2), move4L, windup_slam5 (910ms) / attack_slam4 active@1 (radial shockwave at the hammer head, about (+40,0) from the origin); windup_pour3 (600ms) / attack_pour4 active@1 (stream lands at about (+20..25,0)); windup_summon3 / attack_summon3 active@0 (runes at x -54, 0, +54); windup_molten_rain3 / attack_molten_rain3 active@0 (globs launched; the grid impact is the engine's job); windup_volley3 / attack_volley3 active@0 (12-bullet ring from the chest core at about (0,-76) from the origin); recover4 (~720ms); hit2, hit2b → `hit2` (P2 variant); phase2 5 (1000ms transform, non-loop); death10 (~1.4s, ends empty). windup/attack alias the slam.
- Weak points: chest core at about (0,-76) from the origin, radius 7 (P1, behind ribs, suggest 0.5× damage) / radius 9 (P2 exposed, suggest 1.5×); crucible surface during pour/rain at the crucible position. Body hurtbox r30 @40.
- Captures: saint_r1/r2/r2b/r3/r3b.png, knight_r1/r2.png, sil_w2.png, lineup_w2.png, crowd_w2.png.

### Not done this wave
- Side-by-side reference crops vs the benchmark games were not produced (only a glance at one reference image); the boss has not been seen in-game (no boss spawn hook found in the lab). Tier 3/4 enemies and the other bosses are still TEMP.

### Wave 2 gap-closing
- **censer_knight R2**: the smear is now centred ahead of the helm, sweeping from overhead down to the front over the shield. In recover the shield drops low in front (lowered, foreshortened) and no longer covers the back reactor. In-game (`ingame_knight.png`, spawned via `__game.spawn('censer_knight')`): it spawns, mirrors toward the player, and the shield slab faces the hunter. Remaining: dark-on-dark against the blue lab floor; the bone rim is the only strong edge.
- **Side-by-side** (`sbs_boss_r0/r1/r2.png` vs Unsighted's crab boss and Dreadhunter; `sbs_knight_ingame.png` vs Eastward):
  - Boss r0 → r2: the flat robe triangle became three tiered lames with lit top edges, rivets, plate splits, molten light leaking from the gaps and a scrap hem. The "M" rib glyph became a concentric grille with a cross, lit on the upper-left. The crucible is now scorched iron (no longer grey) with glowing drips. The halo has nodes that run around it across the idle and move frames (rotation read). Added pectoral edge lines, a cable, a shoulder finial and three hanging reliquary chains with ember lamps.
  - Honest gap vs the benchmarks: Unsighted's boss has much denser clustering (many 2–4 px clusters, more hue variation, multiple highlight rims). Ours still has large mid-tone planes; the chains are dark-on-dark and barely read. Eastward characters have stronger value contrast and readable faces; our Ashkar enemies are darker and rely on emissive accents. Next: a second highlight tone on plate edges, more emissive detail density on the boss's upper body, and lighter mid-tones for enemies on dark floors.
- **Boss in-game**: not verified. docs/agents/enemy-ai.md has no lab spawn support for crucible_saint yet; re-check when it lands.
- **Boss in-game (update)**: crucible_saint is already registered in src/game/enemies/registry.ts and spawns in the lab (`ingame_boss.png`). Scale and presence are right (about a third of the screen height); the chest core, crucible melt, visor and halo read at a glance under the lab lighting. Weakness: the lower robe lames go very dark under ambient light; only the molten gap lines carry it. Next: lift the robe mid-tone one step or add emissive vents.

### Wave 2 detail/contrast loop (rounds 1–3, in-game)
- lib: `edgeLight()` runs in `finish()`. Upper-left silhouette edge pixels step one ramp tone lighter, giving a second highlight tone on every enemy and boss.
- R1 (`ingame_boss_r2`, `ingame_t1_r2`/`sbs_t1_r2`): mids lifted ember0→bone1. Boss: bright chain links, glowing vent slots on each robe tier, verdigris (teal) patina spots, dim-cyan circuit traces and ember rivet lights on the cuirass. Result: everything held up on the dark floor, but the Ashkar enemies turned grey/beige and lost their warmth; they read colourless next to Unsighted.
- R2 (`ingame_t1_r3`, `sbs_t1_r3`): mids changed to rust ember1 (IRON/CRUST/SHELL = ink2 / ember1 / bone2-3). In-game the husk, brute, knight and spitter now separate clearly from the blue lab floor, in a saturated warm rust family, closer to Unsighted's strong local colour. The boss's circuit cyan was clamped back to cyan[0..1] per spec.
- R3 (`ingame_boss_r3`): the boss reads in-game; chains, vents, traces and the crucible are all legible. Remaining vs benchmarks: the boss's upper torso and mitre are still large flat light-grey planes (needs plate breakup and a third shadow cluster); the husk/brute silhouette interiors are less clustered than Eastward's characters; no faces/expressive details.

### Wave 2 final round (R4, `sbs_r4.png`, `ingame_t1_r4.png`, `ingame_boss_r4.png`)
- Boss: the cuirass is broken into plates by dark seams with a lit lip, plus a third shadow cluster on the right flank. The mitre has two band seams and a shadowed right facet. In-game the torso no longer reads as one flat grey slab.
- Husk/brute: 2px chip/rivet clusters (shadow + lit pair) inside the torso. Focal features: the husk has a crimson lens in a black socket; the brute has a 2×2 visor sensor; the knight a lens over its visor slit; the spitter a 2px eye with a dark brow.
- Honest residual vs Unsighted/Eastward: their sprites still have higher cluster density, richer hue shifts and character faces. Ours read clearly and warm on the dark floor but stay more "graphic/blocky"; the mid-torso planes on the boss and knight are still broad. The in-game husk crop caught the hit flash, so its new eye was not judged cleanly in-game (it is visible in the gallery strips).


### M2 fixes: V-018 (Ashkar value on Ashkar floors) and V-020 (boss P2 form)
- V-018 R1, in the real dungeon (`/?scene=dungeon&planet=ashkar&floor=1&seed=7`, `dungeon_r1.png`): Ashkar enemies (husk, spitter, brute, knight, mite) now get an EMISSIVE ember[4] top-plane rim (lib `topRim(..., glow)` via `finish({ rim, rimGlow: true })`) on top of the lifted rust mids and edge highlight. On dark basalt they now read as hot-edged machines, not debris; the brute and husk silhouettes pop. Remaining: the knight's shield face is still dim; the husk eye is small at 1×.
- V-020 R2 (`saint_p1_vs_p2.png`): P2 now sheds the upper robe plates to show a molten ribbed interior, the gate core grows (r 12, cyan-white), the halo blazes ember with an inner crimson ring, and the crown splits and burns. The silhouette and value are clearly different from P1. Not verifiable in-game until enemy-ai switches to the `<key>2` keys (request above); the current AI never selects idle2/hit2/phase2 (checked in `src/game/bosses/crucible_saint.ts` and `src/game/enemies/base.ts` `animKeys`).
