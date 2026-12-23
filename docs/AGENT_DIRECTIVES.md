# Agent Directives (owner standing orders)

Every agent (Claude Code, Antigravity, Gemini, Codex, any other) reads this file at the start of every build and every
conversation in this repo, along with [FACTORY_RULES.md](FACTORY_RULES.md). Set by the owner on 2026-12-23.

**Precedence.** The owner's request in the conversation comes first, then the locked rules (L1-L5, K1-K4), then
`assets/factory/rules.json` / FACTORY_RULES.md, then this file. Where a directive below conflicts with an adopted rule,
the adopted rule applies until the linked proposal (`OVR-xxx`) is adopted through the 3-proof protocol
(`python scripts/p12.py rules list`). Never silently deviate in either direction.

**Status tags.**
- `[IN FORCE]`: already enforced in code. Keep it that way.
- `[PROPOSAL OVR-xxx]`: conflicts with an adopted rule. Follow it wherever the adopted rule allows, and prove it on builds.
- `[TODO]`: not built yet. Do not make anything that works against it, and build it when the work is scheduled.
- `[POST-DEMO]`: a roadmap system. Per the demo-only priority, build it only after the final audit and owner approval,
  unless the owner asks for it directly.

Every directive is a hard constraint anchored to the versioned manifest, never a suggestion.

---

## 1. Golden rules & asset safety

| Directive | Status |
|---|---|
| Read-only snapshots: freeze saved builds and production assets as read-only snapshots pinned by manifest hash. | `[TODO]` |
| Never mutate tracked `build_*.py` files in place. A patched builder goes to `pending_review`, and a human promotes it. | `[PROPOSAL OVR-008]` (vs P2/P3: today `auto_build_loop.py` replaces the tracked script after an LLM patch passes) |
| External quarantine: stage all generated assets and `pending_review` outputs strictly **outside** the main repository. | `[PROPOSAL OVR-009]` (vs P3: today they are staged in the git-ignored `.work/`) |
| Contract centralization: route Blender operations through `blender/scripts/_shared/phase12_contract.py`: `reset_scene()`, `ensure_principled_material(mat)` (type-based `OUTPUT_MATERIAL`/`BSDF_PRINCIPLED` lookups), `add_empty()`, `add_beveled_box()`, `parent_to()`, RNA-filtered `export_glb()`. | `[IN FORCE]`: all six. `ensure_principled_material`, `export_glb` and `reset_scene_53` are defined in the contract. `reset_scene`, `add_empty`, `add_beveled_box` and `parent_to` are the tested `hb_helpers` primitives the contract re-exports (verified in headless Blender 5.3.1 on 2026-12-23). Check: `tests/test_phase12_pipeline.py` `Directives.test_contract_exposes_helpers_and_type_based_shader_lookup` |
| Banned glTF kwargs: static lint forbids `export_selected`, `export_all`, `export_mesh_type`. | `[IN FORCE]` (`FORBIDDEN_GLTF_KWARGS` in the contract, `BANNED_GLTF_KWARGS` in the loop). Checks: `tests/test_phase12_pipeline.py` `StaticChecks.test_no_banned_blender_apis`, `PureLogic.test_llm_patch_validation` |

**Verification record (2026-12-23).** The vehicle gate ledger `assets/plant/vehicle_gate_ledger.json` pins each gated vehicle's GLB, class spec and gate script by sha256. All 5 gated vehicles (`car_hatchback_5door`, `car_pickup_crewcab`, `car_sedan_4door`, `car_wagon`, `veh_sedan_reference`) were re-gated after `vehicle_gate_bl.py` gained `disable_bone_shape=True`. All 5 passed with 0 fails, and the ledger gate hash is now `57bf396bd521792f`. Check: `tests/test_vehicle_gate.py`. This partly covers the read-only snapshot item above, for gated vehicles only.

## 2. HITL approval & sandbox loop

