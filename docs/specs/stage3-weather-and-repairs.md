# Stage 3 spec: Weather, damage, better materials and repair crews

**For:** the session building Hearth & Beam stages and sending them as zips.
**Base code:** the project now has every zip applied up to and including `Hearth-and-Beam-stage2.zip` (on top of v1–v4, life stage 1, fix1 and fix2). Build on those versions.

## 1. What the player wants

1. **Weather** with visible effects: rain, wind and storms.
2. **Weather damages things that aren't built to be outside.** Exposed pine framing, bare sheathing, wet insulation and drywall, and a roof with no shingles all get worse when it rains.
3. **Better materials resist damage.** The player can buy, or earn, higher-grade materials that hold up better.
4. **Wind damages shingles** (and siding). The player either **repairs it themselves** or **calls a repair company**.
5. **The repair company is real in the world.** A truck arrives, and **employees** walk to the damaged parts and fix them. The company **has to have the materials**: in stock at its store, or bought and restocked first, which costs time.

## 2. What exists today (facts from the code)

- **Walls:** `WallSegment.layers` (`src/types/architecture.ts`) records `hasFraming`, `removedStudIndices`, `hasSheathing`, `hasInsulation`, `drywallPanels[]`, `isMudded`, `isPrimed`, `hasBaseboard` and `hasExteriorSiding`. Walls have `isExterior`, `sidingStyle` and `openings`.
- **Roof:** `RoofSpec` has `hasRafters` and `hasShingles`, which are just booleans with no per-area state. It's drawn by `CozyRoof` in `HouseRenderer.tsx`.
- **No way to install sheathing, siding or shingles in Play mode.** They only come from the blueprint presets (`data/blueprints.ts`). `MaterialId` is `lumber | insulation | drywall | mud | primer | dropcloth`. **Weather protection is pointless unless the player can install these layers, so Stage 3 has to add them.**
- **Wall work** goes through `useGameStore.interactWithWallTool(wallId, panelIndex)` and the life system (`MATERIALS[*].wall` in `data/interactions.ts`, `engine/lifeActions.ts`).
- **Time of day** is a manual Day/Sunset/Night switch in `TopBar.tsx` (`timeOfDay`). There's no game clock.
- **Money** is ⭐ `roleplayCoins`, shared with `useLifeStore` through the `hearth_and_beam_coins_v1` key.
- **Stores:** the Oak & Beam lumber counter at `LUMBER_COUNTER_POS` [56, 0, -9] and Bright Spark Electronics at [56, 0, 4]. Both are on East Street, which only exists when `unlockedStreets.east` is on. There's also a delivery stop and a supply pallet.
- **NPC-capable avatars:** `AnimatedPackAvatar` takes `forcedClip`. The clips are `Idle | Walk | Run | Jump | SitDown | Victory`.
- **Saving:** the life store and coins save to localStorage. **The house blueprint is not auto-saved.** It's only saved through Save Build (IndexedDB).
- `InteractionController.tsx` has a hard-coded `isInsideHouse` rectangle (x ±12, z ±10) for the starter house.

## 3. Design

### 3.1 Weather

- **States:** `clear`, `cloudy`, `rain`, `storm` (rain plus strong wind and lightning). Each has a wind speed in mph: clear 0–8, cloudy 5–15, rain 8–20, storm 35–75, with occasional gusts higher.
- **Cycle:** weather changes on a timer (default: a new state every 3–6 real minutes, with storms about 1 cycle in 8). Add a **forecast** to the HUD showing the current weather and the next one, with a countdown ("⛈️ Storm in 2:10").
- **Controls:** add a weather picker in the TopBar next to Day/Sunset/Night (Auto / Clear / Rain / Storm), plus a **Calm Weather** setting that turns damage off for players who just want to build.
- **Visuals:** rain particles around the camera, not across the whole world; darker sky and fog during rain; puddle and wet sheen on the ground if it's cheap to do; trees and plants swaying with wind strength; lightning flashes with a delayed thunder sound. Keep Fast graphics mode cheap: fewer particles and no extra post-processing.
- **Sound:** a rain loop, wind gusts and thunder, through `soundFX`, respecting `isMuted`.
- **Indoors:** rain sound gets quieter and rain particles stop under a roof that has shingles. Replace or generalize the hard-coded `isInsideHouse` check so it uses the blueprint's foundation footprint.

### 3.2 Exposure: what gets hit

Work out per wall (exterior walls only) and for the roof, from the existing layer flags:

