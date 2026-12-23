# Game-feel math: measure, score, optimize, gate

The test bot (`scripts/bot/run-scenario.mjs`, `window.__bot`) is the measuring instrument. Every
game-feel change follows one loop, and no step is judged by eye alone:

```
bot scenarios -> metrics (numbers) -> objective score -> optimizer proposes new tuning -> bot re-measures
             -> gate: no metric regresses past its band -> commit the tuning JSON
```

* **Tunables live in data**, one JSON per system (`assets/tuning/movement.json`, `camera.json`, ...),
  never as literals in code (rule A4). The optimizer edits only those files.
* **Optimizer: Bayesian optimization** (Gaussian-process surrogate + expected improvement). A bot run
  costs minutes, so we can afford tens of evaluations, not thousands. BO is the standard method for
  few, expensive, noisy evaluations. Each trial runs 3 times and the median is used, to cut noise.
* **Several goals at once.** Keep the Pareto front of the metrics, then choose with owner-approved
  weights. A gate band never loosens for a single case (A5).

## 1. Avatar movement (fluid + physical)

The code today smooths with `damp(k, dt) = 1 - exp(-k dt)`. That is first-order exponential
smoothing: position stays continuous, but acceleration jumps the moment a key is pressed, and
players feel that jump as stiffness.

**Change:** drive velocity, facing and crouch blend with a **critically damped spring** (second
order, damping ratio 1):

```
a = w^2 (target - x) - 2 w v        (closed-form step: x, v stay C1-continuous; no overshoot)
```

Tunables: `w_accel`, `w_decel` (stopping is faster than starting), `w_turn`, and a turn-rate limit.
Gait is driven by physics, not fixed clips:

* **Stride and cadence from the Froude number** `Fr = v^2 / (g L)` (L = leg length): walk while
  Fr < 0.5, run above it. Animation playback rate = v / stride length, so feet do not slide.
* **Lean into acceleration:** `lean = atan(a_horizontal / g)`, clamped to about 12 degrees.
* **Jumps follow ballistics** with the same g as the physics world (28 ft/s^2 today). Apex height
  and air time are measured and banded.
* **Feet on slopes:** two-bone IK plants each foot on the ground under it, and the pelvis drops by
  the lower foot's offset.

**Bot metrics:** RMS jerk (lower is better), peak acceleration (must stay within human range),
foot-slide speed while a foot is planted (about 0), time to reach 90% of speed, stopping distance,
heading overshoot (0 with critical damping), path deviation on `walkTo`.

## 2. Camera flow (immersion)

* Position, yaw, pitch and distance each use their own critically damped spring (`w` per channel).
  The camera never snaps, and pans ease in and out on their own.
* **Look-ahead:** the focus point leads the avatar by `k * velocity`, so the player sees where they
  are going.
* **Collision:** a sphere cast from focus to camera. If it hits, pull in fast and ease back slowly
  (asymmetric `w`) to avoid pumping in tight rooms.
* **Speed feel:** field of view widens slightly with speed, `fov = fov0 + c * v / v_run`.
* **Comfort limits:** angular velocity under about 90 deg/s, no roll (dutch angle), avatar kept
  near a rule-of-thirds point.

**Bot metrics:** camera angular jerk, occlusion rate (share of frames with the avatar hidden),
framing error (distance of the avatar from the target screen point), wall-clip frames (0), and
settle time after a turn.

## 3. Houses: unique *and* best (quality-diversity)

Use **MAP-Elites** (a quality-diversity search):

* **Hard constraints** = `house.issues() == []` (code, fit, swings, egress and so on). A plan that
  fails them is never kept.
* **Quality** = a weighted score: light, circulation length, kitchen triangle, storage, room
  proportions, depth-audit pass rate of the furnishings.
* **Diversity grid (behaviour descriptors):** footprint area x layout type (linear, L, courtyard,
  split) x era/style x roof form. Each cell keeps only its best plan, so the result is many
  distinct homes, each the best of its kind. It never collapses to one "optimal" house.
* **Novelty check** for new demo houses: the distance in feature space (room-adjacency graph,
  aspect ratio, window rhythm, palette) to every existing house must exceed a band.

Generation uses the existing `house.py` format, so every plan already feeds the factories,
assembler, inspector and bot.

## 4. Gates (bot rule, proposal OVR-006 against A1)

The bot only measures. Tuning changes are committed only when the score improves and no metric
leaves its band, with result.json files and screenshots kept as evidence.

## 5. Avatar tailor (every character unique, fitted, fair)

A `tailor` factory plus grader for every character asset (bodies, hair, clothes, shoes, accessories).

* **Style band (original, not copied).** The target is a soft, chunky, high-detail toon look: big
  readable head-to-body ratio (about 1:3 to 1:4), rounded silhouettes, smooth shading, clean OKLCH
  palettes. The grader measures proportions, smooth ratio, texture resolution, palette saturation
  and value, silhouette readability (outline area at thumbnail size) and the poly budget. Style is
  matched in general terms only. A look-signature denylist (in the spirit of the brand denylist)
  rejects any combination that reads as a known character, and logos or brand marks are never used (L2).
