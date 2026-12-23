# Master Inspector - plan (proposal, owner review pending)

The Master Inspector (MI) is the last gate before the demo ships. It grades the finished demo build twice:
- **step by step**: every part, in every spot;
- **as the bigger picture**: rooms, the house, the lot, the town, and the playable walkthrough.

Every denial is reworked at its factory (G1), rebuilt as a single item, and regraded until the demo is approved.

## 1. Where it sits in the pipeline

```
item QA (D1-D5, p12 build)  ->  owner part approval  ->  assembly (room / house / lot / block)
      ->  FINAL DEMO BUILD  ->  MASTER INSPECTOR  ->  denials -> rework at the factory -> single-item rebuild
      ->  regrade (only the affected level + its parents)  ->  ... until 0 denials  ->  APPROVED demo
```

- Until a part is approved, it is rebuilt alone (demo-build-priority rule).
- The full catalog rebuild happens once, after the parts are approved. MI then grades that build.

## 2. Grading sequence (step -> bigger picture)

MI grades bottom-up. A level is graded only once the level below it has no critical denials.

| Level | Unit | "Belongs in the right spot" | "Looks like the real thing" |
|---|---|---|---|
| L0 Item | one product | D1-D5 depth + scale vs standards JSON | reference realism: parts, proportions, materials, wear |
| L1 Placement | item in its spot | mounting height, orientation, clearances, support (no floating / clipping), correct room | matches how real installers place it (e.g. receptacle 12-18 in AFF, towel bar 48 in, panel 30 x 36 in working space) |
| L2 Room | one room | circulation (36 in paths), door swings, furniture groupings, code clearances | the room reads as its type; style + era consistent |
| L3 Building systems | house / building | framing, envelope, plumbing, electrical, mechanical, fuel gas; every fixture connected (ports) | trade-correct runs, meters, shutoffs, service entrance |
| L4 Lot / site | lot + building | grading, drainage, walks, drive, utilities to meters, address numbers | yard, fence, mailbox/CBU, trash staging look lived-in |
| L5 Block / town | town hub | town_systems.py audit (egress, fire, ADA, routes, utilities) | street scene density, signage, traffic, NPCs |
| L6 Demo walkthrough | the playable demo | every scripted beat works, no softlocks | it feels like a real place at game quality |

## 3. Checklists MI uses

### Real final inspections
Each item is stored with its source in `assets/standards/inspection_standards.json`.
- **Residential final (IRC-based):**
  - building: stairs, guards, handrails, egress windows, garage-dwelling separation, attic access, address numbers;
  - electrical: GFCI/AFCI locations, receptacle spacing, panel labeling and working space, smoke/CO alarm placement;
  - plumbing: traps, vents, water heater T&P discharge, fixture clearances, hose bibb backflow;
  - mechanical: return/supply registers, condensate, combustion air;
  - fuel gas: shutoffs and sediment traps;
  - energy: insulation and weatherstripping;
  - site: grading slopes away and final drainage.
- **Commercial / civic final (IBC/IFC):**
  - exits and exit signs, emergency lighting, extinguishers (75 ft travel), occupancy placard, ADA route + restroom;
  - fire lanes and hydrant access (cross-checked against town_systems).
- **Home-inspector standards of practice** (ASHI / InterNACHI-style categories): roof, exterior, structure, systems, interior. These catch condition and realism issues that code inspection skips.
- **Punch list:** finish quality, caulk/trim gaps, alignment, paint, hardware installed.
- **Era mode:** an `as_built` house is graded against its decade's code (era_standards ERA1). It is never failed for a rule that came later, and anachronisms are always flagged.

### Final video-game demo walkthrough
Items are stored in the same file under `demo_walkthrough`.
- **Boot and start:** launch, load time, spawn point, onboarding and prompts readable.
- **Movement:**
  - collision on every wall, prop and vehicle;
  - no walking through doors or furniture;
  - stairs and ladders work;
  - no stuck spots (navmesh sweep).
