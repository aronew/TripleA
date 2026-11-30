# Systems (items · loot · stats · augments · economy · Ash Core · quests · save)

Owner: systems agent. Paths: `src/systems/**`, `src/data/**`, `tests/systems/**`.
Status: wave 2 (DIRECTION.md twin-stick shooter). `npx tsc --noEmit` clean for these files; `npx vitest run tests/systems`: **57/57 pass**.
Pure logic only. No DOM, except `defaultStorage()` in save.ts, which wraps localStorage. All randomness comes from an injected `Rng` (`src/systems/rng.ts`, sfc32).

## Files
| File | Contents |
|---|---|
| `src/systems/index.ts` | barrel: import everything from `@/systems` |
| `systems/types.ts` | StatKey/StatChange, Wallet/Cost, RunState, SaveData, GameEvent, RunSummary, PathId, BossId |
| `systems/rng.ts` | `createRng(seed)`, `fork`, `randInt`, `weightedPick`, `makeUid`, `hashString` |
| `data/items.ts` | 15 firearm bases (carbine/scatter/rail/launcher/arc ×3, each with a `GunProfile`) plus `breaker_sabre` (melee, never drops); 6 armors (light/medium/heavy → `visualTier` 1/2/3); 8 charms (status/crit/dash/ember); 8 blueprints |
| `data/modifiers.ts` | 30 stat mods (3 tiers gated by ilvl 1/4/8, including heat/cooling/fire rate/spread/velocity/pierce/Breaker), 11 relic mods and 7 ascendant mods (TriggerEffects/trade-offs), `RARITY_RULES`, `itemLevelFor`, `formatModText` |
| `data/augments.ts` | 5 paths × 8 (primary/alt-fire/core-ability/dash/vent slots, 2 passives, capstone) + 8 duos |
| `data/meta.ts` | Engineering: reactor upgrades, deck repairs (medbay/training/quarters), gate calibration (ulun/verge). Armory: weapon schematics |
| `data/core.ts` | Ash Core: 9 nodes in 3 branches, Fragment costs, one **memory** per level (25 memories) |
| `data/crew.ts` | 6 rescuable survivors (2 per planet), each with a perk, lines and a quest |
| `data/quests.ts` | 36 quests (Ilo, Maren, Cinder, Okoro, Juno, crew) |
| `data/lore.ts` | 24 planet fragments + 6 ship entries (the Circuit, the Collapse, gates reopening) |
| `data/dialogue.ts` | greetings that change with progression: ≥8 each for maren/cinder/ilo/okoro/juno, plus 5 for the `hearth` reactor |
| `systems/items.ts` `stats.ts` `loot.ts` `augments.ts` `inventory.ts` `wallet.ts` `meta.ts` `progression.ts` `quests.ts` `shop.ts` `smith.ts` `run.ts` `save.ts` | logic |

