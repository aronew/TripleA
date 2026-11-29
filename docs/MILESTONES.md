# ASH CIRCUIT — Milestones & Prioritised Backlog

Rule: do not start a milestone's expansion work while its central gameplay is broken.

## M1 — Combat laboratory — ACCEPTED 2026-11-29 (at threshold)
Evidence: gameplay critic round 5 (all ≥3, G-001..G-013 verified), visual critic round 3 (all ≥3, no open S2); see docs/QUALITY_LEDGER.md. Carried forward: V-014, V-015, V-016 (S3/S4), slam dodge band ~400 ms → tighten to ~300 ms in balance pass. Scope: Ember Sabre only; other weapons are M3.
Acceptance criteria (each needs runtime evidence, either a capture or a probe log):
- [x] The player moves with acceleration and deceleration: reaches 95% of top speed in ≤ 0.10 s and stops in ≤ 0.08 s. Aim follows the mouse or the right stick.
- [x] The Ember Sabre has a 3-hit light combo, a chargeable heavy and an Ember special. The input buffer is 150 ms, and cancel windows are documented.
- [x] Dash: 2 charges, 0.20 s, i-frames 0.03–0.17 s, perfect-dodge detection. It can cancel attack recovery.
- [x] Hit-stop, enemy flash, knockback, poise and stagger, damage numbers, restrained camera kick. (Layered impact SFX NOT yet verified — audio deferred to wave 3 at user request.)
- [x] At least 4 enemy behaviours in the lab (melee rusher, ranged caster, heavy bruiser, swarm/exploder), each with a readable windup ≥ 300 ms.
- [x] Lab tools: spawn menu, a dummy with a DPS readout, invulnerability toggle and time scale.
- [x] 60 fps in headless Chromium (software GL) with 20 enemies on screen. Hardware is recorded in the ledger.

## M2 — Vertical slice
- [ ] Hub *The Last Ember* (walkable) with 4 NPCs, a shop, the smith, a star-chart departure and a training-ring entrance.
- [ ] Ashkar dungeon: deterministic seeds, 2 floors of 14–22 rooms each plus a boss floor, sealing combat rooms, treasure,
      rest, event and secret rooms, and a minimap.
- [ ] Loot (5 rarities, modifiers), inventory with comparisons, augments offered after encounters (3 build paths).
- [ ] Boss *The Crucible Saint* with 2 phases and learnable patterns.
- [ ] Death and return screens with a persistence summary, save/load (versioned), and the full loop playable end to end.

## M3 — Broader game
- [ ] Ulun and Verge planets (tilesets, 4+ enemies each, hazards, events, bosses with 2–3 phases).
- [ ] Weapons: Tide Glaive, Star Maul, Coil Repeater and Twin Fangs, each with its own rhythm.
- [ ] 5 build paths (Cinder/burn, Arc/shock, Rend/crit, Gravity/slow, Bulwark/defense) with cross-path synergies.
- [ ] Quests (Archivist), hub growth states, a codex and lore fragments.

## M4 — Release candidate
- [ ] Onboarding (first-run tutorial flow), full settings (audio buses, shake, flashes, text scale, remap, controller).
- [ ] Balance pass, performance pass, defect ledger has no open S1/S2 defects, final captures, and the player guide.

## Backlog (priority order)
1. Engine core, rendering pipeline, input → 2. Player controller + Sabre → 3. Enemies ×4 + lab →
4. Hunter and enemy art + VFX → 5. Audio SFX → 6. Procgen + Ashkar tileset → 7. Dungeon scene + doors/encounters →
8. Items/loot/stats/augments → 9. HUD + menus → 10. Hub + NPCs + shops → 11. Boss 1 → 12. Save/death/return →
13. Critic loop M2 → 14. Planets 2–3 + bosses → 15. Weapons 2–5 → 16. Quests/codex/hub growth → 17. Settings/remap/a11y →
18. Balance/perf/RC.
