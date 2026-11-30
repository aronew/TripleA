# Environment Art — notes, API, report

## Files
- `src/art/env/index.ts` public API · `types.ts` layer contract · `bake.ts` DOM-free bake core · `layout.ts` autotiler
- `styles/index.ts` (5 biome styles) + `styles/common.ts` · `style.ts` material helpers · `props.ts` · `decals.ts`
- `pal.ts` / `buf.ts` / `noise.ts` (palette-locked packed raster, deterministic noise) · `samples.ts` sample maps
- `gallery/env.html|ts` (`?biome=labgame|lab|hub|ashkar|ulun|verge&x=&y=&mode=lit|albedo|light|sheet&t=`)
- `tests/env/autotile.test.ts` (8 tests) · captures in `captures/env-art/`

## API
- `renderMapLayers(map) → { ground, groundEmissive, uppers, lights, ambient, animated, chunkSize:256, clearColor }`
- `getBiomeAmbient`, `getPropSprite(kind, variant, biome) → {canvas, emissive, ox, oy, footprint, tall, lights}`,
  `listPropKinds`, `getDoorSprite(biome, 'h'|'v', 'closed'|'sealed', lengthTiles) → {canvas, emissive, ox, oy, sortDy}`,
  `bakeMap` (raw buffers, node-safe).
- Draw order: ground → animated 'ground' → y-sort(actors, uppers, animated 'upper') → light multiply → emissive add.
  An actor with feet y < sortY is drawn behind the upper sprite.
- Props: `PropPlacement.x,y` = top-left tile of the footprint; origin = south-centre of the footprint. Tall props become
  uppers with `propIndex` (hide it when destroyed). Flat props (debris, vent, cables, chest_base, ring_rope) are baked into the ground.
- Doors: open = baked floor threshold + frame jambs. Closed/sealed: draw the door sprite at `(door.x*16 - ox, door.y*16 - oy)`
  with sortY = `door.y*16 + sortDy`.

## Autotiler model
Every Wall cell is a 32 px block. For each column run of walls: a south face of 32 px is shown where the cell below
is open, ending exactly on the footprint (collision == visual). Runs with void above grow their tops 32 px into the void.
Small free-standing wall blocks project true 3/4 (they occlude actors behind). South walls of rooms are a cutaway: the top
stays on the footprint, with a 6 px parapet lip that hides the feet of actors hugging it, and an outer face hangs into the void.
Thin walls between rooms shrink their face instead of covering floor. Low cover is a 12 px block. Wall pixels are merged
per tile row into strips up to 1024 px wide, with sortY = (row+1)*16. The engine lab has 46 uppers (was about 190).

## Prop kinds
- All biomes: pillar, monolith, statue, brazier, console, crate, debris, vent, cables, banner, crystal, sarcophagus, chest_base, shrine.
- lab: + ring_post, ring_rope, window, bulkhead_door.
- hub: + hearth_reactor (4×2), shop_counter (3×1), forge, anvil, star_chart (3×2), ring_post, ring_rope, bulkhead_door, window.
- ashkar: + crucible.
- ulun: + coral, data_stack.
- verge: + tomb, halo_fragment.
- Aliases: reliquary→tomb, obelisk→monolith, terminal→console, chest→chest_base, pylon→ring_post.

## Animated tiles
- Liquids: one AnimatedTile per 256 px chunk that contains hazard. It is cropped to the hazard bbox, has 6 frames (lava 160 ms, others 140 ms),
  and loops seamlessly using circular noise offsets. Frame 0 is already baked into the ground, so ignoring it is safe.
- Flames on braziers, the reactor and the ashkar vents are 'upper' animated tiles with 4 frames at 90–110 ms.

## Lighting
- Ambient: lab 0x5c6680, hub 0x4c4862, ashkar 0x564048, ulun 0x3e5a66, verge 0x463a5e.
- Lights are added: a fill light per non-corridor room. Maps without rooms (the lab) get an implicit arena room plus a warm centre key and a fill grid.
- Wall-feature sconces: lab strip/screens, hub lamps/windows, ashkar crucible alcoves/glyphs, ulun coral/rose windows, verge reliquaries.
- Lava/water/rift glow is one light per 3×3 hazard block. Prop lights come from props.

