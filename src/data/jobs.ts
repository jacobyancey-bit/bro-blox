export type JobId = 'lumber_delivery' | 'cafe_barista' | 'garden_delivery' | 'home_painter';

export interface JobDefinition {
  id: JobId;
  title: string;
  locationName: string;
  rewardCoins: number;
  description: string;
  step1Label: string;
  step2Label: string;
  /** World [x, z] target for step 1 */
  pickupPos: [number, number];
  /** World [x, z] target for step 2 */
  dropoffPos: [number, number];
  accentColor: string;
}

export const NEIGHBORHOOD_LANDMARKS = {
  driveway: { x: 24, z: 30, name: 'Home Driveway' },
  lumberyard: { x: 76, z: -16, name: 'Oak & Beam Lumberyard' },
  cafe: { x: -76, z: 74, name: 'Maple Street Bakery Cafe' },
  gardenShop: { x: 76, z: 74, name: 'Bloom & Timber Garden Shop' },
};

export const NEIGHBORHOOD_JOBS: JobDefinition[] = [
  {
    id: 'lumber_delivery',
    title: 'Lumber & Drywall Delivery',
    locationName: 'Oak & Beam Lumberyard',
    rewardCoins: 75,
    description:
      'Drive the Builder\'s Pickup Truck to the Lumberyard to load fresh 2×4s and drywall sheets, then deliver them back to your driveway!',
    step1Label: 'Drive to Oak & Beam Lumberyard (East) and press [E] to load lumber',
    step2Label: 'Drive back to your Home Driveway drop-off beacon!',
    pickupPos: [NEIGHBORHOOD_LANDMARKS.lumberyard.x, NEIGHBORHOOD_LANDMARKS.lumberyard.z],
    dropoffPos: [NEIGHBORHOOD_LANDMARKS.driveway.x, NEIGHBORHOOD_LANDMARKS.driveway.z],
    accentColor: '#c8714e',
  },
  {
    id: 'cafe_barista',
    title: 'Cozy Cafe Barista Shift',
    locationName: 'Maple Street Bakery Cafe',
    rewardCoins: 60,
    description:
      'Head over to Maple Street Cafe, brew warm cocoa & pastries at the counter, and serve the patio table!',
    step1Label: 'Go to Maple Street Cafe (South-West) and press [E] to brew cocoa',
    step2Label: 'Deliver the fresh tray to the Cafe Patio Table beacon!',
    pickupPos: [NEIGHBORHOOD_LANDMARKS.cafe.x, NEIGHBORHOOD_LANDMARKS.cafe.z - 4],
    dropoffPos: [NEIGHBORHOOD_LANDMARKS.cafe.x + 8, NEIGHBORHOOD_LANDMARKS.cafe.z + 5],
    accentColor: '#d9778c',
  },
  {
    id: 'garden_delivery',
    title: 'Neighborhood Garden Landscaper',
    locationName: 'Bloom & Timber Garden Shop',
    rewardCoins: 65,
    description:
      'Pick up blooming hydrangea planter boxes from the Garden Shop and deliver them to your sunny front yard!',
    step1Label: 'Visit Bloom & Timber Garden Shop (South-East) and press [E] to pick up flowers',
    step2Label: 'Bring the blooming flowers back to your Home Driveway!',
    pickupPos: [NEIGHBORHOOD_LANDMARKS.gardenShop.x, NEIGHBORHOOD_LANDMARKS.gardenShop.z],
    dropoffPos: [NEIGHBORHOOD_LANDMARKS.driveway.x - 4, NEIGHBORHOOD_LANDMARKS.driveway.z + 2],
    accentColor: '#5c7c66',
  },
  {
    id: 'home_painter',
    title: 'Master Interior Painter Commission',
    locationName: 'Your Home',
    rewardCoins: 55,
    description:
      'Show off your interior design skills! Pick any color with the Paintbrush or Roller and paint a wall inside your house.',
    step1Label: 'Use the Paintbrush or Roller on any interior drywall wall!',
    step2Label: 'Awesome brushwork! Commission complete!',
    pickupPos: [0, 0],
    dropoffPos: [0, 0],
    accentColor: '#8a5a83',
  },
];

export function getArchitectRank(coins: number): string {
  if (coins >= 500) return 'Master Town Architect';
  if (coins >= 250) return 'Lead Home Designer';
  if (coins >= 100) return 'Neighborhood Builder';
  return 'Apprentice Architect';
}
