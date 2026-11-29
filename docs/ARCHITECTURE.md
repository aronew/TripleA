# ASH CIRCUIT — Technical Architecture

## Stack (and why)
- **TypeScript + Three.js (WebGL2) + Vite**, delivered in the browser. The user asked for Three.js, and the
  environment has Node 22 and Playwright Chromium for headless runtime capture. There is no native
  engine or display available.
- **No other runtime dependencies.** Do not add packages; the lead must approve any new package first.
- **Original assets only.** Sprites are authored in code at native pixel resolution (`src/art/core/pixel.ts`), audio is synthesised
  with WebAudio, and fonts are hand-authored bitmap glyphs. Record provenance in `docs/ASSETS.md`.

## Rendering pipeline
1. The game simulates at a fixed **60 Hz** (`SIM_HZ`). Rendering runs on rAF and interpolates positions.
2. The scene renders into a **640×360 logical render target** (`LOGICAL_W/H`) with an orthographic camera,
   using 1 world unit per logical pixel. Sprite positions are snapped to whole pixels.
3. **Lighting**: a separate low-res light buffer accumulates biome ambient plus point lights (`LightDef`) and
   applies quantised falloff so the light keeps a pixel character. Composite = `albedo * light + emissive`, then a restrained glow on the
   emissive layer, a vignette and an optional film grain.
4. **Upscale** to the canvas with nearest-neighbour sampling at the largest integer scale that fits, with letterboxing.
   Sub-pixel camera smoothing renders a 1px-padded target and offsets the blit by the camera fraction.
5. **UI** draws into a 640×360 Canvas2D (pixel font, no smoothing), which is uploaded as a texture and composited
   last at the same integer scale. All text uses the bitmap font, so the UI keeps the same pixel density.

World coordinates use +y down and are mapped to Three's (x, −y). Depth: `renderOrder`/z from feet `sortY`.

## Module layout & ownership (agents edit ONLY their own paths)
| Path | Owner | Purpose |
|---|---|---|
| `src/shared/**`, `src/art/core/**`, `docs/*.md` (top level), `package.json` | Lead | contracts, palette, PixelCanvas |
| `src/engine/**` | Engine/Combat | loop, renderer, lighting, camera, input, collision, scene manager, sprite batching |
| `src/game/**` | Engine/Combat (others via integration) | player, weapons, combat rules, entities, scenes |
| `src/game/enemies/**`, `src/game/bosses/**` | Enemy AI (phase 2) | enemy brains, encounters, bosses |
| `src/art/characters/**`, `src/art/vfx/**` | Character & VFX art | hunter, enemies, bosses, NPC sprites, VFX sheets |
| `src/art/env/**` | Environment art | tilesets, autotiler, props, map→layers renderer |
| `src/gen/**` | Procgen | room templates, dungeon generator, validation, debug dump |
| `src/systems/**`, `src/data/**` | Items/Progression | items, loot, modifiers, stats, augments, economy, quests, save |
| `src/ui/**` | UI | bitmap font, widgets, HUD, menus, screens |
| `src/audio/**` | Audio | WebAudio engine, SFX synthesis, adaptive music |
| `tests/<area>/**` | each area owner | vitest unit tests |
| `gallery/<area>.html` + `gallery/<area>.ts` | each area owner | standalone visual inspection pages |
| `tools/<area>-*.mjs` | each area owner | capture/debug scripts (Playwright etc.) |
| `docs/agents/<area>.md` | each area owner | area notes, report, known defects |

If you need a change in a file you do not own, write the request in your `docs/agents/<area>.md` under
"Integration requests". Do not edit that file yourself. Adding OPTIONAL fields to `src/shared/types.ts` is allowed if you note it in your report.

