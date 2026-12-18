import { describe, it, expect } from 'vitest';
import {
  EMPLOYEE_SCHEMA_RULESET,
  INDUSTRY_SCHEMAS,
  computeEmployeeEffectivePace,
  computePriceMultiplier,
  NpcEmployee,
} from '../../data/economySchema';

describe('employee schema & town economy ruleset', () => {
  it('enforces NPC base pace at 1/4 of a player worker', () => {
    expect(EMPLOYEE_SCHEMA_RULESET.npcBasePace).toBe(0.25);
    expect(EMPLOYEE_SCHEMA_RULESET.playerWorkerPace).toBe(1.0);
    expect(
      EMPLOYEE_SCHEMA_RULESET.playerWorkerPace / EMPLOYEE_SCHEMA_RULESET.npcBasePace
    ).toBe(4);
  });

  it('scales NPC effective pace down smoothly when needs drop', () => {
    const happy: NpcEmployee = {
      id: 'e1',
      name: 'Clara',
      role: 'Sawyer',
      industryId: 'timber',
      basePace: 0.25,
      wallet: 20,
      needs: { food: 100, rest: 100, comfort: 100, housing: 100 },
      lastAction: '',
    };
    const tired: NpcEmployee = {
      ...happy,
      needs: { food: 0, rest: 0, comfort: 0, housing: 0 },
    };

    expect(computeEmployeeEffectivePace(happy)).toBeCloseTo(0.25, 4);
    expect(computeEmployeeEffectivePace(tired)).toBeCloseTo(
      0.25 * EMPLOYEE_SCHEMA_RULESET.minNeedEfficiency,
      4
    );
  });

  it('computes surplus discounts and shortage surges within safe bounds', () => {
    expect(computePriceMultiplier(100, 2)).toBe(0.75);
    expect(computePriceMultiplier(1, 5)).toBe(1.4);
  });

  it('defines self-building Tier 2 and Tier 3 spinoff dependencies', () => {
    expect(INDUSTRY_SCHEMAS.finishing.builtOn?.industryId).toBe('timber');
    expect(INDUSTRY_SCHEMAS.garden.builtOn?.industryId).toBe('bakery');
    expect(INDUSTRY_SCHEMAS.logistics.builtOn?.industryId).toBe('finishing');
    expect(INDUSTRY_SCHEMAS.housing.builtOn?.industryId).toBe('finishing');
  });
});
