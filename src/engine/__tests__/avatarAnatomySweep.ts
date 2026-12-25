/** Shared pose sweep for the anatomy gate (test + report). */
import { gamePoseTargets, locomotionPoseTargets, studioPoseTargets, type AvatarJointTargets } from '../avatarPoseRig';
import { SHOE_SHELLS, deriveDetailJoints, groundToeBend, type HandAction } from '../avatarBaseSkeleton';
import { computeLegJoints } from '../avatarPoseRig';
import type { AnatomyContext } from '../avatarAnatomy';
import { STUDIO_POSES } from '../../types/character';
import type { Pose } from '../../data/interactions';

export interface SweepCase {
  name: string;
  j: AvatarJointTargets;
  hands: { left: HandAction; right: HandAction };
  ctx: AnatomyContext;
}

const GAME_POSES: Pose[] = ['stand', 'sit', 'floorsit', 'lie', 'eat', 'read', 'work', 'shower', 'wash', 'cook', 'pet', 'carry', 'hammer', 'roll', 'hang', 'trowel', 'prime', 'fold', 'pull'];
const NOT_GROUNDED = new Set<Pose>(['sit', 'floorsit', 'lie', 'read']);
const GRIP = new Set<Pose>(['carry', 'hammer', 'roll', 'trowel', 'prime', 'pull', 'cook', 'eat', 'read', 'wash']);
const NEAR_FACE = new Set<Pose>(['eat', 'read', 'shower']);

export function sweepCases(): SweepCase[] {
  const out: SweepCase[] = [];
  const gaits = [
    { name: 'idle', o: { isMoving: false } },
    { name: 'walk', o: { isMoving: true, moveBlend: 1 } },
    { name: 'run', o: { isMoving: true, isRunning: true, moveBlend: 1, runBlend: 1 } },
    { name: 'crouch', o: { isMoving: false, isCrouching: true, crouchBlend: 1 } },
    { name: 'crouchwalk', o: { isMoving: true, isCrouching: true, moveBlend: 1, crouchBlend: 1 } },
    { name: 'carrywalk', o: { isMoving: true, moveBlend: 1, isCarrying: true, carryKind: 'box' } },
  ];
  for (const g of gaits) {
    for (let k = 0; k < 24; k++) {
      const phase = (k / 24) * Math.PI * 2;
      const j = locomotionPoseTargets({ phase, time: k * 0.1, ...g.o });
      const run = g.name === 'run';
      const hand: HandAction = g.name === 'carrywalk' ? 'grip' : run ? 'run' : g.name === 'idle' ? 'relaxed' : 'walk';
      out.push({ name: `${g.name}@${k}`, j, hands: { left: hand, right: hand }, ctx: { grounded: true, flightAllowed: run } });
    }
  }
  for (const vy of [12, 2, -6, -14]) {
    const j = locomotionPoseTargets({ phase: 0, isMoving: false, isJumping: true, airBlend: 1, vy });
    out.push({ name: `jump vy=${vy}`, j, hands: { left: 'open', right: 'open' }, ctx: { grounded: false } });
  }
  for (const p of GAME_POSES) {
    for (const t of [0, 0.4, 0.9, 1.7]) {
      const seated = NOT_GROUNDED.has(p);
      const j = gamePoseTargets(p, t, seated, p === 'carry' ? 'box' : null);
      const right: HandAction = GRIP.has(p) ? 'grip' : 'relaxed';
      out.push({ name: `${p}@${t}`, j, hands: { left: p === 'carry' ? 'grip' : 'relaxed', right }, ctx: { grounded: !seated && p !== 'hang', handsNearFace: NEAR_FACE.has(p) } });
    }
  }
  for (const s of STUDIO_POSES) {
    for (const t of [0, 0.35, 0.7, 1.4]) {
      const j = studioPoseTargets(s.id, t);
      const open: HandAction = s.id === 'wave' || s.id === 'cheer' ? 'open' : 'relaxed';
      out.push({ name: `studio ${s.id}@${t}`, j, hands: { left: open, right: open }, ctx: { grounded: true } });
    }
  }
  return out;
}

/** Detail joints as the renderer derives them: hands from the action, toes from ankle and floor contact. */
export const detailFor = (c: SweepCase) => {
  const d = deriveDetailJoints(c.j, c.hands);
  const legs = computeLegJoints(c.j);
  d.lToe = Math.max(d.lToe, groundToeBend(legs.left.ankleMatrix, SHOE_SHELLS.sneakers));
  d.rToe = Math.max(d.rToe, groundToeBend(legs.right.ankleMatrix, SHOE_SHELLS.sneakers));
  return d;
};
