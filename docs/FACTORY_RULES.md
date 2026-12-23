# Factory Rules & Runlist

Every agent follows this document when it works on the factory pipeline, i.e. whenever it makes, changes or fixes a game
object. `CLAUDE.md` and `AGENTS.md` point here.

- **What wins when sources disagree:** the user's request, then the locked rules (L1–L5), then this document, then
  older docs (`pipeline_plan.md`, phase specs).
- **Owner standing orders:** [`AGENT_DIRECTIVES.md`](AGENT_DIRECTIVES.md) is read with this document on every task.
- **Where the rule text lives:** [`assets/factory/rules.json`](../assets/factory/rules.json). The catalogue in
  section 7 is generated from it.
- **How a rule changes:** only through the override protocol in section 6. A better way replaces a rule after it is
  proven three times.

---

## 1. The plant in one picture

```
standards (SSOT)          raw material -> stock          factories                 audits -> findings bus
assets/standards/*.json   stock.json (tube, sheet,   ->  one per part family   ->  geometry gate (qa_report)
read ONLY via             bar, lumber, rubber)           parametric, sandboxed     assembly (joint by joint)
_shared/standards.py                                     writes GLB + sockets      test line (mass, load, wind, track)
                                                         + <id>.product.json       conformance (vs platform)
                                                                                   reuse rules (R1-R5)
products -> families (part_families.json) -> vehicles/sets (assets/vehicles/*.json, composed)
findings -> kaizen (assets/factory/improvements.json) -> factory or contract fix -> every product inherits it
```

## 2. The runlist (every factory task, in order)

| # | Step | Command / action | Gate to pass before moving on |
|---|------|------------------|-------------------------------|
| 0 | **Read state** | `python scripts/p12.py queue`, `python scripts/p12.py workers`, `python scripts/p12.py kaizen` | Know the failed/fixed queues and work orders before touching anything |
| 1 | **Classify** | Is it a new object, a variant, a fix, a new vehicle/set, or a rule change? | Pick one; a rule change goes to section 6 |
| 2 | **Reuse decision** | Follow the section 3 tree, top to bottom | The first branch that fits wins |
| 3 | **Standards first** | Add or locate every real measure in `assets/standards/*` (S1–S4) | `python -m unittest tests.test_phase12_pipeline.Plant` passes |
| 4 | **Factory work** | Edit the owning factory or a shared helper, never the product (P2, F3–F6) | The factory reads the SSOT, not literals |
| 5 | **Build** | `python scripts/p12.py build <id>` for each changed product, in dependency order (P4) | Promoted, QA approved (`p12 why <id>` explains any fail) |
| 6 | **Plant line** | `python scripts/p12.py line` (compose, assemble, testline, conform, findings, kaizen, workers) | No new fail; any fail is now in the FAILED queue |
| 7 | **Kaizen** | Fix recurring findings at factory or contract scope (K1) | `p12 kaizen` shows no new open item caused by this change |
| 8 | **Check** | `python scripts/p12.py check` (`--full` if geometry or sockets moved); `python scripts/sync_sockets.py --check`; tsc + vitest from **PowerShell** if TS changed | All green (P5) |
| 9 | **Report** | Files changed, commands with pass/fail, still open, readiness (P6, L4) | The user can verify everything with the listed commands |

If a step fails, fix the cause in the factory or contract and rerun from that step. Never skip ahead.

### 2a. The check-in loop (failed queue -> fixed queue -> next build)

The plant runs itself; an agent only checks in now and then:

```
python scripts/p12.py queue                                   # 1. what failed (auto-filled by every line / workers run)
#   2. fix the CAUSE in its factory / shared helper / standard / spec (golden rule G1) - never the GLB
python scripts/p12.py queue fixed <id ...> --where <file you changed> --note "<what changed>"   # 3. failed -> fixed
python scripts/p12.py workers --run                           # 4. rebuild the fixed queue + rerun the line
#   pass -> leaves the queue (history); fail -> back to FAILED with attempts + 1 and the last fix attached (Q1-Q4)
```

`--where` must be a factory/standard/spec file (blender/scripts, scripts, assets/standards, assets/test_line,
assets/factory, assets/plant, assets/vehicles, assets/houses). An item that fails 3 times becomes a rule question
(Q4): file a rule override or a kaizen contract fix. To make the check-in periodic, run it under `/loop`
(for example `/loop 30m python scripts/p12.py queue`).

### 2a-long. The long unattended run (start it, walk away, check back)

```
python scripts/p12.py run              # every factory's products that changed or are not verified (hash skip)
python scripts/p12.py run --all        # force-rebuild EVERY product of every factory (hours)
python scripts/p12.py run --all --vision   # same, with the vision audit (slowest)
python scripts/p12.py report           # later: per-factory verified/total + what failed
```

`run` builds all factories in one batch, reruns the vehicle line, then feeds every failure into the failed
queue and refreshes work orders. Its live log is `logs/run_<utc>.log` and its summary is
`.work/plant/runs/<utc>.json` (and `latest.json`). After the run, use the check-in loop above.
Factories marked `hold` (currently `characters`, the avatar, which has its own self-check loop) are audited but
never rebuilt by `run`.

### 2b. Supply hub, suppliers, workers

- **Supply hub** (`p12 hub` -> `assets/plant/supply_hub.json`): the single storage facility. It holds raw materials,
  steel stock, supplier SKUs (lumber, sheet goods, fasteners, pipe and fittings, electrical, auto parts) and every
  finished product with its status, mass, bill of materials and consumers.
- **Supplier lines** (`assets/plant/suppliers.json`): lumber yard, steel service center, fastener distributor,
  plumbing supply, electrical supply, auto-parts distributor, raw materials. Each generates catalog SKUs from public
  trade standards (`assets/standards/commodity_standards.json`, `stock.json`, vehicle interfaces). A missing size is
  added to the standard, never to a factory (W2).
- **Workers** (`p12 workers`): compare demand (vehicles, houses, product BOMs) with the hub, ingest failures into the
  FAILED queue, and write prioritised work orders (`.work/plant/work_orders.json`): rebuild_fixed, fix, build,
  add_product, add_sku, new_factory, onboard.
- **Sectors** (`p12 sectors`, `assets/plant/sectors.json`): industrial (automotive incl. the EV line, machinery,
  structural steel), commercial (instruments and consumer goods, tableware, props and decor, site furnishings),
  residential (house framing, architecture, kitchen, living, bedroom, bathroom, garage). Every line runs the same
  plant under G1; legacy lines get `onboard` work orders, biggest first (X1, X2).
- **Retail supplier** (`p12 store`, `assets/plant/stores/hearthway_supercenter.json`): one general-merchandise store
  whose planogram is demand. Each shelf need is filled from the hub (supplier SKU patterns), an existing factory
  product, a retail factory geometry, or a legacy line to onboard (RT1). Its SKUs come from
  `assets/standards/retail_standards.json` and are expanded by `retail_catalog.py`. A SKU is type x make x model, and
  many makes share one geometry per standard size class (RT2, RT3). Whatever the store stocks becomes hub supply.

