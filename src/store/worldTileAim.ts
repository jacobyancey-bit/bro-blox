/**
 * Live Tile Build aim (written every frame by the ghost preview) and the place / remove actions that
 * clicks and keys call. Kept outside React state so aiming never re-renders anything.
 */
import type { PlaceBlockReason, TileCoord } from '../types/worldTiles';
import { cameraHandoff } from '../engine/cameraHandoff';
import { gameEvents } from '../engine/gameEvents';
import { PlacementStreak } from '../engine/juice/placementStreak';
import { PLAYER_RADIUS_FT } from '../engine/worldTiles/worldTiles';
import { targetTileAhead } from '../engine/worldTiles/placement';
import { useWorldTileStore, type TilePlaceResult } from './useWorldTileStore';
import { useGameStore } from './useGameStore';

export const tileAim: { tile: TileCoord | null } = { tile: null };

export const BLOCK_REASON_TEXT: Record<PlaceBlockReason, string> = {
  player_overlap: 'Too close to you — step back a little',
  occupied: 'Something is already there',
  out_of_bounds: "That's past the edge of the world",
  unknown_asset: 'Unknown item',
  wrong_layer: "That item can't go there",
};

/** The tile in front of the avatar right now (falls back to computing it if the ghost hasn't run yet). */
export function currentAimTile(): TileCoord {
  if (tileAim.tile) return tileAim.tile;
  const p = cameraHandoff.playerPos;
  return targetTileAhead(useWorldTileStore.getState().world, p.x, p.z, cameraHandoff.avatarYaw);
}

export function currentPlayerCircle() {
  const p = cameraHandoff.playerPos;
  return { x: p.x, z: p.z, radius: PLAYER_RADIUS_FT };
}

/** Consecutive placements within 1.5 s extend the streak (pitch-escalating SFX listen for it). */
export const placementStreak = new PlacementStreak();

function afterPlace(res: TilePlaceResult): boolean {
  if (!res.check.ok) {
    useGameStore.getState().showToast(BLOCK_REASON_TEXT[res.check.reason], 1600);
    return false;
  }
  if (!res.tiles.length) return true; // same thing was already there
  const st = useWorldTileStore.getState();
  const layer = st.world.registry.get(st.assetId)?.layer ?? 'object';
  const streak = placementStreak.register(performance.now());
  const [x, z] = st.world.tileCenter(res.tiles[0].ix, res.tiles[0].iz);
  gameEvents.emit('tilePlaced', { assetId: st.assetId, layer, tiles: res.tiles.length, streak, x, z });
  return true;
}

export function placeAtAim(): boolean {
  return afterPlace(useWorldTileStore.getState().place(currentAimTile(), currentPlayerCircle()));
}

/** Shift+click: fill a straight line from the last placement to the aimed tile. */
export function placeLineAtAim(): boolean {
  return afterPlace(useWorldTileStore.getState().placeLine(currentAimTile(), currentPlayerCircle()));
}

export function removeAtAim(): boolean {
  const tile = currentAimTile();
  const removed = useWorldTileStore.getState().remove(tile);
  if (removed) {
    const [x, z] = useWorldTileStore.getState().world.tileCenter(tile.ix, tile.iz);
    gameEvents.emit('tileRemoved', { assetId: removed, x, z });
  }
  return !!removed;
}
