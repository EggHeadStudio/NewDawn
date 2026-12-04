import type { AnimalState } from '../../wildlife';

// Transient admission/pose readiness is NOT persisted sleep. A loaded sleeping
// snapshot must not advertise harvest before its authored rig revalidates support.
const animalReadiness = new WeakMap<AnimalState, boolean>();
export function setAnimalCorpseReady(animal: AnimalState, ready: boolean) { animalReadiness.set(animal, ready); }
export function animalCorpseReady(animal: AnimalState) {
  return animalReadiness.get(animal) ?? !animal.corpsePhysics;
}
