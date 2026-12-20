# Hearth & Beam — Master Asset Checklist
**Rule:** 1 distinct physical silhouette = 1 `.glb`. Color, wood, metal, glass, wallpaper, siding, and art-print variants use `src/data/materials/buildSwatches.ts` (zero extra `.glb`s).
**Legend:** `[x]` Exported, thumbnailed & wired | `[~]` Script drafted (needs export/wire) | `[ ]` Planned

---

## Completed Baseline Phases (1–8)
- [x] **Phases 1–7:** 63 core architectural, furniture, cooking, cozy, and shop props (`export_all.py` + `phase7_props.ts`)
- [x] **Phase 8:** 5.3 ft rigged avatar (`build_phase8_avatar.py` + `phase8_avatar.ts`) with hand/head/eye sockets

---

## Phase 9 — Workshop, Stations & Starter Modules (`phase9_workshop`)
- [x] `base_workbench` — Workshop workbench (`Socket_WorkItem_01`)
- [x] `mod_tool_hammer` — Claw hammer (field tool)
- [x] `mod_tool_screwdriver` — Flathead screwdriver (field tool)
- [~] `base_tablesaw` — Cabinet table saw (`Socket_WorkItem_01`)
- [~] `base_tool_chest` — Rolling 3-drawer tool chest
- [~] `base_garage_lift` — Two-post vehicle lift
- [~] `mod_tool_wrench` — Combination wrench
- [~] `mod_tool_drill` — Cordless power drill
- [~] `mod_floor_jack` — Hydraulic floor jack

---

## Phase 10 — Architecture: Walls, Windows, Beams & Trim (`arch`)

### Walls & Partitions (10/10 Done)
- [x] `base_wall_drywall_flat` — Smooth drywall (paint/wallpaper base)
- [x] `base_wall_shiplap_horiz` — Horizontal shiplap
- [x] `base_wall_board_batten` — Vertical board-and-batten
- [x] `base_wall_brick_exposed` — Exposed brick
- [x] `base_wall_stone_stacked` — Stacked fieldstone
- [x] `base_wall_half_pony` — Half-height pony wall (`Socket_ItemPlace_01`)
- [x] `base_wall_slat_wood` — Acoustic wood-slat accent wall
- [x] `base_wall_arch_opening` — Arched pass-through doorway (`3.3 × 7.0 ft`)
- [x] `base_wall_corner_post` — Chamfered corner column
- [x] `base_wall_partition_glass` — Interior black-steel glass divider

### Windows (7/7 Done — All 6 Glass Swatches Wired)
- [x] `base_win_single_hung` — Single-hung sliding window (`Slide_Sash`)
- [x] `base_win_casement` — Outward-hinged casement (`Door_Leaf_Sash`)
- [x] `base_win_picture_fixed` — Large fixed picture window
- [x] `base_win_bay_3panel` — 8 ft 3-panel bay window (`Socket_Seat_01`)
- [x] `base_win_arched_transom` — Half-round arched transom
- [x] `base_win_awning_high` — Top-hinged awning window (`Lid_Hinge_Sash`)
- [x] `base_win_mullion_grid` — Divided-light colonial grid window

### Overhead Beams & Brackets (8/8 Done)
- [x] `base_beam_box` — Hollow/solid box timber beam (4 ft / 8 ft)
- [x] `base_beam_i_steel` — Structural steel I-beam
- [x] `base_beam_truss_gable` — Exposed wood gable truss
- [x] `base_beam_round_log` — Rustic peeled-log ceiling beam
- [x] `base_beam_glulam_arched` — Arched laminated wood beam
- [x] `mod_beam_bracket_iron_t` — Bolted iron T-plate gusset
- [x] `mod_beam_bracket_u_strap` — Hammered iron U-strap hanger
- [x] `mod_beam_bracket_l_corner` — Heavy L-angle corner brace

### Interior & Exterior Trim (12/12 Done)
- [x] `mod_trim_baseboard_colonial` / `mod_trim_baseboard_modern` / `mod_trim_baseboard_craftsman`
- [x] `mod_trim_crown_cove` / `mod_trim_crown_stepped` / `mod_trim_crown_dentil`
- [x] `mod_trim_chair_rail_bevel` / `mod_trim_chair_rail_bullnose` / `mod_trim_chair_rail_flat`
- [x] `mod_trim_casing_colonial` / `mod_trim_casing_craftsman` / `mod_trim_casing_minimal`

---

