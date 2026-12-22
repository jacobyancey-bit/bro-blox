# Demo checklist - APPROVED

Status: APPROVED by the owner 2026-12-22 (round 4; all formerly optional items made required). Round 5 (owner request, 2026-12-22):
parking / walkways / carts (1a), ladders (2d), vehicle fit + ladder storage (4a), master blueprints (10).
Round 6 (owner request, 2026-12-22): garage receptacles 48 in + kitchen upper cabinets (3), utility hookups + transitions + underground corridor (1b),
trash + recycling service (5a), music store with a working business flow (1c).
Round 7 (owner request, 2026-12-22, layout PROPOSED - awaiting approval): town hub districts (1d), gas stations by decade (1e),
driving rules + signals + markings (5b), every vehicle's job and every business's shift (5c), chairs tuck + pull-out animation (2e). This is the acceptance list for the demo build.

Decisions so far (owner, 2026-12-22):
- Town: 2x2 blocks. Block A = Starter Home + neighbour houses, Block B = more houses, Block C = main street shops,
  Block D = utility work site.
- First build includes: traffic loops, walking NPCs, player parkour, working house interior lights.
- Population: light - 8 NPCs (walkers) + 4 moving cars, plus parked / work-site vehicles.
- Starter Home: fully furnished and enterable on all floors, basement and garage included.
- Grading: overlay key + note key writing a grading file that becomes factory work orders.
- Lighting: start in daylight, a key toggles night.
- Performance: hold 60 fps on this PC.

Legend: **SEE** = must be present and visible in the demo. **INSPECT** = checked while playing (pass / fail + note).

## 1. Town layout (SEE) - 3 x 3 town hub, 1,120 x 1,000 ft (owner approved 2026-12-22; geometry rev 2)
- [ ] One coordinate-locked layout (layoutSpec in demo_town.json -> scripts/town_layout.py): every parcel sits between road ROW lines, nothing hand-placed over a curb
- [ ] Main St + Park Blvd (80 ft arterials: raised median, 12 ft left-turn bays with tapers, right-turn decel lanes at the signals) cross Civic Ave + Central Ave (60 ft collectors: TWLTL that becomes a left pocket) at 4 signalized 4-way intersections with stop bars, ladder crosswalks and ramps on every leg
- [ ] Perimeter local streets (50 ft ROW, 28 ft street) with 25-30 ft corner radii; 8 gateways where the arterials and collectors leave town, each with a gateway monument
- [ ] 8 ft landscape verges on every street (trees, bioswales along the park + industrial frontage, lights, hydrants) between the curb and a continuous 5 ft walk; sight-triangle easements kept clear at every stop-controlled corner; 10 ft perimeter buffers on the civic, park and industrial parcels
- [ ] Utilities layer: water mains + valves + hydrants, sanitary mains + manholes to the SE lift station, storm trunks + catch basins at the intersection low points to the NE pond, electric + fibre duct banks, pad-mount transformers clear of drives and sight triangles, alley pole lines
- [ ] NW: Starter Home (lot NW2, furnished) + 2 neighbours on North Rd; corner lots stay lawn (driveway corner clearance); N: 2 houses + the 1950s ranch + Larkspur Elementary on Park Blvd
- [ ] NE park, W civic, C government, E commercial row + bank + corner plaza + clinic, SW gas stations with a service drive, S music store + grocer + garage + lot, SE industrial (see 1d)
- [ ] South Rd pole replacement work zone (flaggers, cones, derrick + bucket) and East Rd paving; utility yard staging in SE
- [ ] The Geometry & Utility Audit drawer on the blueprint shows 0 warnings for overlaps, network, turn lanes, sight, driveways, utilities and conflicts

