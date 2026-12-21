import { describe, expect, it } from 'vitest';
import { DEFAULT_CHARACTER } from '../../types/character';
import { AVATAR_RIG_DIMENSIONS } from '../avatarPoseRig';
import {
  AVATAR_LAYER_OFFSET,
  AVATAR_SOCKETS,
  AVATAR_SOCKET_LIST,
  resolveModularLoadout,
} from '../avatarSockets';

describe('Modular socket-based avatar clothing & accessory system', () => {
  it('defines all 10 named sockets anchored directly to AVATAR_RIG_DIMENSIONS', () => {
    const ids = AVATAR_SOCKET_LIST.map((s) => s.id);
    expect(ids).toEqual([
      'HEAD_TOP',
      'FACE',
      'HAIR',
      'NECK',
      'TORSO_INNER',
      'TORSO_OUTER',
      'BOTTOM',
      'SHOES',
      'BACK',
      'HIP_BELT',
    ]);
    expect(AVATAR_SOCKETS.TORSO_INNER.position[1]).toBe(AVATAR_RIG_DIMENSIONS.torsoCenterY);
    expect(AVATAR_SOCKETS.TORSO_OUTER.position[1]).toBe(AVATAR_RIG_DIMENSIONS.torsoCenterY);
    expect(AVATAR_SOCKETS.NECK.position[1]).toBe(AVATAR_RIG_DIMENSIONS.collarY);
    expect(AVATAR_SOCKETS.BOTTOM.position[1]).toBe(AVATAR_RIG_DIMENSIONS.hipY);
    expect(AVATAR_SOCKETS.HIP_BELT.position[1]).toBe(AVATAR_RIG_DIMENSIONS.waistY);
    expect(AVATAR_SOCKETS.SHOES.position[1]).toBe(-AVATAR_RIG_DIMENSIONS.shinLength);
  });

  it('enforces strict radial layer offset ordering (SKIN < TORSO_INNER < BOTTOM < TORSO_OUTER < HIP_BELT)', () => {
    expect(AVATAR_LAYER_OFFSET.SKIN).toBeLessThan(AVATAR_LAYER_OFFSET.TORSO_INNER);
    expect(AVATAR_LAYER_OFFSET.TORSO_INNER).toBeLessThan(AVATAR_LAYER_OFFSET.BOTTOM);
    expect(AVATAR_LAYER_OFFSET.BOTTOM).toBeLessThan(AVATAR_LAYER_OFFSET.TORSO_OUTER);
    expect(AVATAR_LAYER_OFFSET.TORSO_OUTER).toBeLessThan(AVATAR_LAYER_OFFSET.HIP_BELT);
  });

  it('resolves DEFAULT_CHARACTER and supports simultaneous mixed modular loadouts without slot conflicts', () => {
    const def = resolveModularLoadout(DEFAULT_CHARACTER);
    expect(def.hair.itemId).toBe('ponytail');
    expect(def.headTop.itemId).toBe('bow');
    expect(def.outer.itemId).toBe('overalls');
    expect(def.bottom.itemId).toBe('jeans');
    expect(def.shoes.itemId).toBe('sneakers');
    expect(def.belt.itemId).toBe('toolbelt');

    const mixed = resolveModularLoadout({
      ...DEFAULT_CHARACTER,
      modularLoadout: {
        headTop: { itemId: 'beanie', color: '#c85a5a' },
        face: { itemId: 'glasses', color: '#3c2f2f' },
        outer: { itemId: 'hoodie', color: '#6b8e78' },
        back: { itemId: 'backpack', color: '#8a5a3b' },
      },
    });
    expect(mixed.headTop.itemId).toBe('beanie');
    expect(mixed.face.itemId).toBe('glasses');
    expect(mixed.outer.itemId).toBe('hoodie');
    expect(mixed.back.itemId).toBe('backpack');
    // Unchanged slots still resolve cleanly from base appearance
    expect(mixed.shoes.itemId).toBe('sneakers');
  });
});