## Performance
- About 110–140 ms for the 40×24 lab and 250–480 ms for the 46×34 samples (browser).
- 160×160 stress map (about 25 % walls) under node: about 4.6 s. That is too slow for loading during play. Bake it behind the floor-transition screen or in a worker.
  Hot spots: per-pixel noise (vnoise/voronoi) and the wall-top hex voronoi.

## Critique log (captures in captures/env-art)
- **Lab** r1: a monochrome navy grid, salt-and-pepper floor noise, no training ring (the map has no rooms), a flat pit, weak light pools.
  r2: ring motif via the implicit room, a hazard-striped pit rim, clean plates; the blotchy wear was still too strong. r3 (real game, lab_game_r3):
  readable and clinical. Remaining: still mostly one hue, side walls bland, the north face is mostly off-screen at the camera start.
- **Ashkar** r1: a garish quilt floor (ochre and teal slabs, ash patches), glowing-crack noise everywhere, a speckled pit glow, green spoke lines.
  r2: better, but brown slabs remained. r3: cohesive dark basalt; the lava reads instantly (crust plates plus glowing seams plus the bank); the columnar-basalt north face
  with alcove glows works. Remaining: the floor is a bit flat away from lights, teal accent slabs are too green under light, the ritual ring is faint.
- **Hub** r1: rust-coloured grating everywhere, the rug ring looked like an enemy telegraph, the forge was a yellow block, the reactor was a white blob.
  r2/r3: filled woven rug, caged reactor with bands, arched firebox, darker bulkhead tops. Remaining: the south-wall tops are a large flat band,
  the lamps/windows are small, the star chart and shop are under-scaled.
- **Ulun** r1: strong mood (diamond tiles, arched data-stacks, coral glows, charged water). The bridge extended onto the floor (fixed in the sample).
  Remaining: puddle decals are blobby and the pit is hard to tell from shadow.
- **Verge** r1: violent void-vein noise and a brown/blue quilt. r3: veins masked to rare zones, bone slabs; tomb niches and crimson
  reliquaries read well. Remaining: the rift is very saturated (intentional for a hazard) and the bone walls are close in value to the floor where lit.

## Follow-up rounds
- **Lab r4/r5** (real game: lab_game_r4, lab_game_r5). This fixes G-009 and the "one hue" problem. The deck is now a warm-grey composite (bone[2] plates with bone[1]/bone[3] seams), so the dark-blue hunter and enemies separate by both hue and value. The cool steel walls are a second hue, and the ring paint is bone[4] with ember dashes.
  - r4 critique: the checkerboard was too contrasty and the blue centre disc swallowed the actors.
  - r5: plates are near-uniform and the disc is bone[1].
  - Remaining: the deck is slightly dusty-flat, and the ember lighting is subtle in the engine.
- **Ulun r2/r3** (ulun_r2, ulun_r3).
  - Puddles are now irregular wet stains with a darkened rim and reflection streaks instead of ellipse blobs.
  - The floor is lifted to teal[2]/teal[3] diamonds so dark actors separate. The nave runner is no longer a near-black band, and the pit has a brighter teal bank lip.
  - Remaining: the pit still reads mostly by darkness alone, and the water surface is very busy.

## Lab rework after critic V-001/V-005/V-006 (rounds r6–r10; lab_game_r6..r9, lab_gal_r10)
- Deck: an ink/steel plate floor of mixed sizes with rare teal-oxidised service hatches, brushed streaks, worn traffic lanes and grime. The warm-grey mat is gone.
- Ring: an inlaid steel groove with teal glyph ticks and a scorched duel centre. No paint and no orange (fixes V-006). The north-wall kick plate is no longer orange.
- Landmark (north wall, off-centre): a 96 px observation window with Ashkar rising, framed by pilasters.
  West of it is a lit weapon rack. Consoles sit NE, a crate stack SE, a wreck, cables and a vent SW, and a banner on the west wall. The layout is asymmetric.
- `dressMap(map)` (exported) auto-dresses prop-less arena maps. renderMapLayers uses it when `map.props` is empty and the map has no rooms.
- Authored light pools are baked into the floor albedo, Hades-style: a warm key from the floor lamp and rack, ember spill from the window,
  and a cool overhead spot on the ring that lifts the arena centre 1–2 steps (ink→steel). Edges fall dark, so the eye goes to the fight.
  Actor separation (G-009) now comes from value: lit centre vs dark actors, plus the engine rim light.