## 1f. Municipal systems (SEE + INSPECT) - round 9, scripts/town_systems.py
- [ ] Egress + fire + ADA: every building's front, rear (and side, when large) exit has a 6 ft accessible walk to the public sidewalk (5 ft for houses); IBC occupant load, exits and egress width on click; muster zones in the NE park + W civic plaza with capacity; 20 ft fire lanes with red curbs + FIRE LANE stencils, every wall within 150 ft; ramps with detectable warnings at every crosswalk end; van stalls with 8 ft striped aisles next to each entrance
- [ ] Traffic control + micro-mobility: turn arrows in every pocket, dashed lane lines, stop bars, ladder crosswalks, red curb daylighting; signal hardware (mast arms, countdown heads, push buttons, controller cabinets outside sight triangles); 12 ft multi-use path along Park Blvd + civic and market spines, mid-block crossings with median refuge islands + RRFBs; bike racks at civic + commercial doors
- [ ] Service + utilities + streetscape: 20 ft rear service alleys with delivery loops, screened dumpster pads off the fire lanes, striped loading bays; gas main + shutoffs, telecom handholes + pedestals, meter banks, RPZ backflow preventers, mid-block curb inlets, bioswales, the NE detention pond, bus boarding pads; fixed + removable bollards, benches, trash/recycling pairs, fountains, kiosks, EV stalls + chargers, light cones, CBU mail clusters
- [ ] Zoning + routes: dashed setback envelopes, lot coverage % and stall counts on parcel / house click; Active Routes overlay (Fire/EMS loop, trash + recycling, delivery alley loop, bus loop); the audit drawer adds egress, fire, ADA, signals, mobility, service, furniture, zoning, routes and utility collision checks (909 / 911 pass; the 2 left are the ranch format + East Rd sign refines)

## 1a. Parking, walkways and crossings (SEE + INSPECT) - round 5
- [ ] Main street surface lot behind / beside the shops: 9 x 18 ft stalls, 24 ft two-way aisles, 4 in painted stripes, wheel stops, light poles, landscaped islands
- [ ] Accessible stalls by count (ADA 208.2): 96 in stall + 60 in aisle, one van stall with a 96 in aisle, blue symbol painted, R7-8 sign with VAN ACCESSIBLE plaque at 60 in min to the sign bottom, nearest the shop entrances on an accessible route
- [ ] A small parking garage (2 levels): 7 ft min clear height posted at the entry with a clearance bar, 98 in at the van stall (ADA 502.5), ramp slope signed, columns, stall paint, level signs, stair + elevator core
- [ ] Other lot types: angled street parking on main street, parallel parking on local streets (curb paint: red no parking at hydrants, yellow loading, blue accessible), loading zone behind shops, a large-vehicle lot at the work site
- [ ] Painted walkways through the lots (hatched crossing to the shop doors), fire lane paint, arrows, STOP bars, EV stalls with charger
- [ ] Shopping carts: pushable by the player and NPCs, hold items (basket + bottom rack), nest together, return to cart corrals in the lot and a cart bay inside the store
- [ ] Cart and wheelchair access everywhere: curb ramps at every crossing and at lot-to-sidewalk edges (1:12 max, 36 in min, flared sides, 24 in truncated-dome warning strip), flush entries at the shop doors
- [ ] Sidewalks on both sides of every street (5 ft residential, 10 ft main street), driveway aprons that keep the walk level, a continuous route from every house door to every shop door
- [ ] Crossings marked: high-visibility crosswalks at the 4-way and main street, stop bars 4 ft before the crosswalk, ped crossing signs, walk signals where used
- [ ] NPC and player pathfinding follows the walks: NPCs use sidewalks and crosswalks, never cut across lawns or lots except on painted walkways; carts follow ramps

## 1b. Utility hookups, transitions and underground services (SEE + INSPECT) - round 6
- [ ] Residential hookups: RV pedestal (14-50 / TT-30 / 20 A GFCI + water + sewer), generator inlet with interlock, EV charger, hose quick-connects, irrigation backflow
- [ ] Commercial hookups: generator docking station (cam connectors), temporary power pole at the work site, food-truck / shore power pedestal, fire department connection, RPZ backflow in a hot box
- [ ] Industrial hookups: cam-lock 480 V panel, pin-and-sleeve inlet, hydrant meter with RPZ, 2 in cam-and-groove water, shop-air drops
- [ ] Connectors only mate with the right pattern (plug, thread, cam size); a mismatch is refused and names the adapter
- [ ] Transition gear placed by rule: pad-mount transformer in the residential easement feeding secondary pedestals, pull boxes and splice vaults on the cable route, switch cabinet, telecom pedestals and fibre handholes, riser pole (overhead to underground), meter pedestal, curb-stop box, property cleanout
- [ ] Fire alarm pull stations within 5 ft of each exit in the store and shop
- [ ] Walkable utility corridor: hatch + ladder from the sidewalk near the work site to a vault under Main St; trays on one wall, pipes on the other, lights, fan, sump, confined-space signs; needs the flashlight; hatches lock

