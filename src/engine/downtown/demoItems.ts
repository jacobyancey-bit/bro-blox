/**
 * Items the main game's menu has but the downtown demo leaves out: vehicles you have not approved (rules V1 and V8),
 * pieces of the retired put-together vehicles, body parts of the retired avatar, and thin models with a better one.
 */
import { isRetiredVehicleItem } from '../vehicleRules';
import { isReplacedItem } from './itemSwaps';

/** Whole vehicles built by the factories. Tires, wheels, hitches and other loose parts are not vehicles. */
export const isUnapprovedVehicle = (id: string): boolean => /^(car_|fleet_|forklift_|golf_car_|trl_(utility|boat)_|aero_plane_|mar_boat_)/.test(id);
export const notInDemo = (id: string): boolean => isRetiredVehicleItem(id) || isReplacedItem(id) || isUnapprovedVehicle(id) || id.startsWith('ava_');
