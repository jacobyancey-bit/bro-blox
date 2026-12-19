/**
 * Master Asset Catalog for Hearth & Beam.
 * Covers every file and pack folder under public/ (packs/*, audio/*, textures/*, models/*, terrain/*)
 * with verified licences, authors, and source URLs.
 *
 * Enforced by src/engine/__tests__/assetCatalogAudit.test.ts:
 *  - Every file under public/ must match a catalog entry (file or pack folder).
 *  - Every asset URL referenced in src/ must map to a catalog entry.
 *  - Every third-party catalog entry must appear in CREDITS.md by name and sourceUrl.
 */

export type CatalogLicence = 'CC0-1.0' | 'Royalty-Free-Sonniss' | 'Project-Original';

export interface CatalogAsset {
  id: string;
  /** Display name, as it appears in CREDITS.md */
  name: string;
  kind: 'hdri' | 'texture' | 'model' | 'pack' | 'audio' | 'data';
  /** Served path (file) or folder (pack/audio/data), relative to public/ */
  path: string;
  author: string;
  licence: CatalogLicence;
  /** Where we downloaded it from (https:// for third-party; 'local' for project-generated) */
  sourceUrl: string;
  /** The author's original page, when different from sourceUrl */
  originalUrl?: string;
  /** Triangle count measured from the file (terrain GLB models only) */
  triangles?: number;
  /** Build-order step that wires it in */
  usedInStep: number;
  notes?: string;
}

export const TERRAIN_ASSET_CATALOG: CatalogAsset[] = [
  // --- Sky HDRIs (lighting & reflections only; the visible sky is a gradient dome) ---
  {
    id: 'sky-day',
    name: 'Quarry 04 (Pure Sky)',
    kind: 'hdri',
    path: 'terrain/textures/sky/sky_day_quarry_04_1k.hdr',
    author: 'Jarod Guest, Sergej Majboroda (Poly Haven)',
    licence: 'CC0-1.0',
    sourceUrl: 'https://3dvalley.com/hdri?asset=ph%3Aquarry_04_puresky',
    originalUrl: 'https://polyhaven.com/a/quarry_04_puresky',
    usedInStep: 2,
    notes: '1K RGBE .hdr: ktx create cannot encode HDR, and 1K is enough for image-based lighting.',
  },
  {
    id: 'sky-sunset',
    name: 'Qwantani Sunset (Pure Sky)',
    kind: 'hdri',
    path: 'terrain/textures/sky/sky_sunset_qwantani_1k.hdr',
    author: 'Greg Zaal, Jarod Guest (Poly Haven)',
    licence: 'CC0-1.0',
    sourceUrl: 'https://3dvalley.com/hdri?asset=ph%3Aqwantani_sunset_puresky',
    originalUrl: 'https://polyhaven.com/a/qwantani_sunset_puresky',
    usedInStep: 2,
  },
  {
    id: 'sky-night',
    name: 'Kloppenheim 02 (Pure Sky)',
    kind: 'hdri',
    path: 'terrain/textures/sky/sky_night_kloppenheim_02_1k.hdr',
    author: 'Greg Zaal, Jarod Guest (Poly Haven)',
    licence: 'CC0-1.0',
    sourceUrl: 'https://3dvalley.com/hdri?asset=ph%3Akloppenheim_02_puresky',
    originalUrl: 'https://polyhaven.com/a/kloppenheim_02_puresky',
    usedInStep: 2,
  },

  // --- Shoreline & forest-floor props ---
  {
    id: 'reeds-cattail',
    name: 'Waterplant C',
    kind: 'model',
    path: 'models/terrain/reeds_cattail_kaykit.glb',
    author: 'Kay Lousberg (KayKit)',
    licence: 'CC0-1.0',
    sourceUrl:
      'https://3dvalley.com/3d-models?asset=kk%3Amedieval-hexagon-pack.decoration.nature.waterplant_C',
    originalUrl: 'https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0',
    triangles: 338,
    usedInStep: 5,
    notes: 'Creek and cove banks. Embedded 16 KB palette PNG kept as-is.',
  },
  {
    id: 'fallen-log',
    name: 'Wood Log',
    kind: 'model',
    path: 'models/terrain/fallen_log_quaternius.glb',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://3dvalley.com/3d-models?asset=qt%3Aultimatenature.WoodLog',
    originalUrl: 'https://quaternius.com/packs/ultimatenature.html',
    triangles: 464,
    usedInStep: 5,
  },

  // --- Primary vegetation scatter packs ---
  {
    id: 'pack-kaykit-forest',
    name: 'KayKit Forest Nature Pack',
    kind: 'pack',
    path: 'packs/kaykit-forest',
    author: 'Kay Lousberg (KayKit)',
    licence: 'CC0-1.0',
    sourceUrl: 'https://kaylousberg.itch.io/kaykit-forest',
    usedInStep: 5,
    notes: 'Trees, bushes, grass clumps and 43 rocks/boulders.',
  },
  {
    id: 'pack-flo-bit-nature',
    name: 'Low Poly Nature Pack',
    kind: 'pack',
    path: 'packs/flo-bit-nature',
    author: 'flo-bit',
    licence: 'CC0-1.0',
    sourceUrl: 'https://github.com/flo-bit/low-poly-asset-packs/tree/main/nature-pack',
    originalUrl: 'https://flo-bit.itch.io/',
    usedInStep: 5,
    notes: 'v6 GLB seasonal tree variants, bushes, grass and clouds.',
  },
];