## 1c. Music store (SEE + INSPECT) - round 6
- [ ] Tempo Grove Music (fictional) anchors the main street row, big-box music retail layout: decompression zone, registers by the exit, guitar wall, bass, glass acoustic room, amps, isolated drum room, keyboards + pianos, pro audio + listening booth, DJ, band + orchestra with rentals, accessories + print music on the loop, used / vintage cases
- [ ] Try stations work: pick up a demo instrument, plug in, play it (instrument audio)
- [ ] Working business flow: greeting, associate takes down a guitar (rolling ladder for the top tier), checkout at a register (scan, total + tax, card / cash / gift card, receipt, EAS tag off, bag), EAS pedestals at the door, stock goes down and restock tasks appear, deliveries at receiving from the box truck
- [ ] Back of house: stockroom racking, receiving + dock, repair shop with customer window, 4 lesson rooms, manager office, cash office + safe, break room (lockers, time clock, kitchenette), accessible restrooms with baby changing, janitor closet, mech / electrical / fire alarm panel
- [ ] Staff routine: open (alarm, drawers), breaks on schedule, close (count drawers, safe drop, arm alarm)
- [ ] Aisles: 72 in main loop, 48 in secondary, 36 in min (ADA)

## 1d. Town hub districts (SEE + INSPECT) - round 7, layout approved 2026-12-22
- [ ] 3 x 3 blocks: residential (2 blocks), park, civic (fire, police, post office), government (Town Hall + square + library + bus hub), commercial (main street row, music store + grocer + garage), gas station corner, industrial (warehouse, fleet shop, utility yard, substation, water tower, recycling / transfer)
- [ ] Districts tied together: arterial Main St + collectors Civic Ave and Central Ave + local streets, truck route to industrial, bus loop with shelters, school bus route
- [ ] Utilities tie in: substation -> feeders under Main St -> transformers per block; water tower -> looped mains with hydrants; sewer to a lift station; gas; fibre; every building has its meters and service entrance
- [ ] School zone, park road, industrial truck route signed and enforced

## 1e. Gas stations by decade (SEE + INSPECT) - round 7
- [ ] One station model per era for imaging: 1920s curbside, 1930s house-type, 1950s porcelain box with bays, 1960s canopy, 1970s self-serve kiosk, 1980s c-store, 1990s pay-at-pump, 2000s deli, 2020s fuel + EV (fictional brands)
- [ ] Demo: working 2020s station (pumps by grade, diesel nozzle refused in a gas car, pay at pump or inside, auto shutoff, receipt; EV fast chargers; air / water; car wash; c-store with registers; 2 repair bays) + a restored 1950s station next door
- [ ] NFPA 30A details: island bollards, breakaway hoses, ESO button + sign, NO SMOKING / STOP MOTOR, extinguisher, fill sumps + vents, tank monitor
- [ ] Fuel tanker delivers to the fill sumps (ground, vapour hose, product hose)

## 2e. Chairs and tables (SEE + INSPECT) - round 7
- [ ] Chairs tuck under tables, desks, counters and vanities that have knee space; a chair only tucks where it fits (arm chairs stay out at an apron table)
- [ ] Sit: grab the back, pull the chair out, step in, sit, scoot in; stand: scoot back, rise, push the chair back in - no clipping with legs, walls or other chairs
- [ ] Stools grab the seat edge, office chairs roll + swivel, benches step over; NPCs push their chairs back in

## 2. Player (SEE + INSPECT)
- [ ] Keyboard + mouse: WASD move, mouse look, Shift run, Space jump, E interact, F enter / exit vehicle
- [ ] Solid collision everywhere: walls, furniture, vehicles, fences, poles (never walk through)
- [ ] Jump, vault low fences, grab and climb flat ledges
- [ ] Walk / run speed and strength of a 16-year-old; accel / decel and sudden stop feel natural
- [ ] Carried weight slows the player; accessories have mass
- [ ] Camera never clips into walls or shows the inside of meshes
- [ ] Both views: third person and first person, switchable by a key, same rules in each
- [ ] Stairs: feet land on every tread going up and down, at walk and run, no sliding or floating over the nosings
- [ ] Movement set: walk, run, sprint, roll, slide; double press while sprinting does a flip roll
- [ ] Every move blends into the next with no snapping, and the character never clips through walls, furniture or props

## 2a. Picking up and handling objects (SEE + INSPECT)
- [ ] In third and first person, only objects marked interactive can be grabbed and moved; everything else stays put
- [ ] Pick up is one fluid, believable action from start to finish: look at, reach out, hand closes on the grip, lift,
      bring back to the body, carry, then reach out, set down level on the surface, hand opens and pulls back