| Directive | Status |
|---|---|
| `auto_build_loop.py` retries run only in `.work/attempts/<asset_id>/attempt_N.py`. | `[IN FORCE]`. Checks: `tests/test_phase12_pipeline.py` `Directives.test_qa_failure_is_never_llm_patched` (writes `attempt_1/`, never `attempt_2/`), `BlenderSmoke.test_single_asset_export_and_qa_report` (needs Blender) |
| `rc != 0` (crash): eligible for a `qwen2.5-coder:7b` patch. | `[IN FORCE]`. Check: `tests/test_phase12_pipeline.py` `Directives.test_build_error_is_eligible_for_llm_patch` |
| `rc == 0` with a QA or coverage failure: record bbox/camera diagnostics and fresh renders. Never auto-patch it as a crash. | `[IN FORCE]`. Check: `tests/test_phase12_pipeline.py` `Directives.test_qa_failure_is_never_llm_patched` (mutation-checked on 2026-12-23: fails if the QA path calls the patcher) |
| Promotion gate: export versioned, read-only approved manifests, and promote new slot assets only when `rc == 0` AND `qa_approved == True` AND HITL approval is granted. | `[PROPOSAL OVR-010]` (vs P3: today rc + QA are enough. HITL is practised for vehicles but not enforced in code) |

## 3. Visual pipeline & legacy refactoring

| Directive | Status |
|---|---|
| Golden-frame lock: lock reference proportions, lighting and curve fidelity before the upscaling/normal/depth passes. | `[TODO]` |
| Fit parametric primitives to intermediate maps. Use world-space normals, slope-based blending, modular vehicle rig snapping, and hybrid lighting (baked static lightmaps + deferred dynamic vehicle lights + SSR). | `[POST-DEMO]` |
| Strangler-fig migration: route legacy loaders through an Asset Resolver Proxy to the slot registry. Roll out Weapons/Accessories, then Outfit/Armor, before the Base Body Rig, behind feature flags. Retire legacy loaders only after parity is shown and rollback tags exist. | `[POST-DEMO]` |
| Scene & state cleanup: archive dead scripts, duplicate prefabs and unused textures. Decouple static state machines from NPC logic. Standardize traffic and lane rules. Support tiered inventory containers (totes, carts, pockets, cargo). Separate persistent simulation state from active render actors. | `[POST-DEMO]` (archiving dead files may be done when it touches a demo task) |

## 4. Companion, AI & streaming systems

| Directive | Status |
|---|---|
| Companion & reflection: avatar split/merge state handoff, mirror-reflection clone anchors, cooperative dual-action input buffering, synchronized voice/lip-sync turn-taking, persistent memory across scene loads, persona/rule-based filtering. | `[POST-DEMO]` |
| Autonomous AI: utility-based AI, GOAP hooks, meta-learning, RL training/eval/checkpoint promotion, decision-tree self-auditing, procedural optimization (pacing, balance, frame time). | `[POST-DEMO]` |
| World streaming: partition the world into grid/octree cells with async/hysteresis streaming buffers and persistent vehicle/aircraft state. | `[POST-DEMO]` |

## 5. Save, testing & performance

| Directive | Status |
|---|---|
| Hybrid saves: deterministic seed reconstruction + delta-state runtime diffs, with generator versions, manifest hashes and schema version headers. | `[POST-DEMO]` |
| Testing & hygiene: isolate QA/dev runs in ephemeral sandbox namespaces. Auto-prune temp saves, logs and artifacts. Run manifest-backed migrations on production promotion. | `[TODO]` |
| Optimization & CI gates: deterministic assertions, pre-crease symmetry checks, CI manifest schema/hash checks, NPC soak tests, streaming boundary tests, batch parallel generation, LOD/deferred draw caps, container memory profiling, distance-based tick throttling, texture compression/atlasing, debug-bloat stripping. | `[TODO]` for deterministic assertions, symmetry checks and manifest schema/hash checks (partly covered by `p12 check`). `[POST-DEMO]` for the rest |

---

## How agents apply this

1. At the start of a task, read this file and note which directives the task touches.
2. Never write code that breaks an `[IN FORCE]` directive.
3. For a `[PROPOSAL]` directive, use the directive's way on the build where the adopted rule allows it, then record the
   result with `python scripts/p12.py rules prove <OVR-id> --asset <id> --before <n> --after <n>` (or `disprove`).
4. In the task report (P6), list every directive the task touched and its status.
5. When a `[TODO]` item gets built, change its tag here to `[IN FORCE]` and name the file that enforces it.
