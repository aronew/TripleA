# Procgen — notes, API, report

## Files
- `src/gen/rng.ts` is a seeded, splittable sfc32 RNG. It provides `int`, `range`, `chance`, `pick`, `weighted`, `weightedIndex` and `shuffle`. `fork(label)` derives a child stream from the root seed and the label only, so it does not depend on how many draws came before. String seeds are hashed.
- `src/gen/rooms/`
  - `template.ts` holds the template format, the legend, the 8 dihedral transforms and per-variant validation.
  - `generic.ts`, `planets.ts` and `special.ts` hold the authored rooms. `index.ts` exports `ALL_TEMPLATES`.
- `src/gen/dungeon.ts` provides `generateFloor` and `floorConfig`. It also exports the `floodReach` and `isSafeSpawn` helpers.
- `src/gen/encounters.ts` provides `planEncounter`, `ENEMY_ROSTER` and `BOSS_IDS`.
- `src/gen/validate.ts` provides `validateMap`.
- `src/gen/debug.ts` provides `mapHash`, `mapToAscii` and `renderMapRGBA`. It is DOM-free.
- `src/gen/index.ts` is the public barrel.
- `tools/gen-dump.mjs` bundles with esbuild and writes a PNG (plus ASCII with `--ascii`) to `captures/procgen/`.
  - Usage: `node tools/gen-dump.mjs <planet> <floor> <seed> [--ascii] [--scale=N]`.
  - `--scan <planet> <floor> <count>` prints stats and failure reasons, and writes retried seeds to `captures/failed-seeds/`.
- `gallery/gen.html` + `gallery/gen.ts` is an interactive seed browser. URL params: `?planet=&floor=&seed=`.
- Tests are in `tests/gen/templates.test.ts` and `tests/gen/floor.test.ts`. `GEN_SEEDS=N` overrides the default of 500 seeds.

## Public API
`generateFloor({ planet, floorIndex, seed }): LogicalMap` always returns a validated map.
- On failure it retries with a derived seed, up to 64 attempts. Each failure is recorded in `map.gen.failures` with the seed and the reason.
- If every attempt fails it throws. That has not happened in any test run.
- The same inputs always give an identical map: `mapHash` is equal, and a numeric seed matches the same number as a string.

Floor config:
| Floor | Rooms | Main path | Contents |
|---|---|---|---|
| 0 | 14–18 | 9–11 rooms | 1 treasure, 1–2 events, 1 rest, shop 50%, secret 60%, up to 2 loops |
| 1 | 16–22 | 10–12 rooms | 1–2 treasure, 1–2 events, 1 rest, shop 50%, secret 60%, 1 elite (right before the exit), up to 3 loops |
| 2 | 6–9 | start → 2–3 combat → rest → boss arena | optional treasure/event branch, secret 35% |

- `exitRoomId` is the boss room on floor 2.
- The exit/teleporter is the room's `exit` marker. On regular floors it is the Circuit gate. On the boss floor it is the gate core, which appears after the boss dies.

Optional fields I added to `src/shared/types.ts`:
- `RoomInfo`: `encounter?`, `entrances?` (socket cells, side, `to` room, `secret`), `eventType?`, `tags?`.
- New interfaces: `EncounterPlan`, `EncounterWave`, `EncounterSpawn`.
- `DoorInfo.side?`. `rooms[0]` owns the door.
- `PropPlacement`: `w?`, `h?` (footprint from the top-left x,y) and `markerTag?`.
- `LogicalMap`: `roomOf?` (Int16Array: room id, −2 = corridor, −1 = wall/void), `mainPath?`, `corridors?`, `gen?`.
- RoomInfo bounds (`x, y, w, h`) are the interior inside the template's 1-tile ring.

## Room templates
There are 52 templates. They are listed in `rooms/*.ts`, and each one is validated in every transform and planet.

| Group | Count |
|---|---|
| Generic combat | 14 (small / medium / large, including 3 large that are also elite-capable) |
| Generic elite | 2 |
| Ashkar | 5 (incl. 1 elite) |
| Ulun | 5 (incl. 1 elite) |
| Verge | 5 (incl. 1 elite) |
| Start | 2 |
| Treasure | 3 |
| Event | 5: shrine ×2, npc, lore, altar |
| Secret | 2 |
| Rest | 2 |
| Shop | 2 |
| Exit (Circuit gate) | 2 |
| Boss arenas | 3 (37×27, single south entrance) |

Legend (the full version is in the `template.ts` header):

