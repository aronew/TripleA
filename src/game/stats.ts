/** DEFAULT player StatBlock used until the systems agent's computeStats() is integrated. */
import type { StatBlock } from '../shared/types';

export function defaultStats(): StatBlock {
  return {
    maxHp: 100,
    armor: 0,
    moveSpeed: 132,
    damageMult: 1,
    lightMult: 1,
    heavyMult: 1,
    specialMult: 1,
    attackSpeed: 1,
    critChance: 0.08,
    critMult: 1.75,
    dashCharges: 2,
    dashCooldown: 0.9,
    emberMax: 100,
    emberGain: 1,
    statusChance: { burn: 0, shock: 0, rend: 0, slow: 0 },
    statusPower: 1,
    lifeOnKill: 0,
    scrapFind: 1,
    bossDamage: 1,
  };
}
