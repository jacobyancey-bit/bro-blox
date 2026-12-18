# Hearth & Beam — Drop-In 3D Models (.glb) & PBR Textures Guide

You can replace any blocky furniture, car, tree, or texture with real sculpted 3D models and 1K/2K PBR textures!

## 1. Dropping In `.glb` 3D Models (Instant Smooth Graphics)
Download any free `.glb` models from:
- **Kenney.nl** (Furniture Kit, Car Kit, Nature Kit)
- **Quaternius.com** (Cute Characters, Stylized Nature, Modern Furniture)
- **Poly.pizza** (searchable free `.glb` library)

### Option A: Drag-and-Drop or Click "Import .glb" in the Game!
Click **Import .glb** in the top bar (or drag any `.glb` file straight onto the game window) to place custom 3D models into your house immediately.

### Option B: Permanently Override Built-In Models
1. Drop your `.glb` file into `public/models/` (for example: `public/models/sofa.glb` or `public/models/pickup.glb`).
2. Register it in `public/models/manifest.json`:
```json
{
  "overrides": {
    "sofa": { "url": "/models/sofa.glb", "targetHeightFt": 3.0 },
    "pickup": { "url": "/models/pickup.glb", "targetHeightFt": 5.2 },
    "hatchback": { "url": "/models/hatchback.glb", "targetHeightFt": 4.5 },
    "tree": { "url": "/models/tree.glb", "targetHeightFt": 14.0 },
    "bed": { "url": "/models/bed.glb", "targetHeightFt": 3.2 },
    "fireplace": { "url": "/models/fireplace.glb", "targetHeightFt": 7.5 }
  },
  "customDecor": [
    { "id": "piano", "name": "Grand Piano", "url": "/models/piano.glb", "targetHeightFt": 3.6 }
  ]
}
```
Supported override keys: `sofa`, `fireplace`, `tvconsole`, `mirror`, `rug`, `table`, `lamp`, `counter`, `fridge`, `stove`, `dining`, `bed`, `desk`, `bookshelf`, `rocker`, `planter`, `plant`, `patiolight`, `pickup`, `hatchback`, `tree`.

---

## 2. Dropping In 1K / 2K PBR Textures (AmbientCG / Poly Haven)
1. Download any free CC0 PBR texture set (e.g., `WoodFloor041`, `Siding005`, `RoofingTiles012`, `Grass004`, `Concrete034`) from **ambientcg.com** or **polyhaven.com**.
2. Copy the `.jpg` files into `public/textures/`.
3. Register the slots in `public/textures/manifest.json`:
```json
{
  "slots": {
    "hardwood": {
      "color": "/textures/hardwood_color.jpg",
      "normal": "/textures/hardwood_normal.jpg",
      "roughness": "/textures/hardwood_roughness.jpg",
      "repeat": [4, 4]
    },
    "clapboard": {
      "color": "/textures/siding_color.jpg",
      "normal": "/textures/siding_normal.jpg",
      "repeat": [2, 2]
    },
    "shingle": {
      "color": "/textures/shingle_color.jpg",
      "normal": "/textures/shingle_normal.jpg",
      "repeat": [4, 4]
    },
    "lawn": {
      "color": "/textures/grass_color.jpg",
      "normal": "/textures/grass_normal.jpg",
      "repeat": [24, 24]
    },
    "concrete": {
      "color": "/textures/concrete_color.jpg",
      "normal": "/textures/concrete_normal.jpg",
      "repeat": [5, 5]
    }
  }
}
```
Supported texture slots: `hardwood`, `lumber`, `osb`, `clapboard`, `shingle`, `concrete`, `lawn`.
