import { describe, expect, it } from 'vitest';
import {
  buildTestSaveFixtures,
  getTestSaveFixtureById,
  MANAGED_TEST_SAVE_KEYS,
} from '../testSaveFixtures';
import {
  ACTIVE_TEST_SAVE_KEY,
  applyTestSaveSnapshot,
  exportCurrentSaveSnapshot,
  getTestSaveStatus,
  parseTestSaveJson,
  REAL_SAVE_BACKUP_KEY,
  restoreRealSave,
} from '../testSaveManager';

/** Lightweight in-memory Storage stub for deterministic tests */
function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('Test Save Fixtures & Safe Backup/Restore Manager', () => {
  it('provides 10 valid, unique built-in fixtures with parseable JSON session payloads', () => {
    const fixtures = buildTestSaveFixtures();
    expect(fixtures.length).toBe(10);
    expect(getTestSaveFixtureById('terrain-explore')).toBeTruthy();

    const ids = new Set(fixtures.map((f) => f.id));
    expect(ids.size).toBe(fixtures.length);

    for (const f of fixtures) {
      expect(f.version).toBe(1);
      expect(f.storage.hearth_and_beam_active_session_v1).toBeTruthy();
      const session = JSON.parse(f.storage.hearth_and_beam_active_session_v1);
      expect(Array.isArray(session.blueprint.walls)).toBe(true);
      expect(session.blueprint.walls.length).toBeGreaterThanOrEqual(4);
      // Never includes saved_builds_v1
      expect(f.storage['hearth_and_beam_saved_builds_v1']).toBeUndefined();
    }
  });

  it('backs up real save once, preserves saved builds across multiple fixture switches, and restores cleanly', () => {
    const storage = createMemoryStorage({
      hearth_and_beam_coins_v1: '1835',
      hearth_and_beam_saved_builds_v1: '[{"id":"daughters-dream-house"}]',
      hearth_and_beam_tutorial_v1: JSON.stringify({ step: 'done', shopUnlockedByDemo: true, npcUnlockedName: 'Maya' }),
    });

    const f1 = getTestSaveFixtureById('fresh-starter')!;
    const f2 = getTestSaveFixtureById('builder-mode-furnished')!;

    // Switch 1: backs up real save (1835 coins) and applies fresh-starter (150 coins)
    expect(applyTestSaveSnapshot(f1, storage).ok).toBe(true);
    expect(storage.getItem('hearth_and_beam_coins_v1')).toBe('150');
    expect(storage.getItem('hearth_and_beam_saved_builds_v1')).toBe('[{"id":"daughters-dream-house"}]');
    expect(storage.getItem(REAL_SAVE_BACKUP_KEY)).toBeTruthy();
    expect(getTestSaveStatus(storage).activeTestSave?.id).toBe('fresh-starter');

    // Switch 2: loads another fixture WITHOUT overwriting the real-save backup!
    expect(applyTestSaveSnapshot(f2, storage).ok).toBe(true);
    expect(storage.getItem('hearth_and_beam_coins_v1')).toBe('1500');
    expect(getTestSaveStatus(storage).activeTestSave?.id).toBe('builder-mode-furnished');

    // Restore: returns to exact original 1835 coins, removes keys that didn't exist originally, clears backup
    expect(restoreRealSave(storage).ok).toBe(true);
    expect(storage.getItem('hearth_and_beam_coins_v1')).toBe('1835');
    expect(storage.getItem('hearth_and_beam_saved_builds_v1')).toBe('[{"id":"daughters-dream-house"}]');
    expect(storage.getItem('hearth_and_beam_dealership_v1')).toBeNull();
    expect(storage.getItem(REAL_SAVE_BACKUP_KEY)).toBeNull();
    expect(storage.getItem(ACTIVE_TEST_SAVE_KEY)).toBeNull();
    expect(getTestSaveStatus(storage).hasRealSaveBackup).toBe(false);
  });

  it('exports and re-imports custom JSON test saves cleanly', () => {
    const storage = createMemoryStorage({
      hearth_and_beam_coins_v1: '777',
      hearth_and_beam_clock_v1: JSON.stringify({ clockMode: 'game_time', gameHour: 14, dayNumber: 3, season: 'autumn' }),
      hearth_and_beam_saved_builds_v1: '[{"id":"keep-me"}]',
    });

    const exported = exportCurrentSaveSnapshot('My Custom Case!', 'My Custom Case', 'QA repro', storage);
    expect(exported.id).toBe('my-custom-case-');
    expect(exported.storage.hearth_and_beam_coins_v1).toBe('777');
    expect(exported.storage['hearth_and_beam_saved_builds_v1']).toBeUndefined();

    const parsed = parseTestSaveJson(JSON.stringify(exported));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.snapshot.storage.hearth_and_beam_coins_v1).toBe('777');
    }

    const bad = parseTestSaveJson('{"hello":"world"}');
    expect(bad.ok).toBe(false);

    // Ensure managed keys list never includes saved_builds
    expect(MANAGED_TEST_SAVE_KEYS).not.toContain('hearth_and_beam_saved_builds_v1');
  });
});
