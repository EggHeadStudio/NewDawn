import { geographicBearing, geographicDistanceMeters } from '../../geography';
import { movePlanetPosition, planetPositionToGeographic } from '../../planet';
import type { AnimalState, Species } from '../../wildlife';
import type { WildlifeEnvironment } from './environment';

const herdSpecies: readonly Species[] = ['cow', 'sheep', 'deer', 'reindeer', 'horse'];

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

const position = (animal: AnimalState) => animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
  const distance = (a: AnimalState, b: AnimalState) => geographicDistanceMeters(position(a), position(b));

  /** Snapshot membership prevents update-order cascades; home anchors survive unload/reload. */
  export function groupMembers(animal: AnimalState, animals: readonly AnimalState[]) {
    if (!isHerdSpecies(animal.species) && animal.species !== 'bird') return [];
    return animals.filter(other => other.health > 0 && other.species === animal.species
      && geographicDistanceMeters(planetPositionToGeographic(animal.homeX, animal.homeZ),
        planetPositionToGeographic(other.homeX, other.homeZ)) < 24 && distance(animal, other) < 40)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  export function groupMovement(animal: AnimalState, animals: readonly AnimalState[]) {
    const members = groupMembers(animal, animals);
    if (members.length < 2) return undefined;
    const close = members.find(other => other.id !== animal.id && distance(animal, other) < 1.8);
    if (close) {
      // Separate before cohesion; never steer every animal to the same point.
      const away = geographicDistanceMeters(position(animal), position(close)) < 0.01
        ? animal.heading * 180 / Math.PI + (animal.id < close.id ? 90 : -90)
        : undefined;
      if (away !== undefined) return movePlanetPosition(animal, away, 2, position(animal));
      return movePlanetPosition(animal, geographicBearing(position(close), position(animal)), 2, position(animal));
    }
    const leader = members[0];
    if (leader.id === animal.id) return undefined;
    const rank = members.findIndex(other => other.id === animal.id);
    const spacing = animal.species === 'bird' ? 2.5 : 3.5;
    const slot = movePlanetPosition(leader, leader.heading * 180 / Math.PI + (rank % 2 ? 145 : -145),
      spacing * Math.ceil(rank / 2), position(leader));
    const gap = geographicDistanceMeters(position(animal), slot.geographic);
    return gap > (animal.species === 'bird' ? 1 : 1.5) ? slot : undefined;
  }

  /** A bounded seasonal forage excursion, not a claim of continent-scale migration. */
  export function seasonalForageTarget(animal: AnimalState, animals: readonly AnimalState[], environment?: WildlifeEnvironment) {
    if (!environment || !isHerdSpecies(animal.species) || environment.weather === 'Storm') return undefined;
    // Foraging may steer active animals, not cancel their scheduled idle/graze.
    // updateWildlife decrements this timer before querying the seasonal target.
    if (animal.behavior === 'rest' && animal.decisionTimer > 0) return undefined;
    const members = groupMembers(animal, animals);
    const leader = members[0] ?? animal;
    if (leader.id !== animal.id) return undefined;
    const bearing = { Spring: 30, Summer: 100, Autumn: 210, Winter: 285 }[environment.season];
    const waypoint = movePlanetPosition({ x: leader.homeX, z: leader.homeZ }, bearing, 20);
    return geographicDistanceMeters(position(animal), waypoint.geographic) > 3 ? waypoint : undefined;
  }
