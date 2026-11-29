/**
 * Optional-module adapter (integration). Other agents' modules that may not exist yet are discovered via
 * Vite eager globs (an empty glob is legal, so a missing module never breaks the build); each lookup falls back
 * to the integration implementation in src/game/flow/**.
 */
type Mod = Record<string, unknown>;
const globs: Record<string, Mod> = {
  ...(import.meta.glob('/src/gen/*.ts', { eager: true }) as Record<string, Mod>),
  ...(import.meta.glob('/src/systems/*.ts', { eager: true }) as Record<string, Mod>),
  ...(import.meta.glob('/src/ui/screens/*.ts', { eager: true }) as Record<string, Mod>),
  ...(import.meta.glob('/src/game/bosses/*.ts', { eager: true }) as Record<string, Mod>),
  ...(import.meta.glob('/src/game/enemies/*.ts', { eager: true }) as Record<string, Mod>),
};

/** first export named `name` across the optional module set, or null */
export function optional<T = (...a: any[]) => any>(name: string, prefer?: string): T | null {
  if (prefer && globs[prefer]?.[name]) return globs[prefer][name] as T;
  for (const m of Object.values(globs)) if (m && name in m && m[name] != null) return m[name] as T;
  return null;
}

/** which optional providers were found (shown in __game.deps for diagnosis) */
export function depReport(names: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of names) {
    const hit = Object.entries(globs).find(([, m]) => m && n in m);
    out[n] = hit ? hit[0] : 'fallback';
  }
  return out;
}