- r6 critique: an all-navy field, invisible pools in the engine, too many green hatches, an orange kick plate. r7: warm pools appeared but the centre stayed dead.
  r8/r9: the spot pool was too weak because the ink ramp tops out. r10: ink5→steel cross-ramp lift and a stronger falloff, so the centre now reads as a stage.
- Remaining: the centre pool is still modest vs the Hades reference. Hatches read slightly green. The landmark is half-clipped by the lab's 2-row north wall at the camera start.
  The real-game r10 capture could not be taken because the engine currently fails with a fragment-shader compile error ("'a' : redefinition"), which is not env code.
- Integration request (engine): merge `dressMap(map)` into map.props in the lab so the dressing props get colliders.

## Real-game round vs Hades reference (lab_game_r11 → r12/r13, compared with captures/reference/hades_01.jpg)
- The r11 comparison showed these gaps against Hades:
  - Hades anchors the room on an ornate floor medallion with a trim band; ours was a hairline circle.
  - Hades' edges fall to near-black while the stage is lit; our deck had the same value everywhere.
  - Our teal hatches read as green patches.
  - Our centre spot was weak.
- Fixes:
  - The arena centre is now a training medallion: a broad inlaid band with a teal key-pattern trim, concentric inner plating, a steel compass sigil and old scorch.
  - A dithered vignette darkens the deck toward the walls.
  - The overhead spot lift is stronger, so the medallion reads as a lit stage.
  - Hatches are now steel grilles.
  - The sigil is toned down (r13) so it doesn't read as an interactable glint.
- Remaining vs Hades:
  - There is no dark foreground framing (columns or arches near the camera) to create depth.
  - The warm/cool contrast between pools is still mild.
  - The material trims are simpler than Hades' ornament density.

## Critic R2 follow-up: V-005 / V-012 (lab_game_r14 → r16, real game, vs hades_01)
- V-005:
  - Free-standing wall blocks now use a foreshortened top (24 px) over a taller 40 px south face, read as standing masses.
  - Tops are 2 steps lighter than the deck (steel[2] with bolt heads).
  - Blocks cast long down-right drop shadows (2-step core).
  - Floors stay top-down by spec ("floors are seen from above").
- V-012 colour and value:
  - Value range is wider: a vignette pushes the edges to ink[3], and the stage is lifted to steel.
  - New warm sources:
    - The pit is now a molten shaft (ember depth gradient, glow motes, a 64 px ember light).
    - Two more braziers come from dressMap (SW, E-mid).
    - These add to the existing lamp, rack and Ashkar window.
  - The cool accents are the consoles and the teal medallion trim.
- Foreground framing: dark near-camera struts with sagging cables sit in both bottom corners (sortY 1e6, always in front), with an ember/steel rim on the arena side.
- Remaining:
  - The struts still read as plain dark bars at this size.
  - The SW brazier sits under the HUD.
  - Navy is still the dominant mass.
  - The drop shadows are dithered rather than shaped.

## V-005 completion (lab_game_r17/r18)
- Every dressMap prop is now in consistent 3/4: crates (6 px lit top, 14 px south face, lid seam), consoles (box plus slanted screen),
  braziers and the work lamp (lit-top plinths with south faces). The weapon rack, screens and window are wall-face features on the 32 px north face.
- Shadows are shaped, with no plain dither:
  - Prop shadows are a solid 2-step core plus a solid 1-step penumbra, offset down-right.
  - Wall blocks cast sheared silhouette wedges at 45° down-right, with a 2-step core against the block.
- The south-west brazier moved up the west wall, out from under the HUD.
- The foreground struts now carry a gusset plate toward the arena, bolts, a clamp collar and a dim ember warning lamp (emissive),
  plus a rim-lit inner edge, so they read as objects.

## WAVE 2 (DIRECTION.md v2)

### Hub map: THE LAST EMBER (`src/art/env/hubmap.ts`)
- `buildHubMap(hubState 0|1|2)` returns a 78×58 LogicalMap plus `hubState`, with 7 decks connected by 3-wide corridors.
  Every deck has a 3-row north wall.
