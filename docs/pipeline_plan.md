# Asset pipeline & vehicle parts plan

Goal: the pipeline fixes or explains its own failures, so the user verifies work with a few commands
(`python scripts\p12.py check | status | why <asset> | build ...`) and no agent needs to troubleshoot by hand.

Status (2026-12-21): contract, sandboxed loop, manifest remap, and test harness are done
(`python -m unittest tests.test_phase12_pipeline -v`). Tier 1 implemented 2026-12-21: framing gate, geometry audit
(`blender/scripts/audit/geometry_audit.py`, thresholds in `auto_build_loop.GATES`), corroborated+cached vision,
`scripts/p12.py`. First full batch: 48/120 passed; all 47 coverage failures were false positives.

## Tier 1 — remove false failures (next)
1. **Framing check replaces frame-coverage %.** Pass = render not empty (>0.2 % pixels) AND the object's long axis
   spans >= 60 % of the frame (`extent_pct`). Drop the per-asset `min_coverage` values and `coverage_by_prefix`.
   Evidence: `mod_acc_cb_antenna` fills 85 % of the frame height but covers only 1.27 % of the pixels.
2. **Geometry audit is the hard gate; the vision model is advisory.** One Blender pass writes JSON:
   max angle between smooth-shaded neighbouring faces / round-part segment count (faceting), gaps between
   disconnected pieces (floating parts), non-manifold edges / flipped normals / zero-area faces, bbox vs declared
   collider, origin at base, polygon budget. The vision verdict fails an asset only when a measured check agrees.
   Run it at temperature 0, cache it by GLB hash, and record the model version.
3. **`scripts/p12.py`**: `check [--full]`, `status`, `why <asset>`, `build <ids..>|--failed|--all`.