## 3. New part? Decision tree (best way first)

1. **Does an existing family member fit?** It fits when the interfaces match (R2): mount pattern, bolt pattern,
   ports, voltage, and the size is within family tolerance (R3). If so, reuse it. Nothing is built.
2. **Is it the same part at another size or finish?** Add a parameter to the member's factory (R5): tank length,
   tyre code, lumber species, sheet gauge, bed length. Add the variant to `part_families.json` (`variant_of`).
3. **Is it a new product of an existing factory?** Examples: a new wheel style, a new lamp. Add a builder function
   to that factory's script, a manifest entry (L3: no batch running), a TS catalog entry, then `p12 build <id>`.
4. **Is it a link between two parts?** Then it is a **connector** (F4): generate it from the two audited ports
   (`built_socket`, `pipe_route`). Never hand-place it.
5. **Is it a new kind of thing?** Create a factory (section 4).

## 4. Adding a factory (the best way)

1. `python scripts/p12.py factory new <factory_id> --prefix <asset_prefix>`. This scaffolds a builder wired to the
   SSOT, the contract and the audits, and registers the prefix.
2. Put its measurements in `assets/standards/` first and its raw materials in `stock.json`. The factory consumes
   stock (S3).
3. Write the builder as **parametric products**: `PRODUCTS = {id: params}` → one shared `_build(id)` → geometry with
   named sockets and an `Anchor_Mount`, then `finish()`, then `write_product_sheet()`. Use `run_builders(builders)` in
   `main()` (F5).
4. Add the catalog entries: manifest (no batch running), `src/data/assets/*.ts`, and a family in
   `part_families.json` if vehicles or sets share it.
5. `python scripts/p12.py factory init` must report 0 unassigned (F1). Then `p12 build <id>` for each product.
6. Add a regression check for whatever its first audit taught you (A3).

Never: one script per product, literal real-world numbers, hand-placed connectors, or loosening a gate for one
product (A5).

## 5. Factories (have and need)

**Running now (Phase 12 vehicles, 22 factories, all 123 assets owned):**

| Group | Factories |
|-------|-----------|
| Structure | chassis, cab, front_body, rear_body |
| Powertrain | engine, transmission, exhaust, connector, fuel_system |
| Running gear | wheel, suspension, brake, steering, underbody |
| Interior | interior, seat, cockpit |
| Exterior | lighting, grille, bumper, accessory |
| Other | prop |

Converted to SSOT-driven so far: wheel (tyre code + bolt pattern) and connector (port-to-port, cut from stock).
The chassis (platform layout) is in progress.

**Lines running on the plant now:**

- **Automotive (ICE):** sedan + pickup reference vehicles, chassis from the platform standard (`platform_layout.py`).
- **Automotive (EV line):** `sedan_ev_reference`, `pickup_ev_reference` - same platforms, cabs, bodies and wheels;
  battery pack per platform, drive unit per size class, CCS1 charge port from the `ev_powertrain` factory (EV1-EV7).
- **Residential (house framing):** `wall_framing` factory builds 2x6 walls by math from lumber-yard SKUs (studs at
  16 in o.c., king/jack studs, span-table headers, sills, cripples) with a bill of materials; house
  `starter_ranch_24x32` composes them; `p12 takeoff starter_ranch_24x32` totals the lumber, plywood and nails.
- **Commercial (retail goods):** the `consumer_lighting` factory makes ANSI/IEC bulbs, `batteries` makes IEC 60086
  cells, and `packaged_goods` makes cans by can-maker code, plus bottles, boxes, jugs, egg cartons and rolls. Together
  they stock the Hearthway Supercenter. `hardware_goods` adds coiled SJTW extension cords (NEMA 5-15P/5-15R, jacket
  OD by gauge, mass from AWG copper and PVC) and cloth duct tape. In total the store carries 432 SKUs from 16
  fictional makes on 44 geometries.
- **Commercial (tableware, onboarded):** the `tableware` factory replaced six legacy one-script-per-product builders
  (`hearth_mug.py` ... `hearth_spoon.py`, now retired). The ids `hearth_*` and the `/models/hearth/` URLs are kept.
  Sizes come from `retail_standards.json` "tableware"; the saucer well is derived from the mug foot. Three dinnerware
  makes with their glazes are material variants, and mass is lathe volume x material density. It stocks the store's
  housewares aisle.

- **Residential (linen, night shift):** the `linen` factory makes bed, bath, window, floor and table textiles from
  `retail_standards.json` "linen" (US mattress, pillow, towel, curtain, rug and tablecloth classes). Sheets and duvets
  are sized from the mattress they fit (queen flat sheet 90 x 102 in); mass is fabric GSM x area. 26 geometries,
  196 SKUs from 3 fictional makes; the store's bed & bath aisle is fully stocked.
- **Industrial (marine, night shift):** `marine_hull`, `outboard` and `marine_hardware` read
  `marine_standards.json` (hull class archetypes, outboard HP classes, shaft 15/20/25 in, 33 CFR 183 capacity).
  Boats are lofted from the same lines `_shared/marine.py` uses for hydrostatics, so the test line checks the
  loaded draft (Archimedes) and freeboard of the hull you see. Each motor's shaft is the transom class of the hull
  that carries it. 17 products; the store has an outdoors/marine aisle.
- **Industrial (aerospace, night shift):** `airframe`, `aero_engine` and `landing_gear` read `aero_standards.json`
  (light-aircraft class archetypes, NACA 4-digit airfoils, tail volume Vh/Vv, 14 CFR 23/103 stall bands, CG 15-35%
  MAC, TRA tire sizes). `_shared/aero.py` places the wing so the pilot-only..full CG range centres on 25% MAC and the
  airframe factory lofts that same layout; prop, wheels and the pusher engine are `_shared/aero_parts.py` parts
  shared with the engine and gear factories. 11 products. `p12 factory new` registers an existing hand-written
  builder without overwriting it.
- **Commercial (bicycles, night shift):** `bicycle` reads `bicycle_standards.json` (ISO 5775 bead seat diameters,
  stack/reach frame geometry, saddle 0.883 x inseam, 1/2 in chain pitch, gear-inch bands). `_shared/bicycle.py`
  derives the head tube so both axles sit level and gives the factory and the fit test the same frame points
  (standover, pedal and tire clearance, seatpost insertion, gearing). 5 bikes + 2 wheels; the store has a bike aisle.
- **Industrial (trailers, night shift):** `trailer` reads `trailer_standards.json` (SAE J684 receiver classes and
  ball sizes, axle and ST tire load ratings, FMVSS 108 lamps). `_shared/trailer.py` places the axle where the loaded
  tongue weight is 12.5% of GTW; the test line checks tongue 10-15%, hitch/axle/tire ratings and deck height. Boat
  trailers are sized to the marine hulls they carry. 8 products; hitch hardware stocks the automotive aisle.
