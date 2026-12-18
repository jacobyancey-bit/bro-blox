import { describe, it, expect } from 'vitest';
import { HOUSE_RECIPES, GENERATED_SHOWCASE_BLUEPRINTS } from '../../data/houseRecipes';
import { computeStructuralWarnings } from '../../store/useGameStore';
import { findFurnitureLayoutIssues } from '../furniturePlacement';

describe('House Recipe Generator — All Generated Showcase Homes', () => {
  it('generates all 5 unique recipe homes with zero structural warnings and zero furniture overlaps/door blocks', () => {
    expect(GENERATED_SHOWCASE_BLUEPRINTS.length).toBe(HOUSE_RECIPES.length);
    expect(GENERATED_SHOWCASE_BLUEPRINTS.length).toBeGreaterThanOrEqual(5);

    for (const bp of GENERATED_SHOWCASE_BLUEPRINTS) {
      // 1. Structural integrity (4 exterior walls, valid roof, zero warnings)
      expect(bp.walls.filter((w) => w.isExterior).length).toBe(4);
      expect(bp.roof).toBeDefined();
      expect(computeStructuralWarnings(bp), `Structural warnings in ${bp.id}`).toEqual([]);

      // 2. Furniture placement validity (ZERO overlaps, ZERO wall clips, ZERO door blocks!)
      const issues = findFurnitureLayoutIssues(bp);
      expect(issues, `Layout issues in ${bp.id}: ${JSON.stringify(issues)}`).toEqual([]);

      // 3. Every finished recipe home includes wall fixtures (lightswitch / outlet / art)
      const wallFixtures = bp.furniture.filter((f) => f.position[1] >= 1.0);
      expect(wallFixtures.length, `${bp.id} should include wall fixtures`).toBeGreaterThan(0);
    }
  });
});
