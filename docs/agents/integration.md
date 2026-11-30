# Integration & game loop: agent notes (M2)

## Files (owned)
- `src/game/flow/`: `state.ts` (pure flow FSM), `persistence.ts` (newSave/startRun/resolveDeath/resolveReturn, VISION rules),
  `session.ts` (process-wide save + run + summary; resolvers prefer systems exports), `save.ts` (prefers systems `saveGame/loadGame/hasSave`,
  else localStorage `ashcircuit.save.v1`), `deps.ts` (optional modules via eager `import.meta.glob`; a missing module never breaks the build),
  `floorgen.ts` (procgen `generateFloor({planet,floorIndex,seed})`, else the integration fallback generator), `play.ts` (PlayBase: world/env bake,
  stats via systems `playerStats`, interactables with [E] prompts, toasts, UI stack via DomNavSource, fades, HUD, debug), `screens.ts`
  (ListScreen / DialogueScreen / SummaryScreen on the UI kit), `register.ts` (`registerFlowScenes(scenes)`).
- `src/game/scenes/{title,hub,dungeon}.ts`, `src/game/hub/npcs.ts`.
- `tests/integration/flow.test.ts` (5 tests: FSM and persistence rules). `tools/integration-{lib,e2e,probe,probe2,probe3}.mjs`.

## How to run
- main.ts registers the scenes (default scene title). Tools stub the Vite HMR client so other agents' saves don't reload the page mid-run.
- `/?scene=title` (`&fresh=1` wipes the save), `/?scene=hub` (`&hubState=0|1|2` forces the ship variant),
  `/?scene=dungeon&planet=ashkar&floor=0&seed=123` (direct entry with a throwaway run).
- `node tools/integration-e2e.mjs [port]` runs the full loop and a death run, then reload/continue (`VIDEO=1` records webm). Output goes to
  `captures/integration/e2e/` (numbered PNGs and `result.json`).
- `node tools/integration-probe3.mjs` starts directly on the boss floor. `npx vitest run tests/integration`.
- `window.__game` (hub/dungeon): `player, flow, save, run, summary, focus, modal, interactables(), use(id), teleport(x,y), godmode(), key()`.
  Hub adds `choose(p), launch(seed)`. Dungeon adds `dungeon, rooms(), killAll(), collectAll(), takeItems(), kill(), gate(), descend(), extract()`.

## Loop as built
Title (UI TitleScreen) → New/Continue → hub on the Bridge. Star chart (or talk to Ilo) → planet chosen (objective line top-right) → walk
Bridge→Engineering→Hangar → dropship → loadout check (equipped, pack warning, locker) → LAUNCH → "DROP" fade → dungeon. The floor is generated
and baked behind the stratum card. Rooms seal on entry; Enemy-AI `EncounterDirector` runs the plan (portals, waves) → clear unseals → loot
(scrap/ash magnet pickups; items drop with rarity beams and an [E] compare: equip/pack/leave) → augment offer (systems presentOffer, 3 choices,
Esc skips). Treasure/secret chests, rest heal 40%, merchant (systems rollMerchantStock), event (survivor rescue via `survivorsAvailable` or a
shrine augment; altar 'interact' ambush), M full map / corner minimap with room reveal. Gate on floors 0/1 offers Descend or Extract (floor
clear reward from systems). Floor 2: Crucible Saint at bossSpawn (boss bar and camera cinematic from Enemy-AI) → gate core (cores and
fragments) → gate becomes "extract". Death (or Abandon from the Esc menu) → SIGNAL LOST → hub Hangar → KEPT/LOST/RUN ENDED summary.
Autosave: new game, deploy, every deck change in the hub, every gate descent (activeRun), resolve, and summary acknowledgement.
Hub growth: the variant (0 damaged / 1 repaired / 2 restored) maps from systems `hubState(save).warmth` (≥2 → 1, ≥4 → 2); NPC presence
comes from `hubState.npcs`; stations open Maren's shop, the locker (equip from pack/stash), the forge (upgrade equipped), engineering
(systems meta/buyMeta, incl. deck repairs), medbay (systems coreList/absorbCore → memory dialogue), and the mess (crew talk, quests
accept/claim). The Training deck goes to the lab.

## E2E evidence (tools/integration-e2e.mjs, last run: E2E OK, 26/26 checks, 0 page errors)
Captures: `captures/integration/e2e/01..43_*.png`, `result.json`, video in `captures/integration/video/`. Steps covered: title → New → hub on the
Bridge → walk (real WASD via virtual keys) to the star chart, [E], pick Ashkar → walk Bridge→Engineering→Hangar (about 24 s of walking) →
dropship → loadout check → LAUNCH → floors 0/1/2. Every room is visited, doors seal, the director spawns waves, the bot clears them with
godmode+killAll, augments are picked, items are compared and taken, and chests are opened. Then the gate (descend), the Crucible Saint
(real boss, intro, bar), extraction → GATE SECURED summary (19 kept, 0 lost). Next, a death run: 12 pack items + 9 scrap carried, then
killed → SIGNAL LOST (scrap and pack lost, equipped and Ash kept) → reload → Continue restores the save.
- Floor gen + bake behind the stratum card (SwiftShader, load average 4.3–5.6): f0 gen 201 ms + bake 1915 ms; f1 32 + 2385; f2 17 + 779.
- FPS while the first wave is fighting (video recording on, loadavg ~5.5): 28 / 24 / 37. This is below the lab's 60 at load 3–4. The bake
  and the recording share the 4 cores; not yet measured without recording (S2, see defects).
