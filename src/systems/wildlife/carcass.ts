import type { AnimalState } from '../../wildlife';

export const CARCASS_LIFETIME_SECONDS = 15 * 60;

export function makeCarcass(animal: AnimalState) {
  animal.health = 0;
  animal.carcassAge = 0;
  animal.behavior = 'rest';
}

export function advanceCarcasses(animals: AnimalState[], dt: number) {
  for (let i = animals.length - 1; i >= 0; i--) {
    const animal = animals[i];
    if (animal.health > 0) continue;
    if (animal.carcassAge === undefined) {
      animals.splice(i, 1);
      continue;
    }
    animal.carcassAge += Math.max(0, dt);
    if (animal.carcassAge >= CARCASS_LIFETIME_SECONDS) animals.splice(i, 1);
  }
}
