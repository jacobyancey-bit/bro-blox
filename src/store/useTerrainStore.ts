import { create } from 'zustand';
import { decodePng } from '../world/heightmapPng';
import {
  checkHeightmapMeta,
  codesToHeights,
  HEIGHTMAP_META_URL,
  HEIGHTMAP_URL,
  SPLAT_URL,
  splatPngToRgba,
  type HeightmapMeta,
} from '../world/heightmapFormat';
import { getTerrainSource, installHeightmap, installSplatMap } from '../world/terrain';

type TerrainStatus = 'idle' | 'loading' | 'ready';

interface TerrainState {
  status: TerrainStatus;
  /** Set when the PNG could not be used and the game fell back to the code sculpt */
  error: string | null;
  meta: HeightmapMeta | null;
  /** Fetches and decodes the heightmap once, then installs it as the live terrain. */
  load: () => Promise<void>;
}

/**
 * Spec "Load once": decodes public/terrain/maple_creek_height.png (16-bit, full precision) into
 * the shared Float32Array at startup. App mounts the 3D scene only once this is `ready`, so the
 * mesh, collider, placement and avatar never see a different heightmap.
 */
export const useTerrainStore = create<TerrainState>((set, get) => ({
  status: 'idle',
  error: null,
  meta: null,
  load: async () => {
    if (get().status !== 'idle') return;
    set({ status: 'loading' });
    try {
      const splatReq = fetch(SPLAT_URL);
      const [metaRes, pngRes] = await Promise.all([fetch(HEIGHTMAP_META_URL), fetch(HEIGHTMAP_URL)]);
      if (!metaRes.ok) throw new Error(`${HEIGHTMAP_META_URL}: HTTP ${metaRes.status}`);
      if (!pngRes.ok) throw new Error(`${HEIGHTMAP_URL}: HTTP ${pngRes.status}`);
      const meta = (await metaRes.json()) as HeightmapMeta;
      const png = await decodePng(new Uint8Array(await pngRes.arrayBuffer()));
      checkHeightmapMeta(meta, png.width, png.height);
      installHeightmap(codesToHeights(png.values, meta), 'heightmap');
      // The splat PNG is decoded here, not by the browser's image loader, which would
      // premultiply the sand (alpha) channel into the other three.
      try {
        const splatRes = await splatReq;
        if (!splatRes.ok) throw new Error(`${SPLAT_URL}: HTTP ${splatRes.status}`);
        installSplatMap(splatPngToRgba(await decodePng(new Uint8Array(await splatRes.arrayBuffer()))));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[terrain] Splat map failed to load, baking it from the heightmap instead: ${message}`);
      }
      set({ status: 'ready', meta, error: null });
    } catch (err) {
      // Same shape, baked from code: the world still works, but say loudly that the file failed
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[terrain] Heightmap failed to load, using the code sculpt instead: ${message}`);
      getTerrainSource();
      set({ status: 'ready', error: message });
    }
  },
}));
