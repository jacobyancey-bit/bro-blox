import { describe, expect, it } from 'vitest';
import { PURGE_FLAG, purgeOldCaches } from '../../boot/purgeOldCaches';

function memStorage(init: Record<string, string>): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

describe('one-time cache purge', () => {
  it('clears old placed-item saves once and keeps everything else; later saves survive', () => {
    const ls = memStorage({
      hearth_and_beam_tilelab_v1: '{}',
      hearth_and_beam_world_tiles_v2: '{}',
      hearth_and_beam_world_tiles_sq_0_0_v2: '{}',
      hearth_and_beam_interactive_assets_v1: '{}',
      hearth_and_beam_avatar_v1: 'keep me',
      'hb.hud.allPanels': '1',
    });
    expect(purgeOldCaches(ls).sort()).toEqual([
      'hearth_and_beam_interactive_assets_v1',
      'hearth_and_beam_tilelab_v1',
      'hearth_and_beam_world_tiles_sq_0_0_v2',
      'hearth_and_beam_world_tiles_v2',
    ]);
    expect(ls.getItem('hearth_and_beam_avatar_v1')).toBe('keep me');
    expect(ls.getItem('hb.hud.allPanels')).toBe('1');
    expect(ls.getItem(PURGE_FLAG)).not.toBeNull();
    // Items placed after the purge persist: a second boot removes nothing.
    ls.setItem('hearth_and_beam_tilelab_v1', '{"new":1}');
    expect(purgeOldCaches(ls)).toEqual([]);
    expect(ls.getItem('hearth_and_beam_tilelab_v1')).toBe('{"new":1}');
  });
});
