# Enemy AI, Encounters & Bosses — agent notes

Owner: enemy-AI/encounter/boss designer. Paths: `src/game/enemies/**`, `src/game/bosses/**`, `tests/enemy-ai/**`,
`tools/enemy-ai-*.mjs`, `captures/enemy-ai/`, this file.

## Files
- `enemies/base.ts`: Enemy base (unchanged API) + `dmgMult`, `aggro` (set by the director), `dmg(n)`.
- `enemies/patterns.ts`: bullet helpers `bullet / volley / fanAngles / ringAngles / laneTeles / gapWidth`, `BULLET_SPEED` (66/88/112 px/s).
- `enemies/ashkar.ts`: retuned husk/spitter/brute/mite (+ exported `enemyHit`, `inPlayerAim`).
- `enemies/censer_knight.ts`: elite. `enemies/director.ts`: EncounterDirector, PortalQueue, scaleFor, THREAT.
- `bosses/crucible_saint.ts` (boss + `SAINT` tuning table), `bosses/index.ts` (`getBossBar`, `getBossCinematic`), `bosses/arena.ts` (lab test mode).
- `enemies/registry.ts`: adds `censer_knight`, `crucible_saint` (they show up in the lab F1 spawn list) and installs `window.__enemyAI`.

## Twin-stick roles (Ashkar)
| id | role vs a ranged player | attacks (windup ms) |
|---|---|---|
| cinder_husk | flanker: curves out of the player's aim cone (±0.55 rad) while closing, sprints when far | lunge 380 |
| slag_spitter | area denial, keeps 120–190 px | lob + 3 s burn puddle 600 / 3-bullet fan 450 (18° step, gap 32 px at 120 px), alternating |
| forge_brute | zoner | sweep 550, slam 700 (ring), **furnace burst 750**: 12-slot ring, 3-slot gap placed 60–100° off the player's line, 66 px/s |
| ember_mite | punishes static kiting: each mite takes its own flank point, then dives | fuse 520 |
| censer_knight | elite: front shield ±65° deletes player bullets; turns 1.5 rad/s so flanking works; close frontal hits (≤44 px) erode 60 guard → shield breaks 4 s (stagger) | chain swing 600 (240° r58), lane charge 650 (260 px/s, 0.5 s) |

Rules kept: windups ≥300/heavy ≥500 (unit-tested), attack tokens cap 3 (tested), no attacks off-screen (tested), every bullet pattern pre-shown by lane telegraphs.

## Boss: crucible_saint (2600 hp, no armour)
- Intro 2.4 s invulnerable (`boss_intro`, `cinematic` focus). Fixed learnable cycles:
  P1 `slam → volley → pour → slam → summon → volley`; P2 (≤50 %) `rain → slam2×2 → spiral → vents → cross-pour → summon`.
- slam 850 ms (P2 650, double): impact r40 + shockwave ring to 128 px, dash-protect 400 ms (G-012 rule). volley: 7-lane fan, 14° step, 3 waves 600 ms apart on the SAME lanes. spiral: two 20-slot rings, 4-slot gap rotating 36°. pour: 3 (P2: 4-way X) lanes, 950/900 ms, leave 3 s burning lines. rain: 7×5 checkerboard of lobs (32 px grid, r14, two alternating waves 700 ms apart; safe cell radius 18 px; landing circles fill 900 ms). summon: husks via portals (P2 + mites), max 4 adds. vents: 6 arena vents, alternating halves, 900 ms hazard telegraph, burst + 2 s burn.
- Weak point: chest crucible EXPOSED (white-hot core + light) for 1.3 s after slams, 1.5 s after summon, through rain; +75 % damage (bonus number shown).
- Transition: hp clamps at 50 %, 1.8 s invulnerable, `boss_phase`, shake 0.7, hitstop, flash, enemy bullets cleared.
- Measured (probe, real lab, godmode): intro→P1 2.38 s; P1 attacks every ~3.3 s (slam 5.1 s, volley 8.4, pour 12.5, slam 15.4, summon 18.7); transition 1.80 s; P2 rain 0.5 s after P2.
- Length estimate: 2600 hp / ~25 effective DPS (starter gun, ~60 % uptime, weak-point windows) ≈ 2–3 min. NOT measured with a playing bot (player weapon is being rebuilt by the engine agent); `tools/enemy-ai-probe.mjs 5131 fight` is ready for when firing works.

