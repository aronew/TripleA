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
