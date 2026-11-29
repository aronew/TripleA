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