## Encounter director API (for Integration)
```ts
import { EncounterDirector } from 'src/game/enemies/director';
const d = new EncounterDirector(world, room.encounter, { floor, intensity: room.intensity, tile: TILE });
d.onEvent = (ev) => { if (ev.type === 'clear') unsealDoors(); };   // also 'wave' {index}, 'spawn' {enemy}
d.start();            // when the plan trigger fires (enter / interact)
d.update(dt);         // every sim step; d.state: 'idle' | 'running' | 'cleared'
```
- Spawns use portals (`PortalQueue`, 700 ms + 90 ms stagger per spawn, hazard telegraph + particles; never within 36 px of the player).
- Wave pacing: a `'remaining'` wave arms when earlier waves are ≤ `remaining` alive OR remaining threat ≤ 1.5 (THREAT weights: mite 0.5, husk 1, spitter 1.2, brute 3, knight 4), then waits `delayMs`.
- Difficulty `scaleFor(floor, intensity)`: k = clamp(floor·0.25 + intensity·0.5); dmg ×(1+0.25k), attack frequency ×(1+0.35k), token cap 4 at k ≥ 0.6. HP never scales.
- Boss rooms: spawn `crucible_saint` from the plan (or directly); HUD: `drawHUD({... boss: getBossBar(world)})`.

## Lab support
- F1 panel lists `censer_knight` and `crucible_saint`. Console/Playwright: `__enemyAI.bossArena()`, `.boss()`, `.bossBar()`, `.cinematic()`, `.runPlan(plan, floor, intensity)`.

## Evidence
- `npx vitest run tests/enemy-ai`: 17 tests (gaps, windups, tokens, off-screen, shield arcs/turn rate, boss phases/weak point/bar, director portals/pacing/clear/scaling).
- `node tools/enemy-ai-probe.mjs <port> dodge|boss|shots|wave` (own vite, HMR off). Results `captures/enemy-ai/probe_*.json`.
- Dodge through bullets (real Space input, dash toward the shooter, damage inside the dash window): spitter fan, brute burst, boss volley — 0 dmg in every case where the dash started with the bullet ≥ 24 px away (leads 16–64); hit when started ≤ 18 px away (i-frames start at 30 ms + 1 frame input latency).
- windup→damage (real): husk 467 ms, brute slam 733, knight swing 600, mite 467 (frame-granular, ~50 ms at swiftshader fps).
- Captures looked at: `tele_sheet.png` (all boss telegraphs), `tele_sheet_r2.png`, `tele_vents_active.png`, `wave_sheet.png`, `boss_*.png`.

## Critique → fix rounds
Boss: R1 volley waves alternated half-step, re-placing a dodger into un-telegraphed lanes → waves repeat the telegraphed lanes. R2 waves 380 ms apart (33 px along a lane) meant a dash up a lane met a 3rd bullet after i-frames → 600 ms. R3 (captures) volley/spiral lanes hidden under the 160 px sprite → lanes 110–120 px; weak-point marker moved to the chest core (72 px); P2 "double slam" was 3.1 s apart → second slam recovery 500 / cd 300.
Ashkar: R1 brute burst lanes hidden by brute sprite → 64 px; spitter fan gap verified ≥ 22 px at 120 px. R2 dodge sweep (above): no failure inside the window; late dashes (<20 px) fail by design.

## Known defects / open
- Boss bar is not drawn in the lab (lab HUD call is not mine) — see requests. Camera cinematic beat is only a request (`getBossCinematic`); today the beat is shake/flash/hitstop/sfx.
- Knight melee-break uses an hp-delta heuristic (close frontal hits) rather than a damage hook; bullets are blocked by deleting them in the knight's update (works because actors update before projectiles step).
- Boss fight length not measured with a real playing bot. Vents are fixed relative to the boss spawn (not read from template 'v' cells).

## Integration requests
1. Lab/run HUD: pass `boss: getBossBar(world)` (src/game/bosses/index.ts) into `drawHUD`.
2. Lab/run camera: while `getBossCinematic(world)` is non-null, `camera.follow(c.x, c.y)` instead of the player.
3. Engine: an `Actor.blocks?(w, info): boolean` hook in `world.damage` (with hit direction) for shields — replaces the knight's projectile-deletion and hp-delta heuristics.
4. Procgen: emit `crucible_saint` for the Ashkar boss room plan at the `bossSpawn` marker; optionally pass vent cells so the boss uses authored vents.
