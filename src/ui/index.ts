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
