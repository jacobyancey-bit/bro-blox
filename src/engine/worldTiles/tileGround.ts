/**
 * Height the world tile layer builds on (meshes, colliders, ghost). Defaults to the terrain height;
 * the Tile Lab swaps in its own flat y = 0 so tiles sit exactly where the avatar's feet are.
 */
import { getGroundHeight, getWalkHeight } from '../../world/terrain';
import { IS_SQUARE_MODE } from '../../world/worldSquare';
import type { HeightAt } from './tileInstances';

let heightFn: HeightAt = IS_SQUARE_MODE ? getWalkHeight : getGroundHeight;

export const tileGroundHeight: HeightAt = (x, z) => heightFn(x, z);

/** null restores the default terrain/walk height. */
export function setTileGroundHeight(fn: HeightAt | null): void {
  heightFn = fn ?? (IS_SQUARE_MODE ? getWalkHeight : getGroundHeight);
}