## Public API (all pure unless noted)
```ts
// stats
baseStats(): StatBlock
computeStats(loadout, augments?: AugmentInstance[], meta?: Record<string,number>, extraMeta?: StatChange[]): StatBlock
playerStats(save, loadout?, augments?): StatBlock          // = computeStats incl. Ash Core + crew perks (use this)
computeBuild(loadout, augments, meta, extraMeta) → { stats, triggers: SourcedTrigger[], weapon: WeaponInfo }
weaponInfo(item) → { archetype, damage, speed, gun: { fireRate, heatPerShot, spread°, projectileSpeed (0=hitscan), pellets, pierce } }
compareItems(from: Item|null, to: Item|null, ctx:{loadout,augments?,meta?,extraMeta?}) → StatDelta[]  // {stat,label,before,after,delta,better,text}
compareVerdict(deltas) → 'upgrade'|'downgrade'|'mixed'|'same';  describeItem(item) → {text,tone}[];  describeStats(stats)
// items / loot
rollItem(rng, {ilvl, rarity, slot?, baseId?, unlocks?}) → ItemInstance;  itemName(item)
rollLoot(rng, source: {kind:'enemy'|'elite'|'secret'} | {kind:'chest',tier} | {kind:'boss',bossId,firstKill?}, ctx:{planet,floor,scrapFind?,luck?,unlocks?,ownedBlueprints?}, lootState) → {drop:{scrap,ash,cores,fragments,items,blueprints}, state}
floorClearReward(planet, floor) → {ash, scrap, fragments}   // on Circuit gate activation
// augments
offerAugments(run, rng, source:'room'|'elite'|'boss'|'shrine'|'start', {count?,exclude?}) → AugmentOffer[3]
presentOffer(run, rng, source) → {run, offers};  rerollAugments(run, rng, source) → {run, offers} | null;  chooseAugment(run, offer) → run
// inventory (return {ok, inv, events} | {ok:false, error:'packFull'|'stashFull'|'notFound'|'slotEmpty'|'wrongSlot'})
addItem, removeItem, equip (swaps in place), unequip, moveItem(pack<->stash), swapPositions, salvage, salvageYield, sortItems, filterItems
// run
startRun(save, {planet, seed?}) → {save, run};  gainLoot(run, drop) → {run, overflow};  runEquip, runPickup, advanceFloor, useFlask, rescueSurvivor, recordLore
resolveDeath(save, run) / resolveReturn(save, run) → {save, summary:{outcome, kept[], lost[], ended[], stats, questsCompleted}}
// hub / meta / core / economy
hubState(save) → {decks: Record<DeckId,{condition:'damaged'|'repaired'|'upgraded', lights, npcs, crew, questsAvailable, questsToClaim, stations}>, npcs, crew, planets, warmth 0..5, distressSignals, codexCount}
unlockedPlanets(save); survivorsAvailable(save, planet, rescuedThisRun); npcGreeting(npc, save, rng); crewGreeting(id, rng)
metaShopList(save, deck?), buyMeta(save, id), flasksFor/rerollsFor/shopSlotsFor(meta)
coreList(save), absorbCore(save, nodeId) → {save, memory:{owner,text}, level}, absorbedMemories(save)
rollShopStock(save, rng), rollMerchantStock(run, meta, unlocks, rng), purchase(stock, offerId, scrap), rerollShop
upgradeCost(item), upgradeItem(save, uid), reforgeCost/reforgeMod(save, uid, modIndex, rng), craftItem(save, bpId, rng)
// quests
applyEvent(progress, ev: GameEvent) → {progress, completed[], codexAdded[]};  applySaveEvent(save, ev)
availableQuests(save, giver?), acceptQuest, claimQuest, questProgress, questState, nextLoreFragment(codex, planet, rng, exclude?)
// save
loadSave(storage?, now?) → {save, status:'loaded'|'recoveredBackup'|'migrated'|'fresh'|'corruptReset'};  writeSave(save, storage?, now?)
exportSave(save) → 'ASHC1:…';  importSave(str) → {ok, save|error};  MemoryStorage; migrate(data)
```
**GameEvent** (fire through `applyEvent`): `enemyKilled{id,planet,weapon,elite?}`, `roomCleared{kind,noDamage}`, `bossDefeated{id,planet}`,
`floorReached{planet,floor}`, `gateActivated{planet,floor}`, `itemFound{rarity}`, `loreFound{id}`, `secretFound`, `survivorRescued{id,planet}`,
`augmentChosen`, `itemUpgraded{level}`, `coreAbsorbed{nodeId,level}`, `deckRepaired{deck}`, `runStarted`, and `died`/`returned`.
`startRun`, `resolveDeath` and `resolveReturn` apply runStarted/died/returned **themselves**, so do not fire those three again.

## Stacking rules
`value = (base + Σflat) × Π_category(1 + Σinc) × Π(1 + more)`. The categories are gear, augment and meta. Meta includes the Ash Core and crew perks.
Weapon base damage and speed are `more` multipliers on damageMult and fireRate. Clamps: armor 0–0.6, crit 0–1, critMult 1–5, dashCharges 1–4 (int),
dashCooldown ≥0.25 s, attackSpeed 0.5–2, heatCapacity 40–400 (int), fireRate 0.4–3, spread 0.2–3, pierce 0–5. Full table: `CLAMPS` in stats.ts.
**Stat semantics for the shooter:** `lightMult` = primary fire, `heavyMult` = alt-fire, `specialMult` = Ash Core ability, `meleeMult` = Breaker,
`attackSpeed` = handling (reload/vent/swap speed, as the engine chooses), `fireRate`/`spread`/`projectileSpeed` multiply `GunProfile`,
`heatCapacity` is absolute (base 100) and `coolRate` is heat/s (base 35), `pierce` adds to the gun's pierce.

