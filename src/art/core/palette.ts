/**
 * ASH CIRCUIT master palette. All game pixels (characters, tiles, VFX, UI) must come
 * from these ramps. Ramps run dark -> light. Agents may add a ramp only via the lead.
 */
export const RAMPS = {
  // obsidian navy: shadows, outlines, deep floors
  ink: ['#04060b', '#080c16', '#0d1322', '#141d33', '#1c2a46', '#273a5c'],
  // cold steel: metal, inactive machinery, neutral stone light side
  steel: ['#33476a', '#4b6286', '#6c84a6', '#97abc6', '#c7d4e6'],
  // weathered teal: ancient stone, oxidised bronze, foliage-substitute
  teal: ['#0b2226', '#123438', '#1a4a4b', '#256462', '#357f78', '#4f9e8f', '#78bfa9'],
  // luminous cyan: active tech, the hunter's ember-light, UI highlights
  cyan: ['#0c3a52', '#126c8c', '#1fa3c2', '#4fd2e6', '#a6f0f7', '#e8feff'],
  // molten orange: fire, foundry light, rewards, embers
  ember: ['#2e1006', '#5c1d09', '#93300d', '#cf5114', '#f5822a', '#ffb45c', '#ffe1a0', '#fff7de'],
  // restrained crimson: danger, enemy intent, rend
  crimson: ['#22060d', '#4a0c19', '#7d1427', '#b7243a', '#e5484d', '#ff8a7d'],
  // bone / dust: cloth, parchment, bone, sand
  bone: ['#221d1b', '#3d3530', '#5f554b', '#8c7f6c', '#b9aa8f', '#e3d7bd'],
  // void violet: planet Verge, void damage, rifts (use sparingly)
  void: ['#140b22', '#26153f', '#3f2466', '#653b9a', '#9a6ad0', '#d2b4f5'],
} as const;

export type RampName = keyof typeof RAMPS;

export function hexToRgba(hex: string, a = 255): number {
  const v = parseInt(hex.slice(1), 16);
  const r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
  // little-endian ABGR packing for Uint32Array over ImageData
  return ((a & 255) << 24) | (b << 16) | (g << 8) | r;
}

export function hexToNum(hex: string): number {
  return parseInt(hex.slice(1), 16);
}

/** c('ember', 4) -> '#f5822a'. Clamps the index into the ramp. */
export function c(ramp: RampName, i: number): string {
  const r = RAMPS[ramp] as readonly string[];
  return r[Math.max(0, Math.min(r.length - 1, i))];
}

/** Semantic colours. Prefer these in gameplay code so readability rules stay consistent. */
export const SEMANTIC = {
  outline: RAMPS.ink[0],
  playerAccent: RAMPS.cyan[3],
  enemyIntent: RAMPS.crimson[4], // windup flashes & ground telegraphs
  enemyIntentDim: RAMPS.crimson[2],
  hazard: RAMPS.ember[4],
  reward: RAMPS.ember[5],
  heal: RAMPS.teal[6],
  shield: RAMPS.cyan[4],
  burn: RAMPS.ember[4],
  shock: RAMPS.cyan[4],
  rend: RAMPS.crimson[4],
  slow: RAMPS.void[4],
  uiText: RAMPS.bone[5],
  uiTextDim: RAMPS.steel[2],
  uiPanel: RAMPS.ink[2],
  uiPanelEdge: RAMPS.teal[3],
  rarity: {
    common: RAMPS.steel[3],
    uncommon: RAMPS.teal[6],
    rare: RAMPS.cyan[3],
    relic: RAMPS.ember[5],
    ascendant: RAMPS.crimson[5],
  },
} as const;
