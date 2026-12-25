import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { finish, finishOf, longSide } from '../surfaceFinish';
describe('surface finish', () => {
  it('reads what a part is made of from its material name', () => {
    const want: Record<string, string | null> = { Mat_Oak: 'wood', Mat_Trim_Walnut: 'wood', Mat_Floor_Oak: 'boards', Fabric_linen_natural: 'cloth', Mat_Rug_Woven: 'rug', Interior_Leather_Tan: 'leather', Hardware_Chrome: 'metal', RF_iron: 'iron', Mat_Stone: 'blocks', GD_stone: 'stone', Glaze_oatmeal: 'glaze', Body_Trim_Paint: 'paint', Mat_Shingle_Terra: 'shingle', Mat_Glass_Window: null, Lamp_Bulb_Emissive_White: null, GD_leaf: null, Mat_Mirror_Silver: null };
    for (const [k, v] of Object.entries(want)) expect(finishOf(k), k).toBe(v);
  });
  it('leaves pictured, see-through and lit parts alone, and keeps the chosen colour', () => {
    const m = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ name: 'Mat_Oak', ...o }), base = m({}).customProgramCacheKey();
    for (const o of [{ map: new THREE.Texture() }, { transparent: true }, { emissive: '#fff', emissiveIntensity: 1 }]) expect(finish(m(o), 0).customProgramCacheKey()).toBe(base);
    const w = finish(m({ color: '#b98a55' }), 0); expect(w.customProgramCacheKey()).not.toBe(base); expect(w.color.getHexString()).toBe('b98a55');
  });
  it('finds the long way of a part', () => { expect(longSide(new THREE.BoxGeometry(1, 5, 2))).toBe(1); expect(longSide(new THREE.BoxGeometry(6, 5, 2))).toBe(0); expect(longSide(new THREE.BoxGeometry(1, 1, 2))).toBe(2); });
});
