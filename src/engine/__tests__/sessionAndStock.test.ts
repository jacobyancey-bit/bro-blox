import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { useEconomyStore, SHIFT_DURATION_SEC, ECONOMY_TICK_SEC } from '../../store/useEconomyStore';
import { computePhaseMaterialPlan, evaluateStarterPhase, useStarterJourneyStore } from '../../store/useStarterJourneyStore';
import { inspectHomeForRepair } from '../../store/useRepairCrewStore';
import { computePriceMultiplier } from '../../data/economySchema';
import { BUILDING_SCIENCE_DB } from '../../data/buildingScience';
import { SHOWCASE_BLUEPRINTS } from '../../data/blueprints';

describe('pallet stock consumption & active session persistence', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
      clear: () => { mem.clear(); },
      key: (i: number) => Array.from(mem.keys())[i] ?? null,
      get length() { return mem.size; },
    };
    useLifeStore.setState({
      creative: false,
      pallet: {
        lumber: 0,
        sheathing: 1,
        siding: 0,
        shingles: 0,
        tarp: 0,
        insulation: 0,
        drywall: 0,
        mud: 0,
        primer: 0,
        dropcloth: 0,
      },
    });
    useGameStore.getState().loadShowcaseBlueprint(SHOWCASE_BLUEPRINTS[0].id);
  });

  it('consumes 1 OSB sheathing from pallet, persists wall to active session, and blocks when empty', () => {
    const walls = useGameStore.getState().blueprint.walls;
    const w0 = walls[0].id;
    const w1 = walls[1].id;

    useGameStore.getState().setActiveTool('sheathing');
    useGameStore.getState().interactWithWallTool(w0);

    // 1. Wall 0 is sheathed & pallet stock dropped from 1 -> 0
    expect(useGameStore.getState().blueprint.walls[0].layers.hasSheathing).toBe(true);
    expect(useLifeStore.getState().pallet.sheathing).toBe(0);

    // 2. Active session snapshot in localStorage matches!
    const raw = localStorage.getItem('hearth_and_beam_active_session_v1');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(parsed.blueprint.walls[0].layers.hasSheathing).toBe(true);

    // 3. Second wall is blocked when pallet has 0 OSB, with Supply Shop CTA toast
    useGameStore.getState().interactWithWallTool(w1);
    expect(useGameStore.getState().blueprint.walls[1].layers.hasSheathing).toBe(false);
    expect(useGameStore.getState().toastMessage).toContain('Supply Shop');

    // 4. Creative Mode bypasses pallet stock cleanly
    useLifeStore.setState({ creative: true });
    useGameStore.getState().interactWithWallTool(w1);
    expect(useGameStore.getState().blueprint.walls[1].layers.hasSheathing).toBe(true);
  });

  it('installs roof shingles with Shingles tool, consumes pallet stock, and updates HearthGuard roof status', () => {
    const bpBefore = useGameStore.getState().blueprint;
    expect(bpBefore.roof?.hasShingles).toBe(false);

    // HearthGuard sees roof as open while rafters are unshingled
    const inspectOpen = inspectHomeForRepair(bpBefore, {}, {}, !!(useGameStore.getState().showRoof && bpBefore.roof?.hasShingles));
    expect(inspectOpen.roofOpen).toBe(true);

    // With 0 shingles on pallet, tool blocks and suggests Supply Shop
    useGameStore.getState().applyRoofShinglesTool();
    expect(useGameStore.getState().blueprint.roof?.hasShingles).toBe(false);
    expect(useGameStore.getState().toastMessage).toContain('Roof Shingles');

    // Add 1 bundle of shingles, apply tool -> roof sealed & stock drops to 0
    useLifeStore.getState().addToPallet({ shingles: 1 });
    useGameStore.getState().applyRoofShinglesTool();
    const bpAfter = useGameStore.getState().blueprint;
    expect(bpAfter.roof?.hasShingles).toBe(true);
    expect(useLifeStore.getState().pallet.shingles).toBe(0);

    // HearthGuard now reports roof as closed/shingled
    const inspectClosed = inspectHomeForRepair(bpAfter, {}, {}, !!(useGameStore.getState().showRoof && bpAfter.roof?.hasShingles));
    expect(inspectClosed.roofOpen).toBe(false);
  });

  it('auto clocks out timed industry shifts after SHIFT_DURATION_SEC and keeps initial demand balanced', () => {
    // Initial stock (24) vs base demand (1.4) should NOT trigger 140% Surge Demand
    expect(computePriceMultiplier(24, 1.4)).toBeLessThanOrEqual(1.0);

    useEconomyStore.getState().resetEconomy();
    useEconomyStore.getState().joinShift('timber');
    expect(useEconomyStore.getState().playerShiftIndustryId).toBe('timber');
    expect(useEconomyStore.getState().shiftSecondsLeft).toBe(SHIFT_DURATION_SEC);

    const ticksNeeded = Math.ceil(SHIFT_DURATION_SEC / ECONOMY_TICK_SEC);
    for (let i = 0; i < ticksNeeded; i++) {
      useEconomyStore.getState().tick();
    }
    expect(useEconomyStore.getState().playerShiftIndustryId).toBeNull();
    expect(useEconomyStore.getState().shiftSecondsLeft).toBe(0);
  });

  it('computes exact Phase 3 shortfall (4 Insulation, 18 Drywall Hands-On; 4/4 Quick-Build) and completes Phase 3 in one order', () => {
    // Prepare Phase 1 & 2 done (sheathed + sided + shingled) on Starter Cottage
    useLifeStore.setState({ creative: true });
    const walls = useGameStore.getState().blueprint.walls;
    useGameStore.getState().setActiveTool('sheathing');
    walls.forEach((w) => useGameStore.getState().interactWithWallTool(w.id));
    useGameStore.getState().setActiveTool('siding');
    walls.forEach((w) => useGameStore.getState().interactWithWallTool(w.id));
    useGameStore.getState().applyRoofShinglesTool();

    // Switch back to normal mode with empty pallet
    useLifeStore.setState({
      creative: false,
      pallet: {
        lumber: 0,
        sheathing: 0,
        siding: 0,
        shingles: 0,
        tarp: 0,
        insulation: 0,
        drywall: 0,
        mud: 0,
        primer: 0,
        dropcloth: 0,
      },
    });
    useGameStore.setState({ realismAssist: false });

    // Hands-On shortfall: 4 Insulation + 18 Drywall (5+5+4+4)
    const handsOnPlan = computePhaseMaterialPlan(
      'phase3_drywall',
      useGameStore.getState().blueprint,
      useLifeStore.getState().pallet,
      false,
      {}
    );
    expect(handsOnPlan.shortfall).toEqual({ insulation: 4, drywall: 18 });

    // Quick-Build shortfall: 4 Insulation + 4 Drywall
    const quickPlan = computePhaseMaterialPlan(
      'phase3_drywall',
      useGameStore.getState().blueprint,
      useLifeStore.getState().pallet,
      true,
      {}
    );
    expect(quickPlan.shortfall).toEqual({ insulation: 4, drywall: 4 });

    // Deliver the exact Hands-On shortfall once, then finish all 4 walls
    useLifeStore.getState().addToPallet(handsOnPlan.shortfall);
    useGameStore.getState().setActiveTool('insulate');
    walls.forEach((w) => useGameStore.getState().interactWithWallTool(w.id));
    // Clicking an already-insulated wall produces a valid BUILDING_SCIENCE_DB specId!
    useGameStore.getState().interactWithWallTool(walls[0].id);
    const insulHover = useGameStore.getState().hoveredPart;
    expect(insulHover?.specId).toBe('insulation_batt');
    expect(BUILDING_SCIENCE_DB[insulHover!.specId]).toBeTruthy();

    // Hang all 18 sheets across 4 walls in Hands-On mode with zero shortfall
    useGameStore.getState().setActiveTool('drywall');
    for (const w of useGameStore.getState().blueprint.walls) {
      for (let i = 0; i < w.layers.drywallPanels.length; i++) {
        useGameStore.getState().interactWithWallTool(w.id, i);
      }
    }
    expect(useLifeStore.getState().pallet.insulation).toBe(0);
    expect(useLifeStore.getState().pallet.drywall).toBe(0);

    const evalPhase3 = evaluateStarterPhase(
      'phase3_drywall',
      useGameStore.getState().blueprint,
      true,
      {},
      { west: false, east: false, south: false, farm: false },
      null,
      null
    );
    expect(evalPhase3.done).toBe(true);
  });

  it('persists Quick-Build paint progress & realismAssist, subtracts in-transit orders, and gates Phase 6 on a new street', () => {
    // 1. In-transit orders subtract from shortfall so players cannot accidentally double-order
    const planWithTruck = computePhaseMaterialPlan(
      'phase4_paint',
      useGameStore.getState().blueprint,
      useLifeStore.getState().pallet,
      false,
      {},
      [{ status: 'scheduled', items: { mud: 4, primer: 4 } }]
    );
    expect(planWithTruck.hasMissing).toBe(false);
    expect(planWithTruck.items.find((i) => i.id === 'mud')?.inTransit).toBe(4);

    // 2. Quick-Build painting sets wallPaintProgress=100 and persists both wallPaintProgress & realismAssist
    useLifeStore.setState({ creative: true });
    const w0 = useGameStore.getState().blueprint.walls[0].id;
    useGameStore.getState().setActiveTool('sheathing');
    useGameStore.getState().interactWithWallTool(w0);
    useGameStore.getState().setActiveTool('drywall');
    useGameStore.getState().toggleRealismAssist(); // Quick-Build ON
    useGameStore.getState().interactWithWallTool(w0);
    useGameStore.getState().setActiveTool('mud');
    useGameStore.getState().interactWithWallTool(w0);
    useGameStore.getState().setActiveTool('primer');
    useGameStore.getState().interactWithWallTool(w0);
    useGameStore.getState().setActiveTool('paintbrush');
    useGameStore.getState().interactWithWallTool(w0);

    expect(useGameStore.getState().wallPaintProgress[w0]).toBe(100);
    const saved = JSON.parse(localStorage.getItem('hearth_and_beam_active_session_v1') || '{}');
    expect(saved.wallPaintProgress?.[w0]).toBe(100);
    expect(saved.realismAssist).toBe(true);

    // 3. Phase 6 requires a NEW street beyond East St (unlocked in tutorial Step 5)
    const eastOnly = evaluateStarterPhase(
      'phase6_town',
      useGameStore.getState().blueprint,
      true,
      useGameStore.getState().wallPaintProgress,
      { west: false, east: true, south: false, farm: false },
      'timber',
      null
    );
    expect(eastOnly.done).toBe(false);

    const withWest = evaluateStarterPhase(
      'phase6_town',
      useGameStore.getState().blueprint,
      true,
      useGameStore.getState().wallPaintProgress,
      { west: true, east: true, south: false, farm: false },
      'timber',
      null
    );
    expect(withWest.done).toBe(true);
  });

  it('clears wallPaintProgress and returns player-bought furniture to storage on Replay Starter Phase 1', () => {
    useLifeStore.setState({ creative: false, storage: { accentchair: 1, table: 1 } });
    // Place two bought pieces + paint a wall
    useGameStore.getState().setFurnishType('accentchair');
    useGameStore.getState().placeFurniture([2, 0, 2]);
    useGameStore.getState().setFurnishType('table');
    useGameStore.getState().placeFurniture([-2, 0, 2]);
    useGameStore.getState().setWallPaintProgress('st-back', 100);

    expect(useLifeStore.getState().storage.accentchair ?? 0).toBe(0);
    expect(useLifeStore.getState().storage.table ?? 0).toBe(0);

    // Replay Starter Phase 1 -> paint progress cleared & bought furniture returned to storage!
    useStarterJourneyStore.getState().startStarterHomeBuild();

    expect(useGameStore.getState().wallPaintProgress).toEqual({});
    const saved = JSON.parse(localStorage.getItem('hearth_and_beam_active_session_v1') || '{}');
    expect(saved.wallPaintProgress).toEqual({});
    expect(useLifeStore.getState().storage.accentchair).toBe(1);
    expect(useLifeStore.getState().storage.table).toBe(1);
  });
});