## TriggerEffect executor params (combat implements these)
Trigger-side meaning: `light` = a primary-fire hit, `heavy` = an alt-fire hit, `special` = a core-ability hit/cast. These fire **per enemy struck** and carry a target.
`dash` fires at dash start; `target:'path'` means the enemies dashed through. `dashEnd` fires at the end position. `statusApplied` carries the applied status id.
Common params: `requireStatus` (the target must have this status), `ifApplied` (statusApplied only: the status that was just applied), `requireShield:1` (only while the player is shielded),
`attack:'light'|'heavy'|'special'` (filter on the source attack), `at:'target'|'self'` (default target), `from:'self'`. `damage`/`damagePerStack` are **fractions of the player's current weapon hit damage**.
| effect | params |
|---|---|
| applyStatus | status, stacks, target: 'target'\|'path'\|'area'\|'attacker', radius? |
| explode | damage, radius, damageType, at?, status?, stacks? |
| chain | jumps, damage, range, damageType, status?, from? |
| heal | amount (HP) |
| gainEmber | amount, trail? ('fire': leave a burning trail) |
| shockwave | damage, radius, knockback (px/s; **negative = pull**), at?, status?, stacks?, duration? (lingering well, s) |
| projectileBurst | count, damage, speed, damageType, status?, stacks? |
| shield | amount, duration (s), max (stack cap) |
| haste | moveSpeed (frac), attackSpeed (frac), duration |
| damageBuff | stat: 'all'\|'critChance', mult, duration (0 = this hit only), charges?, forceCrit? |
| detonateStatus | status, damagePerStack, radius, consume (1/0), damageType |
**Vent hooks:** `perfectVent` fires once when the player hits the vent bar's sweet spot. `overheat` fires once when a forced vent starts. Neither has a target: `at`/`from` default to self and `target:'area'` is centred on the player.
They are used by the 5 vent-slot augments (`cinder_vent`, `arc_vent`, `rend_vent`, `gravity_vent`, `bulwark_vent`) and by the relic mod `relic_ventcrown`.
The params are the same as in the table above. `vent` is now a 5th exclusive augment slot, so each path has 8 augments.
Respect `chance` (default 1) and `cooldown` (s, per source). `SourcedTrigger.source` is `item:<uid>:<mod>` or `augment:<id>`.