/** Complete catalog covering all remaining packs, audio, textures & project data under public/ */
export const EXTRA_PUBLIC_ASSETS: CatalogAsset[] = [
  // --- mint.gg free 3D model library (CC0 1.0 — https://mint.gg/free-3d-models) ---
  {
    id: 'model-hair-mint',
    name: 'mint.gg Free 3D Models: Hairstyles',
    kind: 'model',
    path: 'models/hair',
    author: 'mint.gg',
    licence: 'CC0-1.0',
    sourceUrl: 'https://mint.gg/free-3d-models',
    usedInStep: 1,
    notes:
      'Avatar 3D hairstyles (src/engine/hairModels.ts). Converted from the library FBX downloads by scripts/convert-mint-hair.mjs ' +
      '(mannequin removed, simplified to ~7k tris, positions + normals only): mint_bob ← bob-haircut, mint_short_shag ← low-poly-short-hairstyle, ' +
      'mint_spiky ← anime-boy-spiky-hairstyle, mint_long_layered ← long-female-hairstyle, mint_long_anime ← anime-girl-long-hairstyle, ' +
      'mint_twin_tails ← anime-girl-twin-tails-hairstyle.',
  },
  // --- Quaternius 3D Asset Packs (CC0 1.0 Public Domain — https://quaternius.com/) ---
  {
    id: 'pack-animals',
    name: 'Quaternius Low-Poly Animals Pack',
    kind: 'pack',
    path: 'packs/animals',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimateanimatedanimals.html',
    usedInStep: 1,
  },
  {
    id: 'pack-animals-animated',
    name: 'Quaternius Ultimate Animated Animals',
    kind: 'pack',
    path: 'packs/animals-animated',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimateanimatedanimals.html',
    usedInStep: 1,
  },
  {
    id: 'pack-animations',
    name: 'Quaternius Universal Animation Library',
    kind: 'pack',
    path: 'packs/animations',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/universalanimationlibrary.html',
    usedInStep: 1,
  },
  {
    id: 'pack-buildings',
    name: 'Quaternius Modular Buildings Pack',
    kind: 'pack',
    path: 'packs/buildings',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/buildings.html',
    usedInStep: 1,
  },
  {
    id: 'pack-cars',
    name: 'Quaternius Ultimate Stylized Cars',
    kind: 'pack',
    path: 'packs/cars',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/cars.html',
    usedInStep: 1,
  },
  {
    id: 'pack-characters',
    name: 'Quaternius Ultimate Animated Character Pack',
    kind: 'pack',
    path: 'packs/characters',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimatedanimatedcharacter.html',
    usedInStep: 1,
  },
  {
    id: 'pack-universal-characters',
    name: 'Quaternius Universal Base Characters',
    kind: 'pack',
    path: 'packs/universal-characters',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/universalbasecharacters.html',
    usedInStep: 1,
  },
  {
    id: 'pack-crops',
    name: 'Quaternius Nature Crops Pack',
    kind: 'pack',
    path: 'packs/crops',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimatecrops.html',
    usedInStep: 1,
  },
  {
    id: 'pack-fantasy-props',
    name: 'Quaternius Fantasy Props MegaKit',
    kind: 'pack',
    path: 'packs/fantasy-props',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/fantasypropsmegakit.html',
    usedInStep: 1,
  },
  {
    id: 'pack-farm',
    name: 'Quaternius Farm Buildings Pack',
    kind: 'pack',
    path: 'packs/farm',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/farmbuildings.html',
    usedInStep: 1,
  },
  {
    id: 'pack-fish',
    name: 'Quaternius Cute Fish Pack',
    kind: 'pack',
    path: 'packs/fish',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/cutefish.html',
    usedInStep: 1,
  },
  {
    id: 'pack-food',
    name: 'Quaternius Ultimate Food Pack',
    kind: 'pack',
    path: 'packs/food',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimatefood.html',
    usedInStep: 1,
  },
  {
    id: 'pack-furniture2',
    name: 'Quaternius Stylized Furniture Pack',
    kind: 'pack',
    path: 'packs/furniture2',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimatefurniture.html',
    usedInStep: 1,
  },
  {
    id: 'pack-furniture-classic',
    name: 'Quaternius Classic Furniture Pack',
    kind: 'pack',
    path: 'packs/furniture-classic',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/furniture.html',
    usedInStep: 1,
  },
  {
    id: 'pack-interior',
    name: 'Quaternius Ultimate Interior Pack',
    kind: 'pack',
    path: 'packs/interior',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimatehomeinterior.html',
    usedInStep: 1,
  },
  {
    id: 'pack-medieval-village',
    name: 'Quaternius Medieval Village MegaKit',
    kind: 'pack',
    path: 'packs/medieval-village',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/medievalvillagemegakit.html',
    usedInStep: 1,
  },
  {
    id: 'pack-nature',
    name: 'Quaternius Ultimate Nature Pack',
    kind: 'pack',
    path: 'packs/nature',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimatenature.html',
    usedInStep: 1,
  },
  {
    id: 'pack-nature-megakit',
    name: 'Quaternius Stylized Nature MegaKit',
    kind: 'pack',
    path: 'packs/nature-megakit',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/stylizednaturemegakit.html',
    usedInStep: 1,
  },
  {
    id: 'pack-pirate-cove',
    name: 'Quaternius Pirate Kit',
    kind: 'pack',
    path: 'packs/pirate-cove',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/piratekit.html',
    usedInStep: 1,
  },
  {
    id: 'pack-platformer',
    name: 'Quaternius Platformer Game Kit',
    kind: 'pack',
    path: 'packs/platformer',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimateplatformer.html',
    usedInStep: 1,
  },
  {
    id: 'pack-scifi-kit',
    name: 'Quaternius Ultimate Modular Sci-Fi Pack',
    kind: 'pack',
    path: 'packs/scifi-kit',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimatemodularscifi.html',
    usedInStep: 1,
  },
  {
    id: 'pack-ships',
    name: 'Quaternius Ships Pack',
    kind: 'pack',
    path: 'packs/ships',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ships.html',
    usedInStep: 1,
  },
  {
    id: 'pack-street',
    name: 'Quaternius Street Pack',
    kind: 'pack',
    path: 'packs/street',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/modularstreets.html',
    usedInStep: 1,
  },
  {
    id: 'pack-sushi',
    name: 'Quaternius Sushi Pack',
    kind: 'pack',
    path: 'packs/sushi',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/sushirestaurantkit.html',
    usedInStep: 1,
  },
  {
    id: 'pack-town-buildings',
    name: 'Quaternius Ultimate Textured Building Pack',
    kind: 'pack',
    path: 'packs/town-buildings',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/ultimatetexturedbuildings.html',
    usedInStep: 1,
  },
  {
    id: 'pack-transport',
    name: 'Quaternius Ultimate Transport Pack',
    kind: 'pack',
    path: 'packs/transport',
    author: 'Quaternius',
    licence: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/packs/publictransport.html',
    usedInStep: 1,
  },

  // --- Audio Packs ---
  {
    id: 'audio-kenney-impact',
    name: 'Impact Sounds',
    kind: 'audio',
    path: 'audio/kenney/impact',
    author: 'Kenney',
    licence: 'CC0-1.0',
    sourceUrl: 'https://kenney.nl/assets/impact-sounds',
    usedInStep: 1,
  },
  {
    id: 'audio-kenney-interface',
    name: 'Interface Sounds',
    kind: 'audio',
    path: 'audio/kenney/interface',
    author: 'Kenney',
    licence: 'CC0-1.0',
    sourceUrl: 'https://kenney.nl/assets/interface-sounds',
    usedInStep: 1,
  },
  {
    id: 'audio-kenney-jingles',
    name: 'Music Jingles',
    kind: 'audio',
    path: 'audio/kenney/jingles',
    author: 'Kenney',
    licence: 'CC0-1.0',
    sourceUrl: 'https://kenney.nl/assets/music-jingles',
    usedInStep: 1,
  },
  {
    id: 'audio-kenney-rpg',
    name: 'RPG Audio',
    kind: 'audio',
    path: 'audio/kenney/rpg',
    author: 'Kenney',
    licence: 'CC0-1.0',
    sourceUrl: 'https://kenney.nl/assets/rpg-audio',
    usedInStep: 1,
  },
  {
    id: 'audio-sonniss',
    name: 'GDC Game Audio Bundles (Curated Ambience & Foley)',
    kind: 'audio',
    path: 'audio/sonniss',
    author: 'Sonniss & Contributing Sound Designers',
    licence: 'Royalty-Free-Sonniss',
    sourceUrl: 'https://sonniss.com/gameaudiogdc',
    usedInStep: 1,
    notes: 'Royalty-free commercial game use (no standalone redistribution or AI/ML training).',
  },

  // --- Project-Generated Terrain Maps, Manifests & Guides ---
  {
    id: 'data-terrain-baked',
    name: 'Maple Creek Baked Heightmap & Splat Data',
    kind: 'data',
    path: 'terrain/maple_creek',
    author: 'Hearth & Beam',
    licence: 'Project-Original',
    sourceUrl: 'local',
    usedInStep: 1,
    notes: 'Covers maple_creek.json, maple_creek_height.png, and maple_creek_splat.png.',
  },
  {
    id: 'data-models-manifest',
    name: 'Models Override Manifest',
    kind: 'data',
    path: 'models/manifest.json',
    author: 'Hearth & Beam',
    licence: 'Project-Original',
    sourceUrl: 'local',
    usedInStep: 1,
  },
  {
    id: 'data-textures-manifest',
    name: 'Textures PBR Manifest',
    kind: 'data',
    path: 'textures/manifest.json',
    author: 'Hearth & Beam',
    licence: 'Project-Original',
    sourceUrl: 'local',
    usedInStep: 1,
  },
  {
    id: 'data-textures-generated',
    name: 'Hearth & Beam Procedural PBR & Atmosphere Textures',
    kind: 'data',
    path: 'textures',
    author: 'Hearth & Beam',
    licence: 'Project-Original',
    sourceUrl: 'local',
    usedInStep: 1,
    notes: 'Project-authored seamless PBR textures, sky stars/moon, weather sprites & water normal maps.',
  },
  {
    id: 'data-music-readme',
    name: 'Custom MP3 Music Folder Guide',
    kind: 'data',
    path: 'music',
    author: 'Hearth & Beam',
    licence: 'Project-Original',
    sourceUrl: 'local',
    usedInStep: 1,
  },
  {
    id: 'data-test-saves',
    name: 'QA Test Save Fixtures Guide',
    kind: 'data',
    path: 'test-saves',
    author: 'Hearth & Beam',
    licence: 'Project-Original',
    sourceUrl: 'local',
    usedInStep: 1,
  },
  {
    id: 'data-asset-guide',
    name: 'Public Asset Guide',
    kind: 'data',
    path: 'ASSET_GUIDE.md',
    author: 'Hearth & Beam',
    licence: 'Project-Original',
    sourceUrl: 'local',
    usedInStep: 1,
  },
];

