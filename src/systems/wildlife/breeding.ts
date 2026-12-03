import type { StructuralPiece } from '../../construction';
import { planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { ROVER_DIMENSIONS } from '../../rover';
import type { AnimalState } from '../../wildlife';
import type { WildlifeCollision } from '../../wildlife-collision';
import { cellKey, enclosureCell, livestockEnclosure } from './enclosure';

export const LIVESTOCK_MATURITY_SECONDS = 600;
export const LIVESTOCK_BREEDING_SECONDS = 600;
export const MAX_WILDLIFE = 40;
const SPACE_PER_ANIMAL = 12;

export function livestockScale(animal: AnimalState) {
  return animal.juvenileAge === undefined ? 1 : 0.6 + 0.4 * animal.juvenileAge / LIVESTOCK_MATURITY_SECONDS;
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
    if (animal.health <= 0 || animal.juvenileAge === undefined) continue;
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
      const parents = occupants.filter(other => other.species === species && other.juvenileAge === undefined);
      if (parents.length < 2) {
        for (const other of occupants) if (other.species === species && other.breedingProgress !== undefined) other.breedingProgress = 0;
        continue;
      }
      if (occupants.length >= space || animals.length >= MAX_WILDLIFE) continue;
      for (const parent of parents) parent.breedingProgress = Math.min(LIVESTOCK_BREEDING_SECONDS, (parent.breedingProgress ?? 0) + dt);
      const ready = parents.filter(parent => parent.breedingProgress === LIVESTOCK_BREEDING_SECONDS);
      if (ready.length < 2) continue;
      let index = 0;
      while (animals.some(other => other.id === `${species}-${index}`)) index++;
      for (const cell of cells) {
        const height = heightAt(cell.x, cell.z);
        const child: AnimalState = {
          id: `${species}-${index}`, species, x: cell.x, z: cell.z,
          geographic: planetPositionToGeographic(cell.x, cell.z, height),
          homeX: cell.x, homeZ: cell.z, heading: ready[0].heading,
          health: species === 'cow' ? 4 : 3, behavior: 'wander', decisionTimer: 1,
          attackTimer: 0, decisions: 0, juvenileAge: 0, breedingProgress: 0,
        };
        const body = collision.animalBody(child);
        if (planetDistanceMeters(rover, child) < Math.max(2.4, Math.hypot(ROVER_DIMENSIONS.halfLength, ROVER_DIMENSIONS.halfWidth)) + body.radius) continue;
        const clearance = collision.moveBody({ body, to: body.pose, dt: 0 });
        if (clearance.status === 'incomplete') { reportUnavailable(clearance.reason ?? 'unavailable'); break; }
        if (clearance.status !== 'clear') continue;
        animals.push(child);
        occupants.push(child);
        ready[0].breedingProgress = 0;
        ready[1].breedingProgress = 0;
        born = true;
        break;
      }
    }
  }
  return born;
}