- **Commercial (landscaping, night shift):** five factories (`trees`, `shrubs`, `woody_debris`, `rocks`,
  `ground_cover`) read `landscape_standards.json` (ANSI Z60.1 root balls and containers, Chapman-Richards height and
  crown allometry per species, Wentworth grain classes, wood/rock/soil densities). Tree method (user direction): the
  wood is modelled in detail (`_shared/foliage.py` flared trunk, scaffold/secondary/tertiary limbs), one high-res
  master leaf per species ships as `land_leaf_*`, and a shrunk copy is multiplied onto one shared sprig mesh scattered
  as linked duplicates under a vertex budget. Keep needle/leaf normals under the 40 deg coarse limit (V-fold 0.14,
  twig tubes >= 10 sides). Palms (`landscape.palm`) are graded by Z60.1 clear trunk + overall height, not DBH: the
  trunk keeps its diameter (monocot), coconut fronds multiply one master pinna along an arching rachis, fan palms
  multiply one pleated fan leaf (pleats as a smooth cosine wave, never a one-step fold) and old fan palms wear a skirt
  of folded dead leaves. 70 products; saplings, potted palms and shrubs, mulch, sod and small rock stock the garden center.
- **Commercial (avatar body, night shift, kids game):** `avatar_body` reads `avatar_standards.json` (head-height
  proportions for Classic A / Classic B / Petite / Kid, UAL1 bone names, seam rings, fit cages, cover masks).
  `_shared/avatar_body.py` lofts smooth neutral mannequin parts from monotone-cubic key sections (no bulges, no folds,
  no anatomical detail). Parts meet at seam rings with the same centre, radii, vertex count and 50/50 skin weights, so
  any part or outfit swaps without gaps and bends never open a seam; one `Mat_Avatar_Skin` recolors everything. Fit
  cages (base/mid/outer) are the shells clothing factories conform to. 98 products, held apart from `characters`.
- **Commercial (sporting goods, night shift):** `sporting_goods` reads `sport_standards.json` (FIBA/NFHS, IFAB,
  FIVB, ITF, MLB, USA Softball). `_shared/sport.py` sizes each ball from its regulation circumference (football:
  prolate spheroid from long axis + short circumference) at the nominal mass; hoops put the 18 in ring at 10 ft and
  6 in off the board; goals keep the regulation inside opening. Cords/nets break at corners > 30 deg so tubes never
  fold past the 40 deg coarse limit. 20 products; balls, the portable hoop and small goals stock the sporting aisle.
