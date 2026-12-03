import { geographicDistanceMeters } from '../../geography';
import { planetPositionToGeographic } from '../../planet';
import type { AnimalState, Species } from '../../wildlife';

const herdSpecies: readonly Species[] = ['cow', 'sheep', 'deer', 'reindeer'];

export function isHerdSpecies(species: Species) {
  return herdSpecies.includes(species);
}

export function herdLeader(animal: AnimalState, animals: readonly AnimalState[]) {
  if (!isHerdSpecies(animal.species)) return undefined;
  const position = animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
  let leader: AnimalState | undefined;
  for (const other of animals) {
    if (other.species !== animal.species || other.health <= 0 || other.id >= animal.id) continue;
    const distance = geographicDistanceMeters(position, other.geographic ?? planetPositionToGeographic(other.x, other.z));
    if (distance > 4 && distance < 18 && (!leader || other.id < leader.id)) leader = other;
  }
  return leader;
}
