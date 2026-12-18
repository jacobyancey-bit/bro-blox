/**
 * Single Source of Truth for Maple Creek Town & 3× Home Lot Coordinates (in feet).
 * All snapping, collision, road geometry, curb stops, and landmarks derive from here
 * so coordinates can never drift out of sync.
 */
export const TOWN_LAYOUT = {
  /** 3× Home Lot dimensions centered at (0, 0) */
  HOME_LOT: {
    widthFt: 76,
    depthFt: 62,
    halfW: 38,
    halfD: 31,
  },
  /** Cedar perimeter fence around the 3× lot (back + west + east edges; front is open to sidewalk) */
  LOT_FENCE: {
    backZ: -30.5,
    westX: -37.5,
    eastX: 37.5,
    frontEndZ: 28.0,
  },
  /** Front 5'-wide concrete sidewalk */
  SIDEWALK: {
    centerZ: 32,
    widthFt: 5.0,
    innerEdgeZ: 29.5,
    outerEdgeZ: 34.5,
  },
  /** Main Maple Street (two 12' lanes = 24' total width) */
  MAPLE_ST: {
    centerZ: 46,
    widthFt: 24,
    northCurbZ: 34,
    southCurbZ: 58,
    /** Starter length (no expansions) and length once any street expansion is unlocked */
    starterLengthFt: 96,
    starterCenterX: 0,
    expandedLengthFt: 250,
    expandedCenterX: 8,
  },
  /** Default 14' × 22' concrete driveway aligned cleanly to the sidewalk/curb */
  DRIVEWAY_DEFAULT: {
    x: 24,
    z: 21,
    widthFt: 14,
    lengthFt: 22,
  },
  /** Cross-street X centers (East & West expansions) */
  CROSS_STREETS: {
    westX: -49,
    eastX: 49,
    widthFt: 22,
    /**
     * Cross streets stop at the back edge of the flat town pad (z = -31) so they never
     * run through Maple Creek, the Pirate Cove pad or the Farmstead pad.
     */
    northEndZ: -31,
    southEndZ: 111,
  },
  /** Expanded walkable world perimeter (covers Cafe, Lumberyard, Garden Shop & Farmstead Meadow!) */
  WORLD_BOUNDS: {
    minX: -128,
    maxX: 138,
    minZ: -95,
    maxZ: 112,
  },
} as const;
