import { geographicDistanceMeters } from '../../geography';
import { planetPositionToGeographic } from '../../planet';
import type { AnimalState } from '../../wildlife';
import { CARCASS_BONES_SECONDS } from './carcass';
import { remainingCarcassFood, wildlifeNeedsFood } from './nutrition';

const edibleSpecies = new Set(['deer', 'rabbit', 'sheep', 'squirrel', 'cow', 'reindeer', 'moose', 'horse']);

export function scavengingTarget(predator: AnimalState, animals: readonly AnimalState[], maxHealth: number, feeding = false) {
  if (predator.health >= maxHealth && !wildlifeNeedsFood(predator) && !(feeding && (predator.hunger ?? 0) > 0.05)) return undefined;
  const origin = predator.geographic ?? planetPositionToGeographic(predator.x, predator.z);
  let nearest: AnimalState | undefined;
  let nearestDistance = 9;
  for (const animal of animals) {
    if (animal.health !== 0 || animal.carcassAge === undefined || !Number.isFinite(animal.carcassAge)
      || animal.carcassAge < 0 || animal.carcassAge >= CARCASS_BONES_SECONDS || remainingCarcassFood(animal) <= 0
      || !edibleSpecies.has(animal.species)) continue;
    const distance = geographicDistanceMeters(origin, animal.geographic ?? planetPositionToGeographic(animal.x, animal.z));
    if (distance < nearestDistance) { nearest = animal; nearestDistance = distance; }
  }
  return nearest;
}

export function consumeCarcass(predator: AnimalState, carcass: AnimalState, maxHealth: number, dt: number) {
  if (carcass.health !== 0 || carcass.carcassAge === undefined || !Number.isFinite(carcass.carcassAge)
    || carcass.carcassAge < 0 || !Number.isFinite(dt) || dt <= 0) return;
  const gain = Math.max(0, Math.min(Math.max(maxHealth - predator.health, (predator.hunger ?? 0) / 0.35), dt * 0.25,
    remainingCarcassFood(carcass), (CARCASS_BONES_SECONDS - carcass.carcassAge) / 60));
  carcass.carcassFood = Math.max(0, remainingCarcassFood(carcass) - gain);
  predator.health = Math.min(maxHealth, predator.health + gain);
  if (predator.hunger !== undefined) predator.hunger = Math.max(0, predator.hunger - gain * 0.35);
  carcass.carcassAge += gain * 60;
}
