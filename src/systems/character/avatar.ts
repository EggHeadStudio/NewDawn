import * as THREE from 'three';
import { appearanceFromSeed, type CharacterAppearance } from '../../appearance';
import { createCharacter } from '../../assets';
import { attachAuthoredCharacter } from '../../authored-character';

export function createPlayer(look: CharacterAppearance) {
  const character = createCharacter(look);
  const fallback = new THREE.Group();
  fallback.name = 'player-fallback-visual';
  fallback.add(...character.children);
  character.add(fallback);
  return character;
}

export function taruAppearance(seedValue: number): CharacterAppearance {
  return { ...appearanceFromSeed(seedValue), body: 'feminine', hair: 'short', hairColor: 'brown',
    facialHair: 'none', hat: 'none', height: 'medium' };
}

export function createAuthoredCharacterLoader(toast: (message: string) => void) {
  let characterLoadErrorShown = false;
  let backpackLoadErrorShown = false;

  return function useAuthoredCharacter(character: THREE.Group, look: CharacterAppearance, backpack = false, highBun = false) {
    attachAuthoredCharacter(character, look, error => {
      console.error('Could not load authored character; using procedural fallback', error);
      if (!characterLoadErrorShown) {
        characterLoadErrorShown = true;
        toast('Character assets could not be loaded; using fallback');
      }
    }, { backpack, highBun, onBackpackError: error => {
      console.error('Could not load backpack art', error);
      if (!backpackLoadErrorShown) {
        backpackLoadErrorShown = true;
        toast('Backpack art could not be loaded');
      }
    } });
  };
}
