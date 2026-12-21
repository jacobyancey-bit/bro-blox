import type { PlacedInteractiveAsset } from '../store/useInteractiveAssetsStore';
import { getInteractiveAssetSpec } from '../data/assets';

/** Default room/bay electrical wiring radius in feet for wall switches & dimmers. */
export const ELECTRICAL_SWITCH_RANGE_FT = 28;

/** Stepped cozy dimmer presets cycled by double-switch right toggle or Play_DimmerKnob. */
export const DIMMER_STEPS = [1.0, 0.55, 0.25] as const;

export function isWallLightSwitchSpecId(specId: string): boolean {
  return (
    specId === 'decor_switch_single_fancy' ||
    specId === 'decor_switch_double_fancy' ||
    specId === 'liv_switch_wall'
  );
}

export function isDimmerNode(specId: string, nodeName: string): boolean {
  if (nodeName === 'Play_DimmerKnob' || nodeName.toLowerCase().includes('dimmer')) return true;
  // On fancy double switch, right toggle acts as a stepped room dimmer!
  return specId === 'decor_switch_double_fancy' && nodeName === 'Switch_Toggle_R';
}

export function isControllableLightAsset(item: PlacedInteractiveAsset): boolean {
  const id = item.specId;
  if (
    id.startsWith('decor_sconce_') ||
    id.startsWith('liv_lamp_') ||
    id === 'ext_lantern_post' ||
    id === 'mod_truck_headlights_led' ||
    id.startsWith('mod_light_') ||
    id.startsWith('mod_taillight_')
  ) {
    return true;
  }
  // Vehicle chassis with any mounted Phase 12 headlight/taillight kit on Socket_Headlights
  if (id.startsWith('base_chassis_') && Boolean(item.assembly?.slots?.Socket_Headlights)) {
    return true;
  }
  const spec = getInteractiveAssetSpec(id);
  if (!spec) return false;
  return spec.parts.some(
    (p) => p.motion === 'emissive' && p.nodeName.startsWith('Lamp_Bulb_Emissive')
  );
}

/** Returns the primary emissive node key(s) to toggle on a controllable light asset. */
export function getLightEmissiveNodes(item: PlacedInteractiveAsset): string[] {
  const spec = getInteractiveAssetSpec(item.specId);
  if (spec) {
    const explicit = spec.parts
      .filter((p) => p.motion === 'emissive' && p.nodeName.startsWith('Lamp_Bulb_Emissive'))
      .map((p) => p.nodeName);
    if (explicit.length > 0) return explicit;
  }
  // Phase 12 standalone or mounted lighting kits use Lamp_Bulb_Emissive* meshes
  return ['Lamp_Bulb_Emissive'];
}

export function findLightsInRange(
  items: readonly PlacedInteractiveAsset[],
  originXZ: [number, number],
  rangeFt = ELECTRICAL_SWITCH_RANGE_FT
): PlacedInteractiveAsset[] {
  const [ox, oz] = originXZ;
  return items.filter((it) => {
    if (!isControllableLightAsset(it)) return false;
    const dist = Math.hypot(it.position[0] - ox, it.position[2] - oz);
    return dist <= rangeFt;
  });
}

export function nextDimmerLevel(current?: number): number {
  const cur = current ?? 1.0;
  for (let i = 0; i < DIMMER_STEPS.length; i++) {
    if (Math.abs(DIMMER_STEPS[i] - cur) < 0.08) {
      return DIMMER_STEPS[(i + 1) % DIMMER_STEPS.length];
    }
  }
  return DIMMER_STEPS[0];
}