| Situation | What is exposed |
|---|---|
| Exterior wall has siding | Nothing; the siding takes the weather (and can be wind-damaged, see 3.4) |
| Sheathing but no siding | Sheathing gets wet |
| Framing but no sheathing | Pine studs get wet, **and** the insulation/drywall behind them get wet |
| Roof without shingles | The roof deck/rafters get wet, **and** every interior wall under it is treated as rained on |
| Roof shingle patches missing (from wind) | Same as no shingles, but only near those patches |

Interior walls are only affected when the roof above them is open.

### 3.3 Damage model

- Add an optional `weather` record to each wall, and roof state to `RoofSpec`. Make the fields **optional** so old saved builds still load:
  - Walls: `condition` (0–100, 100 = like new) for each exposed layer, `wetness` (0–100) and the **grade** of each installed layer (see 3.5).
  - Roof: `shingleGrade`, plus a small grid of shingle patches (e.g. 4×2 per roof side), each `ok | lifted | missing`.
- **Rain:** exposed layers gain wetness. While wet, condition drops at a rate set by the material and grade. Wetness dries over a few minutes of clear weather. Damage should build up slowly (one storm on bare studs = weathered, not ruined).
- **Visible stages:**
  - **Weathered** (condition 70–99): greyed, slightly blotchy wood; OSB edges darker.
  - **Damaged** (30–69): water stains, swollen OSB edges, sagging insulation, drywall stains. The Inspect card shows it, and the wall needs repair.
  - **Failed** (below 30): rot or mold on studs, crumbling drywall. Feed this into `computeStructuralWarnings` so it shows the existing friendly structural warning.
- **Wind (storms only):** on each gust, each shingle patch has a chance to go `lifted`, then `missing`, depending on wind speed against the shingle grade's rating. Siding on the windward side can lose a piece the same way, using the grade's rating. Lifted shingles should flap; missing patches show the roof deck underneath.
- **Calm Weather** turns all damage off. Visuals and sound stay.

### 3.4 Real-world grades (use these as the "better materials")

| Material | Standard | Better | Best |
|---|---|---|---|
| Lumber (studs) | Kiln-dried pine: rots when wet | Pressure-treated pine: resists rot, still weathers | (none) |
| Sheathing (new) | OSB: swells when wet | Plywood: handles wetting better | Sheathing with a built-in water barrier: nearly waterproof until siding goes on |
| Siding (new) | Vinyl: wind rating about 110 mph | Fiber cement: about 130 mph, doesn't rot | (none) |
| Shingles (new) | 3-tab: wind rating about 60 mph | Architectural: about 110–130 mph | Impact-resistant (Class 4): about 130 mph, best against hail |
| Tarp (new) | Emergency cover: blocks rain on one roof patch or wall for a while, cheap, wears out | | |

Prices go up with grade (roughly ×1.5 and ×2.2). "Buy or get" means:
- **Buy** at the Oak & Beam counter, or order for delivery; extend the existing shop and `MATERIALS`.
- **Get** as a reward. For example, give job completions (`data/jobs.ts`) a chance to pay out a premium bundle, and give the first storm survived a free tarp.

### 3.5 Installing the new layers (needed so the player can protect the house)

Add these as life-system wall/roof actions, the same way studs and drywall work now:
- **Sheathing panels:** install on the outside of a framed exterior wall, one 4-ft section at a time.
- **Siding:** install on a sheathed exterior wall, one section at a time.
- **Shingle bundles:** install on the roof, one patch at a time. This needs a way to reach the roof: a ladder spot by the eaves the avatar climbs, or a roof action bubble from the ground. Pick whichever is simpler and say which you chose.
- **Tarp:** a quick action on a roof patch or exterior wall section.
Each installed layer records its grade.

### 3.6 Repairing it yourself

- Clicking a damaged wall, section or roof patch shows a **Repair** bubble, which says what material it needs ("Needs 1 bundle of shingles"). It uses the carried material, with a short animation and a status line, like the existing wall actions.
- **Failed studs** need lumber (replace studs). **Failed drywall** needs a drywall sheet. **Missing shingles** need a shingle bundle per patch. **Wet but undamaged** layers just need time to dry; say so in the bubble.
- Repairs restore condition to 100, and the replacement takes the grade of the material used, so it's a chance to upgrade.

### 3.7 Calling a repair company

**Company:** one company for Stage 3, for example "Ridgeline Roofing & Repair", with a yard and storefront on East Street near Oak & Beam. If East Street isn't unlocked, the company still works: its truck drives in from the edge of town.

