# ASH CIRCUIT — Direction v2 (AUTHORITATIVE; overrides VISION/ART_SPEC/ROSTER where they conflict)

## Genre & benchmark
- A **top-down 2D pixel-art twin-stick shooter action RPG**. Hades and Dreadhunter are the references for combat feel and loop.
- **Visual benchmark** (store screenshots in `captures/reference/`, internal use only): **Dreadhunter, Eastward, Unsighted,
  REPLACED, The Last Night**. Eastward and Unsighted are the closest matches in perspective and scale. REPLACED and The Last Night are side-view
  games, so use them to judge lighting, atmosphere, material detail, effects and cinematic polish, not perspective.
- **Perspective decision.** Keep the established **3/4 top-down oblique** view (Eastward and Unsighted use the same view) with deep, layered
  scenes, so the game reads as "isometric-feeling" but not true diamond-grid isometric. Switching to true isometric would mean
  redoing every tile and sprite. That is an open option for the user, not a current task.

## Hero: ROOK
Rook is a salvage hunter who can *hear dead machines*. Rook is a former corporate recovery operative, kept alive by an illegal reactor implant
called the **Ash Core**. The core lets Rook power ancient weapons, dash through incoming fire, and absorb fragments of defeated machines.
Every upgrade carries the **memories** of its previous owner (lore delivered through upgrades).
- **Silhouette (must stay constant across all gear):** crimson hood with a short cloak, charcoal armour, pale ceramic plates,
  and a luminous weapon core. Rook's frame is 48×48 and the body is about 26–28 px tall.
- **Visible equipment:** the equipped gun is drawn in Rook's hands and differs per archetype and per tier (attachments, colour
  of the core glow). The equipped armour changes the plate and pauldron layer. Gear is composed as layers: body plus armour layer plus gun layer.
- **Colour semantics, revised:**
  - Rook's hood and cloak use **deep, desaturated crimson** (crimson[1..3]), always paired with pale ceramic and the cyan core.
  - Enemy intent keeps the **bright, animated crimson-to-white telegraph** (crimson[4..5] plus a hatch/pulse pattern). The player's colours never
    animate or pulse. Distinction comes from value, motion and shape.
  - The player's own projectiles and core are **cyan and white**. Enemy projectiles are **crimson and orange cores with an ink outline**.

## Combat (twin-stick)
- Move with WASD or the left stick. Aim with the mouse or the right stick (360°). Rook faces the aim direction while firing.
- **LMB / RT** fires the primary gun (hold to fire). **RMB / LT** fires the alt-fire, which differs per gun.
  **Space / A** dashes: i-frames that pass through bullets, 2 charges. **Q / RB** triggers the Ash Core ability (Ember-like resource).
  **F / B** is a melee *Breaker strike*, the existing Ember Sabre moveset adapted as a close-range melee. It
  is kept because the Sabre work passed M1. **R / X** is an active vent. **E / Y** interacts.
- **Heat, not ammo.** Each gun builds heat. Overheating forces a vent. Pressing R inside the sweet spot of the vent bar gives a perfect vent with a
  short damage buff (a build hook).
- **Firearm archetypes** (`WeaponArchetype`):

  | id | Name | Primary | Alt-fire |
  |---|---|---|---|
  | carbine | Ash Carbine | Auto rifle, steady | 3-round burst that staggers |
  | scatter | Breach Scattergun | Wide spread, heavy knockback | Slug with pierce |
  | rail | Lance Rail | Slow semi-auto, high damage | Charged piercing beam |
  | launcher | Cinder Launcher | Arcing grenades that ignite | Remote detonation |
  | arc | Arc Projector | Short chaining beam (shock) | Arc mine |

- `blade` stays as the melee Breaker.
- **Feel targets:** muzzle flash, tracer, shell ejection, impact sparks and decals, recoil kick (camera plus sprite),
  hit-stop on heavy shots only, readable bullet-hell-lite enemy patterns with gaps, and dash-through-fire rewards (perfect dodge).

## World: the Circuit
The colony planets were once linked by an interplanetary transit system called **the Circuit**. When it collapsed, entire populations
disappeared. Its gates are reopening now, and something is using the infrastructure to rebuild itself. The planetary machinery is waking.
Ashkar, Ulun and Verge remain the three planets, recast as abandoned colony worlds with Circuit gate architecture.
Each dungeon floor ends at a **Circuit gate**, and bosses guard gate cores.

## Hub: The Last Ember (mobile ship-station in orbit; Rook deploys by dropship)
The hub is a walkable ship interior made of connected decks, each with its own function:

| Deck | Purpose |
|---|---|
| **Bridge** | Planet selection, distress signals, mission planning, orbital view |
| **Hangar** | Dropship deploy and return, recovered cargo, salvaged machinery |
| **Armory & Forge** | Weapons, equipment, crafting, upgrades (smith) |
| **Engineering** | Ship repairs, reactor upgrades (meta), unlocking new regions |
| **Crew Quarters & Mess** | Rescued survivors, companions, conversations, quests |
| **Medbay** | Recovery; investigating Rook's Ash Core (core upgrades plus memory fragments) |
| **Training Deck** | Weapon testing and combat simulations (the existing combat lab) |

- **NPCs** (rename and expand as needed):
  - Maren Vey, quartermaster (Hangar/Armory)
  - Old Cinder, smith (Forge)
  - Archivist Ilo, the bridge navigator and lore keeper
  - Dr. Sefa Okoro, medbay
  - Juno, engineer
- **Rescued survivors** appear in the Quarters and Mess as you progress. The hub visibly grows: repaired decks, more crew, lights restored.
- **Departure:** Bridge (choose a planet) → Hangar (board the dropship) → drop cinematic → dungeon.
- **Return:** gate extraction or death → dropship back to the Hangar.

## Quality bar (unchanged, restated)
Harsh, independent visual and gameplay critics review **running-game captures**. They include unlabeled side-by-side pairs against the five
benchmark games. Results are recorded honestly; Hades in particular is recognisable, so the pairs are unlabeled, not blind. Iterate until
every rubric criterion reaches 3 or more with no open S1/S2. Then keep raising the bar toward 4 or more while time allows.
