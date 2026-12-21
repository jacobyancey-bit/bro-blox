import type { PlacedInteractiveAsset } from '../store/useInteractiveAssetsStore';
import type { StructuralPartKind } from '../data/assets/structuralTypes';

/**
 * Phase 9 Maintenance & Workshop Station Tiers:
 * - field_tool:   Carried avatar hand tools (hammer, screwdriver, wrench, drill) usable anywhere in the room.
 * - workbench:    Requires a placed `base_workbench` within range (precision guitar neck / woodworking swaps).
 * - tablesaw:     Requires a placed `base_tablesaw` within range (heavy timber beams & architectural trim).
 * - garage_lift:  Requires a placed `base_garage_lift` within range (vehicle engines, transmissions, wheels, cabs/beds).
 */
export type MaintenanceTier = 'field_tool' | 'workbench' | 'tablesaw' | 'garage_lift';

export type FieldToolSpecId =
  | 'mod_tool_hammer'
  | 'mod_tool_screwdriver'
  | 'mod_tool_wrench'
  | 'mod_tool_drill';

export interface FieldToolDef {
  id: FieldToolSpecId;
  label: string;
  icon: string;
}

export const FIELD_TOOLS: readonly FieldToolDef[] = [
  { id: 'mod_tool_hammer', label: 'Hammer', icon: '🔨' },
  { id: 'mod_tool_screwdriver', label: 'Screwdriver', icon: '🪛' },
  { id: 'mod_tool_wrench', label: 'Wrench', icon: '🔧' },
  { id: 'mod_tool_drill', label: 'Power Drill', icon: '⚡' },
];

export const STATION_RANGE_FT = 22;

export interface MaintenanceRequirement {
  tier: MaintenanceTier;
  stationSpecId?: 'base_workbench' | 'base_tablesaw' | 'base_garage_lift';
  stationLabel: string;
  acceptedFieldTools?: readonly FieldToolSpecId[];
}

export interface MaintenanceCheckResult {
  allowed: boolean;
  requirement: MaintenanceRequirement;
  reason: string;
  usedToolOrStation: string | null;
}

/** Maps a structural part kind to its required Phase 9 MaintenanceTier. */
export function getMaintenanceRequirement(partKind?: StructuralPartKind): MaintenanceRequirement {
  switch (partKind) {
    case 'truck_engine':
    case 'truck_transmission':
    case 'truck_wheel':
    case 'truck_cab':
    case 'truck_bed':
    case 'veh_tires':
    case 'veh_bumpers':
    case 'veh_fenders':
    case 'veh_skirts':
    case 'veh_roof':
      return {
        tier: 'garage_lift',
        stationSpecId: 'base_garage_lift',
        stationLabel: 'Two-Post Garage Lift',
      };
    case 'beam_bracket':
      return {
        tier: 'tablesaw',
        stationSpecId: 'base_tablesaw',
        stationLabel: 'Cabinet Table Saw',
      };
    case 'guitar_neck':
    case 'door':
    case 'countertop':
    case 'chest_lid':
      return {
        tier: 'workbench',
        stationSpecId: 'base_workbench',
        stationLabel: 'Woodworking Workbench',
      };
    case 'guitar_pickup':
    case 'guitar_bridge':
    case 'guitar_strings':
    case 'hardware':
    case 'truck_headlights':
      return {
        tier: 'field_tool',
        stationLabel: 'Field Hand Tool (Screwdriver / Wrench / Drill)',
        acceptedFieldTools: ['mod_tool_screwdriver', 'mod_tool_wrench', 'mod_tool_drill'],
      };
    default:
      return {
        tier: 'field_tool',
        stationLabel: 'Any Field Hand Tool',
        acceptedFieldTools: [
          'mod_tool_hammer',
          'mod_tool_screwdriver',
          'mod_tool_wrench',
          'mod_tool_drill',
        ],
      };
  }
}

/**
 * Evaluates whether the player can execute a structural swap/repair on `targetPos`
 * given placed stations in the room and the currently carried field tool.
 */
export function evaluateMaintenanceAccess(
  partKind: StructuralPartKind | undefined,
  targetPos: [number, number, number],
  allItems: readonly PlacedInteractiveAsset[],
  equippedTool: FieldToolSpecId | null,
  enforced: boolean
): MaintenanceCheckResult {
  const requirement = getMaintenanceRequirement(partKind);
  if (!enforced) {
    return {
      allowed: true,
      requirement,
      reason: 'Sandbox Build Mode (free swaps)',
      usedToolOrStation: equippedTool ?? requirement.stationSpecId ?? 'sandbox',
    };
  }

  if (requirement.tier === 'field_tool') {
    const accepted = requirement.acceptedFieldTools ?? [];
    if (equippedTool && (accepted.length === 0 || accepted.includes(equippedTool))) {
      return {
        allowed: true,
        requirement,
        reason: `Ready with carried ${FIELD_TOOLS.find((t) => t.id === equippedTool)?.label ?? 'tool'}`,
        usedToolOrStation: equippedTool,
      };
    }
    // Also allow if an accepted field tool is placed nearby in the room (within 10 ft)
    const nearbyTool = allItems.find(
      (it) =>
        accepted.includes(it.specId as FieldToolSpecId) &&
        Math.hypot(it.position[0] - targetPos[0], it.position[2] - targetPos[2]) <= 10
    );
    if (nearbyTool) {
      return {
        allowed: true,
        requirement,
        reason: `Using nearby ${nearbyTool.specId.replace('mod_tool_', '')}`,
        usedToolOrStation: nearbyTool.specId,
      };
    }
    return {
      allowed: false,
      requirement,
      reason: `Equip a ${requirement.stationLabel} to perform this field swap.`,
      usedToolOrStation: null,
    };
  }

  // Station tier: check for required station placed within STATION_RANGE_FT
  const station = allItems.find(
    (it) =>
      it.specId === requirement.stationSpecId &&
      Math.hypot(it.position[0] - targetPos[0], it.position[2] - targetPos[2]) <= STATION_RANGE_FT
  );
  if (station) {
    return {
      allowed: true,
      requirement,
      reason: `${requirement.stationLabel} in range`,
      usedToolOrStation: station.specId,
    };
  }

  return {
    allowed: false,
    requirement,
    reason: `Place a ${requirement.stationLabel} within ${STATION_RANGE_FT} ft for heavy swaps.`,
    usedToolOrStation: null,
  };
}
