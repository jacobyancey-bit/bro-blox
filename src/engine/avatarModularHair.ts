/**
 * Modular hair for the avatar: a front/top `hairBase` (fringe + volumes) and an independent `hairBack`
 * (ponytail, bun, twin tails). Head-local units, +Z = face forward, same space as avatarFaceLayout.ts.
 * The bases reuse the fringe sets that the face-clearance tests already check.
 */
import { COZY_HAIRSTYLE_BANGS, type HairBangPiece } from './avatarFaceLayout';
import type { HairBack, HairBase } from './avatarAppearance';

export const HAIR_BASE_BANGS: Record<HairBase, readonly HairBangPiece[]> = {
  none: [],
  // The default architect's side-swept fringe (unchanged look for existing saves).
  parted: COZY_HAIRSTYLE_BANGS.ponytail,
  bob: COZY_HAIRSTYLE_BANGS.bob,
  short: COZY_HAIRSTYLE_BANGS.short,
  curly: COZY_HAIRSTYLE_BANGS.curly,
};

export type HairPieceGeometry =
  | { kind: 'sphere'; radius: number }
  | { kind: 'capsule'; radius: number; length: number }
  | { kind: 'cone'; radius: number; height: number }
  | { kind: 'torus'; radius: number; tube: number };

export interface HairPiece {
  geo: HairPieceGeometry;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  /** Drawn in the accessory colour (scrunchies / hair ties) instead of the hair colour. */
  tie?: boolean;
}

/** Extra volume a base adds beyond the shared hair dome and its fringe. */
export const HAIR_BASE_VOLUMES: Record<HairBase, readonly HairPiece[]> = {
  none: [],
  parted: [],
  bob: [
    { geo: { kind: 'capsule', radius: 0.2, length: 0.55 }, position: [-0.52, -0.1, 0], rotation: [0, 0, 0.08] },
    { geo: { kind: 'capsule', radius: 0.2, length: 0.55 }, position: [0.52, -0.1, 0], rotation: [0, 0, -0.08] },
    { geo: { kind: 'sphere', radius: 0.45 }, position: [0, -0.22, -0.44], scale: [1.15, 0.75, 0.6] },
  ],
  short: [
    { geo: { kind: 'cone', radius: 0.17, height: 0.38 }, position: [-0.18, 0.62, 0.14], rotation: [0.25, 0, 0.32] },
    { geo: { kind: 'cone', radius: 0.19, height: 0.42 }, position: [0.04, 0.66, 0.18], rotation: [0.32, 0, -0.16] },
    { geo: { kind: 'cone', radius: 0.16, height: 0.36 }, position: [0.25, 0.6, 0.12], rotation: [0.22, 0, -0.42] },
  ],
  curly: [
    { geo: { kind: 'sphere', radius: 0.4 }, position: [0, 0.62, -0.06] },
    { geo: { kind: 'sphere', radius: 0.34 }, position: [-0.44, 0.48, -0.06] },
    { geo: { kind: 'sphere', radius: 0.34 }, position: [0.44, 0.48, -0.06] },
    { geo: { kind: 'sphere', radius: 0.3 }, position: [-0.54, 0.08, -0.12] },
    { geo: { kind: 'sphere', radius: 0.3 }, position: [0.54, 0.08, -0.12] },
    { geo: { kind: 'sphere', radius: 0.36 }, position: [0, 0.25, -0.52] },
  ],
};

/** Where each animated back piece hangs from (its group origin); pieces below are relative to it. */
export const HAIR_BACK_ANCHORS: Record<Exclude<HairBack, 'none'>, readonly [number, number, number][]> = {
  ponytail: [[0, 0.18, -0.58]],
  bun: [[0, 0.24, -0.6]],
  twin_tails: [
    [-0.5, 0.08, -0.3],
    [0.5, 0.08, -0.3],
  ],
};

export const HAIR_BACK_PIECES: Record<Exclude<HairBack, 'none'>, readonly HairPiece[]> = {
  ponytail: [
    { geo: { kind: 'torus', radius: 0.195, tube: 0.068 }, position: [0, -0.01, -0.05], rotation: [0.42, 0, 0], tie: true },
    { geo: { kind: 'capsule', radius: 0.215, length: 0.4 }, position: [0, -0.19, -0.16], rotation: [0.42, 0, 0], scale: [1.06, 1, 1.04] },
    { geo: { kind: 'sphere', radius: 0.195 }, position: [0, -0.44, -0.27], scale: [1.04, 1.14, 0.98] },
  ],
  bun: [
    { geo: { kind: 'sphere', radius: 0.3 }, position: [0, 0.02, -0.12] },
    { geo: { kind: 'torus', radius: 0.21, tube: 0.05 }, position: [0, 0.02, 0.06], tie: true },
  ],
  // Mirrored per side in CozyAvatar (x is flipped for the right tail).
  twin_tails: [
    { geo: { kind: 'torus', radius: 0.13, tube: 0.05 }, position: [-0.02, 0, 0], rotation: [0, 0, Math.PI / 2 - 0.3], tie: true },
    // Hangs to about shoulder height, flaring out a little so it clears the shoulder caps.
    { geo: { kind: 'capsule', radius: 0.155, length: 0.6 }, position: [-0.11, -0.4, -0.03], rotation: [0.12, 0, -0.2] },
    { geo: { kind: 'sphere', radius: 0.135 }, position: [-0.19, -0.8, -0.06], scale: [1, 1.18, 1] },
  ],
};

/** Hats sit on the crown: hair volumes there (crop spikes, curly top puffs) would poke through them. */
export const HAT_HEAD_TOPS = ['cap', 'beanie', 'hardhat', 'beret', 'sunhat', 'crown'] as const;
/** Head-local height above which base volumes are hidden under a hat. */
export const HAT_CROWN_Y = 0.3;

export function visibleBaseVolumes(base: HairBase, headTopItem: string): readonly HairPiece[] {
  const vols = HAIR_BASE_VOLUMES[base];
  if (!(HAT_HEAD_TOPS as readonly string[]).includes(headTopItem)) return vols;
  return vols.filter((p) => p.position[1] <= HAT_CROWN_Y);
}