- **Houses through the decades (era layer + patterns):** `era_standards.json` gives each decade (1900s-2020s) its house styles, palette, wall/floor/bath finishes, electrical generation, kitchen, electronics, exterior, garage and vehicles, plus the code timeline, device swaps and introduction years. `house.py` reads a house's `era` {decade, code_mode}: as-built houses check only the code of their year, swap devices for era equivalents and fail ERA1 on anything newer than the decade. `patterns` builds `pat_<wall|floor|bath>_<finish>_e<decade>` sample boards (packed colour + normal-map images from `_shared/patterns.py`; seamless planar UVs, 3-segment eased edges). Era items are generic archetypes under fictional makes (L2, `test_brand_guard`).
- **Tires, rims, wheels (`tires` factory):** `tire_standards.json` holds tread classes (depth in 32nds, grooves, pitches, void band), valve stems, rim styles, finishes and fitment. One shared kit (`_shared/tires.py`, K1) builds raised tread blocks from `_shared/tread_layout.py`, plus wear bars at 2/32, raised sidewall lettering under the fictional "HB TRAILGRIP" line, rim protectors, whitewalls/sidebiters, barrels with drop centre and flanges, spoke styles, lug nuts on the standard bolt circle, centre caps and valve stems. The same layout draws the **tread reference images** (`assets/standards/tire_treads/<class>.png`, `python scripts/tire_refs.py`): the depth audit unrolls each built tread and gates its void ratio and edge density against the reference (D4 `tread_image`) and checks lug count = bolt pattern (D4 `lugs_match`). Wheels must pass `tires.fitment` (rim diameter = bead, rim width 70-92 % of section).
- **Portable lights (`lights`) and carry (`carry`):** `light_standards.json` (ANSI/PLATO FL1 lumens, candela, beam distance = 2*sqrt(cd), runtime, IPX; flame burn times; laser pointers class 2 / 3R only) and `carry_standards.json` (pockets per garment, belts, PALS/MOLLE, pack volumes, load limits, slots, access times) feed both factories and the game: `python scripts/gen_light_carry_ts.py` writes `src/data/lightCarryStandards.ts`, read by `src/engine/lightRules.ts` (three.js light params, runtime, weather, laser stops at heads) and `src/engine/carryInventory.ts` (fit by bounding box + volume + load, belt length / PALS columns / D-rings, 2 hands, one item per worn slot, speed falls with load). Products carry `Port_Beam`, `Port_Opening`, `Port_USB_C` and `Mount_<kind>` empties so items clip, hang, holster or pocket. Regenerate the TS after any JSON change (Plant test).
- **Parallel lines (W5, OVR-004):** `p12 lines [--run]` staffs every QA-approved factory with 4 lines on one script (L0/L1 build, L2 qa, L3 improve) sharing the findings bus, improvements, queues and the manifest (lock + merge save in `run_catalog_batch.py`). Held factories get no lines.
- **Utility services (user 2026-12-22):** `assets/standards/utility_standards.json` (NEC 310.16 / Ch.9 conductors, NEC 230.24 + NESC 232 clearances, NEC 300.5 + 49 CFR 192 cover, AWWA/ASTM pipe, Ten States separations + sewer slope, APWA colours) -> `util_` factory (`build_factory_utility.py`: poles, pole/pad transformers, wire reels, water/sewer/gas pipe, manholes, valves, handholes, meter sets). The utility crew installs these; an install counts only when the UTILITY CODE passes: `python scripts/utility_code.py --selftest` (plant) and `src/engine/utilityCode.ts` (game, from the generated `src/data/utilityStandards.ts` - `python scripts/gen_standards_ts.py [--check]`). Transport, forklift/dock and warehouse lines follow in `night_backlog.json`.
- **Transport line (user 2026-12-22):** `assets/standards/transport_standards.json` (23 CFR 658 width / axle / gross / Bridge Formula B, state-typical height + lengths, 49 CFR 393 securement + rear guard + conspicuity, lift-gate plates, truck tire load ratings, CDL 383.91) -> `fleet_` factory (`build_factory_transport.py`: bucket truck, digger derrick, electric + plumbing service trucks, dump, drywall boom, flatbed, box truck + lift gate, day-cab / sleeper tractors, 53 ft van, 48 ft flatbed, lowboy, paver, roller; wheels through the shared tire kit, K1). A truck leaves the yard or dock only when the TRANSPORTATION CODE passes: `python scripts/transport_code.py --selftest` (plant) and `src/engine/transportCode.ts` (game: `checkTrip`, `maxLegalPayload` for dispatch). Non-divisible equipment wider than 102 in rides on the lowboy with an oversize permit, never as a failure. Build detail lives in the shared truck-body kit `blender/scripts/_shared/truck_body.py` (K1): four original cab styles (aero, regional, vocational, medium) from `cab_styles` - lofted hood, fenders, grille + headlamp family, bumper style on frame brackets, one-piece door frames around roll-down glass (power / manual), 399.207 steps hung from the frame (grate / ribbed / diamond treads, count from `access`), fuel tanks with filler caps + `Port_Fuel_*`, DEF filler, openable storage compartments with latches + `Mount_Storage_*`, FMVSS 108 side markers / reflex reflectors and DOT-C2 tape. Every tire on a vehicle carries one `tread_families` pattern (Front / Rear naming). `transport_code.check_vehicle` / `checkVehicle` audit access, tread and stow the 393.95 onboard kit into the compartments; `VehicleStorage` is the in-game compartment inventory.
- **Forklift + dock line (user 2026-12-22):** `assets/standards/dock_standards.json` (OSHA 1910.178, ANSI B56.1 capacity plates, MH30.1 levelers, MH30.3 restraints) -> `forklift_` / `dock_` factory (`build_factory_dock.py`). Forklifts are OPERATIONAL: `Mast_Outer`, `Mast_Inner_*`, `Carriage_*`, `Fork_L/R` are separate parts with `Mount_Carriage` (lift) and `Mount_Mast_Pivot` (tilt). The loading / unloading PROCEDURES are data in the same JSON (dock load, lift-gate delivery, pre-shift inspection): `src/engine/dockOps.ts` (`DockProcedure`) runs them step by step in the game and refuses a step whose requirements are not set or whose check fails (capacity at load centre + lift height, leveler grade by truck power, lift-gate plate, 49 CFR 393 securement, trip check); `python scripts/dock_code.py --selftest` runs the same lists in the plant.
- **Warehouse line (user 2026-12-22):** `assets/standards/warehouse_standards.json` (ANSI MH16.1 racks + load plaques, NFPA 13 sprinkler clearance + flues, GMA pallet, shelving, bins, slotting classes) -> `wh_` factory (`build_factory_warehouse.py`: pallet, rack bays with `Mount_Level_n` / `Mount_Position_n_p`, row spacer, column + end guards, plaque, shelving, bins, stretch wrapper, bollard). EVERY built product has a stock location: `python scripts/warehouse_code.py --stock` writes `assets/plant/warehouse_stock.json` (bin / shelf / pallet rack / cantilever / floor / yard / hangar; mature trees are `site`, never stocked) and the Plant test fails if any verified product cannot be slotted legally. The game inventory is `src/engine/warehouse.ts` (`Warehouse.put/take/find`) on the same rules: beam pair rating, 6 in lift-off, sprinkler clearance, heavy loads on levels 1-2, aisle width + lift height of the assigned truck.
- **LOD1 (D5):** a product over its card budget ships `public/models/lod/<id>_lod1.glb` (`python scripts/lod.py [ids] | --check`, shared `_shared/make_lod.py`, 90% of budget); `zoneStreaming.assetUrlForTier()` serves it in the 60-200 ft ring. The audit checks the LOD1 itself fits the budget. Hero detail stays in the full model.
- **Depth naming:** render parts never start with `Anchor_/Mount_/Port_/Socket_/Collider_` (the audit skips those) - name bolts `Foundation_Anchor_Bolt_*`, D-rings `DRing_*`. Bolted products declare `D3.anchored` (no tip test when the anchor part exists). Proportion (D1 ratio) ignores `Cord_/Plug_/Cable_/Hose_`.
- **Depth approvals (D1-D5):** `p12 depth` (scripts/depth_audit.py) checks every carded product against `depth_cards.json` (real parts, cords/plugs with a verified receptacle, ports, supports, surface detail, triangle budget; vision notes advisory). Failing steps reach the findings bus as audit `depth`. They are warnings until OVR-003 amends A2.
- **Residential (home furniture + Starter Home):** `furniture` reads `home_standards.json` (items: real sizes, seat /
  mattress heights, drawers, wood + fabric; construction: AWI case/top/shelf thicknesses, reveals, leg diameters,
  cushion depths, ASTM F1427 bunk guards; densities for the mass on every product sheet). 38 products. The house
  itself is `_shared/house.py` over `assets/houses/starter_home.json`: `issues()` must be empty (U1-U4, IRC, NKBA,
  clearances, NEC switching, end-to-end MEP trace, garage fit, smart home), `fit()` resizes rooms by the
  placement_rules `fit_loop`, `cells()` exports the game's room map (`public/houses/*.cells.json`), `takeoff()` lists
  every product the showcase needs.
- **Industrial (golf cars):** `golf_car` reads `golf_car_standards.json` (ANSI/ILTVA Z130.1 golf cars <= 15 mph,
  Z135.1 PTVs < 20 mph, FMVSS 500 LSVs 20-25 mph with their required lamps/mirrors/windshield/belts, BCI GC2/GC8 and
  48 V LiFePO4 batteries, golf tire load ratings). `_shared/golf_car.py` lays out axles, deck, seat rows, fender line and
  canopy, and reports speed class, bank voltage, range, tire reserve and tip angle. Create materials after
  `reset_scene()` (it purges datablocks). 10 products.
- **Municipal (street & town, night shift):** `signage` and `street_furniture` read `street_standards.json` (MUTCD
  11th ed. 2A/2B/2C/2D/7B, NFPA 291 hydrant colours, ADA/ASTM bollards). `_shared/street.py` sizes every sign face,
  border and legend from the standard and mounts its bottom at 7 ft (urban); posts are 2 in perforated square or
  U-channel with the 1 in hole pitch. Hydrants put the hose and pumper outlets at the standard centreline heights and
  colour the bonnet by flow class. Street-name blades are held only at their edges (post cap + separator) so the
  hardware never covers the legend. 21 products, municipal (not stocked in stores).
- **Every phase image set has a factory (onboarded legacy lines, X2):** `p12 onboard --all` wired the 11 remaining
  legacy lines. Each line became one factory that owns exactly its asset ids (`exact: true`): garage_storage (29),
  machinery_workshop (23), structural_steel (31), consumer_goods_instruments (45), site_furnishings (11),
  architecture (51), kitchen (7), living (11), bedroom (5), bathroom (6) and characters (1, `hold`). Ids and game
  URLs are unchanged. Legacy builders still own their geometry: `hb_helpers.export_glb` writes only the target asset
  under a plant build, and the 18 standalone one-product scripts route through it after the shared
  `hb_helpers.finish_smooth()` pass, which merges collapsed bevels, eases hard edges, splits single chamfers and
  applies weighted normals. Every legacy `export_glb` also runs `finish_smooth(only_flat=True)` first: raw `bpy.ops`
  primitives a builder left flat-shaded get the same finish, and collapsed bevels are cleaned. Open: OVR-001 (A2),
  a vertex floor for single-solid parts that scales with complexity; until it is adopted, 19 honest single-solid parts
  stay in the failed queue on `min_vertices`. Converting these factories to SSOT parametric products (the table below) is kaizen work.
  The store is fully stocked: 597/597 shelf needs.

