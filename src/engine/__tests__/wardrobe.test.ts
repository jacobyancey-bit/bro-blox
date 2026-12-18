import { describe, it, expect, beforeEach } from 'vitest';
import { useWardrobeStore } from '../../store/useWardrobeStore';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { DEFAULT_CHARACTER } from '../../types/character';

describe('Thread & Timber Boutique Wardrobe Store', () => {
  beforeEach(() => {
    useLifeStore.setState({ creative: false });
    useGameStore.setState({ roleplayCoins: 100 });
    useWardrobeStore.setState({ ownedIds: {}, savedPresets: [] });
  });

  it('keeps starter hairstyles, outfits, and accessories free & unlocked', () => {
    const store = useWardrobeStore.getState();
    expect(store.isOwned('hair', 'ponytail')).toBe(true);
    expect(store.isOwned('outfit', 'overalls')).toBe(true);
    expect(store.isOwned('accessory', 'bow')).toBe(true);
    expect(store.isOwned('back', 'toolpack')).toBe(true);
  });

  it('locks boutique items until purchased with Roleplay Stars', () => {
    const store = useWardrobeStore.getState();
    expect(store.isOwned('outfit', 'sundress')).toBe(false);

    const res = store.buyItem('outfit', 'sundress'); // 35 ⭐
    expect(res.ok).toBe(true);
    expect(useWardrobeStore.getState().isOwned('outfit', 'sundress')).toBe(true);
    expect(useGameStore.getState().roleplayCoins).toBe(65);
  });

  it('blocks purchase when player does not have enough Stars', () => {
    useGameStore.setState({ roleplayCoins: 10 });
    const res = useWardrobeStore.getState().buyItem('outfit', 'gown'); // 85 ⭐
    expect(res.ok).toBe(false);
    expect(useWardrobeStore.getState().isOwned('outfit', 'gown')).toBe(false);
  });

  it('saves and deletes custom outfit presets cleanly (up to 6)', () => {
    const r1 = useWardrobeStore.getState().savePreset('Rainy Day', {
      ...DEFAULT_CHARACTER,
      outfitStyle: 'raincoat',
    });
    expect(r1.ok).toBe(true);
    expect(useWardrobeStore.getState().savedPresets).toHaveLength(1);
    const id = useWardrobeStore.getState().savedPresets[0].id;
    useWardrobeStore.getState().deletePreset(id);
    expect(useWardrobeStore.getState().savedPresets).toHaveLength(0);
  });
});
