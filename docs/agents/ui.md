# UI agent notes (src/ui/**) — wave 2 (Direction v2: Rook, twin-stick, ship decks)

## Files
- `src/ui/index.ts` public API · `types.ts` view models, `UINav`, `UIAction` · `manager.ts` UIManager/Screen
- `font.ts` (engine) + `fontBody.ts` (5×7 proportional, ASCII + arrows/•/×/±/…/quotes + currency glyphs `CUR.scrap/ash/core`),
  `fontHead.ts` (8×12 monumental caps: 2 px stems, 1 px horizontals, octagonal cuts, auto chisel bevel), `fontNum.ts` (bold outlined damage numerals)
- `glyphs.ts` device glyphs (keycaps, mouse L/R, pad A/B/X/Y, LB/RB, LT/RT, LS/RS, Start/View, D-pad); `icons.ts` procedural icons
  (6 gun archetypes, slots, statuses, buffs, currencies, room markers, misc, 5 path medallions 16/32 px)
- `widgets.ts` panels, focus rows/brackets, buttons, tabs, slider, toggle, picker, ScrollList, scrollbar, placeTooltip, rarity frame+pips,
  item slot, item card w/ comparison, cost tags, screen chrome · `hud.ts` HUD + `drawDamageNumber` · `settings.ts` · `keymap.ts` · `domnav.ts`
- `screens/menus.ts` Title, Pause, Confirm, Settings · `screens/items.ts` Inventory(Armory), Shop, Smith(Forge)
- `screens/ship.ts` StarChart(Bridge), Hangar, UpgradeTree(Engineering), Medbay, Training · `screens/story.ts` Dialogue, Augment, Summary, Journal, Map
- `gallery/ui.html` + `gallery/ui.ts`, `tests/ui/*` (22 tests), `tools/ui-shoot.sh`, `captures/ui/r1..r5_*.png`

## Integration (engine / hub integration agent)
```ts
import { UIManager, StarChartScreen, settings, type UINav } from '@/ui';
const ui = new UIManager();
ui.setSfxHandler((id) => audio.play(id));          // ui_move/select/back/error/buy/equip/open/close
ui.update(dt, nav); ui.draw(uiCtx, { hud });          // uiCtx = 640×360 Canvas2D, cleared transparent each frame
for (const a of ui.drain()) handle(a);                // or ui.onAction(cb)
ui.push(new StarChartScreen(view)); screen.setView(newView) after state changes; screens close themselves on Back (emit {type:'close'}).
```
- UINav = pressed edges this frame (+ engine auto-repeat), mouse in logical px (`moved` lets hover steal focus only when used),
  `device` switches glyphs. Menu keys: arrows/WASD, Enter/Space confirm, Esc back, Q/E tabs, X alt. Pad: D-pad/LS, A, B, LB/RB, X.
  Rebind capture needs `rawKey` (KeyboardEvent.code / 'Mouse0') and `rawPad` (PAD_BUTTONS name). `DomNavSource` does all of this for DOM.
- Composite the UI canvas last at the same integer scale, nearest-neighbour. `ui.active` = a screen is open (pause world input).
- `drawDamageNumber(ctx, n, x, y, t, {crit,status,heal,player,blocked})` returns false when expired (0.8 s) or disabled in settings.
- HUD tracks lag-damage/heal flash/prompt animation internally from `hud.time`; call `resetHud()` on scene change.