**Needed to make every object in the game.** Each one follows section 4. Build them in this order; the order is
taken from `pipeline_plan.md`.

| Priority | Factory | Products | Consumes (stock / standards) | Existing builders to absorb |
|----------|---------|----------|------------------------------|-----------------------------|
| 1 | `material` | PBR material library: wood species, metals, paint, fabric, tile, concrete, drywall | material standards | ad-hoc `make_mat` calls |
| 2 | `lumber` | dimensional lumber, sheet goods, shiplap, trim profiles cut by length | lumber sizes, species | phase10 trim/beams, phase1 beams |
| 3 | `metal_fab` | tube, angle, plate parts cut and welded by math; brackets | tube, bar, sheet gauges | phase10 brackets, phase9 workshop |
| 4 | `fastener` | screws, nails, bolts, nuts, washers (by thread standard) | lug/thread standards | — |
| 5 | `wall_system` | framed walls, drywall, mud, windows, doors, openings | lumber, sheet goods | phase1_arch, phase10_architecture |
| 6 | `cabinet` | carcasses, doors, drawers by module width | sheet goods, hardware | phase2 kitchen, phase9 cabinet_system |
| 7 | `furniture` | seating, beds, tables, storage | lumber, fabric | phase3, phase4 |
| 8 | `plumbing` | pipe, fittings, fixtures (toilet, tub, sink) | pipe sizes (NPS/copper/PEX) | phase5 bathroom |
| 9 | `electrical` | switches, plugs, faceplates, boxes, wire runs | device standards | — |
| 10 | `appliance` | fridge, stove, small appliances | sheet metal, materials | phase2 |
| 11 | `tool` | hand and power tools, chests, benches | metal_fab, lumber | phase9 workshop |
| 12 | `instrument` | instruments and parts (necks, bodies, hardware) | lumber species, hardware | phase10 instruments, phase11 guitars |
| 13 | `tableware` | mugs, plates, bowls, utensils | ceramic, metal | hearth_* scripts |
| 14 | `outdoor` | fences, gates, benches, mailboxes, garage doors | lumber, metal_fab | phase6, phase9 garage doors |
| 15 | `decor` | wall decor, props | materials | phase7, phase13 |
| 16 | `terrain` | dirt, grass, vegetation, ground decals | materials | — |
| 17 | `avatar` | avatar parts | avatar standards | phase8 |

Moving an existing phase into the plant means four things:

1. Give it a manifest with sandboxed builds.
2. Register its prefixes with a factory.
3. Move its literal numbers into `assets/standards/`.
4. Turn each `build_*` script into parametric products.

One phase at a time; each needs `p12 check` green before the next.

## 6. Rule overrides: proven three times (K2–K4)

A better way replaces a rule once it has been **proven three times**. A run that makes things worse resets the
count.

```
python scripts/p12.py rules                                    # list rules + open proposals
python scripts/p12.py rules propose --rule A4 --text "<the better rule>" --metric build_seconds --better lower --why "<reason>"
python scripts/p12.py rules prove OVR-001 --asset <id> --before 41.2 --after 18.7 --note "<what changed>"
python scripts/p12.py rules disprove OVR-001 --asset <id> --note "<what regressed>"
python scripts/p12.py rules doc                                # regenerate section 7 from rules.json
```

**What counts as a proof** (the tool enforces it):

- The proof is one **distinct product** built the proposed way.
- That product's QA report is **approved** (`assets/built/<id>/qa_report.json`).
- Its declared metric **beats the current rule's baseline**. Example metrics: build seconds, retries, tris, clip
  depth, findings count, tokens.
- Rules in plant-wide areas (P, S, F, A, E) need proofs from **at least two different factories**.

**What happens:**

- **Three proofs:** the rule text is replaced automatically, its version goes up, the old text is kept in
  `history`, and this document regenerates.
- **One disproof:** a regression or a failed gate on the proposed way resets the count to zero.
- **Locked rules:** L1–L5 and K1–K4 can never be overridden (L5).

An agent that finds a better way **files a proposal**; it does not just start doing it. Until adoption, the current
rule stands.

## 7. Rule catalogue

<!-- RULES:BEGIN (generated by `p12 rules doc`; edit assets/factory/rules.json via the override protocol) -->
### G - Golden rule

- **G1** **[locked]** Factory golden rule: every object is made by a factory from shared standards and stock, reusing shared platforms and family members wherever an interface fits; a fix goes into the factory (never the product) and a new kind of thing gets a new factory (never a one-off). All other rules serve this one.  
  _enforced by:_ `every audit + review`

### L - Locked invariants (never overridden)

- **L1** **[locked]** Privacy and secrets: never send the user's name, email or project details to an external service; never commit secrets (.env, credentials, local settings).  
  _enforced by:_ `review`
- **L2** **[locked]** No copied designs: standards are rounded vehicle/object CLASS archetypes and public interface standards (bolt circles, tyre codes, lumber sizes). No make/model names, logos, trade dress or copied spec sheets in standards, factories or products.  
  _enforced by:_ `review`
- **L3** **[locked]** Never edit a catalog manifest while a batch build is running: the batch rewrites the manifest from memory after every asset and silently drops the edit.  
  _enforced by:_ `review`
- **L4** **[locked]** Report truthfully: a pass/fail is quoted from the command or report that produced it. Skipped steps are reported as skipped. Never call something verified without the command output.  
  _enforced by:_ `review`
- **L5** **[locked]** The override protocol (K2-K4) and the locked rules cannot be overridden, by proof count or otherwise.  
  _enforced by:_ `scripts/factory.py rules`

### P - Process / runlist

- **P1** Run the runlist in docs/FACTORY_RULES.md section 2 for every factory task: state -> classify -> reuse decision -> standards -> factory -> build -> gates -> plant line -> findings/kaizen -> check -> report.  
  _enforced by:_ `review`
- **P2** Fix the factory, never the product: every fix goes into the factory/builder, a shared helper (phase12_contract, hb_helpers) or a standard, so every future build inherits it. No hand-edited GLBs, no one-off post-processing, no manual copies into public/.  
  _enforced by:_ `p12 check (freshness + regression assets)`
- **P3** Build through the pipeline only: `p12 build <id>` (sandboxed in .work/attempts, promoted only on pass). Full batches only when many factories changed, in the background, with a log file.  
  _enforced by:_ `scripts/run_catalog_batch.py sandbox`