## Persistence (VISION table, tested exactly)
Death keeps Ash, Cores, Fragments, blueprints, crew rescued this run, codex/quest progress, stash, unlocks and **equipped gear** (the run's final loadout).
Death loses Scrap, carried Materials, every pack item (including items brought from the hub pack) and augments. Return keeps all of that, banks Scrap and Materials, and moves the pack into `save.pack`.
On return, augments are listed under `ended`.

## Economy simulation (measured; `src/systems/sim.ts`, `tests/systems/economy_sim.test.ts`)
`simulateCampaigns(n)` drives the real loot, run, meta, core and smith code through scripted expeditions.
- **Combat model:** combat is abstracted as a death hazard per room and elite and a boss kill chance. These scale with player power (HP × armour × damage) times a learning curve of +20% per run. A flask saves one near-death.
- **Spending policy:** greedy. It buys medbay → gate → vitality → flask …, absorbs every affordable core node, and upgrades the weapon to +3.

The sim also equips found gear when it raises power, and recomputes power each floor.
After the rebalance (enemy Scrap halved to an average of 1 per kill; shop prices raised to 40/80/160/340/800), 200 campaigns (seed 1):
| Metric | Value |
|---|---|
| Runs to first Crucible Saint kill | median **3**, p90 5 |
| Runs to Choir Engine kill | median 5 (the sim's Ulun hazard ×1.45 is a guess) |
| Ashkar death run | ~74 Ash, ~270 Scrap (lost), ~5 Fragments, ~134 kills |
| Ashkar successful return | ~172 Ash, **~340 Scrap** (buys 1–2 meaningful items: a rare is ~180 at Maren), 12 Fragments, 2 Cores on the first kill |
| Median first purchase | run 1: Medbay, Vitality I and 2 core nodes. Run 3: Ulun gate + Flask I. Run 4: Plating, Quarters. Run 5: Verge gate. Run 9: Dash charge |

The hazard constants (`SIM_HAZARD` room 0.04/0.06, elite 0.07/0.1, boss 2.1; `SIM_PLANET_HAZARD`) stand in for real combat. Re-fit them after the M2 playtest.

## Economy curve (original targets)
- Ashkar per-run income: a ~40-kill death on floor 1 gives about 25–40 Ash. A full clear (~150 kills, 2 elites, 3 chests, 2 gates) gives about 120–160 Ash, ~250 Scrap and 3–5 Fragments, plus a boss kill: 90 Ash, 2 Cores and 6 Fragments on the first kill.
- First purchases: Restore Medbay costs 30 Ash. Vitality I is 40 Ash, then 70/110/160/220. Flask I is 60. Upgrade L1 on a common item is 12 Ash + 4 Slag (L5 total ≈385 Ash). First core node: 3 Fragments.
- Runs 1–2 buy Medbay + Vitality/Flask, and runs 2–4 should give the first Crucible Saint kill. Ulun needs `gate_ulun` (40 Ash + 1 Core, which the Saint drops). Verge needs `gate_verge` (90 Ash + 1 Core after the Choir Engine). Plan for ~4–6 runs per planet.
- Rarity weights are 60/27/10/2.7/0.3. Each tier step is multiplied by `(1+0.2·planet)(1+0.05·floor)(1+luck)`. Hard pity forces a rare+ item every 10 drops, soft pity adds +8% per miss, and ascendant needs ilvl ≥3 (Ashkar boss floor).
- Prices are 40/80/160/340 Scrap by rarity × (1+0.12·(ilvl−1)) × (1+0.15·level). The wandering merchant charges ×1.2.

## Build identities (example strong build)
- **Cinder/burn:** Cinder Launcher + Kindled Edge, Crucible Swing, Banked Coals, Wildfire, then Heart of the Pyre. Alt-fire detonates the Burn stacks. Charm: Kindling Locket with relic Suneater.
- **Arc/shock:** Arc Projector + Static Lash, Ion Slip, Overcurrent (ember loop), Choir of Wires. Stack cooling mods to keep the beam running.
- **Rend/crit:** Lance Rail + Keen Eye, Opening Wound, Hunter's Feint (a dash then a guaranteed crit), Crimson Verdict. Charm: Red Thread. Ascendant Red Eclipse is the glass-cannon option.
- **Gravity/slow:** Breach Scattergun + Weighted Strikes, Collapse (pulls), Tidal Lock (+dmg vs slowed), Gravemind Orbit. Duo Crushing Depths with Rend.
- **Bulwark:** Foundry Plating + Riposte Rhythm, Parry Step (perfect dodge: counter + shield), Retribution, Unbroken Vow (+dmg while shielded). Duo Hearthguard with Cinder.

## Hub growth without purchases
- **Lights:** each warden kill adds +0.1 to deck lights and each return adds +0.03, capped at 10 returns. Repaired decks cap at 0.95 and damaged decks at 0.35. The Bridge is fully lit after the first warden kill.
- **Warmth:** gains up to +1 from successful returns (+1 at 3 returns).
- **Story arrival:** the first successful return after killing a planet's warden adds one of that planet's survivors to the crew. It appears in the summary as a `crew` line and is tracked by the unlock key `story:warden:<boss>`. Until Quarters is repaired, crew wait in the Hangar (`decks.hangar.crew`).

## Integration notes
- Engine: call `computeBuild(run.loadout, run.augments, save.meta, permanentStatChanges(save))` when equipment or augments change. Feed loot `ctx.scrapFind/luck` from stats.
- Procgen/engine: place lore with `nextLoreFragment`, survivors with `survivorsAvailable`, and fire `gateActivated` at floor exits.
- UI: `hubState` drives per-deck lights/NPCs/markers, the `RunSummary` drives the death/return screens, `describeItem` + `compareItems` drive tooltips, and `absorbCore().memory` drives the Medbay memory popup.

## Integration requests
- **Lead (shared/types.ts):** I added OPTIONAL fields: `StatBlock.luck`, `heatCapacity`, `coolRate`, `fireRate`, `spread`, `projectileSpeed`, `pierce`, `meleeMult`; `Modifier.tier`; `ItemInstance.ilvl`. `TriggerOn` 'perfectVent'|'overheat' has been added by the lead and is now used.
- **Engine:** implement executors per the table above, including negative-knockback pulls, `requireShield` and `forceCrit`.

## Known gaps
- The shrine/elite augment sources exist but have no special UI.
- The economy simulation measures the loot and meta code, but the combat hazard is modelled rather than taken from play.
- Blueprint display names map to bases by id and are not localised. `activeRun` mid-run resume is stored but not resolved on load: the engine should treat it as a death or offer to resume.
