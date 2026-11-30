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
- **Scenes are not registered in main.ts yet** (engine owns main.ts). See request 1. Until then the tools patch `/src/main.ts` in flight
  (Playwright route) and stub the Vite HMR client, because other agents' saves would otherwise reload the page mid-run.
- Once registered: `/?scene=title` (`&fresh=1` wipes the save), `/?scene=hub` (`&hubState=0|1|2` forces the ship variant),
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
