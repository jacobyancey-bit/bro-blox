/** Anyone in the world. The player wears the look picked in the avatar menu; everyone else gets their own approved look. */
import React, { useMemo } from 'react';
import { approvedLook, lookFor, type AvatarLook } from '../../engine/avatarRules';
import { useAvatarLook } from '../../store/useAvatarLook';
import { useGameStore } from '../../store/useGameStore';
import type { CharacterAppearance } from '../../types/character';
import { townCarOf, type ApprovedVehicleId } from '../../engine/vehicleRules';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { RiggedAvatar, type AvatarAnimState } from './RiggedAvatar';

interface Props { appearance: CharacterAppearance; animStateRef?: React.MutableRefObject<AvatarAnimState>; activeTool?: string; paintColor?: string; heldOverride?: string; car?: ApprovedVehicleId | null; /** Work clothes. */ job?: 'mechanic'; /** A look and voice of their own, for townspeople. */ look?: AvatarLook; voice?: string }
export const Person: React.FC<Props> = ({ appearance, animStateRef, car, job, look, voice }) => {
  const isPlayer = useGameStore((s) => s.character === appearance), mine = useAvatarLook((s) => s.look);
  // The car the player is sitting in: from the moment they are on the seat until they climb out.
  const driving = useInteractiveAssetsStore((s) => {
    const t = s.vehicleTransition, uid = s.drivingVehicleUid ?? (t && (t.phase === 'entering' ? t.progress > 0.35 : t.progress < 0.45) ? t.uid : null);
    return uid ? townCarOf(s.items.find((i) => i.uid === uid)?.specId ?? '') : null;
  });
  const theirs = useMemo(() => (job === 'mechanic' ? approvedLook({ ...lookFor('Moss', 'jacket'), hat: 'cap', hatColor: '#c2552d', hatPattern: 'plain', glasses: null, cloth: '#2f4f63' }) : lookFor(appearance.name)), [appearance.name, job]);
  return <React.Suspense fallback={null}><RiggedAvatar look={isPlayer ? mine : look ?? theirs} animStateRef={animStateRef} car={car ?? (isPlayer ? driving : null)} voiceKey={isPlayer ? 'player' : voice ?? appearance.name} /></React.Suspense>;
};
