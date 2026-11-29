# ASH CIRCUIT — Quality & Defect Ledger

Severity: **S1** = blocks the loop, crashes or corrupts saves · **S2** = a core feel or readability problem visible in normal play ·
**S3** = noticeable polish defect · **S4** = nit.
Status: OPEN / FIXED (needs a commit and evidence) / WONTFIX (needs a reason).

## Review rubric (0–5 per criterion, evidence required)
Visual: composition · pixel consistency · animation · silhouettes · environment detail · lighting/palette ·
combat readability · effects · UI hierarchy · whole-screen cohesion.
Gameplay: responsiveness · attack rhythm/impact · dodge reliability · enemy fairness · encounter pacing ·
build variety · reward clarity · navigation · death/retry flow · bugs/performance.

Acceptance for a milestone: no OPEN S1/S2 defects, and every rubric criterion scores ≥ 3 with evidence linked.

## Measurement environment
(record CPU/GPU/browser for each performance number)

## Defects
| ID | Sev | Area | Summary | Repro | Status | Evidence |
|---|---|---|---|---|---|---|
| G-001 | S2 | perf | 20 mixed enemies run at 37–42 fps (frame 24–27 ms) in default auto mode, waves 2–3 at 33–46 fps; M1 needs 60 | spawn 5×4 mixed via __game.spawn, read __game.fps over 5 s (tools/critic-probe.mjs) | FIXED | Single MRT scene pass (albedo+emissive), static map lights baked once, 1-pass quarter-res glow, auto low-res output (<56 fps for 2 s). tools/engine-perf.mjs (critic spawn pattern, 20 mixed): default mode median 60 fps (3 trials, min 42–58) under loadavg ~4; perf=high 42–44 (final 1280×720 blit ~8 ms on SwiftShader). captures/engine/perf_final.jsonl |
| G-002 | S2 | enemy fairness | Forge Brute slam shockwave ring expands far past its windup circle telegraph; active 450 ms outlasts dash i-frames (134 ms), so dashing 150–250 ms before impact still takes 14 dmg | spawn forge_brute 62 px right, dash toward it 150–250 ms before slam active (tools/critic-probe3.mjs) | FIXED | Slam windup now telegraphs impact circle + outer ring at full shockwave travel (92 px); band is 5 px wide, expands in 0.3 s, slam active 320 ms. Frame-exact probe tools/engine-dodge.mjs: dash 80 ms before slam = perfect, 0 dmg. captures/engine/tele_sheet.png (top-left, bottom-right), dodge_probe.jsonl |
| G-003 | S3 | responsiveness | Move accel/stop measured from input 150 ms / 117 ms (harness latency ~50 ms included; ~83 ms/~67 ms net) — borderline vs 100/80 spec, no margin | hold D 700 ms, release; sample vx per rAF | FIXED | ACCEL_K 55 / STOP_K 90. Engine-side input→motion log (player.log speed95/stop, counted from the sim step the input is seen): 95% top speed 67 ms (spec 100), stop 50 ms (spec 80). |
| G-004 | S3 | enemy fairness | Brute sweep (550 ms) and slam (700 ms) share near-identical windup read at close range; player cannot tell which timing to dodge for | spawn brute 45 px vs 62 px, compare | FIXED | Sweep: high-contrast 180° sector (2 px bright edge) + crimson windup light; slam: impact circle + full ring + orange windup light. captures/engine/tele_sheet.png (top row) |
| G-005 | S3 | dodge | Perfect dodge triggers when dash starts up to 40 ms after husk active start — window is lenient/late, reduces skill expression | husk at 50 px, dash at windup+420 ms | FIXED | Perfect dodge now requires the attack to become active no earlier than 1 frame before the dash starts (hitbox activeAt), plus hit during 30–130 ms. dodge_probe.jsonl: husk lead 80/30 ms → perfect; dash 40 ms after active → no perfect (log dodge_late). |
| G-006 | S3 | enemy fairness | Slag Spitter has no telegraph during its 600 ms windup (telegraph count 0) — only the landing circle after launch | spawn slag_spitter 150 px, watch counts.telegraphs | FIXED | Spitter windup shows an aim line to the target + muzzle glow disc (telegraph count 2 during windup in critic probe2 rerun). captures/engine/tele_sheet.png bottom-left; captures/engine/critic-rerun/probe2.json |
| G-007 | S3 | bugs | Spitter puddles/lobs persist after __game.clear(), causing ghost damage in lab tests | spawn spitter, let it lob, clear, stand still | FIXED | world.clearEnemies(): removes enemy projectiles, puddles, hitboxes, telegraphs, tokens and player statuses. Probe: spitter puddle+burn, clear → hp 84 stays 84 after 2.5 s. |
| G-008 | S4 | aim | Swing aim -2.59 rad vs mouse-from-screen-centre -2.29 rad (17°) — likely camera look-ahead offset; verify aim uses player screen pos | mouse to (500,200), LMB | FIXED | Verified not a defect: aim = atan2 from the player screen position (mouse (500,200): aim −1.066 = player-relative −1.066; screen-centre −2.290 differs because of camera look-ahead). No change needed. |
| G-009 | S4 | readability | Enemy sprites (brute/husk) are dark blue on dark blue floor; silhouettes weak outside flashes | any wave | OPEN | sheetA.png, wave3.png |

## Review rounds
(append: date, milestone, reviewer, captures reviewed, scores, top issues)

- 2026-11-29 · M1 · independent gameplay critic · captures/critic-gameplay (probe/probe2/probe3.json, sheetA/B, wave*.png) · Responsiveness 4, Rhythm/impact 4, Dodge 3, Enemy fairness 2, Encounter pacing 3, Bugs/perf 2 · top: G-001 fps, G-002 brute shockwave vs telegraph. M1 combat NOT accepted (open S2s).
