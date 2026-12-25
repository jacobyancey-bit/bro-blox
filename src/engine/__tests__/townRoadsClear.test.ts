import { expect, it } from 'vitest';
import { obbOverlap, pieceBoxes } from '../assetCollision';
import { ROADS, TOWN_PIECES } from '../downtown/layout';

it('nothing solid stands in a driving lane, not even an arm hanging over it', () => {
  const bad: string[] = [];
  for (const p of TOWN_PIECES) for (const b of pieceBoxes(p)) for (const r of ROADS) {
    const road = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, hx: (r.x1 - r.x0) / 2 - 0.6, hz: (r.z1 - r.z0) / 2 - 0.6, yaw: 0, y0: 0, y1: 6 };
    if (b.y0 < 6 && b.y1 > 0.7 && obbOverlap(b, road)) bad.push(`${p.specId} on ${r.name} at ${p.position.map((v) => v.toFixed(0))}`);
  }
  expect(bad).toEqual([]);
});