- **Interaction:**
  - every interactable has a prompt and works: doors, locks/keys, drawers, faucets, lights, appliances, chores, tools, pick-up and carry limits (teen strength baseline);
  - a cancel or exit always exists.
- **Visual:**
  - no floating or sunk objects, z-fighting, stretched UVs, missing textures or LOD pops;
  - lighting by time of day;
  - glass, mirrors and reflections behave.
- **World:** traffic obeys signals and stops, walkers use crosswalks, bus loop timing, work-zone flagger beats, trash day.
- **Audio:** footsteps by surface, doors, appliances, ambience per zone.
- **Performance:**
  - frame-time budget per zone;
  - draw-call and triangle budgets (shared with the liveliness clutter budget);
  - memory.
- **Reliability:** save/load mid-walkthrough, no softlocks, no console errors, accessibility settings.
- **The scripted demo route:** each beat is checked in order, from Starter Home to the town loop and back.
- **Voice and NPC social layer (owner addition, 2026-12-22):**
  - proximity mic: what the player says reaches NPCs only within earshot, about -6 dB per doubling of distance, blocked or muffled by walls and doors, and passing open windows with a low-pass muffle;
  - the player hears NPCs by the same physics on headphones (silent past earshot, muffled through walls, clearer but still muffled through open windows, with direction);
  - mic loudness sets the in-game level (a whisper reaches the next person, a shout carries across the yard) and NPCs react to it;
  - free mic conversation with every NPC: questions, commands (butler, gas-station clerk), venting to family and neighbours, all answered in character with memory of the session;
  - every NPC is a hidden blend of the approved character types, and the player discovers who is trustworthy and helpful;
  - teen-safe (critical): no sexual content, drives, romance or flirting; caring answers plus real-world help info when someone sounds truly distressed; mic audio stays on the machine and is not stored; a parent setting covers voice.
  Checklist items: W.voice_prox, W.voice_hear, W.voice_level, W.npc_talk, W.npc_family, W.npc_types, W.npc_safe.
- **AI companion (owner addition, 2026-12-22):** each player's companion copies their avatar, splits off to help (drive, fetch, second person), wakes a cold local server for background tasks, asks and confirms before acting, and learns from a per-player response database; Dad's companion holds the outside-world gateway and the other companions' rules and history. Spec, decisions and checklist items W.comp_*: [specs/companion-ai.md](specs/companion-ai.md).

## 4. Grades, denials, rework

- **Results:**
  - every check gets PASS, DENY (with severity, the measured value vs the limit, the fix, and the responsible factory or shared kit), or ADVISORY (liveliness and polish ideas; never blocks);
  - each level gets a score, and the demo gets a scorecard.
- **Severity:**
  - critical: safety/code, crash, softlock, missing core beat;
  - major: wrong spot, looks wrong, broken interaction;
  - minor: polish.
- **Approval:** 0 critical and 0 major at every level, the walkthrough passes end to end, and minors are listed with a sign-off.
- **Denials loop:**
  1. Each denial becomes a finding on the findings bus.
  2. It goes onto the factory queue (not the product).
  3. The item is rebuilt alone.
  4. MI regrades only that level and its parents.
  5. Rounds 1-3 are factory fixes; rounds 4-5 are shared-helper fixes (Q4/K1). After that the item is parked and escalated to the owner with the reason.
  6. Every regrade shows the before and after.

## 5. Evidence MI collects
- **Measurements:** bounds, heights, clearances and ports, checked against the standards JSON (automatic, repeatable).
- **Camera stations:**
  - each room: 4 corners plus eye-height views;
  - each lot: 4 views;
  - the town: an overhead and a street view per block;
  - the walkthrough route: frames at each beat.
- **Vision review:** each station render is compared with what the real thing looks like (`--vision`, advisory evidence).
- **Gameplay probes:** a scripted bot runs the walkthrough (movement sweep, every interactable, save/load) and logs failures.
- **Report:** an HTML artifact with the scorecard, each denial with its picture and fix, the advisories, and the before/after of regrades.

## 6. Liveliness advisor (dead space -> lived-in scenes)

