# Asset Provenance & Licenses

All shipped assets are original and generated in this repository:
- **Sprites, tiles, VFX, UI art**: authored procedurally or by hand in TypeScript using `src/art/core/pixel.ts`
  (original work, same license as the project).
- **Fonts**: hand-authored bitmap glyphs in `src/ui/font*.ts` (original).
- **Audio**: synthesised at runtime with the WebAudio API in `src/audio/**` (original, no samples).
- **Third-party code**: three.js (MIT), Vite (MIT), TypeScript (Apache-2.0), Vitest (MIT). Dev/build only, except three.js.

Reference material (screenshots of commercial games) may be used **only for internal comparison** in
`captures/reference/`, which is gitignored. It is never shipped and never traced.

| Asset group | Source file(s) | Author | Status (temp/final) |
|---|---|---|---|
