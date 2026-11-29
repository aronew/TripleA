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
| G-001 | S2 | perf | 20 mixed enemies run at 37–42 fps (frame 24–27 ms) in default auto mode, waves 2–3 at 33–46 fps; M1 needs 60 | spawn 5×4 mixed via __game.spawn, read __game.fps over 5 s (tools/critic-probe.mjs) | OPEN | captures/critic-gameplay/probe.json (fps20, waves), 20enemies.png |
| G-002 | S2 | enemy fairness | Forge Brute slam shockwave ring expands far past its windup circle telegraph; active 450 ms outlasts dash i-frames (134 ms), so dashing 150–250 ms before impact still takes 14 dmg | spawn forge_brute 62 px right, dash toward it 150–250 ms before slam active (tools/critic-probe3.mjs) | OPEN | probe3.json dodge[4,5]; sheetB.png rows 4–5. Fix: telegraph the full ring travel (ring decal at max radius) or shorten ring life / make ring jumpable by i-frames on crossing |
| G-003 | S3 | responsiveness | Move accel/stop measured from input 150 ms / 117 ms (harness latency ~50 ms included; ~83 ms/~67 ms net) — borderline vs 100/80 spec, no margin | hold D 700 ms, release; sample vx per rAF | OPEN | probe.json move. Fix: raise accel/friction ~20% and add an engine-side input-to-motion probe |
| G-004 | S3 | enemy fairness | Brute sweep (550 ms) and slam (700 ms) share near-identical windup read at close range; player cannot tell which timing to dodge for | spawn brute 45 px vs 62 px, compare | OPEN | probe3.json (sweep vs slam). Fix: distinct sector telegraph colour/shape for sweep at windup start |
| G-005 | S3 | dodge | Perfect dodge triggers when dash starts up to 40 ms after husk active start — window is lenient/late, reduces skill expression | husk at 50 px, dash at windup+420 ms | OPEN | probe2.json dodge cinder_husk +40 |
| G-006 | S3 | enemy fairness | Slag Spitter has no telegraph during its 600 ms windup (telegraph count 0) — only the landing circle after launch | spawn slag_spitter 150 px, watch counts.telegraphs | OPEN | probe2.json solo_slag_spitter. Fix: aim-line or muzzle glow decal during windup |
| G-007 | S3 | bugs | Spitter puddles/lobs persist after __game.clear(), causing ghost damage in lab tests | spawn spitter, let it lob, clear, stand still | OPEN | probe.json enemy.forge_brute trace (hp loss during spawn/idle) |
| G-008 | S4 | aim | Swing aim -2.59 rad vs mouse-from-screen-centre -2.29 rad (17°) — likely camera look-ahead offset; verify aim uses player screen pos | mouse to (500,200), LMB | OPEN | probe.json aimUL |
| G-009 | S4 | readability | Enemy sprites (brute/husk) are dark blue on dark blue floor; silhouettes weak outside flashes | any wave | OPEN | sheetA.png, wave3.png |

## Review rounds
(append: date, milestone, reviewer, captures reviewed, scores, top issues)

- 2026-11-29 · M1 · independent gameplay critic · captures/critic-gameplay (probe/probe2/probe3.json, sheetA/B, wave*.png) · Responsiveness 4, Rhythm/impact 4, Dodge 3, Enemy fairness 2, Encounter pacing 3, Bugs/perf 2 · top: G-001 fps, G-002 brute shockwave vs telegraph. M1 combat NOT accepted (open S2s).