- [ ] Hands touch the object's real grip point (handle, edge, strap); no floating hands or objects passing through the body
- [ ] Heavier objects use two hands and slow the player; objects too heavy for her cannot be lifted
- [ ] Placed objects sit on the surface (no floating, sinking or overlap) and stay where they were put

## 2b. Belt, pockets and gear on the body (SEE + INSPECT)
- [ ] Utility objects (flashlight, tape measure, multitool, phone, keys, gloves, small tools) go onto belt loops,
      holsters, clips and pockets that fit them
- [ ] Stored items sit on the body at the right place and size, move with the body, and never clip into it
- [ ] Taking an item out and putting it back is animated (hand to the pocket or belt and back)
- [ ] Stored items add mass (carried weight), and the inventory shows where each one is stored

## 2f. Household chores, strength and weight (SEE + INSPECT) - round 8
- [ ] Every chore runs end to end with its real tool: sweep + dustpan, vacuum (upright, canister, stick, hand), mop + bucket + wringer, spray + wipe, scrub, dust, wash dishes, laundry (sort, wash, dry, fold, put away), make the bed, take out trash and recycling, yard work (mow, rake, blow, trim, water)
- [ ] Tools act on the room like the real thing: sweeping moves debris into a pile, vacuuming lifts dust, mopping leaves the floor wet (slippery, it dries), spray mists then wipes, a dirty mop spreads grime, glass streaks if the cloth is dirty; soil layers show and clear per surface
- [ ] Each tool comes in its real sizes and masses; liquids add weight as a bucket or bottle fills; heavier tools stroke slower
- [ ] The avatar starts at the strength of an average 16-year-old girl in every category: push, pull, squat (floor lift), raise (waist to shoulder), extend (overhead) and grip (one hand, carry time)
- [ ] Holding follows mass and size: one hand, two hands, on the shoulder, or "needs help / dolly / drag" (heavier than 2 x squat lift); over the limit there is a slow strain lift, then "too heavy"
- [ ] Pushing and dragging follow the floor (carpet harder than tile, wheels and furniture pads help, uphill harder); too heavy = shuffle, then won't move
- [ ] The same weight rules apply to EVERYTHING the player carries (boxes, bags, tools, furniture, groceries), and stamina drains with the work
- [ ] Strength levels: a debug panel shows each category's level and limit; raising a level visibly lets the avatar lift / push more (up to 1.8x at level 10) - hook for the skill system

## 2c. Tools in use (SEE + INSPECT)
- [ ] Shovel: carried, held two-handed, digging animation (foot on the step, push, lever, lift, toss); the ground shows a hole and a spoil pile
- [ ] Flashlight: a hotkey turns it on and off (in hand or on the belt); a believable beam with a bright centre,
      soft edge and falloff that lights and shadows what it hits; lens glows when on; works best at night

## 2d. Ladders and step stools (SEE + INSPECT) - round 5
- [ ] Every ladder kind in the game as a tool: 1-, 2- and 3-step stools, step ladders 4-12 ft, platform ladder, twin step, multi-position, telescoping, extension 16-40 ft, attic pull-down, rolling warehouse ladder
- [ ] Carried properly (shoulder carry for long ladders, one hand for a stool), set up with a real animation (open, lock spreaders; extension: foot, raise, fly section up, 4:1 angle, 3 ft past the landing)
- [ ] Climbable: the player climbs rung by rung, can work at the top (reach a ceiling light, a shelf, the gutter, a pole), and can't stand on the top cap or the top two steps (warning labels shown)
- [ ] Ladders reach places you can't otherwise: attic hatch, top shelves in the store, the garage storage rack, a roof edge
- [ ] Duty ratings shown on the label (Type III 200 lb to IAA 375 lb); fibreglass rails on the utility trucks (electrical work), aluminium for general use

## 3. House walkthrough (SEE + INSPECT)
- [ ] Every room on every floor reachable, basement and garage included: doors open, stairs climbable at code rise / run
- [ ] Every room furnished; garage holds a vehicle; basement shows the utilities (panel, water heater, meters)
- [ ] Furniture placed by the placement rules, no overlaps, nothing floating or sunk into floors
- [ ] Lights work by their wall switches; outlets / devices at code heights
- [ ] Materials and colours read correctly (wood, tile, fabric, metal) with no stretched or missing textures
- [ ] Windows show the outside; glass slightly translucent
- [ ] Night toggle: street lights, house lights, shop signs and vehicle lamps all light up correctly

