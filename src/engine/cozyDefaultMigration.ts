import type { CharacterAppearance, LayerItemId, OutfitStyleId } from '../types/character';
import { isModularRigModelId } from './appearanceMigration';

/**
 * Closest Cozy Stylized (CozyAvatar v2) outfit for each Classic Blocky pack costume.
 * Used once per save to move pack characters onto the stylized look; hair, skin,
 * face and every colour are kept as they are.
 */
export const CLASSIC_COSTUME_TO_COZY: Record<
  string,
  { outfitStyle: OutfitStyleId; layerItem?: LayerItemId; hasToolbelt?: boolean }
> = {
  Casual_Female: { outfitStyle: 'casual' },
  Casual2_Female: { outfitStyle: 'sundress' },
  Casual3_Female: { outfitStyle: 'hoodie', layerItem: 'scarf' },
  Worker_Female: { outfitStyle: 'overalls', hasToolbelt: true },
  Worker_Male: { outfitStyle: 'overalls', hasToolbelt: true },
  Chef_Female: { outfitStyle: 'casual', layerItem: 'apron' },
  Suit_Female: { outfitStyle: 'blazer' },
  Cowboy_Female: { outfitStyle: 'casual', layerItem: 'vest' },
  Witch: { outfitStyle: 'gown', layerItem: 'capelet' },
  Pirate_Female: { outfitStyle: 'raincoat' },
  Ninja_Female: { outfitStyle: 'hoodie' },
  Casual_Male: { outfitStyle: 'casual' },
  Pug: { outfitStyle: 'casual' },
};

export function isClassicCostumeId(modelId: string | undefined): boolean {
  return !!modelId && modelId !== 'custom' && !isModularRigModelId(modelId);
}

/**
 * One-time move of a saved appearance onto Cozy Stylized. Appearances already marked
 * `cozyDefaultMigrated` are returned untouched, so a player who later opts back into a
 * Classic Blocky Costume keeps it.
 */
export function migrateToCozyDefault(saved: Partial<CharacterAppearance>): Partial<CharacterAppearance> {
  if (saved.cozyDefaultMigrated) return saved;
  const next: Partial<CharacterAppearance> = { ...saved, cozyDefaultMigrated: true };
  if (!isClassicCostumeId(saved.animatedModelId)) {
    if (saved.animatedModelId === undefined) next.animatedModelId = 'custom';
    return next;
  }
  const target = CLASSIC_COSTUME_TO_COZY[saved.animatedModelId!] ?? { outfitStyle: 'casual' as const };
  next.animatedModelId = 'custom';
  next.outfitStyle = target.outfitStyle;
  if (target.layerItem && (!saved.layerItem || saved.layerItem === 'none')) next.layerItem = target.layerItem;
  if (target.hasToolbelt !== undefined) next.hasToolbelt = target.hasToolbelt;
  return next;
}
