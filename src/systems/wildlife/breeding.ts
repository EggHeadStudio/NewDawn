import type { StructuralPiece } from '../../construction';
import { planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { ROVER_DIMENSIONS } from '../../rover';
import type { AnimalState } from '../../wildlife';
import type { WildlifeCollision } from '../../wildlife-collision';
import { cellKey, enclosureCell, livestockEnclosure } from './enclosure';
import { animalMaturitySeconds, nextBirthIndex, recordBirthIndex } from './life-cycle';

export const LIVESTOCK_MATURITY_SECONDS = 600;
export const LIVESTOCK_BREEDING_SECONDS = 600;
export const MAX_WILDLIFE = 40;
const SPACE_PER_ANIMAL = 12;

export function livestockSex(animal: AnimalState) {
  // Old saves acquire a stable sex without rerolling on each load.
  return animal.sex ?? (Number(animal.id.split('-')[1]) % 2 === 0 ? 'female' : 'male');
}

export function livestockScale(animal: AnimalState) {
  return animal.juvenileAge === undefined ? 1 : 0.6 + 0.4 * animal.juvenileAge / animalMaturitySeconds(animal.species);
}

export function updateLivestockBreeding(
  animals: AnimalState[], pieces: readonly StructuralPiece[], hidden: ReadonlySet<string>,
  heightAt: (x: number, z: number) => number, collision: WildlifeCollision,
  rover: { x: number; z: number }, reportUnavailable: (reason: string) => void, dt: number,
) {
  if (!Number.isFinite(dt) || dt <= 0) return false;
  if (!Number.isFinite(rover.x) || !Number.isFinite(rover.z)) {
    reportUnavailable('unavailable');
    return false;
  }
  for (const animal of animals) {
    if (animal.health <= 0 || animal.juvenileAge === undefined || (animal.species !== 'cow' && animal.species !== 'sheep')) continue;
    animal.juvenileAge += dt;
    if (animal.juvenileAge >= LIVESTOCK_MATURITY_SECONDS) delete animal.juvenileAge;
  }
  const processed = new Set<string>();
  let born = false;
  for (const animal of animals.slice()) {
    if (animal.health <= 0 || (animal.species !== 'cow' && animal.species !== 'sheep')
      || processed.has(animal.id)) continue;
    const cells = livestockEnclosure(animal, pieces, heightAt, hidden);
    if (!cells) {
      if (animal.breedingProgress !== undefined) animal.breedingProgress = 0;
      processed.add(animal.id);
      continue;
    }
    const cellIds = new Set(cells.map(cellKey));
    const occupants = animals.filter(other => other.health > 0 && cellIds.has(cellKey(enclosureCell(other))));
    for (const other of occupants) processed.add(other.id);
    const area = cells.length * 4 * Math.cos(planetPositionToGeographic(animal.x, animal.z).latitude * Math.PI / 180);
    const space = Math.floor((area + 1e-6) / SPACE_PER_ANIMAL);
    for (const species of ['cow', 'sheep'] as const) {
      const parents = occupants.filter(other => other.species === species && other.juvenileAge === undefined
        && other.health >= (species === 'cow' ? 4 : 3) * 0.75
        && other.behavior !== 'flee' && other.behavior !== 'chase').sort((a, b) => a.id.localeCompare(b.id));
      if (!parents.some(parent => livestockSex(parent) === 'female') || !parents.some(parent => livestockSex(parent) === 'male')) {
        for (const other of occupants) if (other.species === species && other.breedingProgress !== undefined) other.breedingProgress = 0;
        continue;
      }
      if (occupants.length >= space || animals.length >= MAX_WILDLIFE) continue;
      for (const parent of parents) parent.breedingProgress = Math.min(LIVESTOCK_BREEDING_SECONDS, (parent.breedingProgress ?? 0) + dt);
      const ready = parents.filter(parent => parent.breedingProgress === LIVESTOCK_BREEDING_SECONDS);
      const mother = ready.find(parent => livestockSex(parent) === 'female');
      const father = ready.find(parent => livestockSex(parent) === 'male');
      if (!mother || !father) continue;
      // Remember the high-water mark on both parents: cleanup never reuses a dead child's identity.
      const index = nextBirthIndex(animals, species);
      if (index === undefined) continue;
      for (const cell of cells) {
        const height = heightAt(cell.x, cell.z);
        if (!Number.isFinite(height) || height <= 0.1) continue;
        const child: AnimalState = {
          id: `${species}-${index}`, species, x: cell.x, z: cell.z,
          geographic: planetPositionToGeographic(cell.x, cell.z, height),
          homeX: cell.x, homeZ: cell.z, heading: ready[0].heading,
          health: species === 'cow' ? 4 : 3, behavior: 'wander', decisionTimer: 1,
          attackTimer: 0, decisions: 0, juvenileAge: 0, breedingProgress: 0,
          sex: index % 2 === 0 ? 'female' : 'male', birthSerial: index,
        };
        const body = collision.animalBody(child);
        if (planetDistanceMeters(rover, child) < Math.max(2.4, Math.hypot(ROVER_DIMENSIONS.halfLength, ROVER_DIMENSIONS.halfWidth)) + body.radius) continue;
        const clearance = collision.moveBody({ body, to: body.pose, dt: 0 });
        if (clearance.status === 'incomplete') { reportUnavailable(clearance.reason ?? 'unavailable'); break; }
        if (clearance.status !== 'clear') continue;
        animals.push(child);
        occupants.push(child);
        mother.breedingProgress = 0;
        father.breedingProgress = 0;
        recordBirthIndex(animals, species, index);
        born = true;
        break;
      }
    }
  }
  return born;
}
