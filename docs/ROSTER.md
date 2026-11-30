# ASH CIRCUIT — Content Roster (ids are contracts between art, AI, data)

## Weapons (WeaponArchetype)
| id | Name | Rhythm | Light | Heavy (hold to charge) | Special (costs Ember) |
|---|---|---|---|---|---|
| blade | Ember Sabre | balanced and flowing | 3-hit combo: slash, backslash, thrust finisher | charged lunging cleave (360° at full charge) | Ember Wave: a forward crescent projectile that ignites |
| glaive | Tide Glaive | long reach and spacing | 2 wide sweeps, then a long thrust | spinning sweep that pulls enemies inward | thrown glaive that returns |
| maul | Star Maul | slow, heavy, armoured | 2 overheads with a ground crack | leaping slam with a shockwave (armour while winding up) | gravity well that pulls and slows |
| coil | Coil Repeater | ranged kiting | rapid bolts (spread grows) | charged piercing rail | arc mine that chains lightning |
| fangs | Twin Fangs | fast pressure, crits | 5-hit flurry | dash-stab through enemies | blade dance: a short invulnerable flurry |

## Player animations (`getCharacterSheet('hunter')`)
`idle, run, dash, hit, death, spawn` plus `<weapon>.light1..3, <weapon>.heavyCharge, <weapon>.heavy, <weapon>.special`.
The facings are down, side, up, with diagonals optional. The hunter holds the current weapon in idle and run if the art supports it
(`<weapon>.idle`, `<weapon>.run` optional overrides).

## Enemies (`getCharacterSheet(id)`); anims are `idle, move, windup, attack, recover, hit, death` plus named extras
| id | Planet | Role | Size | Behaviour / attacks (windup → attack) |
|---|---|---|---|---|
| training_dummy | lab | target | 32 | idle, hit, death (rebuilds) |
| cinder_husk | ashkar | melee rusher | 32 | shambles, then a 350 ms crouch windup and a lunge claw. Flinches on any hit. |
| slag_spitter | ashkar | ranged lobber | 32 | keeps its distance and lobs a molten glob (telegraph circle). The puddle burns for 3 s. |
| forge_brute | ashkar | heavy bruiser | 64 | armoured. `windup_slam` 700 ms → slam with a radial shockwave. `windup_sweep` → 180° sweep |
| ember_mite | ashkar | swarm/exploder | 32 | skitters in packs, then glows for 500 ms and explodes (telegraph circle) |
| censer_knight | ashkar | elite | 64 | shielded front, swings a flaming censer chain, charges in a line (lane telegraph) |
| drowned_scribe | ulun | melee blinker | 48 | blinks behind the player (shimmer windup), then a quill stab |
| lantern_eel | ulun | ranged caster | 48 | floats and fires 3-bolt arc fans with a slow rotation |
| archive_warden | ulun | heavy | 64 | wide sweep, and a shelf-collapse that drops tiles in a pattern |
| polyp_swarm | ulun | swarm | 32 | splits into 2 small polyps on death |
| hollow_votary | verge | fast melee | 48 | dash-strike in a line (lane telegraph) and twin slashes |
| halo_sentinel | verge | turret/ranged | 48 | rotating beam sweeps that leave gaps |
| grave_colossus | verge | heavy | 64 | gravity pull followed by a slam |
| rift_wisp | verge | swarm/diver | 32 | orbits, then dives in a line and leaves a rift |

## Bosses
| id | Planet | Phases |
|---|---|---|
| crucible_saint | ashkar | P1: hammer slams, crucible pour lines and husk summons. P2 (≤50%): molten rain grid, vent eruptions, faster combos, exposed core |
| choir_engine | ulun | P1: sound rings with gaps, hymn drones. P2: rising flood lanes, bell slam. P3: overture (all patterns, slower spacing) |
| last_regent | verge | P1: blade orbit plus thrown swords. P2: gravity rings and void pits. P3: throne collapse, desperation pattern |

## NPCs (hub)
`npc_maren` quartermaster, `npc_cinder` smith (old cyborg), `npc_ilo` archivist (hooded scholar with a floating codex).

## Status effects
| id | Colour + shape cue | Effect |
|---|---|---|
| burn | orange + rising flame pips | damage over time, stacks up to 5 |
| shock | cyan + jagged spark ring | a short stun after a buildup threshold; chains to nearby enemies on proc |
| rend | crimson + slash mark | the target takes more damage and crits; bleeds when hit by heavies |
| slow | violet + downward chevrons | slower movement and attacks |

