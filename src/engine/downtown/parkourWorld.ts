/** What is solid round the player this frame, for hands, vaults, gaps and landings. */
import { pieceBoxes, pushCircleOut, townPiecesNear, worldSolids, type SolidPiece } from '../assetCollision';
import { townCarOf } from '../vehicleRules';
import type { Block } from './parkour';

/** Bonnet height of the approved cars, and how far forward it starts (share of half the length). */
export const BONNET = { y: 3.2, from: 0.36 } as const;
/** Half a car's width without its mirrors: where hands meet metal. */
const BODY_HALF = 3.1;
export function blocksNear(x: number, z: number, feet: number, own: readonly SolidPiece[], ft = 9): Block[] {
  const out: Block[] = [], close = (b: { x: number; z: number; hx: number; hz: number }) => Math.abs(b.x - x) < ft + b.hx + 4 && Math.abs(b.z - z) < ft + b.hz + 4 && Math.hypot(Math.max(0, Math.abs(b.x - x) - Math.max(b.hx, b.hz)), Math.max(0, Math.abs(b.z - z) - Math.max(b.hx, b.hz))) < ft;
  const add = (p: SolidPiece) => {
    if (p.carriedByVehicleUid || Math.abs(p.position[0] - x) > 14 || Math.abs(p.position[2] - z) > 14) return;
    const car = townCarOf(p.specId);
    for (const b of pieceBoxes(p)) if (b.y1 > feet + 0.7 && b.y0 < feet + 9 && close(b)) out.push(car ? { ...b, hx: Math.min(b.hx, BODY_HALF), y1: Math.max(b.y1, feet + 4.6), car: true, bonnet: BONNET } : b);
  };
  own.forEach(add); townPiecesNear(x, z).forEach(add);
  const w = worldSolids.current;
  if (w) {
    if (feet > 6) for (const b of w.high?.() ?? []) { if (b.y1 > feet + 0.7 && close(b)) out.push(b); }
    else { for (const b of w.boxes() as readonly Block[]) if (b.y1 > feet + 0.7 && close(b)) out.push(b.bonnet ? { ...b, hx: Math.min(b.hx, BODY_HALF) } : b); for (const b of w.things?.() ?? []) if (b.y1 > feet + 0.7 && close(b)) out.push(b); }
  }
  return out;
}
/** Bending down puts the head and knees out in front: keep them clear of whatever is there. */
export function roomToBend(list: readonly Block[], x: number, z: number, yaw: number, feet: number, k: number): { x: number; z: number } {
  const s = Math.sin(yaw) * 0.62 * k, c = Math.cos(yaw) * 0.62 * k; let px = x + s, pz = z + c;
  for (const b of list) if (b.y0 < feet + 3.6 && b.y1 > feet + 0.7) ({ x: px, z: pz } = pushCircleOut(b, px, pz, 0.8));
  return { x: px - s, z: pz - c };
}