| Group | Characters |
|---|---|
| Cells | ` ` void, `#` wall, `.` floor, `D` door socket (bbox edge only, runs of exactly 3), `*` planet liquid (ashkar lava, ulun flood, verge void pit), `~` hazard, `o` pit, `=` bridge, `x` low cover, `S` preferred spawn |
| Solid props | `P` pillar (adjacent cells merge into one footprint), `b` brazier, `c` crate, `k` console, `s` statue, `z` sarcophagus, `y` crystal |
| Decals | `d` debris, `w` cables, `v` vent, `n` banner |
| Markers | `@` start, `C` chest, `L` lore, `N` npc, `H` shrine, `R` rest, `A` altar, `M` merchant, `B` bossSpawn, `E` exit, `Q` bossEntrance |

Rules (enforced by tests):
- Every vertical wall run between open cells is at least 3 tiles (1 top + 2 face). Interior wall masses must be at least 3 tall.
- Sockets have wall jambs and 2 safe floor tiles inside them.
- Safe floor forms a single connected component.
- Each kind has the markers it requires.

**To add a template**, append a `RoomTemplate` to a list and run `npx vitest run tests/gen/templates.test.ts`. Transform variants that break a rule are dropped automatically. Use `transforms: 'mirror'` for rooms with a directional feature, such as a lore mural on the north wall.

Template usage is tracked per floor. A combat template is soft-capped at 2 uses, and any other kind at 1. Measured over 200 seeds: about 17 distinct templates per floor, with a maximum of 1.75 uses of any one template.

## Props and markers emitted
- **Prop kinds** follow env-art's `propKinds`: pillar, statue, brazier, console, crate, debris, vent, cables, banner, crystal, sarcophagus, chest_base, shrine (v0 event, v1 rest, v2 altar), monolith (lore), crucible, data_stack, coral, tomb, halo_fragment.
- **One kind is not in env-art's list:** `circuit_gate`, the exit gate prop. This is an integration request below.
- **Prop coordinates:** x and y are the top-left tile. Footprints are given in `w`/`h`.
- **Dressing:**
  - Ashkar: braziers along north walls, vents next to lava, a crucible landmark in the largest combat room.
  - Ulun: data_stack and coral.
  - Verge: tomb and halo_fragment.
  - All biomes: pillar pairs flanking entrances in large rooms, banners, debris, and corridor alcoves with a prop.
- **Marker tags:** playerStart, chest, lore, npc, shrine, rest, altar, merchant, bossSpawn, exit, bossEntrance.

## Encounter data shape
```
EncounterPlan  { kind: 'normal'|'elite'|'boss'|'ambush', trigger: 'enter'|'interact', sealDoors, budget, cost, waves }
EncounterWave  { trigger: 'enter'|'remaining', remaining?, delayMs, spawns }
EncounterSpawn { enemy, x, y, elite?, boss? }   // x, y are fractional tile coords
```
- **Budget** = (6 + 4·floor + intensity·(14 + 4·floor)) × the room-size factor.
- **Waves:** 1 to 3.
- **Composition:**
  - Each wave starts with 1 melee and 1 ranged enemy.
  - At most 1 swarm pack per wave.
  - Ranged enemies are at most about half of each wave.
  - Floor 0 allows heavies only when intensity is at least 0.45, and at most 1 per wave.
- **Placement:** ranged enemies take the spawn points farthest from the entrances. A swarm pack spawns clustered around one point.
- **Elite rooms** lead with `censer_knight` on Ashkar. On Ulun and Verge they lead with the planet's heavy, flagged `elite: true`.
- **Boss** encounters spawn `BOSS_IDS[planet]` at `bossSpawn`.
- **The cursed altar event** has an `ambush` plan with `trigger: 'interact'`.

## Test results (2026-11-29, a shared machine under load)
- `templates.test.ts`: 53 passed.
- `floor.test.ts`: 500 seeds × 3 planets × 3 floors = 4,500 maps. All passed `validateMap` and the room-kind count checks. This run took about 112 s.
- The retry rate is about 3–10% (reasons: "room count", "only N spawns", and rarely "north wall thin").
- Determinism passed.
- Perf: a warm floor-1 map averages 18–30 ms in node, including validation. The first call is slower (about 250 ms) because it parses the templates.

## Level-design critique rounds
These dumps are in `captures/procgen/`.

1. **ashkar f0 s7 and verge f2 s3**
   - Corridors are short (gaps of 5–7 tiles horizontally and 7–9 vertically). The main path snakes across the map well.
   - The boss floor runs start → 2 combat → rest → boss, which is the right pacing.
   - Loops were rare (0.57 per floor), so I raised the loop chance and cap.
2. **ulun f1 s11**
   - The elite gates the exit and the treasure branches have guards. Loops now average about 0.85 per floor.
   - Main-path combat chains were long (up to 6), so I raised the chance of a mid-path event from 50% to 75%.
3. **verge f0 s5 and ashkar f1 s23**
   - Measured metrics: map about 150×140 tiles; 18.3 rooms; goal path 290–300 tiles; corridors about 13.7% of floor area; zero thin walls and zero floor pockets.
   - Remaining weaknesses are listed under known defects.

