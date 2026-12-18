# Hearth & Beam — QA Test Save Fixtures

Drop custom exported `.json` test saves into this folder (`public/test-saves/`) to replay any exact game state end-to-end without playing through earlier phases.

## 1. Load via URL (Fastest for Browser Testing Agents)
- Built-in fixture: `http://localhost:5173/?testSave=<fixture-id>`
- Custom JSON file in this folder: `http://localhost:5173/?testSave=/test-saves/my-case.json`
- Restore the player's real save immediately: `http://localhost:5173/?restoreRealSave=1`

## 2. Load via Console / Automation API (`window.__hbTest`)
```js
window.__hbTest.list();                              // List all built-in fixture IDs
window.__hbTest.load('builder-mode-furnished');      // Auto-backs up real save, loads fixture & reloads
await window.__hbTest.loadFile('my-case.json');      // Loads public/test-saves/my-case.json
window.__hbTest.exportSave('my-case', 'My Case');    // Snapshots current state as JSON
window.__hbTest.restoreRealSave();                   // Restores real save & deletes backup key
```

## 3. Built-in Fixture IDs
| Fixture ID | What It Sets Up |
|---|---|
| `fresh-starter` | Day-1 bare-framed cottage, Tutorial Step 1/5, Phase 1/6, 150 ★, starter pallet stock |
| `phase2-roof-ready` | Tutorial done, Phase 1 claimed (walls sheathed & sided), 2 shingle bundles on pallet |
| `phase3-interior-ready` | Shell & roof complete, exact 4 Insulation + 18 Drywall on pallet |
| `phase4-paint-ready` | Insulated & drywalled, 4 Joint Mud + 4 Primer on pallet |
| `phase5-furnish-clean` | Finished painted home with empty floor (zero overlaps), 1,200 ★ + furniture/wall fixtures in storage |
| `builder-mode-furnished` | Cleanly furnished home (Table+Cake, Sofa, Daybed, Desk+Chair, Bookshelf, Stove, Fridge, Toilet), pickup unlocked |
| `character-studio-rich` | Finished home, 2,500 ★, sculpted `Casual_Female` avatar ready for Character Studio & Boutique tests |
| `storm-weather-test` | Bare-framed cottage in Winter during an active Storm (`calmWeather: false`), 800 ★ + tarps |
| `endgame-town-sandbox` | All 4 streets unlocked, Creative Mode ON, all vehicles owned, 5,000 ★ |

## 4. Safety Guarantee
- Loading any test save automatically backs up the real player's session into `hearth_and_beam_real_save_backup_v1` **once** (switching across multiple test fixtures never overwrites that backup).
- Custom saved builds (`hearth_and_beam_saved_builds_v1`) are **never modified or cleared** by test saves.
- Press **`Ctrl + Shift + T`** in-game to open the QA Test Save Switcher modal anytime.
