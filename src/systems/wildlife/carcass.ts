import type { AnimalState } from '../../wildlife';

export const CARCASS_LIFETIME_SECONDS = 15 * 60;
export const CARCASS_BONES_SECONDS = 10 * 60;
export type CarcassStage = 'fresh' | 'decaying' | 'bones' | 'soil' | 'cleanup';

export function carcassStage(age: number): CarcassStage {
  if (!Number.isFinite(age) || age >= CARCASS_LIFETIME_SECONDS) return 'cleanup';
  return age < 120 ? 'fresh' : age < CARCASS_BONES_SECONDS ? 'decaying' : age < 840 ? 'bones' : 'soil';
}

export function makeCarcass(animal: AnimalState) {
  // Repeated damage/death notifications must not replenish an existing resource.
  if (animal.health <= 0 && animal.carcassAge !== undefined) {
    animal.health = 0;
    return;
  }
  animal.health = 0;
  animal.carcassAge = 0;
  animal.behavior = 'rest';
  delete animal.activity;
  delete animal.breedingProgress;
}

export function advanceCarcasses(animals: AnimalState[], dt: number) {
  if (!Number.isFinite(dt) || dt < 0) return;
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