- Exports: `HUB_DECKS` (deck → room index) and `HUB_DECK_DEFS`. Each room's `markers` carry NPC and interact spots in tile coords:
  npc_ilo, star_chart, npc_maren, npc_cinder, forge, npc_juno, hearth, npc_okoro, core_scanner, survivors, dropship, player_start, training_entry.
- Room `templateId` = `hub_<deck>` and drives the deck floor motifs:
  - bridge: command runner;
  - hangar: landing pad ring;
  - engineering: grating ring around the reactor;
  - quarters: woven rug;
  - training: the lab medallion.
- Deck props:
  - Bridge: viewport (wall-mounted orbital view of Ashkar), nav_table (holo planet select: three worlds plus a gate ring), consoles.
  - Hangar: dropship (6×3 landmark), cargo, salvage (a broken Circuit gate segment), lift, weapon_rack, cables.
  - Armory & Forge: weapon_rack, forge, anvil, shop_counter.
  - Engineering: hearth_reactor, consoles, vents.
  - Medbay: med_scanner (Ash Core scanner).
  - Quarters & Mess: bunk, mess_table.
  - Training: ring posts, low cover.
- hubState drives growth:
  - 0 = dark: 75 % of wall lamps dead (a few sputter), hull breaches showing space, a tarped dropship with an open panel, a maintenance pit, debris, non-reactor lights ×0.55.
  - 1 = partial: breaches patched, more lamps, extra bunks and table, work lamps.
  - 2 = restored: all lamps, a full crew deck, extra cargo.
- **Integration agent:**
  - Use `buildHubMap(save.hubState)` for src/game/scenes/hub.ts.
  - Put `player_start` in the hangar (the departure/return point).
  - The engine should place NPCs at the markers.
  - Because `hubState` cannot be added to the shared LogicalMap type (that edit was denied for me), it is read via a local intersection type. **Lead: please add the optional `hubState?: number` to LogicalMap.**
- Hub critique:
  - r1: huge blank wall-top bands, grainy dithered light pools, an orange decorative ring in engineering and the hangar.
  - r2: the hull-top service layer (pipes, grilles, cable trays) fixed the bands; the pools were sharpened to solid cores with narrow dither edges; the rings were de-oranged.
  - r3: the hangar was dressed (cargo, crates, cables, rack, lamps). The damaged and restored states read clearly different.
  - Remaining: the dropship is undersized for a "big landmark". The deck floors are all the same plate material (decks need per-deck material). It is verified only in the gallery: **no hub scene exists in the real game yet**.

### Ashkar: abandoned foundry colony + Circuit gates
- New props:
  - `circuit_gate` (4×1, an end-of-floor ring gate with active ember plasma; `v&1` = dormant);
  - `gate_core` (a flat boss-arena socket);
  - `salvage`, `cargo`.
  These are also listed for ulun and verge.
- Sample: `sampleGate()` (gallery 'gate') is a gate chamber with symmetric low-cover lanes, lava flanks and a central core pad.
- Low cover readability: steel tops with a hot ember front rim, rivet rows and an outlined face, so cover reads at a glance.
- Critique:
  - r1: a cartoon swirl gate, ochre/brown low cover, a noisy bone-coloured cobble wall top.
  - r2: a refined swirl (small hot core, ink gaps), steel low cover with an ember rim, ink hex tops.
  - r3: removed the green accent slabs and the redundant orange ring around the core.
  - Remaining: warm brazier pools still go mustard over the slab texture; a few brown dust slabs remain; verified in the gallery only (no dungeon scene yet).

### Carry-over defects
- V-014: prop shadows now use a 3-step core and a 2-step penumbra, and block cast-shadows use 2–3 steps. They are visible in the lab (w2_lab_v014_v015).
- V-015: the struts now stand only on the side-wall columns (16 px), fade out at the top and never cover walkable floor.

### Benchmark
I could not do the side-by-side comparison against Dreadhunter/Eastward/Unsighted: the one Dreadhunter reference I opened is an inventory/UI screen, not an environment.
The rounds were judged against the Hades composition notes already recorded.

## Benchmark side-by-side (eastward_03, unsighted_02, replaced_03 vs bm_hangar/bridge/quarters/gate r1–r3, gallery)
- Gaps the references showed:
  - Eastward gives every place its own ground material, with dense clutter clustered around objects. All our decks shared one plate material and props stood on bare floor.
  - Unsighted uses strong, simple top-vs-face masses on its landmarks; our dropship was undersized and flat.
  - REPLACED lets warm light read as glow on dark ground; our brazier pools turned mustard.