### Screens → view model → actions
| Screen | View | Emits |
|---|---|---|
| TitleScreen | TitleView | title.new/continue/settings/quit |
| PauseScreen | PauseView | pause.resume/inventory/map/journal/settings/abandon/quitToTitle |
| ConfirmScreen | ConfirmView{tag,title,body,danger} | confirm.yes/no {tag} |
| SettingsScreen | null | settings.changed {key} (writes `settings` directly) |
| InventoryScreen (Armory) | InventoryView | inventory.equip{uid}/unequip{slot}/discard{uid} |
| ShopScreen (Maren) | ShopView | shop.buy{uid,price,currency}/shop.sell{uid,price} |
| SmithScreen (Forge) | SmithView | smith.upgrade/reforge/salvage{uid} |
| StarChartScreen (Bridge) | StarChartView (+signals) | starchart.depart{planet}/starchart.signal{id} |
| HangarScreen | HangarView | hangar.deploy/hangar.loadout |
| UpgradeTreeScreen (Engineering) | UpgradeTreeView | engineering.unlock{id} |
| MedbayScreen | MedbayView | medbay.unlock{id}/medbay.read{id} |
| TrainingScreen | TrainingView | training.weapon{uid}/training.sim{id} |
| AugmentScreen | AugmentChoiceView | augment.choose{id,index}/augment.reroll |
| DialogueScreen (Quarters & Mess) | DialogueView | dialogue.advance/dialogue.choose{id,index} |
| SummaryScreen | SummaryView | summary.continue |
| JournalScreen | JournalView | journal.track{questId} |
| MapScreen | FullMapView | close |
All screens emit `{type:'close',screen}` when backed out.

## Gallery
`npx vite --port 5107` → `/gallery/ui.html?s=<hud|hud-boss|hud-low|hud-vent|hud-floor|hud-clear|title|pause|settings|controls|padctl|confirm|inventory|shop|forge|engineering|medbay|starchart|hangar|training|augment|dialogue|death|return|journal|map|sheet>&z=2|3&text=1|2&dev=kbm|pad`.
`[`/`]` cycle screens; arrows/Enter/Esc/Q/E/X and the mouse drive the live screen; actions are logged to the console.

## Critique log (harsh)
- R1 HUD: crit numbers rendered as an orange block (dilated outline in ember on a font with 0 spacing). The Q glyph collided with labels, the toasts collided with the vent prompt,
  and the objective wrapped badly. Title: planet limb ran under the menu. FIXED in R2.
- R2 HUD: the objective overlapped the boss bar, and OVERHEAT overlapped the gun name. FIXED in R3 (objective drops below the boss bar, gun name hidden while venting).
- R3 Settings: the slider arrow collided with the % value, and the panel was mostly empty. Inventory: mod text ran into the tier pips. Shop: curly quotes rendered as '?'. FIXED.
  Added a NOW/WITH Rook preview so a weapon or armor change is visible in the Armory (Direction v2 visible-gear rule).
- R3/R4 Augment: the 32 px emblem glyph scaled into sparse dots, the cards were too tall, the dithered veil made the HUD read as noise, and the duo text overflowed. FIXED
  (integer 2× emblem, 196 px cards, 0.88 veil). R4 now reads as the strongest screen.
- R4 Star chart: the outer orbit was invisible and the threat pips were clipped. Engineering/Medbay: the tree was squashed at the bottom. Summary: the columns were oversized and icons overlapped text. FIXED in R5.
- Side by side with Dreadhunter (captures/reference): our panels and type are cleaner and more consistent, but the gear screens are much less
  sumptuous. Item art is 12 px icons versus their large gun renders, and the Rook preview is a crude code silhouette, not the real layered sprite.
  The star chart is tidy but sparse next to Eastward/REPLACED cinematic backdrops.

## Remaining weaknesses / known defects
- The Armory/Forge Rook preview is a placeholder silhouette. Integration should pass real layered sprites (needs an API from the character art agent).
- Item icons are small (12 px). There are no large weapon renders on cards yet.
- Rounds: HUD, title, augment, inventory and star chart got 3–5 capture rounds. Hangar, training, journal, map, dialogue and confirm got 2. Dialogue draws over the HUD;
  the game should hide the HUD while talking. The title logo "ASH" uses a 3× heading face, an intentional density break for the logo only.
- Text scale 2× reflows dialogue, cards, prompts, toasts and codex. Fixed labels (tabs, headers, stat sheet) stay 1×.
- The full map shows no scrolling/zoom for very large floors (fit-to-panel only). The minimap has no fog of corridor detail.
- I did not verify the settings migration from the wave-1 keymap ('light'/'heavy' keys). Unknown actions are dropped and defaults fill in (tested via sanitize).