* **Clothes are tailored, not stretched.** Garments come from 2D pattern pieces sized to each
  body's measurements (chest, waist, hip, inseam, foot length), the way a tailor drafts them, then
  pass a **fit gate**: zero body penetration (signed-distance test), gap under 0.4 in, and no clipping
  across the pose set. Shoes are built on the foot's last (its foot-shaped form) with sole contact on
  the ground. Every garment must fit every body type: a 100% fit-coverage matrix, never "this size only".
* **Unique.** Each character has a feature vector (body parameters, OKLab palette, garment and
  accessory set, hair). The nearest-neighbour distance to every other character must exceed a band,
  and MAP-Elites fills a style grid so variety stays wide.
* **No bias or stereotypes.** Items carry no gender, ethnicity or age labels. Clothes, hair and
  accessories are sampled independently of body shape and skin tone, and the grader *measures* that
  independence: the mutual information between item choices and body or skin parameters must stay
  near 0. It also checks that the skin-tone and body-shape range is covered evenly. A distribution
  that drifts fails the build like any other gate.

## 6. Fix waves (batch the fixing, not just the testing)

Testing and fixing run as waves, so one fix pass closes many items:

1. **Test wave:** run every scenario with `--parallel 6 --prod`. The thermal guard pauses new
   scenarios when the CPU passes 85 C or the GPU hot spot passes 95 C, resumes below 75/85, and stops
   at 90/105 (it needs LibreHardwareMonitor running). With no sensor, the fps watch flags throttling.
2. **Cluster:** `.work/bot/summary.json` groups failures by signature (step type + message shape
   with numbers masked + factory). Twenty failures usually come from 2-3 causes.
3. **Fix wave:** fix the top clusters at the cause (the factory, a shared kit or a tuning file; G1),
   one fix per cluster, then do ONE batch rebuild (`p12 workers --run`).
4. **Re-test only what failed:** `--rerun-failed` reruns just the scenarios that failed last time.
   Anything still failing goes to the next wave; Q4/K1 round limits apply per cluster, then park.

The fixer (AI or person) reads only the cluster table, not every log, which keeps token use flat
as the number of items grows.

## 7. Interface and camera direction (graded like everything else)

**Interface gates (bot, per game mode):** HUD coverage while walking <= 5% of the screen; <= 3 controls
visible in normal play; no idle text; every common action within <= 2 inputs; readable at 1080p with
WCAG AA contrast; context prompts appear only near their target. Pass needs before/after screenshots.

**Principles:** controls appear only in context; information lives in the world where possible
(sky, clock, sound); one radial menu (hold a key) replaces the toolbars; at most 3 always-on items
(objective line, context action, menu); everything fades after a few idle seconds; kid-sized targets,
one pop-up at a time, no menus inside menus.

**Camera direction:** interest scores (faced door, talking NPC, moving car, positioned sound) add a
small spring-smoothed bias toward the top target, and player input always wins within 0.1 s. Sounds
off screen get a short glance. Action presets (sit, door, drive, jump, build, talk) blend with the same
springs, with no cuts outside cutscenes. Framing: avatar near a third line, space ahead of motion,
small field-of-view widening with speed. Bot metrics: time for an interest point to come into frame,
avatar occlusion <= 2%, framing error, camera jerk, input override latency.

*Built (2026-12-23):* `src/engine/cameraInterest.ts` scores registered points (distance falloff, facing,
sounds always glance, timed fade) and the third-person look target leans toward the best one (35% of the
way, max 4 ft, spring omega 3.5); mouse or A/D input drops the lean with omega 40 and holds it off 1.6 s.
Look target leads motion by 0.22 s of velocity (max 2.5 ft); FOV widens 0.3 deg per ft/s (max +5) around 46.
Sources today: house and tile doors in range; `setInterest` / `pingSound` for NPCs, traffic and positioned
sounds as they land. Tuning in `src/data/tuning/camera.json`. Bot: `interest_camera` scenario (glance
1.8 ft in 0.45 s, A press drops it to 0 within 120 ms, run adds 1.5 ft lead and FOV 48); feel 6-run
medians unchanged, turn camera jerk -12%.
*Action presets (2026-12-23):* `src/engine/actionCamera.ts` - walk, sit (0.8x, low, level), door (0.85x,
1.4 s after a toggle), jump (1.12x, higher, +2 deg), build (1.25x, overview, looks down), talk (0.72x, close
shoulder, -4 deg; `triggerAction('talk', ms)` for conversations). Priority talk > door > sit > build > jump >
walk; every value springs at preset_omega 4.5 (no cuts); driving keeps its chase camera. Bot `action_camera`
PASS (entering build peaks 18 deg/s camera turn).

## Build order

1. Bot `measure` step: samples per-frame avatar and camera state and computes the metrics above
   (baseline numbers).
2. Move movement and camera constants into `assets/tuning/*.json`.
3. Replace first-order `damp` with critically damped springs (movement, then camera) and compare
   against the baseline.
4. Gait (Froude stride, lean), foot IK.
5. BO tuning loop over the tuning files.
6. MAP-Elites house generator over `house.py`.
7. Interface gates + contextual HUD + radial menu, then interest-point and action cameras (owner: before grass).
8. Real terrain (Huntsville, Big Spring Park) -> grass system -> civil factories -> walkways.
9. Tailor factory: pattern-drafted garments + fit gate, then the style, uniqueness and fairness graders.
