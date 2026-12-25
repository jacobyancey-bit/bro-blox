/** The people of downtown. Looks come from the seed alone (npcFactory rule); the job only sets clothes and routine. */
import { approvedLook, lookFor, type AvatarLook, type HeadId } from '../avatarRules';
import type { ApprovedVehicleId } from '../vehicleRules';
import type { NpcRole } from '../npcFactory';
import type { LoopId, Shop } from './layout';

export type NpcId =
  | 'rosa' | 'sol' | 'basil' | 'wren' | 'juniper' | 'quill'
  | 'marlo' | 'ash' | 'teddy' | 'noor' | 'pip'
  | 'olive' | 'finn' | 'sunny' | 'moss'
  | 'artie' | 'tessa' | 'mom' | 'marco' | 'denise' | 'bram' | 'kendra' | 'omar';

export interface CastMember {
  id: NpcId;
  name: string;
  job: string;
  role: NpcRole;
  seed: number;
  routine: 'mentor' | 'keeper' | 'inspector' | 'driver' | 'walker' | 'mechanic' | 'post';
  about: string;
  shop?: Shop['id'];
  car?: { model: ApprovedVehicleId; loop: LoopId; len: number };
  /** Where someone with a post stands, and which way they look. */
  post?: { x: number; z: number; yaw: number };
  /** A fixed face for people the story describes. */
  face?: HeadId;
}

