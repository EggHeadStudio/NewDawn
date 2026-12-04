import * as THREE from 'three';
import { animateAnimal, createAnimal, disposeAnimal, updateBirdFlightHeight } from '../../animal-assets';
import { attachAuthoredAnimal, updateAuthoredAnimal, updateAuthoredAnimalPose } from '../../authored-animal';
import { dampAngle } from '../../camera';
import { geographicDistanceMeters, type GeographicPosition } from '../../geography';
import { bearingToProjectedAngle, planetPositionToGeographic } from '../../planet';
import type { AnimalState } from '../../wildlife';
import type { World } from '../../world';
import { createCarcassVisuals } from './carcass-visual';
import { livestockScale } from './breeding';
import type { WildlifeEnvironment } from './environment';
import { checkedHomeSite, createWildlifeHomes, type WildlifeHomeResolver } from './homes';
import { updateQuadrupedTerrainPose } from './terrain-posture';
import { createAnimalCorpseRuntime } from './animal-corpse-runtime';
import { cloneAnimalCorpse } from './animal-corpse-state';
import { bodyWorldContact } from './body-contact';
import type { BodyContact } from './body-ragdoll';
import type { CorpseBudget } from './corpse-budget';
import { updateCreatureLOD } from '../../creature-lod';
import { updateAuthoredSnakeTerrain } from '../../authored-animal';

export interface WildlifePresentationDependencies {
  readonly scene: THREE.Scene;
  readonly world: Pick<World, 'heightAt'>;
  readonly playerGeographic: GeographicPosition;
  wildlife: AnimalState[];
  /** Omit to disable flies safely until the local climate is wired. */
  readonly environment?: WildlifeEnvironment;
  readonly homeSite?: WildlifeHomeResolver;
  riding?(): { id: string; rear: boolean } | undefined;
  corpseBudget?: CorpseBudget;
  corpseContacts?(origin: THREE.Vector3): BodyContact;
  /** Camera distance when available; defaults to physical player distance. */
  artView?(animal: AnimalState): { distance: number; quality: 'low' | 'medium' | 'high' };
}

