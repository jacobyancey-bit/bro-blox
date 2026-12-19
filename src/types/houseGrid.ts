// Grid-square model for the house: every concrete square and every flooring
// square is its own editable cell on a 1' or 1/2' grid.

export type GridResolutionFt = 0.5 | 1;

/** What a concrete square is. Porch squares sit slightly lower than the slab. */
export type SlabCellKind = 'slab' | 'porch';

export type FlooringId =
  | 'hardwood_oak'
  | 'hardwood_walnut'
  | 'lvp_greige'
  | 'tile_white'
  | 'tile_slate'
  | 'carpet_cream'
  | 'porch_decking'
  | 'polished_concrete'
  | 'brick_pavers';

/** `${ix},${iz}` where the square covers [ix*res, (ix+1)*res) on X and Z (feet). */
export type CellKey = string;

export interface FloorCell {
  flooring: FlooringId;
  /** 'auto' squares are rewritten by the auto rules; 'manual' squares never are. */
  source: 'auto' | 'manual';
  ruleId?: string;
}

export interface AutoFloorSettings {
  enabled: boolean;
  disabledRuleIds: string[];
  /** Per-rule flooring override, e.g. { 'bedroom-carpet': 'hardwood_walnut' } */
  overrides: Partial<Record<string, FlooringId>>;
}

export interface HouseGrid {
  version: 1;
  resolutionFt: GridResolutionFt;
  slab: Record<CellKey, SlabCellKind>;
  floor: Record<CellKey, FloorCell>;
  auto: AutoFloorSettings;
}