## Phase 13 — Interior Wall Decor & Electrical (`phase13_wall_decor` — 20/20 Done)
- [x] **Paintings (4):** `decor_painting_sm`, `decor_painting_md`, `decor_painting_lg`, `decor_painting_triptych`
- [x] **Mirrors (3):** `decor_mirror_round`, `decor_mirror_arched`, `decor_mirror_full`
- [x] **Shelves (3):** `decor_shelf_floating`, `decor_shelf_bracket`, `decor_shelf_cubby`
- [x] **Clocks (2):** `decor_clock_modern`, `decor_clock_pendulum`
- [x] **Sconces (3):** `decor_sconce_globe`, `decor_sconce_lantern`, `decor_sconce_picture_light`
- [x] **Specialty (2):** `decor_guitar_hanger`, `decor_tv_wall_55`
- [x] **Electrical (3):** `decor_switch_single_fancy`, `decor_switch_double_fancy`, `decor_outlet_duplex_fancy`

---

## Phase 11 — Modular Guitars (`phase11_guitars`)

### Bodies (9/9 Styles Done)
- [~] `base_guitar_body` — Double-cutaway solid body (S-style)
- [x] `base_guitar_body_t` — Single-cutaway slab (T-style)
- [x] `base_guitar_body_lp` — Carved-top single-cutaway (LP-style)
- [x] `base_guitar_body_offset` — Asymmetric offset (JM/JG-style)
- [x] `base_guitar_body_superstrat` — Pointed high-access double-cutaway
- [x] `base_guitar_body_semi_hollow` — Thin-line semi-hollow w/ F-holes
- [x] `base_guitar_body_hollow_archtop` — Deep hollow archtop jazz box
- [x] `base_guitar_body_acoustic_dread` — Dreadnought acoustic
- [x] `base_guitar_body_acoustic_parlor` — Compact parlor/OM acoustic

### Necks (8/8 Styles Done)
- [~] `mod_guitar_neck_maple` — 6-in-line maple fretboard
- [~] `mod_guitar_neck_rosewood` — Reverse 6-in-line ebony fretboard
- [x] `mod_guitar_neck_3x3_rosewood` — 3+3 angled rosewood
- [x] `mod_guitar_neck_4x2_maple` — 4+2 roasted maple
- [x] `mod_guitar_neck_headless` — Headless string-lock neck
- [x] `mod_guitar_neck_7string` — Wide 7-string extended-range
- [x] `mod_guitar_neck_baritone` — Long-scale baritone
- [x] `mod_guitar_neck_classical` — Wide slotted-headstock nylon neck

### Pickups, Bridges & Strings (13/13 Styles Done)
- [~] `mod_guitar_pickup_humbucker` / `mod_guitar_pickup_single`
- [x] `mod_guitar_pickup_p90` / `mod_guitar_pickup_active` / `mod_guitar_pickup_piezo`
- [x] `mod_guitar_bridge_hardtail` / `mod_guitar_bridge_trem_2pt` / `mod_guitar_bridge_floyd` / `mod_guitar_bridge_tuneomatic`
- [x] `mod_strings_nickel_light` / `mod_strings_flatwound` / `mod_strings_bronze` / `mod_strings_nylon`

---

## Phase 12 — Modular Vehicles & Lighting (`phase12_vehicles`)

### Chassis, Powertrain & Wheels (13/13 Done)
- [~] `base_chassis_truck` — Ladder-frame truck/SUV chassis
- [x] `base_chassis_car_sedan` / `base_chassis_van`
- [~] `mod_truck_engine_v8` / `mod_truck_transmission`
- [x] `mod_engine_inline4` / `mod_engine_ev_dual` / `mod_trans_manual_6spd` / `mod_trans_transfer_4wd`
- [~] `mod_wheel_offroad` / `mod_wheel_street`
- [x] `mod_wheel_steelie_work` / `mod_wheel_classic_mesh`

### Cabs, Beds & Rear Shells (8/8 Done)
- [~] `mod_truck_cab_crew` / `mod_truck_bed_short` / `mod_suv_rear_shell`
- [x] `mod_truck_cab_regular` / `mod_truck_cab_extended` / `mod_truck_bed_long` / `mod_truck_bed_flatbed` / `mod_suv_rear_canopy`

### Vehicle Lighting (12/12 Styles Done)
- [~] `mod_truck_headlights_led` — Truck LED headlight set
- [x] `mod_light_truck_halogen_dual` / `mod_light_truck_projector_black`
- [x] `mod_light_car_sedan_sleek` / `mod_light_car_round_classic` / `mod_light_car_popup`
- [x] `mod_light_suv_matrix` / `mod_light_suv_fog_bumper` / `mod_light_roof_lightbar`
- [x] `mod_taillight_truck_blade` / `mod_taillight_car_bar` / `mod_taillight_suv_wrap`

---

## Live Swatch Palettes (`src/data/materials/buildSwatches.ts` — Zero Extra `.glb`s)
- [x] **Wall Paints (8)** | **Wallpapers (4)** | **Siding (5)** | **Beam/Trim (4)** | **Window Glass (6)** | **Art Prints (4)**
- [x] **Faceplate & Frame Swatches (6):** Aged Brass, Matte Black, Brushed Nickel, Antique Copper, Cream Porcelain, Dark Walnut
