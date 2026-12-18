/**
 * Third-party asset catalog for the terrain & depth work (spec: "Add each pack to the asset catalog
 * with its licence so assetCatalogAudit.test.ts covers it").
 *
 * Every file under public/models/terrain/ and public/terrain/textures/ must have an entry here,
 * and every entry must appear in CREDITS.md. The audit test enforces both, plus licence, format,
 * triangle and download-size budgets.
 */

export type CatalogLicence = 'CC0-1.0';

export interface CatalogAsset {
  id: string;
  /** Display name, as it appears in CREDITS.md */
  name: string;
  kind: 'hdri' | 'texture' | 'model' | 'pack';
  /** Served path (file) or folder (pack), relative to public/ */
  path: string;
  author: string;
  licence: CatalogLicence;
  /** Where we downloaded it from */
  sourceUrl: string;
  /** The author's original page, when different from sourceUrl */
  originalUrl?: string;
  /** Triangle count measured from the file (models only) */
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

  // Terrain splat layers are procedural (step 4 review): the three KTX2 textures were retired.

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

  // --- Vegetation pack already in the project (spec: primary scatter pack) ---
  {
    id: 'pack-kaykit-forest',
    name: 'KayKit Forest Nature Pack',
    kind: 'pack',
    path: 'packs/kaykit-forest',
    author: 'Kay Lousberg (KayKit)',
    licence: 'CC0-1.0',
    sourceUrl: 'https://kaylousberg.itch.io/kaykit-forest',
    usedInStep: 5,
    notes: 'Trees, bushes, grass clumps and the 43 rocks/boulders used for shoreline rocks.',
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
    notes:
      'v6, glb folder only (62 files, 6.2 MB). Already in the project as public/packs/nature-v6; every file matched the GitHub main branch byte for byte, so it was moved rather than downloaded again. Seasonal tree variants, bushes, grass and clouds.',
  },
];

/** Total new-download budget for terrain textures, skies and props (spec performance budget) */
export const TERRAIN_DOWNLOAD_BUDGET_BYTES = 15 * 1024 * 1024;
/** Per-prop triangle budget (user brief) */
export const TERRAIN_PROP_TRIANGLE_BUDGET = 5000;