MI applies its knowledge of homes and buildings to find dead space and suggest what real places would have there.

1. **Find dead space** per room and lot:
   - empty floor zones outside paths and clearances;
   - bare walls longer than about 6 ft;
   - empty counters, shelves and tabletops;
   - blank yard edges.
2. **Suggest by room type and household story:**
   - **Entry:** shoe tray, wall hooks with coats and a backpack, door mat, key bowl, umbrella stand.
   - **Kitchen:** dish rack, paper-towel holder, utensil crock, fruit bowl, fridge magnets + calendar + kid drawing, small appliances (toaster, coffee maker), trash + recycling pull-out, dish towel on the oven bar.
   - **Bath:** towels on bars, bath mat, toothbrush cup, soap dispenser, plunger + brush, small trash can, shower caddy.
   - **Bedrooms:** nightstand lamp + alarm clock, laundry hamper, books, wall art, posters in kids' rooms, toy bin, desk clutter.
   - **Living room:** throw blanket, remote, coasters, plants, framed photos, magazine basket.
   - **Garage:** pegboard tools, wall shelving with bins, bikes on hooks, recycling bins, water heater + expansion tank, spare fridge, oil stain.
   - **Yard and house exterior:** hose reel + spigot, trash cans staged at the side, AC condenser on a pad, gas + electric meters, downspout splash blocks, porch chairs, wreath, kids' toys, chalk on the drive.
   - **Street:** parked cars, a basketball hoop, recycling out on trash day, a dog walker, a delivery truck at the loading bay.
3. **Rules each suggestion obeys:**
   - code and clearance zones stay clear: egress paths, the 36 in panel working space, door swings, appliance and fixture clearances, sight triangles outside;
   - items fit the house's decade;
   - each room gets a density target;
   - a clutter budget keeps scenes inside the performance budget;
   - the household story stays consistent (who lives here, ages, hobbies).
4. **Output:** a per-room list of where (spot coordinates), what, why, and the product id (existing, or a new id that becomes demand on a factory). Suggestions are advisory. Nothing becomes a build until the owner approves the list.

## 7. Build steps

1. `assets/standards/inspection_standards.json`: the residential, commercial, site, punch, era and demo-walkthrough checklists, with sources (as for every other standard).
2. `scripts/master_inspector.py` with `p12 inspect [--level L0..L6] [--scope room|house|lot|town|demo] [--advise]`:
   - measurement checks reuse the standards JSON and town_systems;
   - camera stations come from the assembled scene;
   - vision review is advisory.
3. Liveliness rules in `assets/standards/liveliness_standards.json` (room-type inventories, density targets, clutter budget, clearance exclusions, era filters).
4. A walkthrough bot script for the game build (movement sweep, interactables, save/load, frame-time probes).
5. Report artifact plus findings-bus integration (denials go to factory queues; a regrade records its before/after).
6. A dry run on the Starter Home (L0-L4), then the town (L5), then the full walkthrough (L6) once the demo assembly exists.

## 8. Owner decisions needed
- Character-type set for the NPC personalities. Psychology has no settled list of 14 types. Recommended: blend the well-researched Big Five traits (openness, conscientiousness, extraversion, agreeableness, emotional stability) plus an honesty/trust trait, and expose about 14 named presets for the writers (for example mentor, helper, joker, worrier, gossip, grump, schemer, loner, leader, peacemaker, rule-follower, rebel, dreamer, caretaker). Each NPC gets a hidden mix.
- Voice tech: on-device speech-to-text and a local dialogue model, so mic audio never leaves the machine (recommended for a teen player). Budget: the game's VRAM cap is 9.6 GB of the RX 6700 XT's 12 GB, which leaves about 2.4 GB. That fits speech-to-text plus a small (about 3B, quantized) dialogue model, but not a 7-8B one, so model size needs a budget check or the dialogue model runs on the CPU.
- Approve this plan, and the severity rule (0 critical + 0 major to approve).
- The demo household story: who lives in the Starter Home. This drives the liveliness suggestions.
- Performance targets for the demo machine (frame time, memory).
