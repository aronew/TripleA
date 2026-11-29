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
(none yet)

## Critique log
(rounds appended below)