export function createWildlifePresentation(deps: WildlifePresentationDependencies) {
  const animalModels = new Map<string, THREE.Group>();
  const previousAnimalPositions = new Map<string, GeographicPosition>();
  const carcasses = createCarcassVisuals(deps.scene);
  const homes = createWildlifeHomes(deps.scene, animal => deps.homeSite?.(animal));
  const corpses = createAnimalCorpseRuntime({
    budget: deps.corpseBudget,
    contacts: origin => deps.corpseContacts?.(origin)
      ?? bodyWorldContact(origin, [], [], (x, z) => deps.world.heightAt(x, z), () => true),
  });

  function removeAnimal(id: string) {
    corpses.remove(id);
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
    deps.wildlife = states.map(animal => ({ ...animal,
      ...(animal.corpsePhysics ? { corpsePhysics: cloneAnimalCorpse(animal.corpsePhysics) } : {}) }));
    updateAnimalModels(performance.now(), 0);
  }

  function updateAnimalModels(time: number, dt: number) {
    homes.update(deps.wildlife, deps.playerGeographic);
    corpses.prepare(deps.wildlife, deps.playerGeographic);
    const live = new Set(deps.wildlife.map(animal => animal.id));
    for (const id of animalModels.keys()) if (!live.has(id)) removeAnimal(id);
    for (const animal of deps.wildlife) {
      if (animal.health <= 0 && !corpses.visible(animal.id)) { removeAnimal(animal.id); continue; }
      let model = animalModels.get(animal.id);
      if (!model) {
        model = createAnimal(animal.species, Number(animal.id.split('-')[1]));
        model.userData.wildlifeBaseScale = model.scale.clone();
        attachAuthoredAnimal(model, animal.species, Number(animal.id.split('-')[1]));
        model.rotation.y = bearingToProjectedAngle(animal, THREE.MathUtils.radToDeg(animal.heading));
        model.position.set(animal.x, animal.corpsePhysics?.y ?? deps.world.heightAt(animal.x, animal.z), animal.z);
        animalModels.set(animal.id, model);
        deps.scene.add(model);
      }
      if (animal.health > 0 || !model.userData.carcassScaleSet) {
        model.scale.copy(model.userData.wildlifeBaseScale as THREE.Vector3).multiplyScalar(livestockScale(animal));
        if (animal.health <= 0) model.userData.carcassScaleSet = true;
      }
      const currentGeo = animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
      const playerDistance = geographicDistanceMeters(deps.playerGeographic, currentGeo);
      const view = deps.artView?.(animal);
      const visual = model.getObjectByName('authored-animal');
      if (visual) updateCreatureLOD(visual, view?.distance ?? playerDistance, view?.quality);
      if (animal.health <= 0 && animal.carcassAge !== undefined) {
        const articulated = corpses.update(animal, model, dt);
        if (!articulated) model.position.set(animal.x, animal.corpsePhysics?.y ?? deps.world.heightAt(animal.x, animal.z), animal.z);
        const current = animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
        carcasses.update(animal.id, model, animal.carcassAge, model.position.y,
          geographicDistanceMeters(deps.playerGeographic, current) < 25, time, deps.environment, articulated || !!animal.corpsePhysics);
        if (articulated && corpses.pose(animal.id)) carcasses.poseSkeleton(animal.id, model);
        continue;
      }
      const flying = animal.species === 'bird' && animal.behavior === 'fly';
      let flightHeight = 0;
      if (animal.species === 'bird') {
        const previous = typeof model.userData.flightHeight === 'number' ? model.userData.flightHeight : flying ? 2.5 : 0;
        const home = animal.activity === 'sleep' ? checkedHomeSite(animal, deps.homeSite) : undefined;
        flightHeight = home ? THREE.MathUtils.damp(previous, Math.max(0, home.y - deps.world.heightAt(animal.x, animal.z)), 1.5, dt)
          : updateBirdFlightHeight(previous, flying, dt);
        model.userData.flightHeight = flightHeight;
      }
      const flightMotion = animal.species === 'bird' && (flying || flightHeight > 0.2);
      const bob = animal.activity === 'sleep' ? 0 : Math.sin(time * 0.002) * 0.3 * Math.min(1, flightHeight / 2.5);
      model.position.set(animal.x, deps.world.heightAt(animal.x, animal.z) + flightHeight + bob, animal.z);
      model.rotation.y = dampAngle(model.rotation.y, bearingToProjectedAngle(animal, THREE.MathUtils.radToDeg(animal.heading)), 8, dt);
      if (animal.species === 'cow' || animal.species === 'horse') {
        const current = animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
        updateQuadrupedTerrainPose(model, animal.species, (x, z) => deps.world.heightAt(x, z), dt,
          animal.activity !== 'sleep' && geographicDistanceMeters(deps.playerGeographic, current) < 50, livestockScale(animal));
      }
      let authored = false;
      const riding = deps.riding?.();
      const ridden = riding?.id === animal.id ? riding : undefined;
      if (model.userData.authoredAnimal) {
        const current = animal.geographic ?? planetPositionToGeographic(animal.x, animal.z);
        const previous = previousAnimalPositions.get(animal.id);
        const speed = previous && dt > 0 ? geographicDistanceMeters(previous, current) / dt : 0;
        previousAnimalPositions.set(animal.id, current);
        authored = updateAuthoredAnimal(model, dt, speed, flightMotion && animal.activity !== 'sleep' ? 'fly' : animal.behavior,
          playerDistance < 50 || !!ridden, ridden, ridden ? undefined : animal.activity);
        if (authored && geographicDistanceMeters(deps.playerGeographic, current) < 50) {
          updateAuthoredAnimalPose(model, ridden ? undefined : animal.activity, dt, time);
          if (animal.species === 'snake' && playerDistance < 25) {
            updateAuthoredSnakeTerrain(model, (x, z) => deps.world.heightAt(x, z));
          }
        }
      }
      if (!authored) animateAnimal(model, animal.species, animal.species === 'bird' ? flightMotion && animal.activity !== 'sleep' : animal.behavior !== 'rest', time,
        animal.species === 'snake' ? (x, z) => deps.world.heightAt(x, z) : undefined);
    }
  }

  function dispose() {
    for (const id of [...animalModels.keys()]) removeAnimal(id);
    carcasses.dispose();
    homes.dispose();
    corpses.dispose();
  }
  return { animalModels, removeAnimal, resetWildlife, updateAnimalModels, dispose };
}