## Key contracts
All of these live in `src/shared/types.ts`:
- **LogicalMap** (procgen → env art + engine): grid of `Cell`, rooms, doors, props, start, boss/exit room.
- **BakedSheet / BakedAnim** (art → engine): canvases per frame, durations in ms, origin at the feet, optional
  emissive layer, and `events` (`'active'` = impact frame). The engine time-warps an attack animation so the `'active'`
  frame lines up with the attack's active window. Facing `'side'` faces right, and left is a mirror.
- **StatBlock / ItemInstance / Loadout / TriggerEffect** (systems → combat): `computeStats()` produces the StatBlock.
  Augments declare `TriggerEffect`s, and the combat system implements the effect executors.
- **LightDef**: lights emitted by maps, props, projectiles and VFX.

### Art API
- `src/art/characters/index.ts` exports `getCharacterSheet(name: string): BakedSheet`. It holds the player `'hunter'`, enemies
  by id, bosses by id, and NPCs. Player anim keys: `idle, run, dash, hit, death, spawn` plus per-weapon
  `<weapon>.light1|light2|light3|heavyCharge|heavy|special` (weapon = WeaponArchetype). Enemy keys: `idle, move,
  windup, attack, recover, hit, death` (plus extra named attacks, e.g. `windup_slam`/`attack_slam`).
- `src/art/vfx/index.ts` exports `getVfxSheet(name): BakedSheet` (slash smears per weapon, impact sparks, dash
  afterimage, hit flash, death burst, projectiles, telegraph decals, pickups, status icons).
- `src/art/env/index.ts` exports `renderMapLayers(map: LogicalMap): MapLayers`, where
  `MapLayers = { ground: Chunk[]; groundEmissive: Chunk[]; uppers: UpperSprite[]; lights: LightDef[]; ambient: number }`.
  `Chunk = {x, y, canvas}` covers world-px chunks of ground (floor, decals, pit/hazard, wall bases).
  `UpperSprite = {x, y, sortY, canvas, emissive?}` covers wall faces, wall tops, tall props and pillars that y-sort with actors.
  It also exports `getBiomeAmbient(biome)` and `getPropSprite(kind, variant, biome)`.

### Engine API (for other phase-2 agents)
The engine agent documents this API in `docs/agents/engine.md`: entity base class, `world.spawn()`, hitbox and hurtbox
registration, `world.damage()`, status application, projectiles, telegraph decals, camera shake and kick, hit-stop,
the audio hook (`sfx(id, opts)`), and the UI hook.

## Combat model (summary; details in docs/agents/engine.md)
- Actor state machines with explicit phases `startup → active → recovery`, plus cancel windows (`dashCancelFrom`,
  `comboCancelFrom`) and a 150 ms input buffer.
- Hitboxes are geometric shapes (circle, arc sector, capsule, rect) in world px. Each attack instance tracks the
  set of targets it has already hit. Hurtboxes are circles. Dash i-frames are an explicit window during which hurtboxes are disabled.
- Poise: every enemy has a poise value. Hits deal poise damage, and a full break causes stagger. Light enemies flinch on any hit.
  Heavy and armoured enemies only flinch on a poise break. Knockback uses deterministic impulses with friction, never free physics.
- Hit-stop uses frame counts per attack weight (light 3, heavy 6, finisher 8, crit +2, capped). Camera kick goes along the hit
  direction, and shake comes only from heavy or explosive events. Both respect the accessibility settings.

## Persistence
`src/systems/save.ts`: versioned JSON in localStorage (`ashcircuit.save.v{N}`), with migrations, a checksum, and
backup slots. Settings live separately (`ashcircuit.settings`).

## Determinism & debugging
- All procgen uses `src/gen/rng.ts` (seeded, splittable). `Math.random` is never used in gen or art.
- The `?seed=123&scene=dungeon&planet=ashkar&floor=0` URL params jump straight into a seed. `?scene=lab` opens the combat lab.
- `tools/gen-dump.mjs` (procgen) renders any seed to PNG/ASCII. Failed seeds are written to `captures/failed-seeds/`.
