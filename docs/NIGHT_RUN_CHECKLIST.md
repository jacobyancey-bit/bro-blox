# Downtown demo: night run checklist

24 December 2026. Nothing has been saved to Git, and none of your files were deleted.

## Done and working

**Played from start to finish by keyboard and mouse**
- [x] Missions 1 to 11 in a row
- [x] Mission 12 (garage tune-up), played on its own

**Tested or checked in pictures**
- [x] Music: headphones key, last song resumes and the town goes quiet, a player mount in every car you can drive, uploaded songs repeat on their station
- [x] USB: the player plugs into a real port, with an adapter in older cars
- [x] Weather: haze by time of day, light to strong wind, a rainy day, closer camera
- [x] Mechanic shop: lift, tires and blowouts, dents, oil, fluids, wipers
- [x] Bike riders sit straighter
- [x] Air vents, radio and knobs redrawn
- [x] Surface finish: wood grain, stone, brick, cloth and metal on plain items
- [x] Grey-car notes on all six cars: rounded mirrors, shaped door panels, painted window frames and door edges, trunk handle, fuel flap
- [x] Frame rate on Main Street: 90 a second by day, 81 at night (target 60)

**Faults the playthrough found, now fixed**
- [x] Tall street lights were an invisible wall in the driving lane (12 lamps). A new test stops it coming back
- [x] Small bumps added up until the car died. Now only a hard crash stops it
- [x] The "broken down, tow truck is coming" message faded too soon. It now stays up
- [x] Stepping off the curb a little early lost the crosswalk credit
- [x] The digital piano could not be played

## Needs rework

- [ ] The trunk opens only on the four-door sedan. The other five still have a drawn line
- [ ] Hoods do not open on any car, so the garage fills oil and fluids at the front fender
- [ ] Items that need a new shape: beanbag, woven rug, 4x4 floor tile, folded duvets, plate stack, round log beam, cabinets, bookcases and wardrobe, trim pieces, light bars, guitar bridge and strings, chrome car items, light switch, towel rack
- [ ] 674 built items are not in the main game's build menu. This is the one failing test (780 pass)
- [ ] Avatar clipping: collar specks, long-hair front strands on 6 and 8, leather jacket collar, round glasses behind the ear
- [ ] The fishing boat fails the smoothness check

## Still to do

- [ ] Radios in the work trucks
- [ ] Town drivers visiting the garage
- [ ] Blueprints for the garage equipment, 36 garden items, climbing course and new shoes
- [ ] New town and starter-house sheets: the waiting ones are older than the town is now
- [ ] Better light in the dark backyards and behind the shops
- [ ] Put the six new car versions into the main vehicle factory once you approve them
- [ ] Listen to the sounds by ear, and look at car sway in strong wind

## Needs your approval

- [ ] Six cars. Look in `.work/blueprints/`, newest picture in each car's folder
- [ ] Long-nose tractor and three trailers
- [ ] Hub, town, and two starter-house sheets (wait for the new town and house sheets)
- [ ] Made without your approval yet, but showing in the demo: work trucks, mechanic shop, garden and wall items, roof and rain items, rock faces, climbing course, campfire, ladder, repair props, flashlight stances, shoes, dash panel and vents, music player and ports, weather, surface finish

To approve, run this in your own terminal, with the car's name and number:

    python scripts/blueprint_gate.py approve vehicle.car_sedan_4door.look --candidate 9 --note "approved"

The sedan is number 9. The other five cars are number 3: `car_liftback_5door`, `car_coupe_2plus2`, `car_coupe_midengine`, `car_coupe_sport2`, `car_roadster_gt`.

## Needs your decision

- [x] Default avatar: number 4 (you chose it)
- [ ] Image cleanup: see `docs/IMAGE_CLEANUP_PLAN.md`
- [ ] Your Duskhollow story:
  - [x] The seven-day story joins the 12 missions (you chose it; built as missions 13 to 19)
  - Coins and the free lot were kept. Say so if you want dollars, wages and a mortgage
  - The song "Screaming" needs the band's permission, and a check that it suits kids

## Fixed after you played it (25 December)

- [x] Freezes: shaders are now prepared side by side behind a short opening screen (`src/components/canvas/ShaderWarmup.tsx`)
- [x] Hands turned against the steering wheel. They now turn with it, and show in the driver's-seat view
- [x] Ankles, shoe collars, boot shafts and trouser hems on all ten bodies
- [x] Step sounds come from the drawn feet (`src/engine/footfall.ts`)
- [x] Recorded voices for all 208 lines, 69 new questions to ask, and a camera that shows the face
- [ ] New or changed a line of talk? Run `node scripts/voices/lines.mjs`, then `.work/voices/venv/Scripts/python scripts/voices/record.py`