## 3a. House lock-up and security, end to end (SEE + INSPECT)
Walk the full sequence: arrive, unlock, enter, disarm, live in the house, then arm, lock up and leave; then try to get in the wrong ways.
- [ ] Keys are real items on a key ring (stored on the belt / pocket); each key has its own cut and only opens the locks keyed to it
- [ ] Wrong key: goes in but will not turn (animated try, then a "doesn't fit" response); right key turns the cylinder
- [ ] Every form of entry, each with the right hardware:
  - [ ] Front door: keyed entry knob or lever plus a single-cylinder deadbolt (key outside, thumb turn inside)
  - [ ] Back / side door: deadbolt; plus one double-cylinder deadbolt (key both sides) on a door that is NOT the required
        egress door (IRC R311.2 keeps the egress door openable from inside without a key), e.g. the side utility door
  - [ ] Garage: overhead door with its opener (wall button, remote, keypad) and manual release; garage-to-house door with lock
  - [ ] Sliding patio door: latch plus a security bar / pin; windows: sash locks on every operable window
  - [ ] Interior privacy locks (bath, bedroom) open with the emergency key; storm / screen door latch
  - [ ] Smart lock with a keypad code and app (phone) unlock
  - [ ] Lockbox and a hidden spare key
- [ ] Deadbolts: the bolt visibly throws into the strike and retracts; a locked deadbolt holds the door shut even with the knob unlocked
- [ ] Door hardware animates believably: the hand on the key, turn, knob turn, latch retract, door swing, close, and the latch catching
- [ ] Alarm system:
  - [ ] Keypad at the main entry; arm Away / Stay and disarm with a code; wrong code is refused
  - [ ] Door contacts on every exterior door, window contacts, motion sensors inside; the keypad shows which zone is open
  - [ ] Entry delay countdown with beeps when entering armed; exit delay when leaving
  - [ ] Opening a door or window while armed (or forcing entry) trips the siren, flashes the zone, and is logged
  - [ ] Smoke / CO detectors are on the same panel and sound their own alarm
- [ ] The house state persists: locks, alarm armed state and which doors are open survive save / reload
- [ ] NPCs respect it: walkers do not enter locked houses; the owner key ring opens only this house

## 4. Vehicles (SEE + INSPECT)
- [ ] Getting in and out is one fluid, realistic action: walk to the door, open it, use the grab handle and step,
      turn and sit, close the door, hands to the wheel; the reverse to get out
- [ ] No clipping through the door, seat, steering wheel or cab while entering, seated or exiting; seated pose fits the avatar
- [ ] Headlamps, markers, turn / hazard, brake work from the cab switches
- [ ] Every lamp in a housing made for that vehicle; nothing floating or buried
- [ ] Tyres share a tread family; front and rear distinct; wheels on the ground
- [ ] Doors, steps, bumpers, fuel ports attached; compartments open and hold transport items
- [ ] Drives at believable speed, turns at its real steer geometry, stops

## 4a. Vehicle fit and ladder storage (SEE + INSPECT) - round 5
- [ ] Garage door width/height and garage ceiling decide what can drive in: single (9x7 or 10x8 door), double (16x7 or 16x8), triple (16 + 9 doors); a tall RV/truck bay (12x14 door) on one house
- [ ] Vehicles too big for a house garage park in the driveway, at the curb or in a lot sized for them; the game refuses to drive them in, with the reason (door height, width or bay depth)
- [ ] A fleet service shop on the work-site block with 14x14 and 16x16 bay doors, a pit / lift, and parking for the bucket truck, derrick, box truck and tractor-trailer
- [ ] Utility and service trucks carry ladders on purpose-built racks (overhead rack, drop-down rack, side rack) with tie-downs / ladder clamps; pickups get a headache-rack or bed rack; ladders can be taken off and put back
- [ ] Smaller tools and step stools stow in the service-body compartments

## 5. Traffic and NPCs (SEE + INSPECT)
- [ ] Vehicles follow lane loops, stop at stop signs, yield to pedestrians and the player
- [ ] 8 unique walkers on sidewalks and in shops; 4 drivers seated properly in the moving cars
- [ ] NPCs react to the player (step aside, wave, stop the car)
- [ ] No NPC walks through walls, cars or each other

