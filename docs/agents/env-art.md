# Environment Art — notes, API, report

Status: STEP-0 stub API live (`src/art/env/index.ts`). Real renderer in progress; the API shape below is stable.

## API (import from `@/art/env`)
- `renderMapLayers(map: LogicalMap): MapLayers` — see `src/art/env/types.ts` for the layer order contract.
- `getBiomeAmbient(biome): number`, `getPropSprite(kind, variant, biome)`, `listPropKinds(biome)`,
  `getDoorSprite(biome, 'h'|'v', 'open'|'closed'|'sealed', lengthTiles)`.
- UpperSprite: draw canvas top-left at (x, y); actor feet y < sortY → actor drawn behind.
- PropPlacement (x, y) = top-left tile of the prop footprint.

## Integration requests
(see final report below)