## Tier 1.5 — step-by-step assembly & joint testing (implemented 2026-12-21: steps 3, 4, 6 partially)
Done: `assemble.py` (merged per-part BVH, penetration capped by AABB depth so holes/openings don't false-clip),
`assets/assembly/{sedan,van}_reference.json` both PASS every joint, `p12 assemble [name] [-v]`, regression in
`p12 check --full`. Not yet: mount_map.json, generated assemblies, per-step renders, suggested-fix offsets,
dependency index (rebuild part -> re-run its assemblies), `p12 joints <part>`.
Goal: every part is placed where it truly mounts, one at a time, and every joint is measured.
Today only 8/120 phase-12 GLBs have `Socket_*` empties and no part has a mount anchor.

1. **Mount data without hand-editing 120 builders.**
   - Parent side: `Socket_<Kind>[_<Side>]` empties (chassis already has wheel/engine/transmission/cab/headlights).
   - Part side: an `Anchor_Mount` empty (contract helper `add_mount(name, location, normal)`); when absent, the
     part's origin is the anchor by convention.
   - `assets/assembly/mount_map.json` (data): socket kind <-> part class (wheel -> Socket_Wheel_*, engine ->
     Socket_Engine, interior -> Socket_Interior ...), mirroring rules for L/R, expected contact type
     (bolted face, hanging, resting, sliding).
2. **Assembly definitions** `assets/assembly/<name>.json`: root part + ordered steps
   `{part, attach_to: "<parent>.<Socket>", anchor: "Anchor_Mount", mirror: false}`. Default assemblies are
   **generated** from the mount map (e.g. every chassis × its wheels/engine/transmission/interior); hand-written
   ones only for special builds.
3. **`blender/scripts/audit/assemble.py`** (one Blender session per assembly): import the root, then add parts
   **one step at a time**, aligning anchor -> socket. After each step:
   - **contact**: nearest mesh distance (BVH) between the new part and the part it mounts to; must touch
     (gap <= tolerance) for bolted/resting joints.
   - **penetration**: overlap depth between the new part and *every* existing part (catches tire-in-fender,
     engine-through-firewall); fail above tolerance.
   - **cohesion**: the assembly stays one connected graph after each step (reuses the geometry_audit clustering,
     now reporting object names).
   - **auto-fix suggestion**: when a joint fails, compute the exact translation that would make it touch without
     penetrating ("move Socket_Engine z -0.12 ft" or "Anchor_Mount y +0.05 ft") and write it to the report.
   - renders: `step_NN.png` (progressive build) + a close-up of each joint.
4. **Report** `assembly_report.json`: per joint socket, anchor, gap_ft, penetration_ft, status, suggested fix;
   per step image paths; total mass/bbox once Tier 5.1 specs exist.
5. **Pipeline integration (does the heavy lifting):**
   - dependency index: rebuilding a part re-runs every assembly that contains it, so a part change that breaks a
     joint is caught immediately;
   - a part is promoted only if its joints pass (warn-only until mount data is backfilled for its class);
   - suggested fixes for socket/anchor offsets can be applied automatically to `mount_map.json` / socket data
     (data only, never geometry), then re-verified.
6. **Commands:** `p12 assemble <assembly> [--step N] [--open]` (step-by-step sheet + joint table),
   `p12 joints <part>` (every joint this part participates in), and the reference assemblies run in
   `p12 check --full` as regressions.
7. **Bootstrap order:** sedan + van reference vehicles (chassis -> 4 wheels -> engine -> transmission ->
   interior -> cab) -> suspension corners/exhaust/fuel tank sockets -> lights/trim -> props (item_place).
   This becomes the foundation for 5.2 (typed ports) and 5.3 (fitment sweeps).

## Tier 2 — stop drift
4. **Builder registry -> generated manifest** (`@asset("id", cls=...)`). A test fails if the manifest and the builders disagree.
5. **`--asset` calls only that builder function** (no full-file rebuild for one asset).
6. **Rebuild check hashes the builder plus `hb_helpers.py`, `phase12_contract.py` and the renderer.**

## Tier 3 — cheap, bounded repairs
7. **Known-error -> fix table before any LLM.** The LLM returns a diff scoped to the failing function; track its fix
   success rate and switch it off automatically when that rate is low.
8. **Per-batch HTML review page grouped by `qa_reason`**, plus `qa_exceptions.json` (each entry has a reason and an expiry).
9. **Run 3–4 Blender processes in parallel**; vision calls stay serialized.

## Tier 4 — reuse across phases
10. **`pipeline_contract.py` shared by all phases**, with a single exporter.
11. **Pre-commit static tests**; Blender smoke test on PRs or nightly; assert Blender 5.3.1 at startup.
12. **Delete legacy scripts and clutter**: `patch_phase12_pipeline.py`, overlapping gate/heal scripts, `*.bak`,
    `final_check.json`. Add `.work/` and `logs/` to `.gitignore`.

## Tier 5 — real parts, weight, fitment, physics
Units: feet (game) with inch/mm specs where real parts use them. Each part has one spec record; geometry, mass,
ports and physics are generated from it or checked against it. Adding a part = adding a data row.

- **5.1 Part spec** (extends the Tier 2 registry): real dims (rim in, tire OD/width, bolt pattern, offset), material
  (look + density + friction), mass (real value if known, else volume × density; flag a gap > 2×), centre of mass,
  typed ports (`wheel_hub`, `strut_mount`, `engine_mount`, `axle`), physics params (spring rate/damping/travel,
  tread + per-terrain grip, rolling resistance, torque curve). Export mass, centre of mass and ports as glTF extras;
  the TS catalog is generated from the specs.
  Known mismatch: `mod_wheel_mud_beadlock` is labelled 37" but its geometry is 34.6".
- **5.2 Connection rule:** swappable or load-bearing parts get their own model and ports (chassis, suspension per
  corner/axle, wheel, tire, engine, transmission, axle, brakes). Cosmetic detail merges into its parent (mass added
  to the parent). Small props attach via `item_place`. Validator: required ports filled with matching types, and
  the assembly is one connected graph with measured contact (no floating parts).
- **5.3 Fitment from geometry:** a Blender sweep moves each wheel+tire through suspension travel and steering lock
  against the wheel well and writes `max_tire_od / max_rim_in / max_width` into the chassis spec. Mod parts (lift
  kits, flares, spacers) declare what limits they change. Results: `fits` | `needs_mods[...]` | `impossible(reason)`
  (e.g. a 45" rim on a sedan). One JSON rule set is evaluated by both Python and TS.
- **5.4 Parametric generators:** `tire`, `rim`, `coilover`, `leaf_pack`, `control_arm`, `sway_bar`, `brake`; variants
  are table rows. Realism comes from real dims (tread depth/pattern from the tread type, coil thickness from the
  spring rate); surface detail is baked into texture maps, plus levels of detail.
- **5.5 Game physics — ARCADE FEEL FIRST (decided 2026-12-21):**
  - Rapier ray-cast vehicle: per-wheel suspension (rest length / stiffness / damping / travel from the installed
    part), wheel radius from the tire (replaces the hardcoded `wheelRadiusFt = 1.32` in `vehicleDrive.ts`), chassis
    mass and centre of mass summed from the parts.
  - Arcade tuning layer: specs map to handling through clamped, eased curves, so upgrades feel clearly different
    but never twitchy. Grip = tread × terrain table with a forgiving slip model (no Pacejka curves); load transfer
    is visual body roll/pitch scaled by mass and spring rate, plus a mild grip shift. Assists: stability/anti-flip
    torque and speed-sensitive steering stay on.
  - Fitment limits are always enforced (no impossible builds); "needs mods" explains what to add.
  - Keep all realism inputs in the spec data so a later "sim" profile can swap only the tuning layer
    (slip curves, real load transfer) without re-authoring parts.
- **Commands:** `p12.py spec <part>`, `p12.py fit <chassis> <wheel> <tire> [--mods ...]`,
  `p12.py assembly vehicles\<build>.json`.

## Tier 6 — everything else the game needs to look real
Same machinery as Tier 5 (registry -> spec -> generator -> audit -> generated TS catalog), applied to every phase.
`p12.py` grows into `scripts\assets.py` (same commands, any phase; `p12.py` stays as an alias).

### 6.0 Efficiency rules (decide representation before modelling)
| Need | Represent as | Why |
|---|---|---|
| Surface look (drywall, dirt, tile, fabric, wood grain) | **material** (PBR layer stack) | no geometry cost; reusable everywhere |
| Build stages (drywall -> taped -> mudded -> sanded -> primed -> painted; concrete wet -> cured) | **one mesh + material state parameter** | no extra assets per stage |
| Small repeated hardware (screws, nails, staples) | **instanced mesh** near, **decal / normal detail** far | thousands of instances for the cost of one |
| Tile, brick and plank layouts | **layout rule + material** per surface; an individual mesh only when interactive | one draw per wall/floor |
| Swappable or interactive parts (switch toggle, guitar pickup, drill bit) | **own part with ports** (Tier 5.2 rules) | connections and compatibility are needed |
| Families with many sizes (screw lengths, wrench sizes, string gauges) | **one generator + table rows** | a new variant = one data row |

### 6.1 Material library (first; biggest visual payoff)
- One `materials.json`: PBR maps (albedo, normal, roughness, AO, height), texel density standard (e.g. 512 px/ft),
  **physical props** (density -> mass, friction, restitution, impact sound, "accepts screws/nails").
- **Layer stack shader**: base + wear + dirt/mud + wetness masks, so "muddy tile" or "scuffed drywall" is a
  parameter, not a new texture set.
- Covers: soils (dirt, mud, gravel, sand), vegetation surfaces, drywall + joint compound + paint sheens, wood
  species/finishes, metals (raw, galvanized, brushed, painted), concrete/stone, ceramic/porcelain tile + grout,
  plastics, glass, rubber, and fabrics (folds in `FABRIC_PRESET_PARAMS`, adds weave normals and cloth stiffness).
- Source: **hybrid** — procedural (extend `scripts/generatePbrTextures.mjs`, 10 sets today) for clean tileables;
  free CC0 scanned sets for organic realism (dirt, grass, bark, fabric). Every set passes the material audit.
- **Material audit**: seamless-tiling seam check, PBR value ranges (albedo not crushed, roughness within the class
  range, metal 0/1), resolution tier 1k/2k, KTX2 compression, texel-density match.

### 6.2 Terrain & vegetation
- Terrain = splat-blended material layers (grass/dirt/mud/gravel) plus detail normals; footprints/tire ruts as decals
  that write into the mud/wetness masks.
- Grass/plants = GPU-instanced blade/card generator with wind; density driven by the terrain splat (no hand placement).

### 6.3 Fasteners & hardware (small, standard sizes -> fast)
- Generator: `fastener(type=screw|nail|bolt|lag|staple, head, drive=PH2|SQ2|T25, gauge, length_in, thread)` with
  real standards (e.g. #8 × 1-1/4" drywall screw, 16d nail). Mass from material.
- Fasteners are the **connection type** in the port graph: drywall -> stud uses screws at the spec spacing; the
  validator checks connectivity, the renderer instances the screw heads, and the screws' mass is added to the parent.

### 6.4 Electrical
- Standards-driven: boxes (1–4 gang), devices (toggle, Decora/rocker, dimmer, NEMA 5-15/5-20 outlets, GFCI, USB),
  faceplates sized to real dims; port chain **box -> device -> faceplate**, screws from 6.3.
- Interactive node naming feeds the existing `src/engine/electricalWiring.ts` (toggle/dimmer states) automatically.

### 6.5 Tools
- Families: hammers, screwdrivers/bits (drive types match 6.3), drills/drivers, saws, wrenches/sockets (SAE/metric
  tables), levels, tape measures, trowels/mud knives (for drywall mud stages).
- Ports: `grip` socket + `use_action`; **compatibility via the Tier 5.3 rule engine** (PH2 bit <-> PH2 screw,
  10 mm socket <-> M6 bolt head).

### 6.6 Instruments & instrument parts
- Modular parts: body, neck, headstock, tuners, nut, bridge/saddles, pickups, knobs/switches, strings (gauge
  tables), drum shells/heads/hardware, keyboard keys/actions.
- Ports + rules: neck pocket (bolt-on vs set-neck), scale length, string count, pickup routing (single vs humbucker),
  bridge post spacing. Part specs feed `instrumentAudio.ts` (string gauge/scale -> pitch/tension, body wood -> tone
  preset). Builds on `phase10_instruments` and `phase11_guitars`.

### 6.7 Audit & review for all categories
- Tier 1 geometry audit + 6.1 material audit + port/connectivity validator run on every asset.
- `assets.py review <family>` -> one contact sheet per family (spot outliers at a glance); `assets.py why <id>`.

## Tier 7 — stock materials & build-by-math (lumber, shiplap, metal fabrication)
Structures are generated from **dimensions + spec + amount of material**, not assembled by hand. No GLB per
lumber size: the game generates geometry at runtime from cross-section profiles (shared JSON tables, TS
generators); Blender is used only for previews and texture baking. Anchors: `src/engine/houseRecipeGenerator.ts`,
`phase10_beams.ts` (currently fixed GLBs), and the existing lumber/OSB/hardwood/woodTrim/clapboard textures.

### 7.1 Stock catalog (data tables, real standards)
- **Lumber:** nominal -> actual (2x4 = 1.5 × 3.5 in, 2x10 = 1.5 × 9.25 in, 1x6 = 0.75 × 5.5 in), stock lengths
  (8–20 ft), grades (#2, select, clear), dimensional vs timber vs glulam/LVL.
- **Sheet goods:** plywood/OSB/drywall/cement board 4×8 & 4×12, thicknesses.
- **Shiplap & siding:** profile with rabbet overlap, so coverage = face width − overlap (e.g. 1x8 shiplap ≈ 6.75 in
  exposure); tongue-and-groove, board-and-batten, lap/clapboard, and trim profiles share the same profile system.
- **Metal:** square/rect tube (size × wall gauge), round tube/pipe (schedule), angle, channel (C), W/I-beams
  (W8x10 …), flat bar, plate, rebar, unistrut; **weight per foot from the cross-section area × density**
  (steel 490 lb/ft³, aluminum 169 lb/ft³), checked against published lb/ft.

### 7.2 Wood species "from the tree"
- Species table: SPF/pine, Douglas fir, hemlock, cedar, redwood, cypress, red/white oak, maple, ash, birch,
  poplar, cherry, walnut … with density, hardness, stiffness (for spans), colour palette, grain parameters
  (ring width, earlywood/latewood contrast, rays/fleck, figure, knot frequency by grade), and cost.
- **Volumetric grain:** each board samples a 3D log-ring field, so the cut is correct automatically — flatsawn
  cathedrals, quartersawn ray fleck, rift, and end-grain rings on cut ends. Each board gets a seed (no two
  identical); knots follow grade. Finishes (raw, stained, painted, weathered) come from the 6.1 layer stack.

### 7.3 One profile-extrusion generator
- Every stock piece = 2D profile × length + end cuts (square, miter, bevel, notch, cope, birdsmouth).
- UVs are in world units, so grain never stretches with length; instancing per profile/material.

### 7.4 Assembly generators (rules, not hand placement)
- **Wood:** wall framing (studs at 16/24 in on centre, double top plate, king/jack studs, headers sized from a
  span table, cripples, blocking), floor joists, rafters/trusses by pitch & span, decks, stairs (rise/run rules),
  shiplap/sheathing coverage with staggered seams.
- **Metal:** portal frames, trusses, racks/shelving, railings (4 in sphere rule), stair stringers, carports, trailers.
- Output: placements (instanced), connections (nails/screws/bolts from 6.3, welds as a connection type), total
  mass/centre of mass, cost, and an **arcade-level structural check** (span tables + simple beam deflection
  L/360; fails with a reason such as "2x8 SPF can't span 16 ft at 16 in on centre -> use 2x10 or 12 in on centre").

### 7.5 Material takeoff & cut optimisation
- Cut list / BOM: board feet, linear feet, sheet count, weight, cost, waste %, with a 1D/2D cut optimiser
  packing pieces into stock lengths/sheets.
- Gameplay: building consumes inventory (12 studs, 3 sheets …); shortfalls are shown before building.

### 7.6 Runtime & physics
- Thousands of pieces = a few instanced draws; far walls collapse to a single surface (LOD).
- A finished assembly is one compound rigid body with summed mass; pieces become separate bodies only when
  cut or detached.

### 7.7 Commands
- `assets.py takeoff wall --length 12ft --height 8ft --oc 16 --species spf` -> cut list, weight, cost
- `assets.py span joist 2x10 --species df --grade 2 --span 14ft --oc 16` -> ok / fail + suggested fix
- `assets.py review species` -> contact sheet of every species in flatsawn/quartersawn/end grain

### 7.8 Plumbing: pipes, fittings, routing
Same profile + port + rule machinery: pipe = round profile × length, fittings = parametric family × size row,
connections = typed ports.
- **Pipe tables (nominal -> actual OD/wall):** PEX-A/B, copper type K/L/M, CPVC, PVC sch40/80 (supply & DWV), ABS,
  galvanized, black iron (gas), cast iron no-hub, PE/poly (yard). Mass from the 7.1 area × density approach.
- **Fitting families (one generator each):** 90°/45°/street elbows, tees, sanitary tee, wye, combo, couplings,
  reducers/bushings, unions (incl. dielectric), caps/plugs, adapters, ball/gate/check valves, stops, P-traps,
  cleanouts, closet flanges, hose bibs, manifolds.
- **Connection types = port types:** solvent weld, sweat/solder, PEX crimp/clamp/expansion, NPT thread,
  compression, push-fit, no-hub band. Compatibility via the 5.3 rule engine: mismatches return `needs_adapter[...]`
  (e.g. copper -> galvanized needs a dielectric union), wrong uses return `impossible` (e.g. PVC or PEX on gas).
- **Auto-routing generator:** fixture -> supply/drain/vent follows walls, joists and plates, inserts fittings at turns,
  bores holes through framing (7.4 checks hole/notch limits), holds drain slope 1/4 in/ft, adds a trap per fixture and a vent.
- **Arcade rules:** minimum pipe size per fixture (simplified fixture units), drain slope, trap + vent present, no open
  ports (an unconnected port = leak). Simple flow/pressure: open tap -> water if the path to the supply is connected,
  drain works if sloped and vented.
- **Visuals:** 6.1 materials (copper tarnish/patina, PVC print lines, galvanized spangle, PEX colour coding
  red/blue/white), instanced fittings, solder/primer details as decals.
- **Takeoff:** pipe length per material/size, fitting counts, cost (feeds 7.5 inventory).
- **Commands:**
  `assets.py route supply --from water_heater --to kitchen_sink --material pex-a`,
  `assets.py fit copper-l-1/2 pex-a-1/2` -> needs_adapter + part,
  `assets.py takeoff plumbing <blueprint>`.

## Tier 1.75 — factory test line (implemented 2026-12-21, first slice)
Goal: test every vehicle the way a plant does: each part on its own (Tier 1 gates), each joint as it is fitted
(Tier 1.5), then the finished vehicle end-of-line: weight, structure, suspension, rollover, wind tunnel, track.
Arcade-first: bands are generous and catch broken builds, not tuning nuance.

Implemented: `blender/scripts/audit/test_line.py`, data `assets/test_line/part_specs.json`, `p12 testline [name]`,
regression in `p12 check --full` (`AssemblyLine`). Geometry gives WHERE mass sits and HOW parts touch; the specs
file gives HOW MUCH (mass, spring rates, tire mu, engine power, material densities/allowables, load cases, bands).

| Station | Plant equivalent | What it measures | Fails when |
|---|---|---|---|
| mass_cg | scales / corner weighing | part masses, CG, axle + side split, corner loads (driver added at seat) | missing parts |
| load_path | structural/durability rig | load carried by every joint, contact patch from geometry (two-way, smaller side), stress under static / 3 g bump / 1 g braking / 1 g cornering vs weaker material; follows mounts into their rubber isolators | no contact patch (floating load) or safety < 2 |
| suspension | K&C rig | static sag vs travel, ride frequency per corner | bottoms out at rest (always); sag/ride bands (complete vehicles) |
| tilt_table | tilt table / NHTSA SSF | SSF = track / 2h, tip-over angle | rolls before it slides (always); SSF band |
| wind_tunnel | wind tunnel | frontal area (ray grid), Cd estimate (facing × fill), drag at 30/60/90 mph, top speed | Cd band |
| test_track | proving ground | 0-60 (power + traction + weight transfer), 60-0, skidpad g | performance / balance bands |

Partial assemblies (`"complete": false`) turn whole-vehicle band misses into warnings; hard failures always fail.
**Configurations** (per class in part_specs.json) run like a plant's curb-weight and GVWR tests: `curb` (driver) and
`laden` (design payload at a cargo socket, own band overrides); structure is proven at the heaviest configuration.

**Reference vehicles complete (2026-12-21)**: sedan and van = chassis + engine + transmission + 4 wheels + exhaust +
fuel tank + cab + interior + front body (hood/fenders/fascia) + grille + headlights + rear body (trunk / bed) +
taillights; 15 mount steps, every joint touches without clipping; every band gates.

| | sedan curb / laden | van curb / laden |
|---|---|---|
| weight | 2,651 / 3,051 lb | 3,090 / 4,090 lb |
| front axle | 57.0 / 49.2 % | 67.9 / 57.3 % |
| SSF (tip angle) | 1.17 (49°) | 1.21 (50°) |
| max sag / ride | 58 % / 1.45-1.69 Hz; 66 % / 1.36-1.52 Hz | 58 % / 1.45-2.57 Hz; 65 % / 1.37-1.81 Hz |
| 0-60 / 60-0 | 5.9 s / 6.3 s, 138 ft | 7.9 s / 8.6 s, 161 ft |
| Cd, area, top speed | 0.63, 32.3 ft², 97 mph | 0.57, 34.4 ft², 98 mph |
| weakest joint | engine-mount isolators 4.6x (3 g bump) | same |

Fixes the test line forced: hub spacers moved to the wheel hub face; van track widened 0.14 ft (tyres hit the shared
cab rockers); van shocks shortened (poked into the bed); fenders raised over the shock tops; hood raised over the
engine (it clipped 0.49 ft); fuel-tank filler neck re-routed sideways (it went through the floor); bed wheel arches;
spring travel corrected (sag and ride frequency are linked: sag = g/(2πf)²).
Open: exhaust header doesn't reach the engine (0.95 / 1.38 ft, reported as `warn` via `should_touch`), needs a
port-to-port pipe generator (Tier 5.2); van deck runs 1.7 ft past the bed; the "sedan" uses the truck cab (ute look).

Next slices (in order):
1. ~~Complete reference vehicles~~ done 2026-12-21. Next: generated connectors (exhaust downpipe, fuel line,
   brake lines) between typed ports so `should_touch` warnings become real joints.
2. **Specs from parts, not a table**: Tier 5.1 part specs (mass, material, strength, power) live with each part;
   part_specs.json shrinks to materials, load cases and class bands.
3. **Dynamic rig in the real game physics**: a headless vitest that drives `stepVehicleKinematics` (and later
   the Rapier body) with the test-line numbers: launch, brake, lane change, bump/settle, rollover attempt on a
   ramp. Same bands, so the game feel and the factory numbers can't drift apart.
4. **Fatigue / shaker**: repeated bump cycles -> isolator/joint damage budget; feeds part wear in gameplay.
5. **Crash / crush zones** (arcade): per-part crush strength from material + section; frontal barrier at 30 mph
   gives deformation order (bumper -> crash rail -> firewall), not FEA.
6. **Aero upgrade**: replace the Cd heuristic with a cached coarse voxel flow solve per body shape, or a
   reference table per silhouette class; add lift/downforce for spoilers.
7. **Upgrade sweeps**: re-run the line for every legal part combo (Tier 5.3 fitment) -> per-upgrade deltas
   (stiffer springs: ride Hz up, sag down; bigger tires: mu up, SSF changes, top speed changes).

## Tier 8 — the plant: SSOT, shared families, factories, findings bus (started 2026-12-21)
Goal: work like a real manufacturer. Raw material -> stock shapes -> parts made by factories -> vehicles composed from
shared families -> every audit reports into one bus -> recurring findings become factory/contract improvements.

**8.1 Single source of truth (done, first slice)** — `assets/standards/`:
- `vehicle_standards.json`: real vehicle-class archetypes (full-size regular-cab long-bed pickup = **reference**, midsize
  body-on-frame SUV, compact sedan, European executive sedan, full-size van). Rounded class values, no make/model or
  copied spec sheets. Plus public interface standards: wheel bolt circles, lug threads, tyre size codes, hitch classes,
  sealed-beam lamp sizes, NA plate, battery groups.
- `stock.json`: raw materials (density, allowable stress; moved here from the test line) + stock shapes (exhaust/fuel/
  brake tube, sheet gauges, frame tube, bar, rubber).
- `blender/scripts/_shared/standards.py`: the only reader (tyre(), bolt_pattern(), tube(), sheet(), platform()...).
- Reference choice: our van build = regular cab + 8 ft bed on 134 in wheelbase with 31.7 in tyres; the class standard is
  140 in with 265/70R17 (31.6 in). `p12 conform` lists every deviation (biggest: track/tyres outside the body - arcade
  proportions).

**8.2 Shared families + reuse rules (done, first slice)** — `assets/standards/part_families.json`: chassis platforms
(frame_T1, unibody_U1 share one engine-mount + bellhousing pattern), engines, transmissions, ignition, fuel systems,
exhaust, wheels, electrical; rules R1 reuse-first, R2 interface fit, R3 no near-duplicates, R4 platform sharing (only top
hats differ), R5 variants are parameters. Vehicles are `assets/vehicles/<id>.json` (~15 lines naming members + top hats);
`scripts/vehicles.py compose` generates `assets/assembly/<id>.json`; `p12 vehicle --new X --from Y` starts a new vehicle
by reusing everything.

**8.3 Factories (done, first slice)** — `assets/factory/factories.json`: 22 factories own all catalog parts (what they
consume, builders, audits). Converted so far: **wheel** (tyre code + bolt pattern from SSOT), **connector** (downpipe:
port-to-port route from audited GLB ports, cut from 2.5 in 16 ga stock, mass from stock). Factories write
`<id>.product.json` (stock used, mass, interfaces) - promoted only with a passing GLB; the test line uses that mass.
`p12 factory new <id> --prefix mod_x_` scaffolds a factory wired to the SSOT and audits.

**8.4 Findings bus + kaizen (done, first slice)** — `scripts/factory.py findings` normalises geometry QA, assembly
joints, test line, conformance and reuse rules into `{audit, asset, factory, rule, severity, measured, limit, fix}`;
`kaizen` groups by (factory, rule): recurring in one factory -> improvement for that factory; same rule in >= 2
factories -> CONTRACT improvement (shared helper/standard). Backlog: `assets/factory/improvements.json`.
`p12 line` runs the whole plant: compose -> assemble -> testline -> conform -> findings -> kaizen.

**8.5 Platform chassis (done)**: `platform_layout.py` derives axles, track, overhangs, cab, engine, exhaust, tank and
bed from the platform standard. Pickup conformance is 7/7 within 6%. The sedan stays `enforce: false` because it
shares the truck cab; converting the cab factory is the next step.

**8.6 Rulebook (done)**: `docs/FACTORY_RULES.md` plus `assets/factory/rules.json`, with the 3-proof override protocol
(`p12 rules`).

**8.7 EV line (done)**: a multi-energy platform. Battery pack per platform, drive unit per class, CCS1 port
(`ev_powertrain` factory, EV1-EV7). `sedan_ev_reference` and `pickup_ev_reference` pass assembly and the test line.

**8.8 Plant (done, first slice)**: one supply hub with 7 supplier lines, workers, and failed/fixed queues (the
check-in loop), plus sectors (`plant.py`, W/Q/X rules). House line: the `wall_framing` factory and
`starter_ranch_24x32`, with takeoff.

**8.9 Retail supplier (done, first slice)**: the Hearthway Supercenter (fictional) planogram is demand, filled from
the hub, factory products, retail factories, or legacy lines (`p12 store`, RT1-RT6). `retail_standards.json` and
`retail_catalog.py` generate 400 SKUs (14 makes) on 38 standard geometries. New factories: `consumer_lighting`,
`batteries`, `packaged_goods` and `hardware_goods` (38 products), plus the onboarded `tableware` line (6 pieces,
legacy scripts retired). props_decor onboarded (home props + wall decor builders moved beside the plant factories).
The store is fully stocked (597/597).

**8.10 Every phase has a factory (done)**: `p12 onboard --all` wired every remaining legacy line (220 assets,
11 exact-id factories). `p12 run [--all]` is the long unattended run, and `p12 report` reads back its results.
Every game model in `src/data/assets/*.ts` now has a manifest entry and a factory (tested).

**Next**:
- Run `p12 run --all` and work the failed queue for the 200 onboarded legacy assets not yet built by the plant.
- Convert onboarded factories to SSOT parametric products (cabinet, furniture, plumbing, instrument...).
- Convert the cab factory (sedan proportions), then the floor platform and wall sockets so houses assemble.
- Add roof trusses, sheathing, and door/window factories.
- Add per-make GLB variants (KHR_materials_variants) for retail.
- Add typed ports on every interface.

## Order
Tier 1 -> **Tier 1.5 assembly & joint testing** -> **Tier 1.75 test line slices 1-3** -> Tier 2 + 5.1 (backfill ~20 major vehicle parts first) -> 5.2/5.3 -> **6.1 material library**
-> **7.1–7.3 stock, species, profiles** -> **7.4–7.5 assembly + takeoff** -> 5.4 -> 5.5
-> 6.3/6.4 (fasteners, electrical) -> **7.8 plumbing** -> 6.5 tools -> 6.6 instruments -> 6.2 terrain/vegetation
-> Tiers 3/4 as needed.