- **P4** Build in dependency order: standards -> stock -> upstream parts whose ports others read (engine, exhaust, chassis) -> generated connectors -> top hats (bodies, beds, wheels, lamps) -> vehicles/sets.  
  _enforced by:_ `built_socket() raises on a missing upstream port`
- **P5** Done means: `p12 check` green (`--full` when geometry or sockets changed), `sync_sockets.py --check` clean, and tsc + vitest green (PowerShell) when TypeScript changed.  
  _enforced by:_ `p12 check`
- **P6** Close every task with: files changed (one line each), commands run with pass/fail, what is still open, and readiness. Ask before anything outward-facing (push, PR, publish) unless told to proceed.  
  _enforced by:_ `review`

### S - Standards and raw material (SSOT)

- **S1** Every real-world dimension comes from assets/standards/* read through blender/scripts/_shared/standards.py. A factory may only hold named derived constants whose comment states the rule that derives them.  
  _enforced by:_ `p12 conform + findings rule conformance:*`
- **S2** Units: standards are in inches/mm (as manufactured); the game is in feet, +Z up, front = -Y. Convert only through standards.ft / IN / MM.  
  _enforced by:_ `review`
- **S3** Raw material first: shapes are cut from stock (tube, sheet, bar, lumber, rubber) in stock.json; mass = stock amount x density; the product sheet records the stock used.  
  _enforced by:_ `product sheet stock[] + test line mass`
- **S4** A new standard value is a rounded class archetype with its class named, validated by the Plant tests (tyre codes parse, bolt patterns listed, every platform has conformance targets).  
  _enforced by:_ `Plant tests`

### F - Factories

- **F1** Every catalog asset is owned by exactly one factory (prefix match in assets/factory/factories.json). `p12 factory init` must report 0 unassigned.  
  _enforced by:_ `tests Plant.test_every_asset_has_a_factory`
- **F2** New part decision order: reuse an existing member -> add a parameter to the member's factory (R5) -> extend a factory with a new product -> create a new factory. Never a one-off script.  
  _enforced by:_ `vehicles.py check (R1/R3) + findings rules:*`
- **F3** A factory is a parametric function: parameters from the SSOT in, geometry + named sockets (Socket_*, Anchor_Mount) + product sheet out. Same parameters, same product.  
  _enforced by:_ `review`
- **F4** Interfaces are typed ports read from audited GLBs (built_socket). A link between two ports is a generated connector (pipe_route etc.), never a hand-placed part.  
  _enforced by:_ `assembly gap/warn findings`
- **F5** Multi-product builders call run_builders(builders): in single-asset mode a failing sibling is logged and skipped; only the target's own failure fails the build.  
  _enforced by:_ `phase12_contract.run_builders`
- **F6** Factories that know their stock write <id>.product.json (mass_lb, stock, interfaces) via write_product_sheet; it is promoted only with a passing GLB.  
  _enforced by:_ `test line mass priority`
- **F7** Adding a factory: `p12 factory new <id> --prefix <prefix>`, then manifest entry (no batch running), TS catalog entry, family entry in part_families.json when it is a shared system, then `p12 build` each product.  
  _enforced by:_ `p12 check (manifest/TS/socket sync tests)`

### A - Audits and gates

- **A1** Every audit reports into the findings bus with one schema: {audit, asset, factory, rule, severity, measured, limit, detail, fix}.  
  _enforced by:_ `scripts/factory.py findings`
- **A2** (v3) Gates are deterministic and numeric (measured vs limit). Vision/VLM critique is advisory and cached; it never overrides a numeric gate. The topology vertex floor scales with part complexity: a single-solid part (one render mesh, QA approved, smooth ratio >= the gate, no coarse-curvature or degenerate findings) needs >= 100 vertices; assemblies keep min_vertices (200). Depth approvals: a product with a depth card (assets/standards/depth_cards.json) must also pass D1 identity (every real part, named), D2 connections (cords + plugs with a verified matching receptacle, ports, valves, handles), D3 support (feet/stand/mount; rests on z=0 with the centre of mass over the footprint), D4 surface detail (vertex floors, feature counts, normal maps) and D5 budget (triangle budget or an LOD1); the vision critique of the renders lists missing features as advisory work orders. A failing item is rebuilt from its factory (G1) until all five pass; after 3 failed attempts the fix moves to a shared helper (Q4/K1), after 5 it is parked with the reason.  
  _enforced by:_ `scripts/depth_audit.py D4 detail`
- **A3** Every fixed bug gets a regression check in `p12 check` (test, gate or regression asset) so it cannot come back.  
  _enforced by:_ `tests/test_phase12_pipeline.py`
- **A4** Tolerances live in one place (contract constants such as TOUCH_TOL/CLIP_TOL, standards tolerance_pct, test-line bands), never per call site.  
  _enforced by:_ `review`
- **A5** When a band disagrees with physics, fix the spec/band once for the class with the reason written next to it; never loosen a gate for one product.  
  _enforced by:_ `test line`

### R - Reuse across vehicles and objects

- **R1** Reuse first: chassis platform, engine, transmission, ignition, fuel, exhaust, wheels and electrical come from existing family members; a new member needs `exception: <reason>`.  
  _enforced by:_ `scripts/vehicles.py check`
- **R2** Interface fit: a member fits only when its interfaces match (mount pattern, bellhousing, bolt pattern, fuel ports, voltage). No adapter parts.  
  _enforced by:_ `scripts/vehicles.py check`
- **R3** No near-duplicates: same interface and size within family tolerance = reuse the member (or mark variant_of).  
  _enforced by:_ `scripts/vehicles.py check`
- **R4** Platform sharing: vehicles on one platform share frame, mounts, engine bay, axles, fuel and exhaust routing; they differ only in top hats.  
  _enforced by:_ `scripts/vehicles.py compose --check`
- **R5** Variants are parameters (length, tyre size, species, gauge, finish) of one factory, not new families.  
  _enforced by:_ `review`

### V - Vehicles and assemblies

- **V1** A vehicle is a short file in assets/vehicles naming family members + top hats; assembly specs in assets/assembly are generated by `vehicles.py compose` and never hand-edited.  
  _enforced by:_ `vehicles.py compose --check`
- **V2** Every chassis claims a platform in vehicle_standards.json builds; layout (wheelbase, track, overhangs, ride height, axle height) is derived from it; set enforce=true once conformance passes.  
  _enforced by:_ `p12 conform`
- **V3** A complete vehicle counts only when step-by-step assembly passes and every test-line configuration (curb, laden) gates.  
  _enforced by:_ `p12 check --full (AssemblyLine)`

### K - Kaizen and rule overrides

- **K1** **[locked]** Kaizen: a finding recurring in one factory becomes that factory's improvement; the same rule in >= 2 factories becomes a contract improvement (shared helper/standard) so the lesson reaches every factory.  
  _enforced by:_ `scripts/factory.py kaizen`
- **K2** **[locked]** Override: anyone who finds a better way files `p12 rules propose <rule> --text ... --metric ... --better lower|higher`. It replaces the rule automatically after 3 independent proofs.  
  _enforced by:_ `scripts/factory.py rules`
- **K3** **[locked]** A proof is one distinct product built the proposed way whose QA report is approved and whose declared metric beats the current rule's baseline. Rules in areas P/S/F/A/E need proofs from >= 2 factories. One disproof (a regression or failed gate) resets the count to zero.  
  _enforced by:_ `scripts/factory.py rules`
- **K4** **[locked]** On adoption the rule text is replaced, its version increases, the old text is kept in history, and docs/FACTORY_RULES.md is regenerated.  
  _enforced by:_ `scripts/factory.py rules`

### E - Efficiency (time and tokens)

- **E1** Read reports, not raw output: qa_report.json, .work/findings.json, improvements.json, `p12 status`/`why`. Tail logs only on failure.  
  _enforced by:_ `review`
- **E2** Never inspect GLBs or renders by hand to check fit or size; the audits measure them. Look at renders only for appearance questions.  
  _enforced by:_ `review`
- **E3** Smallest build that proves the change: one target with `p12 build`, then only the downstream products whose ports or sockets moved.  
  _enforced by:_ `review`
- **E4** Long builds run in the background with a log and are waited on via completion notification, never by polling.  
  _enforced by:_ `review`

### EV - Electric vehicles

- **EV1** Multi-energy platform: an EV uses the same chassis platform, cab, bodies, wheels and sockets as the ICE vehicles of that platform; only the powertrain differs. A dedicated EV chassis needs an R1 exception.  
  _enforced by:_ `vehicles.py check (top hats/platform)`
- **EV2** An EV vehicle file sets powertrain: ev and names ev_battery, ev_drive_unit and ev_charge_port members; it lists no engine, transmission, ignition, fuel or exhaust system (vehicles.py check).  
  _enforced by:_ `scripts/vehicles.py check`
- **EV3** Battery packs are sized by the EV factory from the platform layout: between the drive units, inset from the floor/rails, bottom above ground clearance; energy = volume x pack Wh/L and mass = energy / pack Wh/kg (standards.ev()). One pack product per platform.  
  _enforced by:_ `platform_layout.validate + Plant tests`
- **EV4** Drive units are one product per size class, used front AND rear on Socket_DriveUnit_F/R on the axle line; power and mass come from standards.ev().drive_units.  
  _enforced by:_ `scripts/vehicles.py check`
- **EV5** HV interfaces must match (pack hv == drive unit hv) and charge ports must be a listed public standard (CCS1, SAE J3400); no adapters (R2).  
  _enforced by:_ `scripts/vehicles.py check`
- **EV6** HV links between pack and drive units are generated connectors (orange HV cable stock, connector factory), never hand-placed cables.  
  _enforced by:_ `review (next slice)`
- **EV7** EV test line: mass from the pack/drive-unit product sheets, power summed over drive units, AWD traction with two units; EVs gate on the same class bands as their platform.  
  _enforced by:_ `blender/scripts/audit/test_line.py`

### W - Supply hub, suppliers and workers

- **W1** One storage facility: every raw material, stock shape, supplier SKU and finished product lives in the supply hub (assets/plant/supply_hub.json, generated by `p12 hub`). Factories draw inputs from it and deliver products to it; no factory keeps private stock or literal part lists.  
  _enforced by:_ `scripts/plant.py hub`
- **W2** Supplier supply lines turn public trade standards (commodity/vehicle/stock standards) into catalog SKUs. A missing size is added to the standard (the supplier catalog), never typed into a factory.  
  _enforced by:_ `scripts/plant.py (SUPPLIER_GENERATORS) + add_sku work orders`
- **W3** Products declare what they consume: a factory that cuts or fastens commodity parts writes a `bom` of hub SKUs in its product sheet; every SKU must exist in the hub (workers raise add_sku otherwise).  
  _enforced by:_ `scripts/plant.py workers`
- **W4** Workers run after every line: `p12 workers` compares demand (vehicles, houses, BOMs) with the hub and writes work orders in priority order: rebuild_fixed, fix, build, add_product, add_sku, new_factory, onboard.  
  _enforced by:_ `scripts/plant.py workers`

### Q - Failed / fixed queues

- **Q1** Every failure enters the FAILED queue automatically (failed builds, assembly and test-line fail findings). Nobody fixes failures outside the queue.  
  _enforced by:_ `scripts/plant.py workers (ingest)`
- **Q2** A check-in agent fixes the cause in a factory, shared helper, standard or spec (G1/P2) and moves the item with `p12 queue fixed <id> --where <file> --note ...`; --where must be a factory/standard file, never a product (GLB, assets/built, public).  
  _enforced by:_ `scripts/plant.py queue fixed`
- **Q3** The next `p12 workers --run` rebuilds the FIXED queue in dependency order and reruns the line: a pass leaves the queue (history), a failure returns to FAILED with attempts + 1 and the last fix attached.  
  _enforced by:_ `scripts/plant.py workers --run`
- **Q4** An item failing 3 times is a rule question: file a rule override proposal or a kaizen contract fix instead of a 4th product-level attempt.  
  _enforced by:_ `review + p12 kaizen`

### X - Sectors (industrial, commercial, residential)

- **X1** Industrial, commercial and residential lines all run the same plant: standards -> supply hub -> factory -> audits -> queues, under G1. A line is plant_wired only when its products come from factories in the registry (assets/plant/sectors.json).  
  _enforced by:_ `scripts/plant.py sectors`
- **X2** Onboard legacy lines biggest-first (work order `onboard`): move literals into standards, create the factory, add manifest/TS entries, build through the sandbox, then flip plant_wired.  
  _enforced by:_ `scripts/plant.py workers (onboard orders)`

### RT - Retail supplier and retail goods

- **RT1** One retail supplier per store file (assets/plant/stores/<id>.json). Its planogram is demand: every shelf need is filled from the supply hub (supplier SKU patterns), an existing factory product, a retail factory geometry, or an onboarded legacy line - in that order of preference. What the store stocks is hub supply for every other build.  
  _enforced by:_ `scripts/plant.py store + workers`
- **RT2** Many makes, one geometry: a retail geometry product exists per container / shape class defined by a real standard (ANSI lamp code, IEC base or cell size, can-maker code, packaging size). Makes and models never fork geometry - they are material variants (make palette) and option sets on the shared product, listed in its product sheet `variants`.  
  _enforced by:_ `blender/scripts/_shared/retail_catalog.py`
- **RT3** Retail SKUs are generated, never typed: type x make x model options from retail_standards.json. Every model code is unique; names, specs (lumens, watts, mAh, net oz, AWG) and the geometry product id are derived by the catalog.  
  _enforced by:_ `retail_catalog.skus() (duplicate check)`
- **RT4** A retail type whose factory does not exist yet raises ONE new_factory order per factory (with the shared id prefix), never per product. Its products enter the manifest only once the factory exists.  
  _enforced by:_ `scripts/plant.py workers (new_factory, grouped)`
- **RT5** Catalog-driven factories declare FACTORY = "<id>" and PRODUCTS = retail_catalog.geometry_products(FACTORY); the batch runner accepts exactly the ids the catalog expands to, and single-asset mode builds only the target.  
  _enforced by:_ `scripts/run_catalog_batch.py script_declares_asset`
- **RT6** Sizes cite their manufacturing standard in the SSOT (`_source`); brands and stores are fictional - never a real trademark, logo or store name.  
  _enforced by:_ `retail_standards.json review`

### Open override proposals

- **OVR-002** -> A2: 1/3 proofs, metric `false_rejects` (lower is better) - Gates are deterministic and numeric (measured vs limit). Vision/VLM critique is advisory and cached; it never overrides a numeric gate. The topology vertex floor scales with part complexity: a single-solid part (one render mesh, QA approved, smooth ratio >= the gate, no coarse-curvature or degenerate findings) needs >= 100 vertices; assemblies keep min_vertices (200). A vision faceting issue is corroborated only by curvature measured on curved surfaces (coarse smooth-edge ratio, smooth ratio excluding planar faces bounded by sharp edges), never by the presence of honest flat panels.
- **OVR-004** -> W4: 0/3 proofs, metric `products_per_hour` (higher is better) - Workers run after every line: `p12 workers` compares demand (vehicles, houses, BOMs) with the hub and writes work orders in priority order: rebuild_fixed, fix, build, add_product, add_sku, new_factory, onboard. Parallel lines (W5): once a factory's QA is approved (every product it owns verified, nothing in the failed queue) it is staffed with 3 more lines - a second build line, a QA line (depth + vision audits on what it has made) and an improvement line (findings -> kaizen -> factory fixes) - all running the SAME factory script, standards, gates and golden rules, never a copied factory. Every line reads and writes one shared system (findings bus, improvements, queues, the manifest via lock + merge save), so a fix or finding from any line reaches every line on its next job. A line whose output fails a gate stops its factory back to one line until the queue is clear (`p12 lines`, `p12 lines --run`).
- **OVR-005** -> A2: 1/3 proofs, metric `false_rejects` (lower is better) - Gates are deterministic and numeric (measured vs limit). Vision/VLM critique is advisory and cached; it never overrides a numeric gate. The topology vertex floor scales with part complexity: a single-solid part (one render mesh, QA approved, smooth ratio >= the gate, no coarse-curvature or degenerate findings) needs >= 100 vertices; assemblies keep min_vertices (200). Depth approvals: a product with a depth card (assets/standards/depth_cards.json) must also pass D1 identity (every real part, named), D2 connections (cords + plugs with a verified matching receptacle, ports, valves, handles), D3 support (feet/stand/mount; rests on z=0 with the centre of mass over the footprint), D4 surface detail (vertex floors, feature counts, normal maps) and D5 budget (triangle budget or an LOD1); the vision critique of the renders lists missing features as advisory work orders. A failing item is rebuilt from its factory (G1) until all five pass; after 3 failed attempts the fix moves to a shared helper (Q4/K1), after 5 it is parked with the reason. A D4 feature count that the product's spec declares (drawers, doors, shelves, seats, burners in assets/standards/*_standards.json) is gated at the spec count (never below 1) instead of the card minimum, so a real 1-drawer product is not a false reject; the card minimum still applies when the spec is silent.
- **OVR-006** -> A1: 0/3 proofs, metric `scenario_false_passes` (lower is better) - Every audit reports into the findings bus with one schema: {audit, asset, factory, rule, severity, measured, limit, detail, fix}. The in-game test bot is an audit: it only measures - reads state, moves the avatar with real keys, places/removes only its own props, screenshots - and writes only .work/bot/<scenario>/; it never edits factories, standards, the manifest, product sheets or saves, and never commits. In a container: repo read-only, --network none, a fresh container per run. A failed scenario files a finding with its result.json + PNGs; fixes follow G1 and Q4/K1 round limits, and an item counts as fixed only when QA, depth D1-D5 and the same scenario pass again. A fix may not edit the scenario it fails (scenario changes need owner approval or a proposal). A PASS needs screenshot evidence; a FAIL that does not reproduce on rerun is flaky, not fixed. Game-feel metrics (movement jerk, camera, house variety) are read from bot runs, never typed.
- **OVR-008** -> P3: 0/3 proofs, metric `unreviewed_builder_overwrites` (lower is better) - Build through the pipeline only (p12 build <id>, sandboxed in .work/attempts, promoted only on pass). Tracked build_*.py files are never mutated in place by the loop: an LLM-patched builder is written to pending_review and promoted to the tracked script only by a human.
- **OVR-009** -> P3: 0/3 proofs, metric `in_repo_staging_bytes` (lower is better) - Build through the pipeline only. All generated assets, attempts and pending_review outputs are staged strictly outside the main repository (external quarantine dir); only approved, promoted assets enter the repo.
- **OVR-010** -> P3: 0/3 proofs, metric `unapproved_promotions` (lower is better) - Promotion gate: a slot asset is promoted only when rc == 0 AND qa_approved == True AND HITL approval is granted; each promotion exports a versioned, read-only approved manifest pinned by hash.
<!-- RULES:END -->

## 8. Quick reference

| Need | Command |
|------|---------|
| What's broken / stale | `python scripts/p12.py status`, `python scripts/p12.py why <id>` |
| Build one product | `python scripts/p12.py build <id>` |
| Rebuild failures | `python scripts/p12.py build --failed` |
| Whole vehicle line | `python scripts/p12.py line` |
| New vehicle from an existing one | `python scripts/p12.py vehicle --new <id> --from <id>` |
| New factory | `python scripts/p12.py factory new <id> --prefix <prefix>` |
| Findings / improvements | `python scripts/p12.py findings`, `python scripts/p12.py kaizen` |
| Platform conformance | `python scripts/p12.py conform` |
| Done? | `python scripts/p12.py check [--full]` |
| Rules / overrides | `python scripts/p12.py rules ...` |
| Store fill status | `python scripts/p12.py store [<store_id>]` |
| Wire a legacy line into the plant | `python scripts/p12.py onboard <sector.line> \| --all [--dry]` |
| Long unattended run / its results | `python scripts/p12.py run [--all] [--vision]`, then `python scripts/p12.py report` |

**Environment quirks:**

- Blender is `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`. Run it headless:
  `--background --factory-startup --python-exit-code 1`.
- Run npx, tsc and vitest from PowerShell. Git Bash cannot find node.
- Tests use `unittest` only; `P12_SKIP_BLENDER=1` skips the Blender tests.
