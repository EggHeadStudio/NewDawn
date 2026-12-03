import * as THREE from 'three';
import { animateAnimal, createAnimal, disposeAnimal, updateBirdFlightHeight } from '../../animal-assets';
import { attachAuthoredAnimal, updateAuthoredAnimal } from '../../authored-animal';
import { dampAngle } from '../../camera';
import { geographicDistanceMeters, type GeographicPosition } from '../../geography';
import { planetPositionToGeographic } from '../../planet';
import type { AnimalState } from '../../wildlife';
import type { World } from '../../world';
import { createCarcassVisuals } from './carcass-visual';
import { livestockScale } from './breeding';

export interface WildlifePresentationDependencies {
  readonly scene: THREE.Scene;
  readonly world: Pick<World, 'heightAt'>;
  readonly playerGeographic: GeographicPosition;
  wildlife: AnimalState[];
}

export function createWildlifePresentation(deps: WildlifePresentationDependencies) {
  const animalModels = new Map<string, THREE.Group>();
  const previousAnimalPositions = new Map<string, GeographicPosition>();
  const carcasses = createCarcassVisuals(deps.scene);

  function removeAnimal(id: string) {
    carcasses.remove(id);
    const model = animalModels.get(id);
    if (!model) return;
    deps.scene.remove(model);
    disposeAnimal(model);
    animalModels.delete(id);
    previousAnimalPositions.delete(id);
  }

  function resetWildlife(states: AnimalState[]) {
    for (const id of [...animalModels.keys()]) removeAnimal(id);
    deps.wildlife = states.map(animal => ({ ...animal }));
    updateAnimalModels(performance.now(), 0);
  }

  function updateAnimalModels(time: number, dt: number) {
    const live = new Set(deps.wildlife.map(animal => animal.id));
    for (const id of animalModels.keys()) if (!live.has(id)) removeAnimal(id);
    for (const animal of deps.wildlife) {
      let model = animalModels.get(animal.id);
      if (!model) {
        model = createAnimal(animal.species, Number(animal.id.split('-')[1]));
        model.userData.wildlifeBaseScale = model.scale.clone();
        attachAuthoredAnimal(model, animal.species, Number(animal.id.split('-')[1]));
        model.rotation.y = animal.heading;
        animalModels.set(animal.id, model);
        deps.scene.add(model);
      }
      if (animal.health > 0 || !model.userData.carcassScaleSet) {
        model.scale.copy(model.userData.wildlifeBaseScale as THREE.Vector3).multiplyScalar(livestockScale(animal));
        if (animal.health <= 0) model.userData.carcassScaleSet = true;
      }
      if (animal.health <= 0 && animal.carcassAge !== undefined) {
        model.position.set(animal.x, deps.world.heightAt(animal.x, animal.z), animal.z);
        const current = animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
        carcasses.update(animal.id, model, animal.carcassAge, model.position.y,
          geographicDistanceMeters(deps.playerGeographic, current) < 25, time);
        continue;
      }
      const flying = animal.species === 'bird' && animal.behavior === 'fly';
      let flightHeight = 0;
      if (animal.species === 'bird') {
        const previous = typeof model.userData.flightHeight === 'number' ? model.userData.flightHeight : flying ? 2.5 : 0;
        flightHeight = updateBirdFlightHeight(previous, flying, dt);
        model.userData.flightHeight = flightHeight;
      }
      const flightMotion = animal.species === 'bird' && (flying || flightHeight > 0.2);
      const bob = Math.sin(time * 0.002) * 0.3 * Math.min(1, flightHeight / 2.5);
      model.position.set(animal.x, deps.world.heightAt(animal.x, animal.z) + flightHeight + bob, animal.z);
      model.rotation.y = dampAngle(model.rotation.y, animal.heading, 8, dt);
      let authored = false;
      if (model.userData.authoredAnimal) {
        const current = animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
        const previous = previousAnimalPositions.get(animal.id);
        const speed = previous && dt > 0 ? geographicDistanceMeters(previous, current) / dt : 0;
        previousAnimalPositions.set(animal.id, current);
        authored = updateAuthoredAnimal(model, dt, speed, flightMotion ? 'fly' : animal.behavior,
          geographicDistanceMeters(deps.playerGeographic, current) < 50);
      }
      if (!authored) animateAnimal(model, animal.species, animal.species === 'bird' ? flightMotion : animal.behavior !== 'rest', time,
        animal.species === 'snake' ? (x, z) => deps.world.heightAt(x, z) : undefined);
    }
  }

  return { animalModels, removeAnimal, resetWildlife, updateAnimalModels };
}
