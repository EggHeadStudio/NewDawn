import { geographicDistanceMeters } from '../../geography';
import { planetPositionToGeographic } from '../../planet';
import type { AnimalState } from '../../wildlife';
import { CARCASS_LIFETIME_SECONDS } from './carcass';

const edibleSpecies = new Set(['deer', 'rabbit', 'sheep', 'squirrel', 'cow', 'reindeer', 'moose']);

export function scavengingTarget(predator: AnimalState, animals: readonly AnimalState[], maxHealth: number) {
  if (predator.health >= maxHealth) return undefined;
  const origin = predator.geographic ?? planetPositionToGeographic(predator.x, predator.z);
  let nearest: AnimalState | undefined;
  let nearestDistance = 9;
  for (const animal of animals) {
    if (animal.health !== 0 || animal.carcassAge === undefined || !Number.isFinite(animal.carcassAge)
      || animal.carcassAge < 0 || animal.carcassAge >= CARCASS_LIFETIME_SECONDS || !edibleSpecies.has(animal.species)) continue;
    const distance = geographicDistanceMeters(origin, animal.geographic ?? planetPositionToGeographic(animal.x, animal.z));
    if (distance < nearestDistance) { nearest = animal; nearestDistance = distance; }
  }
  return nearest;
}

export function consumeCarcass(predator: AnimalState, carcass: AnimalState, maxHealth: number, dt: number) {
  if (carcass.health !== 0 || carcass.carcassAge === undefined || !Number.isFinite(carcass.carcassAge)
    || carcass.carcassAge < 0 || !Number.isFinite(dt) || dt <= 0) return;
  const gain = Math.max(0, Math.min(maxHealth - predator.health, dt * 0.25,
    (CARCASS_LIFETIME_SECONDS - carcass.carcassAge) / 60));
  predator.health += gain;
  carcass.carcassAge += gain * 60;
}