## Iteration 2 (twin-stick pass, 2026-11-30)
- **10 new cover-heavy arenas** in `rooms/cover.ts`. All are 25×19 to 29×17, authored as mirrored halves.
  - Bunker and pillar-line layouts: bulwark, trenches, pillarlines, bunkers, crossfire.
  - Layouts with central features: liquidcover, gallery, redoubt, pillarblocks, switchback.
  - They use low-cover lines that block bullets (`x`), pillar lines, flank lanes and hard-cover wall masses.
  - That brings the total to 62 templates.
- **Small 16×13 arenas are retired from the main path.** They get weight 0 there and are used only in side branches. Main-path fights pick medium or large rooms, and large becomes more likely as intensity rises.
- **Less combat on the main path.**
  - There is always a mid-path event when the floor allows one.
  - The shop has a 50% chance to appear on the main path at about 1/3 of the route, instead of on a branch.
  - Main-path combat dropped from about 75% to about 60–65% (8.9 combat rooms of 15.5 on floor 0).
- **Biome hazards.** `~` is now biome-specific: lava on Ashkar, flood on Ulun, a void pit on Verge. Verge no longer shows lava-coloured hazards.
- **Corridor alcoves** now also get a debris or cables decal next to their prop.
- **Less grid look.** Gaps between rooms vary more (5–9 horizontally, 7–10 vertically), and room sizes vary more. Slots are still banded, because the wall-face guarantee depends on the bands.
- **Template cache.** `warmGenerator(planet)` parses every variant up front. `generateFloor` also warms automatically on the first call for a planet.
- **Perf fix.** Spawn sampling was O(n²·k) and is now incremental O(n·k).

Results:
- All 500 seeds × 3 planets × 3 floors passed `validateMap` and the config checks. The suite took about 95 s.
- A warm floor-1 map takes 17 ms on average. Under heavy contention from other agents (load around 18) it rose to 80–114 ms, so the perf assertion can fail on a busy machine.

## Encounter pacing tuning (iteration 3)
Planned kills per floor are measured with `node tools/gen-kills.mjs 60`. They count spawns from the encounter plans, excluding bosses and the altar ambush. Each cell is the average with [min–max] in brackets.

| Floor | Ashkar before | Ashkar after | Ulun after | Verge after |
|---|---|---|---|---|
| f0 | 57 [34–91] | 47 [31–70] | 37 | 34 |
| f1 | 99 [59–142] | 71 [49–93] | 62 | 57 |
| f2 approach | 32 | 22 | 19 | 18 |

Waves per fight dropped from 1.8–2.5 to about 1.5.

Changes:
- **Budget** is now (6 + 3·floor) + intensity × (12 + 3·floor), down from 4·floor and 14 + 4·floor.
- **Single-wave fights:** side-branch fights, early fights (intensity below 0.4) and every small room get one wave.
- **Three waves** only for large main-path rooms at intensity 0.75 or more on floor 1 and later.
- **Caps per wave** are 4 / 6 / 8 enemies (small / medium / large), and swarm packs count toward that cap.
- **Ember mites** now cost 1.5 and come in packs of 3–4.

Integration saw about 180 kills, while the plans spawned about 99 (before this change). The difference has to come from runtime extras such as splitter children or summons, so the gameplay critic should check what the engine adds.

## Known defects
- **Grid-slot layout.** Rooms sit on a coarse grid. Small rooms in wide slots leave dead void, which is visual only, and the overall silhouette can feel gridded.
- **Combat still dominates the main path.** It is about 60–65% combat. There is no dedicated vignette or hallway room kind yet.
- **Vignettes are minimal.** They are a single alcove with one prop.
- **`circuit_gate` has no sprite yet** in env-art (see the integration requests).

## Integration requests
- **Engine / Integration agent:**
  - **Doors:** when the player enters a cell where `roomOf == room.id` for a room with `encounter.trigger == 'enter'`, set every `DoorInfo` with `rooms[0] == room.id` (non-secret) to solid, and run the waves. A wave with `trigger: 'remaining'` starts when that many or fewer enemies are alive. Unseal the doors on clear.
  - **Altar:** start the ambush encounter when the player interacts with the altar marker.
  - **Secret doors** are `Cell.Wall` in `cells`. On reveal (shot or melee), set those cells to `Floor` and play `secret_found`.
  - **Twin-stick: `Cell.Low` should block bullets.** It blocks walking, and per DIRECTION it should also block projectiles, so it works as cover. Pits block walking, not projectiles. Solid props block both.
- **Env-art:**
  - Add a `circuit_gate` prop (the exit gate pad and frame, about 1×1 footprint with a large upper sprite).
  - Honour `PropPlacement.w`/`h` for merged pillars (2×2 or 2×1, variant 1) and sarcophagi.
  - North walls are guaranteed to be 3 or more tiles thick. Walls between rooms or corridors are 3 or more tiles thick vertically.
