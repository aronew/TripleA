/**
 * ASH CIRCUIT UI — public API. See docs/agents/ui.md for integration notes.
 */
export * from './types';
export { drawText, measureText, wrapText, drawWrapped, wrappedHeight, lineHeight, capHeight, parseRich, stripTags, CUR, TAG_COLORS } from './font';
export type { FontId, TextOpts } from './font';
export { drawHUD } from './hud';
export { UIManager, Screen } from './manager';
export type { UIFrame } from './manager';
export { settings, SettingsStore, defaultSettings, migrateSettings, SETTINGS_KEY, AUDIO_BUSES } from './settings';
export type { Settings, SettingsPatch, AudioBus } from './settings';
export * from './keymap';
export { drawDamageNumber, resetHud, vitalsLayout, drawStatuses, drawMinimap, drawPrompt, TOAST_LIFE, DAMAGE_NUMBER_LIFE } from './hud';
export { drawIcon, drawIconC, iconCanvas, ALL_ICONS, PATH_COLOR, PATH_NAME } from './icons';
export { drawBinding, bindingFor, drawHint, drawHintRow, MENU_GLYPH, GLYPH_H } from './glyphs';
export * as widgets from './widgets';
export { DomNavSource } from './domnav';
export { TitleScreen, PauseScreen, ConfirmScreen, SettingsScreen, drawLogo } from './screens/menus';
export type { ConfirmView } from './screens/menus';
export { InventoryScreen, ShopScreen, SmithScreen, drawRookPreview, setRookRenderer } from './screens/items';
export { StarChartScreen, HangarScreen, UpgradeTreeScreen, MedbayScreen, TrainingScreen, drawPlanet } from './screens/ship';
export { DialogueScreen, AugmentScreen, SummaryScreen, JournalScreen, MapScreen, collapseEntries, SUMMARY_ROWS } from './screens/story';
export { installArt, gunRender, withRender, portraitFrame } from './artBridge';
