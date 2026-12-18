import { describe, it, expect } from 'vitest';
import { evaluateGrandCharter } from '../../store/useEndGameStore';
import { SHOWCASE_BLUEPRINTS, makeFinishedLayers } from '../../data/blueprints';
import { INDUSTRY_ORDER, IndustryId } from '../../data/economySchema';
import type { IndustryRuntime } from '../../store/useEconomyStore';

function makeIndustries(allUnlocked: boolean): Record<IndustryId, IndustryRuntime> {
  const rec = {} as Record<IndustryId, IndustryRuntime>;
  for (const id of INDUSTRY_ORDER) {
    rec[id] = {
      id,
      unlocked: allUnlocked || id === 'timber' || id === 'bakery',
      level: allUnlocked ? 2 : 1,
      xp: 0,
      stock: 20,
      demand: 1.5,
      priceMultiplier: 1.0,
      lastOutputPerTick: 1,
      npcPace: 0.5,
      playerPace: 0,
      totalProduced: 10,
    };
  }
  return rec;
}

describe('Maple Creek Grand Charter End-Game evaluator', () => {
  it('starts at 0/5 completed pillars on a brand-new Starter Cottage', () => {
    const starter = SHOWCASE_BLUEPRINTS[0];
    const snap = evaluateGrandCharter({
      blueprint: starter,
      showRoof: true,
      roleplayCoins: 0,
      unlockedStreets: { west: false, east: false, south: false, farm: false },
      wallHealth: {},
      industries: makeIndustries(false),
      claimedStarterPhases: [],
    });
    expect(snap.completedCount).toBe(0);
    expect(snap.allPillarsDone).toBe(false);
  });

  it('reaches 5/5 and unlocks Grand Charter when all pillars are satisfied', () => {
    const finished = {
      ...SHOWCASE_BLUEPRINTS[0],
      walls: SHOWCASE_BLUEPRINTS[0].walls.map((w) => ({
        ...w,
        layers: makeFinishedLayers(20, true),
      })),
      roof: { ...SHOWCASE_BLUEPRINTS[0].roof!, hasShingles: true },
    };
    const snap = evaluateGrandCharter({
      blueprint: finished,
      showRoof: true,
      roleplayCoins: 550,
      unlockedStreets: { west: true, east: true, south: true, farm: true },
      wallHealth: {},
      industries: makeIndustries(true),
      claimedStarterPhases: [
        'phase1_shell',
        'phase2_roof',
        'phase3_drywall',
        'phase4_paint',
        'phase5_furnish',
      ],
    });
    expect(snap.completedCount).toBe(5);
    expect(snap.allPillarsDone).toBe(true);
    expect(snap.overallPct).toBe(100);
  });
});