## 5a. Trash and recycling service (SEE + INSPECT) - round 6
- [ ] Every house has trash (black lid), recycling (blue lid) and yard (green lid) carts; shops have dumpsters in enclosures, a cardboard dumpster, a grease bin; the work site has a roll-off
- [ ] Pickup day: Block A by the automated side-loader (the arm grabs, tips, sets back), Block B by the rear-loader crew who step off, roll carts to the hopper and tip them
- [ ] The player must have carts at the curb by 06:00 (handles toward the house, 3 ft clear); a reminder the night before
- [ ] Missed pickup: call the hauler for a special pickup (fee) or the bags pile up (smell, flies / raccoons at night, notices, then a fine); overfull carts leave extra bags behind unless stickered
- [ ] Recycling follows the standard rules: paper, flattened cardboard, #1/#2 bottles + jugs, cans, glass bottles + jars, cartons; bags, film, greasy paper, foam, batteries, electronics, hoses are rejected; a contaminated cart is tagged OOPS and not emptied, with the reason shown
- [ ] Bulky pickup by appointment (sofa, mattress, appliance) for a fee

## 5b. Driving rules, signals and markings (SEE + INSPECT) - round 7
- [ ] Painted roads: double yellow centre lines, white lane + edge lines, turn arrows, stop bars, crosswalks, bike lanes, school words; paint wears and the striping truck repaints
- [ ] Traffic signals at the main intersections: mast arms, 12 in heads, protected left arrows, yellow 3-4 s by speed, all-red 1.5 s, pedestrian heads with countdown + push buttons, emergency preemption; 4-way stops elsewhere
- [ ] AI and player follow the rules: stops, yields, signals, right on red, pedestrians in crosswalks, school bus stop arm, pull over for sirens, parking rules (hydrants, crosswalks, red curbs)
- [ ] Breaking rules gets a police stop: warning, then a ticket
- [ ] Driving conditions: dry, rain (wipers, headlights, longer stops), night, fog; work-zone lane shift with a flagger

## 5c. Every vehicle's job and every business's shift (SEE + INSPECT) - round 7
- [ ] Each vehicle has a job loop: bucket (fix a streetlight), derrick (set a pole), service trucks (calls), dump (haul), paver + roller + striping (repave), box (store delivery), tractor-trailer (warehouse), flatbed (lumber), drywall boom, fuel tanker, refuse + recycling, forklifts, tow wrecker, bus, school bus, police, fire engine, ambulance, mail truck, street sweeper
- [ ] Each business has a shift the player can work: cashier, stocker, mechanic, pump attendant (1950s full service), music associate, diner cook / server, grocer, clerk at Town Hall, warehouse picker, utility crew

## 6. Architect mode (SEE + INSPECT)
- [ ] Every part that appears in the demo as a model is also a separate, selectable, editable part in architect mode
      (move, rotate, swap material / colour, delete, duplicate)
- [ ] Assemblies (vehicles, furniture, house parts) can be opened and edited down to each named part
- [ ] Edits made in architect mode show up the same way in third and first person play

## 7. Asset quality grading (INSPECT on every model seen)
- [ ] Grade overlay key shows: model id, factory, depth D1-D5 result, QA smooth / coarse ratios, tris, LOD in use
- [ ] Scale fits the world (doors vs avatar height, cars vs lanes, furniture vs rooms)
- [ ] No floating or sunk objects, no z-fighting, no gaps where parts should connect
- [ ] Low detail versions swap in at distance without popping
- [ ] Notes captured in-game (key) to a grading file so fixes go back to the factory (G1)

## 8. Performance and stability (INSPECT)
- [ ] Holds 60 fps on this PC while walking and driving all four blocks, in day and in night
- [ ] Streaming in / out of squares without hitching or missing tiles
- [ ] No console errors; save / reload keeps the world state

## 10. Master blueprints (INSPECT) - round 5
- [ ] Every house has a full sheet set drawn from the house model: cover + notes, standard heights, vehicle fit, site plan, floor plans per level, interior elevations of every wall, door / window / room finish schedules, furniture plans, electrical plans + panel schedule, plumbing + gas plans + fixture schedule, HVAC plans + register schedule
- [ ] Floor plans show door openings with swings, window openings with tags, stairs, room sizes and areas, on a 1 ft grid with 4 ft grid bubbles and dimension strings
- [ ] Elevations show receptacle, switch, counter, cabinet and fixture heights with a height chain, and the sheet's heights match the built house
- [ ] Electrical plans show every device, circuit runs and home runs; plumbing plans show hot, cold, drain/vent and gas routing to the stack, manifold and meter

## 9. Sign-off
- [ ] Owner walkthrough completed; every failed INSPECT item filed as a factory work order
