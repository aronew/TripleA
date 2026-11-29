/** Currency helpers (pure). */
import type { Cost, Materials, Wallet } from './types';
import { MATERIALS } from './types';

export function emptyMaterials(): Materials {
  return { slag: 0, filament: 0, emberglass: 0 };
}

export function emptyWallet(): Wallet {
  return { scrap: 0, ash: 0, cores: 0, fragments: 0, materials: emptyMaterials() };
}

export function canAfford(w: Wallet, c: Cost): boolean {
  if ((c.scrap ?? 0) > w.scrap) return false;
  if ((c.ash ?? 0) > w.ash) return false;
  if ((c.cores ?? 0) > w.cores) return false;
  if ((c.fragments ?? 0) > (w.fragments ?? 0)) return false;
  for (const m of MATERIALS) if ((c.materials?.[m] ?? 0) > w.materials[m]) return false;
  return true;
}

/** Returns the wallet after paying, or null when unaffordable. */
export function pay(w: Wallet, c: Cost): Wallet | null {
  if (!canAfford(w, c)) return null;
  const materials = { ...w.materials };
  for (const m of MATERIALS) materials[m] -= c.materials?.[m] ?? 0;
  return {
    scrap: w.scrap - (c.scrap ?? 0),
    ash: w.ash - (c.ash ?? 0),
    cores: w.cores - (c.cores ?? 0),
    fragments: (w.fragments ?? 0) - (c.fragments ?? 0),
    materials,
  };
}

export function grant(w: Wallet, c: Cost): Wallet {
  const materials = { ...w.materials };
  for (const m of MATERIALS) materials[m] += c.materials?.[m] ?? 0;
  return {
    scrap: w.scrap + (c.scrap ?? 0),
    ash: w.ash + (c.ash ?? 0),
    cores: w.cores + (c.cores ?? 0),
    fragments: (w.fragments ?? 0) + (c.fragments ?? 0),
    materials,
  };
}

/** "120 Ash · 1 Core · 4 Slag" */
export function formatCost(c: Cost): string {
  const parts: string[] = [];
  if (c.scrap) parts.push(`${c.scrap} Scrap`);
  if (c.ash) parts.push(`${c.ash} Ash`);
  if (c.cores) parts.push(`${c.cores} Core${c.cores > 1 ? 's' : ''}`);
  if (c.fragments) parts.push(`${c.fragments} Fragment${c.fragments > 1 ? 's' : ''}`);
  const names = { slag: 'Slag', filament: 'Filament', emberglass: 'Emberglass' } as const;
  for (const m of MATERIALS) if (c.materials?.[m]) parts.push(`${c.materials[m]} ${names[m]}`);
  return parts.join(' · ') || 'Free';
}