## Integration requests
- Character art: export `getRookPreview(armor, weapon): HTMLCanvasElement` (layered gear) for the Armory/Forge/Hangar previews.
- Engine/input: provide UINav with auto-repeat and `rawKey`/`rawPad`, or reuse `DomNavSource`. Map pad buttons with `PAD_BUTTONS`.
- Audio: the UI calls `ui_*` ids through `setSfxHandler`.
- Hub integration: hide the HUD while a DialogueScreen is open (or pass no hud in `ui.draw`).

## Wave 2b — gear richness / atmosphere pass (r6 captures)
- `ItemView.render?` (32–48 px canvas from art) is shown as a hero band in every item card (Armory, Shop, Forge). The gallery uses a 3× icon stand-in (`?render=0` turns it off).
- `setRookRenderer((armor, weapon) => canvas)` lets art plug the real layered Rook into the Armory/Forge/Hangar previews. The code silhouette is only the fallback.
- Star chart: dithered nebula band, three parallax star layers, bridge-window mullion silhouette.
- Full map: pan with arrows, zoom 1/2/4× (Q/E or wheel), X resets, clipped to the panel.
- Tests: legacy wave-1 keymap migration (24 tests total).
- Side-by-side vs Dreadhunter 05/09: their HUD stacks large skewed weapon renders bottom-right with chunky slanted bars. Ours is cleaner but small and flat.
  Next step once renders exist: replace the 28 px gun frame with a 48 px render stack. The star chart now holds up atmospherically, but it is still 2D-flat next to their bloom/glow.

## Wave 2c — HUD weapon stack (r7)
- Bottom-right gun plate is now a 196×46 slanted (parallelogram) panel: weapon window with `HudView.gunRender` (32–48 px) or a 3× icon
  fallback, gun name/OVERHEAT/VENTING state, 8 chunky slanted heat cells (amber→hot ember, flicker >75% unless reduceFlashes),
  vent sweet-spot overlaid on the cells with cursor, alt-fire glyph+cooldown, VENT prompt above the plate.
- Star chart: orbits denser (Verge = violet while locked), dithered atmospheric halo on each planet (stronger on the focused one).

## Wave 2d — real art plugged in (r9)
- `src/ui/artBridge.ts`: `installArt()` (call once at boot) installs `getRookPreview` as the gear preview (2× in Armory, 1× NOW/WITH);
  `gunRender(arch, rarity)` / `withRender(item)` give 48 px `getWeaponIcon` renders (emissive merged; tier 1 from Rare up) for
  `ItemView.render` and `HudView.gunRender`; `portraitFrame(id, mood, t)` animates `getPortraitSheet` busts.
- `DialogueView.portraitId` + `mood`: the bust plays `talk` while text types, then shows `mood`.
- Fixed: "ASH COREDASH" overlap with 2 Ember segments — `vitalsLayout(segs)` places the dash block after max(bar, label); gallery `hud-2seg`, test added (25 tests).
- Gallery uses real art by default (`&art=0` for fallbacks).

## M2 critic fixes (V-024/025/026) + tree labels (r11–r12)
- V-024: all deck/menu screens (Armory, Shop, Forge, Hangar, Engineering, Medbay, Training, Journal, Map, Settings) are `opaque` and
  `screenChrome` paints a solid ink backdrop once entered, so nothing beneath (dialogue, HUD, world) can ghost through. Remaining risk:
  the game-side `src/game/flow/screens.ts` DialogueScreen is not ours — integration must pop it before pushing a deck screen.
- V-025: floor title card always draws the full title (no typewriter reveal tied to world time); rules widen to the title. Verified in game
  (`?scene=dungeon&planet=ashkar&floor=1`): "ASHKAR — STRATUM II" complete.
- V-026: Summary has planet hero render, stat tiles, cause-of-death icon line, `moment` and `lore` fields (new optional SummaryView fields),
  fixed-height KEPT/LOST columns (10 rows, "+N more"), and region labels. Death not driven in game (gallery-verified).
- Upgrade trees: every node shows its name (truncated to column) and cost (or INSTALLED); unaffordable costs struck crimson.
- Integration requests: fill `SummaryView.moment/lore/planetId`; compress the hub top-right status into one line (game-side).