export const PUBLIC_ASSET_CATALOG: CatalogAsset[] = [
  ...TERRAIN_ASSET_CATALOG,
  ...EXTRA_PUBLIC_ASSETS,
];

/** Matches a path relative to public/ (e.g. 'packs/cars/Taxi.obj' or 'terrain/maple_creek_height.png') to a catalog entry. */
export function findCatalogEntryForPublicPath(relPath: string): CatalogAsset | undefined {
  const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  // Exact file match first
  const exact = PUBLIC_ASSET_CATALOG.find((a) => a.path === norm);
  if (exact) return exact;
  // Prefix match for pack/audio/data folders (prefer longest matching path)
  let best: CatalogAsset | undefined;
  for (const a of PUBLIC_ASSET_CATALOG) {
    if (norm.startsWith(`${a.path}/`) || (a.id === 'data-terrain-baked' && norm.startsWith('terrain/maple_creek'))) {
      if (!best || a.path.length > best.path.length) best = a;
    }
  }
  return best;
}

/** Total new-download budget for terrain textures, skies and props (spec performance budget) */
export const TERRAIN_DOWNLOAD_BUDGET_BYTES = 15 * 1024 * 1024;
/** Per-prop triangle budget (user brief) */
export const TERRAIN_PROP_TRIANGLE_BUDGET = 5000;
