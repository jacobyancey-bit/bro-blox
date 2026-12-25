import type { InteractiveAssetSpec } from './types';

const carPart = (id: string, name: string, w: number, d: number, h: number): InteractiveAssetSpec => ({
  id,
  name,
  phase: 'outdoor',
  modelUrl: `/models/car_parts/${id}.glb`,
  footprintFt: [w, d],
  heightFt: h,
  parts: [],
  sockets: [],
  colliders: [{ center: [0, h / 2, 0], size: [w, h, d] }],
});

/**
 * Loose car parts to place in garages, workshops and yards. CC0 source models, sized by
 * assets/standards/imported_part_standards.json and built by build_factory_imported_parts.py.
 */
export const CAR_PARTS: readonly InteractiveAssetSpec[] = [
  carPart('carpart_engine_v8_modern', 'Modern V8 Engine', 2.42, 2.08, 2.35),
  carPart('carpart_engine_v8_stand', 'V8 Engine on Display Stand', 2.96, 2.99, 3.17),
  carPart('carpart_engine_motorcycle', 'Motorcycle Engine', 1.32, 1.50, 1.67),
  carPart('carpart_engine_small_gas', 'Small Gas Engine with Crank', 1.10, 1.59, 1.45),
  carPart('carpart_gearbox_cutaway', 'Cutaway Gearbox', 1.84, 1.26, 1.83),
  carPart('carpart_supercharger', 'Blower Supercharger with Scoop', 1.08, 2.00, 1.80),
  carPart('carpart_radiator', 'Car Radiator', 2.34, 0.59, 1.60),
  carPart('carpart_muffler', 'Muffler and Tailpipe', 3.34, 1.66, 0.79),
  carPart('carpart_chassis_4x4_short', 'Rolling 4x4 Frame', 6.53, 11.00, 2.79),
  carPart('carpart_chassis_ev_compact', 'Electric Car Rolling Chassis', 6.45, 9.50, 2.10),
  carPart('carpart_suspension_corner', 'Front Suspension Corner', 2.06, 2.34, 2.19),
  carPart('carpart_coilover', 'Coilover Shock Absorber', 0.56, 0.56, 1.84),
  carPart('carpart_wheel_multispoke_18', '18 in Multi-Spoke Alloy Wheel', 1.59, 0.43, 1.59),
  carPart('carpart_seat_front', 'Front Car Seat', 2.10, 2.62, 3.67),
  carPart('carpart_seat_racing', 'Racing Bucket Seat', 1.86, 2.27, 3.34),
  carPart('carpart_steering_wheel', 'Three-Spoke Steering Wheel', 1.25, 0.29, 1.26),
  carPart('carpart_shifter_manual', 'Manual Gear Shifter', 0.52, 0.52, 1.00),
  carPart('carpart_wing_rear', 'Rear Wing', 4.67, 1.40, 1.29),
  carPart('carpart_interior_compact', 'Car Interior Cutaway', 4.67, 4.80, 2.79),
];

export const CAR_PART_IDS: readonly string[] = CAR_PARTS.map((part) => part.id);
