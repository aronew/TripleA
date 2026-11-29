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
(none yet)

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