- `node tools/smoke.mjs` → SMOKE OK; `npx vitest run tests/integration` → 5/5.

## Critique rounds (hub + dungeon flow readability/pacing)
- R1 (probe captures): the HUD objective and the minimap overlapped the boss bar → both are hidden while the boss bar shows. The gate was
  missing on the boss floor (procgen makes the boss room the exit room) → the gate is bound to `exitRoomId`. Item compare rows were all grey →
  delta colours (green/red) are shown on info rows.
- R2 (e2e captures): 8 augment offers on floor 0 and 20 per run diluted choice → elites always offer, normal rooms on every 2nd clear (4/9/10
  per floor now). Item pickups beside the gate stole the [E] focus (nearest wins); the e2e falls back to the action, and in play it is
  readable because the prompt names the target. The return summary listed spent augments as LOST with strikethrough, which contradicted
  "nothing lost" → it is now a stat line, "Augments spent". The return-to-hub pack was silently lost on the next death → the dropship check has
  "Stash pack items".
- Debug-handle bug found by the e2e: spreading getters into `__game` froze them (teleports "did nothing") → `mergeLive`.

## Known defects
- S2: dungeon FPS 24–37 under load ~5.5 with recording on (vs 60 in the lab). It needs a clean measurement and probably fewer uppers/lights per floor.
- S2: hub NPCs are TEMP capsule stand-ins (no NPC world sprites). Dialogue uses UI portraits.
- S3: several UI-agent deck screens (StarChart, Hangar, UpgradeTree, Medbay, Inventory/Shop/Smith, Map, Pause) are not wired yet; the
  integration ListScreen menus stand in for them. Dialogue, Augment, Summary and Title use the UI screens.
- S3: the hub variant stays 0 (damaged) until Engineering repairs are bought (systems warmth), so first-boss progress is not visible on the ship.
- S3: the Training deck goes to the lab, and the lab has no way back to the hub (reload needed).
- S3: the first [E] press after a scene load is sometimes dropped in headless runs (the e2e retries). Not seen with real keyboard focus.
- S4: the e2e uses godmode+killAll for combat, so it says nothing about difficulty. Floor 1 produced about 180 kills (20 rooms) with a godmode bot.

## Integration requests
1. Engine (main.ts): `import { registerFlowScenes } from './game/flow/register'; registerFlowScenes(scenes);` after the lab registration,
   and make the default scene `'title'` (keep `?scene=lab`). Until then the tools patch main.ts in flight.
2. Engine (lab): an exit back to the hub (e.g. Esc → `scenes.go('hub', { arrival: 'hangar' })`) when entered from the Training deck.
3. Hunter-vfx / char art: hub NPC world sprites (Maren, Old Cinder, Ilo, Juno, Okoro, survivor_a..c) with idle anims.
4. UI: the SummaryScreen kept/lost lists overflow past about 14 entries, and the footer sentence overlaps the panels. Needs scroll or aggregation.
5. Systems: consider adding boss kills / returns to hub warmth so the ship visibly grows without purchases (DIRECTION "hub visibly grows").
6. Procgen: check the floor-1 encounter budget (20 rooms, ~180 enemies per floor) against the intended run length.

## Wave 3 update
- **Hub NPCs:** the hunter-vfx `npc_*` sheets are drawn (idle; talk while their dialogue is open; they face Rook and flip). Rescued crew appear in the Mess as `npc_survivor_a..c` and can be talked to.
- **UI-agent screens wired** (view models in `src/game/flow/views.ts`):
  - Hub: StarChart (`starchart.depart`), Hangar (deploy/loadout), Inventory (equip/unequip; discard in the hub = move to stash), Shop (Maren buy/sell), Smith (systems `upgradeItem`, salvage; reforge stubbed), UpgradeTree (engineering `buyMeta`), Medbay (`absorbCore` + memories).
  - Run: Pause, Map (M), Inventory (Tab), Shop (scavenger).
  - HUD: the prompt, objective, minimap and banners (floor / room cleared / gate core) now come from drawHUD. The item compare and gate choice still use integration ListScreens.
  - Evidence: `node tools/integration-screens.mjs` → `captures/integration/screens/*.png` + `sheet.png`. It was checked by eye: all screens render, no errors.
- **Training → lab:** `scenes.go('lab', { returnTo: 'hub', arrival: 'training' })`. The hub accepts `arrival:'training'` and spawns Rook on the Training deck. The lab must honour `returnTo` (request 2).
- **Critic staging:** `__game.godmode(true)` is sticky across scenes (`session.godmode`). It refills HP every step because some DoT/area paths bypassed `invulnerable()`. `__game.spawn(id,x?,y?)`, `enemyIds()`, `timeScale(s)`.
  - Probe `tools/integration-probe4.mjs`: 6 enemies (brute, 2 spitters, husk, mite, knight) for 12 s → min HP 100/100.
- E2E re-run with the real screens: E2E OK (26/26). Smoke OK.
- Request 2 update (engine, lab): on Esc / exit, if `params.returnTo` then `scenes.go(params.returnTo, { arrival: params.arrival })`.
- Engine: some damage paths ignore `Player.invulnerable()` under godmode (HP fell to 5 for the critic). Integration works around it; worth fixing at the source.
