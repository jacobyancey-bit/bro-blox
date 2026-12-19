/**
 * Live Tile Build aim (written every frame by the ghost preview) and the place / remove actions that
 * clicks and keys call. Kept outside React state so aiming never re-renders anything.
 */
import type { PlaceBlockReason, TileCoord } from '../types/worldTiles';
import { cameraHandoff } from '../engine/cameraHandoff';
import { soundFX } from '../engine/soundEffects';
import { PLAYER_RADIUS_FT } from '../engine/worldTiles/worldTiles';
import { targetTileAhead } from '../engine/worldTiles/placement';
import { useWorldTileStore } from './useWorldTileStore';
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

export function placeAtAim(): boolean {
  const res = useWorldTileStore.getState().place(currentAimTile(), currentPlayerCircle());
  if (res.check.ok) {
    if (res.tiles.length) soundFX.playPop();
    return true;
  }
  useGameStore.getState().showToast(BLOCK_REASON_TEXT[res.check.reason], 1600);
  return false;
}

export function removeAtAim(): boolean {
  const removed = useWorldTileStore.getState().remove(currentAimTile());
  if (removed) soundFX.playPop();
  return !!removed;
}
