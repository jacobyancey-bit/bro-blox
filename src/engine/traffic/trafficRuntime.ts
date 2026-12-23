/**
 * The live traffic scene shared by the renderer (TrafficLayer), the player controller (collision) and the bot.
 * One instance; created when the traffic layer mounts, cleared when it unmounts.
 */
import { createTraffic, type TrafficState } from './trafficSim';

export const trafficRuntime: { state: TrafficState | null } = { state: null };

export function startTraffic(seed = 2026): TrafficState {
  trafficRuntime.state = createTraffic(seed);
  return trafficRuntime.state;
}

export function stopTraffic() {
  trafficRuntime.state = null;
}

/** Car body half-width (ft) for collision; lengths come from each car. */
const CAR_HALF_W = 3.2;
const WALKER_R = 0.75;

/**
 * Push a circle (the player) out of every car body (oriented box) and walker (circle). Returns the corrected
 * position; unchanged when there is no traffic or no overlap.
 */
export function resolveTrafficCollision(x: number, z: number, r: number): { x: number; z: number } {
  const st = trafficRuntime.state;
  if (!st) return { x, z };
  let px = x;
  let pz = z;
  for (const c of st.cars) {
    const { x: cx, z: cz, yaw } = c.pose;
    // Car frame: forward f = (sin yaw, cos yaw), right-hand side axis s = (cos yaw, -sin yaw).
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const sx = Math.cos(yaw), sz = -Math.sin(yaw);
    const dx = px - cx, dz = pz - cz;
    const lf = dx * fx + dz * fz;
    const ls = dx * sx + dz * sz;
    const hl = c.length / 2;
    // Closest point on the box, then push out along the separating direction.
    const qf = Math.max(-hl, Math.min(hl, lf));
    const qs = Math.max(-CAR_HALF_W, Math.min(CAR_HALF_W, ls));
    let nf = lf - qf;
    let ns = ls - qs;
    let d = Math.hypot(nf, ns);
    if (d >= r) continue;
    if (d < 1e-6) {
      // Centre inside the box: leave by the nearest face.
      const outF = hl - Math.abs(lf);
      const outS = CAR_HALF_W - Math.abs(ls);
      if (outF < outS) {
        nf = Math.sign(lf || 1);
        ns = 0;
        d = -outF;
      } else {
        nf = 0;
        ns = Math.sign(ls || 1);
        d = -outS;
      }
    } else {
      nf /= d;
      ns /= d;
    }
    const push = r - d;
    px += (nf * fx + ns * sx) * push;
    pz += (nf * fz + ns * sz) * push;
  }
  for (const w of st.walkers) {
    const dx = px - w.x, dz = pz - w.z;
    const d = Math.hypot(dx, dz);
    const min = r + WALKER_R;
    if (d < min && d > 1e-6) {
      px = w.x + (dx / d) * min;
      pz = w.z + (dz / d) * min;
    }
  }
  return { x: px, z: pz };
}