## Build paths (augments)
Cinder (burn), Arc (shock), Rend (crit/bleed), Gravity (slow/pull), Bulwark (shields/counter). Cross-path
*duo* augments need one augment from each of two paths, for example Overload = burn + shock explosion.

## Audio contract (`src/audio/index.ts`, audio agent creates a working stub FIRST)
```ts
import { audio } from '@/audio';
audio.unlock();                       // call on first user gesture
audio.play(id: string, opts?: { x?: number; y?: number; pitch?: number; volume?: number; variant?: number }): void
audio.setListener(x: number, y: number): void   // world px, for stereo pan + distance falloff
audio.music(track: 'title'|'hub'|'lab'|'ashkar'|'ulun'|'verge'|'boss_ashkar'|'boss_ulun'|'boss_verge'|'death'|'victory'|null): void
audio.setIntensity(v: number): void   // 0 explore .. 1 full combat (adaptive layers)
audio.setBusVolume(bus: 'master'|'music'|'sfx'|'ui'|'ambience', v: number): void
audio.ambience(biome: string | null): void
```
Unknown ids must no-op (warn once). SFX ids (snake_case):
- player: `step, dash, dash_recharge, perfect_dodge, player_hurt, player_death, low_hp, heal, ember_full`
- weapons (`<w>` ∈ blade, glaive, maul, coil, fangs): `<w>_light, <w>_heavy, <w>_charge, <w>_charge_full, <w>_special`, plus `coil_shot, coil_rail`
- impacts: `hit_flesh, hit_metal, hit_stone, hit_heavy, crit, kill, shield_block, parry`
- enemy: `enemy_windup, enemy_windup_heavy, enemy_swing, enemy_shoot, enemy_lob, projectile_impact, explosion_small, explosion_large, shockwave, enemy_death, enemy_stagger, enemy_spawn, mite_fuse`
- status: `burn_apply, shock_apply, shock_chain, rend_apply, slow_apply, status_detonate`
- world: `door_seal, door_open, chest_open, pickup_scrap, pickup_ash, pickup_item, augment_offer, augment_choose, floor_transition, teleport, secret_found, lava_burst, vent_flame`
- boss: `boss_intro, boss_roar, boss_phase, boss_slam, boss_death`
- ui: `ui_move, ui_select, ui_back, ui_error, ui_buy, ui_equip, ui_open, ui_close`

## UI contract (`src/ui/index.ts`, UI agent creates the font + HUD API FIRST)
- `drawText(ctx, text, x, y, opts?: {color?, font?: 'body'|'head', align?: 'left'|'center'|'right', shadow?: boolean, scale?: 1|2})`, `measureText(text, font?)`.
- `UIManager` draws into a 640×360 2D context: `ui.update(dt, input: UINav)`, `ui.draw(ctx, view)`, `ui.push(screen)`, `ui.pop()`.
  Screens get view models (`src/ui/types.ts`) and emit `UIAction`s that the game layer handles.
- `drawHUD(ctx, hud: HudView)`. HudView covers hp/maxHp/lagHp, ember/emberMax, dash charges + recharge, statuses, scrap/ash,
  boss bar, minimap, prompt and device glyphs.
- Settings: `src/ui/settings.ts` (persisted `ashcircuit.settings`) exposes `settings.get()`, `settings.set(patch)` and `settings.onChange(cb)`.
  Fields: bus volumes, screenShake 0..1, reduceFlashes, damageNumbers, textScale 1|2, highContrastTelegraphs, aimAssist, keymap, padmap.

### Audio ids added in wave 2 (twin-stick)
`carbine_fire, carbine_alt, scatter_fire, scatter_alt, rail_fire, rail_charge, rail_beam, launcher_fire, launcher_detonate, arc_fire, arc_mine, shell_casing, overheat, vent, vent_perfect, ash_core_ability, melee_breaker, bullet_flyby, bullet_impact_metal, bullet_impact_stone, dropship_launch, dropship_land, gate_open, pickup_item_<rarity>`. Ambience beds: `bridge, hangar, forge, engineering, quarters, medbay, training`, plus the biomes. See docs/agents/audio.md.
