import { defaultAppearance, type CharacterAppearance } from '../../appearance';
import type { Outfit } from '../../assets';

export interface CharacterProfile {
  outfit: Outfit;
  appearance: CharacterAppearance;
  characterName: string;
  npcAppearanceSeed: number;
}

export function createCharacterProfile(seed: number): CharacterProfile {
  const outfit: Outfit = 'ember';
  return {
    outfit,
    appearance: defaultAppearance(outfit),
    characterName: 'Survivor',
    npcAppearanceSeed: ((seed >>> 0) + 53917) >>> 0,
  };
}
