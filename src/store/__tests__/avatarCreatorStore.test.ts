import { afterAll, describe, expect, it, vi } from 'vitest';
import { AVATAR_STORAGE_KEY, AVATAR_PRESETS, importAvatarAppearance } from '../../engine/avatarAppearance';
import { PLAYER_RADIUS_FT } from '../../engine/worldTiles/worldTiles';
import { GROUND_LIFT_FT } from '../../engine/worldTiles/tileInstances';
import { GROUND_SLAB_THICKNESS_FT } from '../../engine/worldTiles/groundTransitions';

// Stubbed before the stores are imported below, so their boot load sees a (empty) localStorage too.
const data = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
  setItem: (k: string, v: string) => void data.set(k, v),
  removeItem: (k: string) => void data.delete(k),
  clear: () => data.clear(),
});
afterAll(() => vi.unstubAllGlobals());

describe('Character Creator store → game character → localStorage', async () => {
  const { useGameStore, CHARACTER_STORAGE_KEY, attachAvatar } = await import('../useGameStore');
  const { useAvatarCreatorStore, applyAvatarPreset, patchAvatar, importAvatarText, exportCurrentAvatar, randomizeAvatar } =
    await import('../useAvatarCreatorStore');

  it('every character has an avatar attached at boot', () => {
    expect(useGameStore.getState().character.avatar).toBeTruthy();
  });

  it('editing saves the avatar under hearth_and_beam_avatar_v1 and on the character', () => {
    patchAvatar({ hairBase: 'curly', accessory: 'cap' });
    const saved = importAvatarAppearance(data.get(AVATAR_STORAGE_KEY)!);
    expect(saved.ok && saved.value.hairBase).toBe('curly');
    expect(saved.ok && saved.value.accessory).toBe('cap');
    const c = useGameStore.getState().character;
    expect(c.avatar?.hairBase).toBe('curly');
    expect(c.modularLoadout?.headTop?.itemId).toBe('cap');
    expect(JSON.parse(data.get(CHARACTER_STORAGE_KEY)!).avatar.hairBase).toBe('curly');
  });

  it('a reload restores the saved avatar over the saved character', () => {
    applyAvatarPreset('night_owl');
    const reloaded = attachAvatar(JSON.parse(data.get(CHARACTER_STORAGE_KEY)!));
    expect(reloaded.avatar).toEqual(AVATAR_PRESETS.find((p) => p.id === 'night_owl')!.appearance);
  });

  it('legacy Character Studio edits flow into the saved avatar', () => {
    useGameStore.getState().updateCharacter({ hairColor: '#7eb59e' });
    const saved = importAvatarAppearance(data.get(AVATAR_STORAGE_KEY)!);
    expect(saved.ok && saved.value.hairColor).toBe('#7eb59e');
  });

  it('export / import / randomize go through the same path', () => {
    const text = exportCurrentAvatar();
    randomizeAvatar(() => 0.3);
    expect(importAvatarText(text)).toEqual({ ok: true, warnings: [] });
    expect(exportCurrentAvatar()).toBe(text);
    expect(importAvatarText('nope').ok).toBe(false);
  });

  it('the Outfit tab zooms out to the whole body, Face / Hair back to the head', () => {
    const st = useAvatarCreatorStore.getState();
    st.setTab('outfit');
    expect(useAvatarCreatorStore.getState().focus).toBe('body');
    expect(useAvatarCreatorStore.getState().orbit.dist).toBeGreaterThanOrEqual(8);
    st.setTab('presets');
    expect(useAvatarCreatorStore.getState().focus).toBe('body');
    st.setTab('hair');
    expect(useAvatarCreatorStore.getState().focus).toBe('head');
    expect(useAvatarCreatorStore.getState().orbit.dist).toBeLessThanOrEqual(5);
  });

  it('orbit pitch and zoom stay inside their limits; closing clears the preview', () => {
    const st = useAvatarCreatorStore.getState();
    st.orbitBy(0, 99);
    expect(useAvatarCreatorStore.getState().orbit.pitch).toBeLessThanOrEqual(0.9);
    st.zoomBy(100);
    expect(useAvatarCreatorStore.getState().orbit.dist).toBeLessThanOrEqual(7);
    useAvatarCreatorStore.setState({ open: true });
    st.setPreview('sleepy');
    useAvatarCreatorStore.getState().setOpen(false);
    expect(useAvatarCreatorStore.getState().preview).toBeNull();
  });
});

describe('collision body is untouched by the avatar work', () => {
  it('keeps the 0.85 ft radius and the 0.082 ft top-priority ground surface she stands on', () => {
    expect(PLAYER_RADIUS_FT).toBe(0.85);
    expect(GROUND_LIFT_FT + 0.012 + GROUND_SLAB_THICKNESS_FT).toBeCloseTo(0.082, 6);
  });
});
