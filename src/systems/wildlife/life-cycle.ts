import { geographicDistanceMeters } from '../../geography';
import { movePlanetPosition, planetPositionToGeographic } from '../../planet';
import { wildlifeMaxHealth, type AnimalState, type Species } from '../../wildlife';
import { LIVESTOCK_BREEDING_SECONDS, LIVESTOCK_MATURITY_SECONDS, livestockSex, MAX_WILDLIFE } from './breeding';
import type { WildlifeEnvironment } from './environment';

const wildBreeders: readonly Species[] = ['deer', 'rabbit', 'reindeer', 'bird', 'horse'];
export function supportsAnimalGrowth(species: Species) {
  return species === 'cow' || species === 'sheep' || wildBreeders.includes(species);
}
export function animalMaturitySeconds(species: Species) {
  return species === 'horse' ? 5400 : species === 'deer' || species === 'reindeer' ? 3600 : species === 'bird' ? 900 : LIVESTOCK_MATURITY_SECONDS;
}
export function animalBreedingSeconds(species: Species) {
  return wildBreeders.includes(species) ? 1800 : LIVESTOCK_BREEDING_SECONDS;
}
export function nextBirthIndex(animals: readonly AnimalState[], species: Species) {
  const index = 1 + Math.max(-1, ...animals.filter(other => other.species === species)
    .flatMap(other => [Number(other.id.split('-')[1]), other.birthSerial ?? -1]));
  return Number.isSafeInteger(index) && index <= 1_000_000 ? index : undefined;
}
export function recordBirthIndex(animals: readonly AnimalState[], species: Species, index: number) {
  for (const other of animals) if (other.species === species) other.birthSerial = index;
}
export interface WildlifeReproductionHabitat {
  environment: WildlifeEnvironment;
  heightAt(x: number, z: number): number;
  /** Must check real obstacles AND bodies; unavailable data must return false. */
  canOccupy(child: AnimalState): boolean;
  suitableHabitat(species: Species, x: number, z: number): boolean;
  /** Birds require an actual nest site before eggs/young can be represented. */
  hasNest?(animal: AnimalState): boolean;
}

/**
 * Optional bounded wild life-cycle slice. Explicit parent wiring is required.
 * Active-time growth/courtship is accelerated gameplay, not real gestation biology.
 * No retroactive offline births or whole-planet population simulation.
 */
export function updateWildlifeReproduction(animals: AnimalState[], dt: number, habitat: WildlifeReproductionHabitat) {
  if (!Number.isFinite(dt) || dt <= 0) return false;
  const step = Math.min(dt, 30);
  const original = animals.slice();
  for (const animal of original) {
    if (animal.health <= 0 || !wildBreeders.includes(animal.species) || animal.juvenileAge === undefined) continue;
    animal.juvenileAge += step;
    if (animal.juvenileAge >= animalMaturitySeconds(animal.species)) delete animal.juvenileAge;
  }
  const environment = habitat.environment;
  if (environment.season !== 'Spring' || environment.weather === 'Storm'
    || !Number.isFinite(environment.temperatureC) || environment.temperatureC < 2) return false;
  if (animals.length >= MAX_WILDLIFE) return false;
  const origin = (animal: AnimalState) => animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
  const calm = (animal: AnimalState) => animal.health >= wildlifeMaxHealth(animal.species) * 0.75 && animal.juvenileAge === undefined
    && (animal.hunger ?? 0) < 0.7 && animal.behavior !== 'flee' && animal.behavior !== 'chase' && animal.activity !== 'home';
  for (const mother of original.slice().sort((a, b) => a.id.localeCompare(b.id))) {
    if (!wildBreeders.includes(mother.species) || !calm(mother) || livestockSex(mother) !== 'female') continue;
    if (animals.filter(other => other.species === mother.species).length >= 8) continue;
    if (mother.species === 'bird' && !habitat.hasNest?.(mother)) continue;
    const mate = original.find(other => other.id !== mother.id && other.species === mother.species
      && calm(other) && livestockSex(other) === 'male' && geographicDistanceMeters(origin(mother), origin(other)) < 6
      && geographicDistanceMeters(planetPositionToGeographic(mother.homeX, mother.homeZ),
        planetPositionToGeographic(other.homeX, other.homeZ)) < 24);
    if (!mate) continue;
    const required = animalBreedingSeconds(mother.species);
    mother.breedingProgress = Math.min(required, (mother.breedingProgress ?? 0) + step);
    if (mother.breedingProgress < required) continue;
    const index = nextBirthIndex(animals, mother.species);
    if (index === undefined) continue;
    for (let attempt = 0; attempt < 8; attempt++) {
      const location = movePlanetPosition(mother, attempt * 45, 2.5, origin(mother));
      const height = habitat.heightAt(location.x, location.z);
      if (!Number.isFinite(height) || height <= 0.1 || !habitat.suitableHabitat(mother.species, location.x, location.z)) continue;
      const child: AnimalState = {
        id: `${mother.species}-${index}`, species: mother.species, x: location.x, z: location.z,
        geographic: { ...location.geographic, altitude: height },
        homeX: mother.homeX, homeZ: mother.homeZ, heading: mother.heading,
        health: wildlifeMaxHealth(mother.species),
        behavior: 'rest', decisionTimer: 1, attackTimer: 0, decisions: 0, juvenileAge: 0,
        sex: index % 2 === 0 ? 'female' : 'male',
      };
      if (!habitat.canOccupy(child)) continue;
      animals.push(child);
      recordBirthIndex(animals, mother.species, index);
      mother.breedingProgress = 0;
      return true; // hard one-birth-per-call bound, even after a huge elapsed time
    }
  }
  return false;
}

/** Call once per simulation tick; reset on world load to discard transient backlog. */
export function createWildlifeReproductionRuntime(deps: {
  animals(): AnimalState[];
  habitat(): WildlifeReproductionHabitat;
  onBirth?(): void;
}) {
  let elapsed = 0;
  return {
    reset() { elapsed = 0; },
    update(dt: number) {
      if (!Number.isFinite(dt) || dt <= 0) return false;
      elapsed = Math.min(30, elapsed + dt);
      if (elapsed < 2) return false;
      const step = elapsed;
      elapsed = 0;
      const born = updateWildlifeReproduction(deps.animals(), step, deps.habitat());
      if (born) deps.onBirth?.();
      return born;
    },
  };
}