- Fixes:
  - Per-deck floors: bridge polished dark tiles with a teal hairline grid, hangar diamond-tread plates with oil, armory heavy grating, engineering hex grating,
    quarters warm salvaged planks, medbay clean pale tiles.
  - Dropship redrawn at 1.55× coordinate scale (pixel density unchanged), now 180×132 with an 8×4 footprint. It has a lit nose, rivets, a registration plate, a canopy reflection, a mast beacon, a nacelle glow and a ramp.
  - Clutter decals now cluster at the feet of solid props.
  - Warm pools map navy into dark warm browns (ink→bone0/1), not mustard.
- r2 regressions, fixed in r3: the oil became terrazzo speckle and the hull wear became scribbles.
- Remaining vs the benchmarks:
  - Still far sparser than Eastward (no small hand-placed items, no organic ground transitions between materials).
  - No atmospheric haze or bloom like REPLACED; that is engine-side.
  - The bunks read as dark cabinets.
  - Everything was verified in the gallery only; the in-game check waits for the hub and dungeon scenes.

## Gap loop: density / transitions / bunks (bm2_*; refs eastward_03 + eastward_06, unsighted_02 + unsighted_03, replaced_03)
- Small items:
  - New flat `clutter` prop with 8 variants: toolbox, mug+plate, papers, bottles, deck stencil, cable coil, wrench+bolts, and a hydroponic planter (the station's plant equivalent).
  - `buildHubMap` places items in clusters of 1–3 around furniture and wall-side anchors, with a different item palette per deck. Density grows with hubState.
  - r1 used an even scatter that read as a repeating grid; r2 switched to anchored clusters.
- Transitions: every deck's floor ends in a threshold trim (dark seam, steel edge strip, then a dithered blend) where it meets corridor plating.
- Bunks: redrawn as two-tier bunks with lit mattress tops, pillows, folded blankets (crimson/teal), a dark gap under the top tier, a ladder and an optional mug.
- Ashkar (from Unsighted's floor circuitry, fitting the Circuit): rare zones of dead teal conduit traces inlaid in the basalt, right-angled on a 24 px lattice.
- Remaining:
  - Still below Eastward's layered junk density (no stacked or overlapping clutter, no wall-hung items beyond the face features).
  - Planters are rare.
  - There are still no organic ground patches like Unsighted's overgrowth; the station is all hard surfaces by design. Ashkar could take ash-drift patches next.
- **Engine request: atmosphere layer.** I would like:
  1. a screen-space haze/dust layer (a low-alpha drifting noise multiplied by distance from lights, warm near ember lights) for REPLACED-style air;
  2. additive light-shaft sprites. I can supply them as `LightDef.shaft?: {angle, length}` or as dedicated emissive uppers if the engine wants;
  3. a gentle bloom on emissive.

  None of these can be baked in env art.

## Known defects
- Door lintels over 'h' doors are not drawn (jambs only). The vertical door sprite is basic.
- The bridge has no side rails.
- Bake time for large maps (see above).
- Gallery lighting is only an approximation of the engine light buffer.
- Sample-map props can overlap.

## Integration requests
- **Procgen**: make north walls (walls with floor to the south) 2 or more tiles thick, and horizontal walls between two rooms 3 or more tiles thick
  (thinner walls fall back to a short face).
  Fill RoomInfo so fill lights and room motifs work.
- **Procgen: per-biome props.**
  - Ashkar: braziers along north walls, crucible as the landmark, vents near lava.
  - Ulun: data_stack, coral.
  - Verge: tomb, halo_fragment.
  - Every biome: pillar pairs at entrances, a shrine in rest rooms, chest_base under chests, a statue or monolith in large rooms.
  - Hub: hearth_reactor, shop_counter, forge+anvil, star_chart, ring_post×4 + ring_rope.
- **Engine**:
  - Implement `animated` (global clock) and draw door sprites for closed/sealed doors.
  - Hide uppers by `propIndex` when a prop is destroyed.
  - Use `clearColor`.
  - Expected light model: ambient + Σ colour·intensity·quantised falloff (about 5 steps), with flicker.
  - Bake maps behind a loading/transition screen.
