# ASH CIRCUIT — Art & Animation Specification

## Resolution & scale
- Logical resolution is **640×360**. The canvas scales it by an integer factor (2× at 720p, 3× at 1080p, 4× at 1440p) with nearest-neighbour sampling only.
- **Tiles are 16×16.** Wall faces show **2 tiles (32 px)** of vertical face under a 16 px wall top in a 3/4 oblique view.
- One perspective everywhere: **3/4 top-down oblique**. Floors are seen from above. Vertical surfaces show their
  south face only. Light comes from the **upper left** and every material is shaded that way.
- **Pixel density never changes.** Sprites are never scaled. Rotation is allowed only for small VFX (projectiles, sparks) and is
  applied in the low-res target, so the pixels stay on the logical grid.

## Character sizes (bounding frame / visible body height)
| Class | Frame | Body height | Notes |
|---|---|---|---|
| Hunter (player) | 48×48 | ~26 px | hooded, long tattered cloak, cyan visor-glint and ember lantern at hip |
| Small enemy | 32×32 | 14–20 px | reads at a glance; crimson intent eye/core |
| Medium enemy | 48×48 | 22–32 px | |
| Large/elite | 64×64 | 36–48 px | |
| Boss | 96–160 px | 64–110 px | multi-part, emissive weak points |
| NPC | 48×48 | 24–30 px | |

## Silhouette & readability rules
1. Every character and prop gets a **1 px outline in `ink[0]`**. Its interior uses its own ramps, never the outline colour.
2. **Floors are low-contrast and desaturated** (ink, steel, teal mid-dark). Characters and hazards are higher contrast.
   Walls and obstacles use lighter tops and darker faces. The floor and wall-top value gap must be at least 2 ramp steps.
3. **Crimson is reserved for enemy intent and danger**: windup glows, telegraph decals, enemy projectile cores and low-HP UI.
   Never use crimson as plain decoration.
4. **Cyan is the player's colour**: the visor glint, the dash afterimage, player projectiles and interactables. Enemy tech that uses cyan
   must be dim (cyan[0..1]) unless it is a weak point.
5. **Orange means heat, reward and fire**: lava, braziers, currency, burn.
6. Hazards always pair colour with **shape or motion** (animated edge, hatched pattern), so readability never depends on colour alone.
7. Shadows: every actor casts a soft-edged ellipse shadow (ink[0] at ~45% alpha, dithered edge).

## Animation conventions
- Frame durations are authored in ms. The base cadence is 80–120 ms for idle and run, and 40–70 ms for attack frames.
- Each action has a full set of states: **anticipation → active (smear) → recovery → settle**. Attacks include 1–2
  anticipation frames, 1 smear/active frame and 2–3 recovery frames.
- Run cycle: 6–8 frames, with contact and pass poses. The cloak and hood follow through with a 1–2 frame lag.
- Hit: a 1-frame full-white flash (handled by the engine via tint) plus a 2-frame recoil pose. Death: 6–10 frames ending in a held pose and dissolve.
- Enemy windups must be **at least 300 ms** (fast enemies) or **500 ms or more** (heavy attacks), shown by pose, crimson glow and a telegraph decal.
- Idle should breathe: a 2–4 frame subtle loop (cloak hem and lantern flicker).

## Palette & materials
The master palette is in `src/art/core/palette.ts`. Do not use hex values outside it.
- Ancient stone: teal ramp with steel highlights, carved glyph bands, moss substitute = teal[5..6] patina.
- Ruined tech: ink and steel panels, cyan[1..3] dormant lights, exposed cabling, hazard stripes from ember[2..3].
- Molten: ember ramp with an animated bright core (ember[6..7]) that is always emissive.
- Cloth: bone ramp desaturated with ink shadows. The hunter's cloak is ink[3..5] with a bone[2] lining and a ragged hem.
- Dithering: a 4×4 ordered (Bayer) pattern only, used for gradients over 3+ pixels, never on outlines.

## Planets (biome identity)
| Biome | Palette emphasis | Architecture | Hazards |
|---|---|---|---|
| **Ashkar** (Pyre-world foundry) | ink + ember, teal stone accents | colossal basalt monoliths, ziggurat foundries, chained crucibles | lava channels, flame vents, slag eruption |
| **Ulun** (Drowned archive) | teal + cyan, bone | flooded cathedral-archives, coral-encrusted data-stacks, arched aqueducts | deep water (slow), arc-charged pools, collapsing shelves |
| **Verge** (Crimson orbital necropolis) | ink + void + crimson accents | gravity-shattered tombs floating over the void, halo rings, reliquary engines | void pits, gravity wells, rift bursts |
| **The Last Ember** (hub station) | ink + steel, warm ember interior light | derelict ring-station, bulkheads, a central hearth reactor | none |

## UI
- Bitmap font: a 5×7 body font plus an 8×12 heading font, both hand-authored. Line height 9/14. Text is always bone[5] on ink[1..2]
  panels with a teal[3] 1 px edge. There must be at least 4.5:1 contrast. A larger text size option uses a 2× font scale.
- The HUD sits in the corners only. The centre stays clear for combat. Damage numbers are small and short-lived, and can be
  turned off.
- Spacing grid: 4 px. Panels have 1 px edges and 2 px inner padding minimum, and corners are cut, not rounded.