**Calling it:** add a phone button in the LifeHud. It opens a **quote**:
- A list of the damage it found, which the player can tick or untick.
- Price = materials (at the company's price, slightly above store price) + labor per job.
- Arrival time, and **stock status for each material**: "✅ in stock", or "📦 ordering from supplier, +X min".
- Accept or decline.

**Company stock (this is the important part):**
- The company keeps its own stock of each material and grade in a new store, saved to localStorage.
- Accepting a job **reserves** stock. Anything it's short on, it **buys from Oak & Beam** (its own money, not the player's), which adds a restock delay before the crew can leave.
- **Storms drain stock:** after each storm, simulate other neighborhood jobs eating part of its shingles and lumber. That way, right after a big storm, it's often out of stock and slower or pricier, which gives the player a reason to keep their own supplies.
- Stock refills slowly over time on its own (its regular supplier deliveries).
- The quote should explain any delay in plain words ("Out of architectural shingles: picking them up from Oak & Beam first").

**On site:**
- The company truck drives to the house (reuse the delivery truck driving).
- **2–3 employees** (`AnimatedPackAvatar` NPCs, each with a name tag and company shirt color) get out, carry the materials from the truck (reuse the `MaterialModels`), and walk to each damaged item.
- At each item they play a working animation (`Victory` clip, or the life-system work poses if those can be reused for NPCs), with a progress ring above them, then the item is restored. Roof work uses the same ladder or roof spot as the player.
- They avoid walls and furniture by reusing `resolvePlayerWallCollision` and `furnitureCollision`. Simple straight-line paths with sliding are fine, as long as they never walk through walls.
- When done, they walk back, the truck leaves, and the player gets a toast with the total.
- The player can watch and keep playing. Starting the player's own repair on an item the crew is assigned to should say "the crew is fixing this".

### 3.8 Saving

- Weather state, forecast, wetness and company stock: new localStorage key `hearth_and_beam_weather_v1`.
- **Damage lives in the blueprint**, which isn't auto-saved today. This means a page reload wipes all damage. **Flag this to the user as a decision:** either auto-save the current blueprint, or keep the damage in the weather store, keyed by wall id. Don't pick silently.

## 4. Build order (one zip per part, tested before the next)

**3a: Weather and exposure**
Weather states, forecast HUD, TopBar picker and Calm Weather, rain/wind/lightning visuals and sound, indoor detection, wetness, condition, the visible damage stages, and the Inspect card readout.
*Done when:* a storm on a stripped wall visibly weathers it over a few cycles; a wall with siding is untouched; Calm Weather stops damage; Fast mode still runs smoothly.

**3b: New materials, grades and self-repair**
Sheathing, siding, shingles and tarp in `MATERIALS`, the shop and the truck slots; install actions; shingle patches with wind damage; grades; Repair bubbles; reward sources.
*Done when:* the player can take a framed wall to sheathed and sided, shingle a roof, watch a storm lift shingles, and repair them; a higher grade measurably survives more storms.

**3c: Repair company**
Company yard, phone/quote UI, company stock with reserve/restock/post-storm drain, truck arrival, NPC employees carrying materials and repairing items, and payment.
*Done when:* calling after a storm shows a quote with the right stock status; an out-of-stock material adds a visible restock step; employees walk to each item without passing through walls, repair it, and leave.

## 5. How to deliver each part

- **One zip per part** (`Hearth-and-Beam-stage3a.zip`, then `stage3b`, `stage3c`; fixes as `stage3a-fix1.zip` and so on), in Downloads, with paths from the project root (`src/...`).
- Put new systems in **new files** where you can (e.g. `store/useWeatherStore.ts`, `components/canvas/WeatherEffects.tsx`, `components/canvas/RepairCrew.tsx`, `data/weather.ts`). That keeps whole-file replacements of shared files small.
- In each handoff message, **list every file you replaced** and say that you built on the stage 2 versions. The person applying the zips checks this against the current code before applying.
- Make old saved builds and old localStorage data still load (all new fields optional, with defaults).
- Must pass `npx tsc --noEmit -p .`. Then play-test in the game and report what you saw. After testing, **put the player's game back** (stars, pallet and needs), as in earlier rounds.

## 6. Decisions for the user (defaults used if no answer)

| Question | Default |
|---|---|
| How harsh is damage? | Gentle: one storm only weathers bare wood; it takes several storms with no action for anything to fail |
| Does weather keep going while the game is closed? | No; weather and damage only happen while playing |
| Damage saving (see 3.8) | Ask before building 3a |
| One repair company or competing ones? | One in Stage 3; a second (cheaper, slower, lower grade) could come later |
| How the player reaches the roof | Builder's choice; report which |