export const CAST: readonly CastMember[] = [
  { id: 'rosa', name: 'Rosa', job: 'Builder and your guide', role: 'builder', seed: 4101, routine: 'mentor', about: 'Waits by your lot. Teaches moving and building, and lends a crew.' },
  { id: 'sol', name: 'Sol', job: 'Runs Sunny Hammer Hardware', role: 'shopkeeper', seed: 4202, routine: 'keeper', shop: 'hardware', about: 'Sells walls, floors, roofs and yard items, and buys things back.' },
  { id: 'basil', name: 'Basil', job: 'Runs the Copper Kettle Café', role: 'shopkeeper', seed: 4303, routine: 'keeper', shop: 'cafe', about: 'Pays you to deliver lunches around town.' },
  { id: 'wren', name: 'Wren', job: 'Town Hall clerk', role: 'shopkeeper', seed: 4404, routine: 'keeper', shop: 'townhall', about: 'Hands out your building permit, the house plan and a starter grant.' },
  { id: 'juniper', name: 'Juniper', job: 'Runs Cozy Nook Furniture', role: 'shopkeeper', seed: 4505, routine: 'keeper', shop: 'furniture', about: 'Sells furniture, kitchens, bathrooms and lights, and buys things back.' },
  { id: 'quill', name: 'Quill', job: 'Building inspector', role: 'neighbor', seed: 4606, routine: 'inspector', about: 'Walks over to your lot and checks the finished shell against the plan.' },
  { id: 'marlo', name: 'Marlo', job: 'Drives the sport coupe', role: 'shopper', seed: 4707, routine: 'driver', car: { model: 'car_coupe_sport2', loop: 'outer', len: 14.3 }, about: 'Drives laps, parks on Main Street, shops and drives off again.' },
  { id: 'ash', name: 'Ash', job: 'Drives the liftback', role: 'courier', seed: 4808, routine: 'driver', car: { model: 'car_liftback_5door', loop: 'outer', len: 16.4 }, about: 'Parcel runs: parks, walks into a shop, comes back.' },
  { id: 'teddy', name: 'Teddy', job: 'Drives the family coupe', role: 'gardener', seed: 4909, routine: 'driver', car: { model: 'car_coupe_2plus2', loop: 'outer', len: 13.9 }, about: 'Picks up supplies from the shops on Main Street.' },
  { id: 'noor', name: 'Noor', job: 'Drives the touring roadster', role: 'neighbor', seed: 5010, routine: 'driver', car: { model: 'car_roadster_gt', loop: 'inner', len: 14.9 }, about: 'Parks by the park and goes for a stroll.' },
  { id: 'pip', name: 'Pip', job: 'Drives the mid-engine coupe', role: 'park_visitor', seed: 5111, routine: 'driver', car: { model: 'car_coupe_midengine', loop: 'inner', len: 14.5 }, about: 'Visits the park between laps.' },
  { id: 'olive', name: 'Olive', job: 'Neighbour out for a walk', role: 'neighbor', seed: 5212, routine: 'walker', about: 'Walks round the block and waves.' },
  { id: 'finn', name: 'Finn', job: 'Shopper on foot', role: 'shopper', seed: 5313, routine: 'walker', about: 'Uses the crosswalk to visit the shops.' },
  { id: 'sunny', name: 'Sunny', job: 'Park visitor', role: 'park_visitor', seed: 5414, routine: 'walker', about: 'Goes between the park and the shops.' },
  { id: 'moss', name: 'Moss', job: 'Runs Tread & Torque Garage', role: 'builder', seed: 5515, routine: 'mechanic', about: 'Mends your car: tyres and dents on the lift, oil, fluids and wipers in the quick lane.' },
  // The Duskhollow week. They work inside the shops that are already in town.
  { id: 'artie', name: 'Artie', job: 'Runs the Hollow Note music corner', role: 'shopkeeper', seed: 5616, routine: 'post', post: { x: 241.6, z: 158, yaw: Math.PI }, face: 'boy', about: 'Gives you your first shift, inside Cozy Nook.' },
  { id: 'tessa', name: 'Tessa', job: 'Works at the Hollow Note', role: 'shopper', seed: 5717, routine: 'post', post: { x: 254.4, z: 158, yaw: Math.PI }, face: 'girl', about: 'Shows you the shelves.' },
  { id: 'mom', name: 'Mom', job: 'Your mom', role: 'neighbor', seed: 5818, routine: 'post', post: { x: 192, z: 90.6, yaw: 0 }, face: 'girl', about: 'Stops by your lot with errands.' },
  { id: 'marco', name: 'Marco', job: 'Produce at the café market', role: 'gardener', seed: 5919, routine: 'post', shop: 'cafe', post: { x: 165.6, z: 158.6, yaw: Math.PI }, face: 'boy', about: 'Fruit and vegetables, and a broken crate.' },
  { id: 'denise', name: 'Denise', job: 'Deli at the café market', role: 'shopkeeper', seed: 6020, routine: 'post', shop: 'cafe', post: { x: 178.4, z: 158.6, yaw: Math.PI }, face: 'girl', about: 'Packs the cold orders.' },
  { id: 'bram', name: 'Bram', job: 'Nuts and bolts at Sunny Hammer', role: 'builder', seed: 6121, routine: 'post', shop: 'hardware', post: { x: 137.4, z: 158, yaw: Math.PI }, face: 'boy', about: 'Knows every bolt on the wall.' },
  { id: 'kendra', name: 'Kendra', job: 'Tools at Sunny Hammer', role: 'builder', seed: 6222, routine: 'post', shop: 'hardware', post: { x: 150.6, z: 159, yaw: Math.PI }, face: 'girl', about: 'Finds the right tool, and a belt to carry it.' },
  { id: 'omar', name: 'Omar', job: 'Greets people at Sunny Hammer', role: 'shopper', seed: 6323, routine: 'post', post: { x: 151, z: 145.6, yaw: Math.PI }, face: 'boy', about: 'Outside the door. Hands out the driving coupons.' },
];
/** How someone looks. The same answer for their body, their face and their voice. */
export const castLook = (c: CastMember): AvatarLook => (c.face ? approvedLook({ ...lookFor(c.name), head: c.face, style: { boy: ['layered', 'spiky', 'tousled'], girl: ['bob', 'long', 'tails'] }[c.face][c.seed % 3], hat: null }) : lookFor(`${c.role}-${c.seed}`));
export const castById = (id: NpcId) => CAST.find((c) => c.id === id)!;
