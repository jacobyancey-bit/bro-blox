/**
 * Height the world tile layer builds on (meshes, colliders, ghost). Defaults to the terrain height;
 * the Tile Lab swaps in its own flat y = 0 so tiles sit exactly where the avatar's feet are.
 */
import { getGroundHeight } from '../../world/terrain';
import type { HeightAt } from './tileInstances';

let heightFn: HeightAt = getGroundHeight;

export const tileGroundHeight: HeightAt = (x, z) => heightFn(x, z);

/** null restores the terrain height. */
export function setTileGroundHeight(fn: HeightAt | null): void {
  heightFn = fn ?? getGroundHeight;
}
