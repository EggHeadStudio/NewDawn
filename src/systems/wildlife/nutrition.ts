import type { AnimalState, Species } from '../../wildlife';
import type { WildlifeEnvironment } from './environment';

/** Optional appetite: old saves start sated, never retroactively starved. */
export interface WildlifeNutrition { hunger?: number; carcassFood?: number }
export function carcassFoodYield(species: Species) { return species === 'deer' ? 3 : 1; }
export function remainingCarcassFood(animal: AnimalState) {
  if (animal.health !== 0 || animal.carcassAge === undefined || animal.carcassAge >= 24 * 3600) return 0;
  return Math.max(0, animal.carcassFood ?? carcassFoodYield(animal.species));
}
export function harvestableCarcassFood(animal: AnimalState) {
  return (animal.carcassAge ?? Infinity) < 12 * 3600 ? Math.floor(remainingCarcassFood(animal) + 1e-8) : 0;
}
export function validWildlifeNutrition(animal: Record<string, unknown>) {
  const { hunger, carcassFood } = animal;
  return (hunger === undefined || typeof hunger === 'number' && Number.isFinite(hunger) && hunger >= 0 && hunger <= 1)
    && (carcassFood === undefined || animal.health === 0 && typeof carcassFood === 'number' && Number.isFinite(carcassFood)
      && carcassFood >= 0 && carcassFood <= (animal.species === 'deer' ? 3 : 1));
}
export function advanceWildlifeHunger(animal: AnimalState, dt: number) {
  if (!Number.isFinite(dt) || dt <= 0 || animal.health <= 0) return;
  if (!['deer', 'reindeer', 'moose', 'cow', 'sheep', 'horse', 'rabbit', 'wolf', 'fox', 'bear'].includes(animal.species)) return;
  const exertion = animal.behavior === 'flee' || animal.behavior === 'chase' ? 1.5 : animal.activity === 'sleep' ? 0.4 : 1;
  animal.hunger = Math.min(1, (animal.hunger ?? 0) + Math.min(dt, 30) * exertion / 600);
}
export function wildlifeNeedsFood(animal: AnimalState) { return (animal.hunger ?? 0) >= 0.35; }
export function mayGraze(species: Species, biome: string, environment?: WildlifeEnvironment) {
  if (!['deer', 'reindeer', 'moose', 'cow', 'sheep', 'horse', 'rabbit'].includes(species)) return false;
  if (biome !== 'grass' && biome !== 'forest') return false;
  return !environment || environment.weather !== 'Storm' && environment.temperatureC > -5;
}
/** Eating wild vegetation satisfies appetite only: it never creates Pack food,
 * health or tame trust. Landscape forage depletion/regrowth is a later system. */
export function graze(animal: AnimalState, dt: number) {
  if (!Number.isFinite(dt) || dt <= 0) return;
  animal.hunger = Math.max(0, (animal.hunger ?? 0) - Math.min(dt, 30) * 0.035);
  animal.behavior = 'rest'; animal.activity = 'feed';
  animal.decisionTimer = Math.max(animal.decisionTimer, 2);
}
