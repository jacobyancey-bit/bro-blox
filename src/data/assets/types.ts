export type AssetPhaseId =
  | 'arch'
  | 'kitchen'
  | 'living'
  | 'bedroom'
  | 'bathroom'
  | 'outdoor'
  | 'props';

export type AssetPartMotionKind = 'hinge' | 'slide' | 'toggle' | 'emissive' | 'visibility';

export interface AssetInteractionPart {
  /** Exact node name inside the exported .glb (e.g. 'Door_Leaf', 'Drawer_01', 'Switch_Toggle') */
  nodeName: string;
  /** Human-readable action prompt (e.g. 'Open Door', 'Pull Drawer', 'Flip Switch') */
  label: string;
  motion: AssetPartMotionKind;
  /** Local axis of rotation (for 'hinge'/'toggle') or translation (for 'slide') */
  axis?: 'x' | 'y' | 'z';
  /** Target rotation (radians) or slide distance (feet) when active/open */
  openValue?: number;
  /** Emissive intensity when toggled on (for 'emissive' parts like Lamp_Bulb_Emissive) */
  emissiveOnIntensity?: number;
}

export type AssetSocketKind = 'seat' | 'lie' | 'stand_use' | 'item_place' | 'water' | 'fire';

export interface AssetSocketSpec {
  /** Exact Empty node name in the .glb (e.g. 'Socket_Seat_01') */
  nodeName: string;
  kind: AssetSocketKind;
  /** Fallback local position [x, y, z] in feet (used if node isn't present in GLB yet) */
  localPos: [number, number, number];
  /** Local facing yaw in radians (0 = +Z) */
  yaw?: number;
}

export interface AssetColliderBox {
  /** Center in asset-local feet */
  center: [number, number, number];
  /** Full extents [width, height, depth] in feet */
  size: [number, number, number];
}

export interface InteractiveAssetSpec {
  id: string;
  name: string;
  phase: AssetPhaseId;
  /** Public URL to the exported GLB (e.g. '/models/arch/house_door_frame.glb') */
  modelUrl: string;
  /** Footprint [widthFt, depthFt] snapped to the 1 ft tile grid */
  footprintFt: [number, number];
  /** Total height in feet */
  heightFt: number;
  /** Whether the player can walk inside/through an opening in this asset */
  enterable?: boolean;
  /** Interactive sub-meshes (doors, drawers, switches, faucets, burners, lamps) */
  parts: AssetInteractionPart[];
  /** Avatar/item interaction sockets (seats, beds, countertops, stand-use anchors) */
  sockets: AssetSocketSpec[];
  /** Axis-aligned local collider boxes (leaves doorways/walkways clear for 0.85 ft avatar radius) */
  colliders: AssetColliderBox[];
  /** Hangs on a wall face or from the ceiling instead of standing on the floor */
  mount?: 'wall' | 'ceiling';
  /** Height of the model origin above the floor in feet (ceiling items default to just under an 8 ft ceiling) */
  mountHeightFt?: number;
  /** Wall items whose origin is at their center instead of their back: distance from origin to back in feet */
  wallInsetFt?: number;
}
