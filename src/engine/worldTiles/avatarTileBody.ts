/**
 * The avatar's per-frame contact with the tile world (pure state + functions; BuilderController drives it).
 *
 * - Ghosting: when she starts a frame overlapping a blocking tile (it was built, undone or imported under
 *   her, or a warp found no reachable way out), that tile is ghosted, so she is never ejected. It stays
 *   walk-through until she has left all of its colliders, then blocks again.
 * - soft_push: brushing a hedge slows her to SOFT_PUSH_SPEED_MULT, rustles (throttled) and sways it.
 * - step_over: the ground tile surface lift she stands on, eased instead of snapped.
 */
import { circleOverlapsSolidTiles, circleOverlapsTiles, ghostTilesFor } from './placement';
import { SOFT_PUSH_SPEED_MULT, STEP_OVER_MAX_FT, softPushTileAt, tileKey } from './tileColliders';
import type { WorldTiles } from './worldTiles';

export const avatarTileBody = {
  /** Tiles she currently walks through ("ix,iz"). */
  ghost: new Set<string>(),
  /** The soft_push tile she is brushing, or null. */
  softTile: null as string | null,
  /** Smoothed step_over lift under her feet (feet). */
  stepLift: 0,
  /** performance.now() of the last rustle sound. */
  lastRustleMs: -Infinity,
};

/** Soft-pushed tiles → when they were last brushed (ms). WorldTilesLayer sways them for RUSTLE_MS. */
export const tileRustle = new Map<string, number>();
export const RUSTLE_MS = 900;
const RUSTLE_SOUND_GAP_MS = 480;

export function resetAvatarTileBody(ghost: Iterable<string> = []): void {
  avatarTileBody.ghost = new Set(ghost);
  avatarTileBody.softTile = null;
  avatarTileBody.stepLift = 0;
}

/**
 * Start of a frame: a blocking tile she already overlaps cannot have been walked into (every step ends
 * clear), so it appeared under her. Ghost it (whole object footprint) instead of pushing her out.
 * Returns the newly ghosted keys.
 */
export function ghostTilesUnderAvatar(world: WorldTiles, x: number, z: number, r: number): string[] {
  const g = avatarTileBody.ghost;
  if (!circleOverlapsSolidTiles(world, x, z, r, g)) return [];
  const added = ghostTilesFor(world, x, z, r, g);
  for (const k of added) g.add(k);
  return added;
}

/** End of a frame: once she has left every ghosted collider, those tiles block again. */
export function releaseGhostTiles(world: WorldTiles, x: number, z: number, r: number): boolean {
  const g = avatarTileBody.ghost;
  if (!g.size) return false;
  if (circleOverlapsTiles(world, x, z, r, g)) return false;
  g.clear();
  return true;
}

/**
 * Speed multiplier for the hedge (soft_push) she is brushing, and its rustle: `onRustle` fires on entering
 * a new soft tile and at most every RUSTLE_SOUND_GAP_MS while she keeps moving through.
 */
export function softPushSpeed(world: WorldTiles, x: number, z: number, r: number, moving: boolean, nowMs: number, onRustle?: (assetId: string) => void): number {
  const t = softPushTileAt(world, x, z, r);
  const key = t ? tileKey(t.ix, t.iz) : null;
  const entered = key !== null && key !== avatarTileBody.softTile;
  avatarTileBody.softTile = key;
  if (!t || !key) return 1;
  if (moving || entered) tileRustle.set(key, nowMs);
  if ((entered || (moving && nowMs - avatarTileBody.lastRustleMs > RUSTLE_SOUND_GAP_MS)) && onRustle) {
    avatarTileBody.lastRustleMs = nowMs;
    const d = world.getTile(t.ix, t.iz);
    const id = d?.wallId ? world.registry.byNumber(d.wallId)?.id : d?.objectId ? world.registry.byNumber(d.objectId)?.id : undefined;
    onRustle(id ?? 'hedge');
  }
  return SOFT_PUSH_SPEED_MULT;
}

/** Eases the step_over lift toward `target` (feet, clamped to STEP_OVER_MAX_FT) and returns it. */
export function easeStepLift(target: number, dt: number, rate = 14): number {
  const goal = Math.max(0, Math.min(STEP_OVER_MAX_FT, target));
  const k = 1 - Math.exp(-rate * Math.max(0, dt));
  avatarTileBody.stepLift += (goal - avatarTileBody.stepLift) * k;
  if (Math.abs(goal - avatarTileBody.stepLift) < 1e-4) avatarTileBody.stepLift = goal;
  return avatarTileBody.stepLift;
}

/** True when she stands on something that softens footsteps (a rug). */
export function softFootstepsAt(world: WorldTiles, x: number, z: number): boolean {
  const t = world.tileAt(x, z);
  if (!t) return false;
  return !!((t.objectId && world.registry.byNumber(t.objectId)?.softFootsteps) || (t.coverId && world.registry.byNumber(t.coverId)?.softFootsteps));
}
