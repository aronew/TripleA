# UI agent notes (src/ui/**)

## Status
STEP 0 API is live (`src/ui/index.ts`): `drawText`, `measureText`, `drawHUD`, `UIManager`, `Screen`, `settings`,
keymap defaults, and all view-model types in `src/ui/types.ts`. Being refined; signatures below are stable.

## Quick integration (engine)
```ts
import { UIManager, drawHUD, drawText, settings, emptyNav, type UINav, type HudView } from '@/ui';
const ui = new UIManager();
ui.setSfxHandler((id) => audio.play(id));
// each frame (logical 640×360 Canvas2D, imageSmoothingEnabled=false, cleared to transparent):
ui.update(dt, nav);           // nav: UINav, edges this frame (see types.ts)
ui.draw(uiCtx, { hud });      // HUD is skipped while an opaque screen is on top
for (const a of ui.drain()) game.handleUIAction(a);
```
- `settings.get()` → `{ volumes, screenShake 0..1, reduceFlashes, damageNumbers, textScale 1|2, highContrastTelegraphs, aimAssist 0..1, keymap, padmap }`
- `settings.onChange((s, patch) => …)` to apply bus volumes etc.
- Keymap: `KeyboardEvent.code` strings + `'Mouse0'`/`'Mouse2'`. Padmap: names from `PAD_BUTTONS` (index = Gamepad button index), `'LS'`/`'RS'` = sticks.

## Integration requests
(none yet)
