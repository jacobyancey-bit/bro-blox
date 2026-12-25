/**
 * The yard pass and street licence, measured from how the car really moves. Call `stepDriving` each frame while the
 * player drives; it returns the skills shown in that frame. Pure, so the tests can drive it with made-up runs.
 */
import { MPH } from './roadRules';

export type SkillId = 'slalom' | 'reverse' | 'turn' | 'launch' | 'stop' | 'smooth';
export const SKILLS: Record<SkillId, { need: string }> = {
  slalom: { need: 'Weave left and right four times at 8 mph or more, without a stop or a crash.' },
  reverse: { need: 'Back up 30 feet in one go without hitting anything.' },
  turn: { need: 'Turn right round to face the other way inside 130 feet. Backing up counts.' },
  launch: { need: 'From a standstill, reach 15 mph within 5 seconds.' },
  stop: { need: 'Brake from 15 mph to a full stop within 3 seconds, without hitting anything.' },
  smooth: { need: 'Drive 600 feet with no crash and no wheel up on a curb.' },
};
const WEAVE = (9 * Math.PI) / 180, TURN = (170 * Math.PI) / 180;
export interface DrivingLog {
  /** Heading added up since setting off, and where the last weave turned. */
  heading: number; yaw: number | null; low: number; high: number; way: -1 | 0 | 1; weaves: number;
  back: number; trail: { h: number; at: number }[]; dist: number; still: number; since: number; stopping: number; smooth: number;
}
export const newDrivingLog = (): DrivingLog => ({ heading: 0, yaw: null, low: 0, high: 0, way: 0, weaves: 0, back: 0, trail: [], dist: 0, still: 9, since: -1, stopping: -1, smooth: 0 });

export interface CarNow { yaw: number; speedFtS: number; /** Something was hit this frame. */ crashed?: boolean; /** A wheel is up on a curb. */ curb?: boolean }
export function stepDriving(l: DrivingLog, dt: number, c: CarNow): SkillId[] {
  const out: SkillId[] = [], v = c.speedFtS, a = Math.abs(v), go = a * dt;
  if (c.crashed) { const yaw = c.yaw; Object.assign(l, newDrivingLog(), { yaw }); return out; }
  const turned = l.yaw === null ? 0 : Math.atan2(Math.sin(c.yaw - l.yaw), Math.cos(c.yaw - l.yaw));
  l.yaw = c.yaw; l.heading += turned; l.dist += go;

  // Weaving: the heading has to swing back past the last turning point each time.
  if (v < 8 * MPH) { l.weaves = 0; l.way = 0; l.low = l.high = l.heading; }
  else {
    l.low = Math.min(l.low, l.heading); l.high = Math.max(l.high, l.heading);
    const way = l.way >= 0 && l.high - l.heading > WEAVE ? -1 : l.way <= 0 && l.heading - l.low > WEAVE ? 1 : 0;
    if (way) { l.way = way; l.low = l.high = l.heading; if (++l.weaves === 5) { out.push('slalom'); l.weaves = 0; } }
  }

  l.back = v < -0.3 ? l.back + go : v > 1 ? 0 : l.back;
  if (l.back >= 30) { out.push('reverse'); l.back = 0; }

  l.trail.push({ h: l.heading, at: l.dist });
  while (l.trail.length && l.dist - l.trail[0].at > 130) l.trail.shift();
  if (l.trail.some((q) => Math.abs(l.heading - q.h) >= TURN)) { out.push('turn'); l.trail = []; }
  else if (l.trail.length > 900) l.trail = l.trail.filter((_, i) => i % 2 === 0);

  if (a < 0.5) { l.still += dt; l.since = 0; } else { l.still = 0; if (l.since >= 0) l.since += dt; }
  if (l.since > 0 && v >= 15 * MPH) { if (l.since <= 5) out.push('launch'); l.since = -1; }

  if (v >= 15 * MPH) l.stopping = 0; else if (l.stopping >= 0) { l.stopping += dt; if (a < 0.5) { if (l.stopping <= 3) out.push('stop'); l.stopping = -1; } }

  l.smooth = c.curb ? 0 : l.smooth + go;
  if (l.smooth >= 600) { out.push('smooth'); l.smooth = 0; }
  return out;
}
