import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AnimalBehavior, Species } from './wildlife';
import { createCowCoatMaterial } from './systems/wildlife/cow-coat';
import { authoredAnimalInstances as instances, type AnimalArt, type RestAction } from './systems/wildlife/authored-state';
import { CREATURE_LOD, installCreatureLOD, releaseCreatureLOD, updateCreatureLOD } from './creature-lod';
import { poseCreatureChainTerrain, restoreCreatureChainTerrain } from './creature-chain-terrain';

export type AuthoredSpecies = 'sheep' | 'rabbit' | 'cow' | 'bird' | 'squirrel' | 'wolf' | 'fox' | 'deer' | 'moose' | 'bear' | 'reindeer' | 'horse' | 'snake';

const sources = {
  sheep: { file: 'sheep.glb', clips: ['idle', 'graze', 'walk', 'trot'] },
  rabbit: { file: 'mountain-hare.glb', clips: ['idle', 'hop'] },
  cow: { file: 'dairy-cow.glb', clips: ['idle', 'graze', 'walk', 'trot'] },
  bird: { file: 'hooded-crow.glb', clips: ['idle', 'peck', 'fly'] },
  squirrel: { file: 'red-squirrel.glb', clips: ['idle', 'sniff', 'walk', 'run'] },
  wolf: { file: 'gray-wolf.glb', clips: ['idle', 'walk', 'trot', 'run'] },
  fox: { file: 'red-fox.glb', clips: ['idle', 'walk', 'trot'] },
  deer: { file: 'roe-deer.glb', clips: ['idle', 'graze', 'walk', 'trot'] },
  moose: { file: 'moose.glb', clips: ['idle', 'graze', 'walk', 'trot'] },
  bear: { file: 'grizzly-bear.glb', clips: ['idle', 'walk', 'trot', 'run'] },
  reindeer: { file: 'reindeer.glb', clips: ['idle', 'graze', 'walk', 'trot'] },
  horse: { file: 'bay-horse.glb', clips: ['idle', 'graze', 'walk', 'trot', 'gallop', 'rear'] },
  snake: { file: 'reed-snake.glb', clips: ['idle', 'slither'] },
} as const;
const loader = new GLTFLoader();
const prototypes = new Map<AuthoredSpecies, Promise<GLTF>>();

function sameSkeleton(a: THREE.Skeleton, b: THREE.Skeleton) {
  return a.bones.length === b.bones.length && a.boneInverses.length === b.boneInverses.length
    && a.bones.every((bone, index) => bone === b.bones[index])
    && a.boneInverses.every((inverse, index) => inverse.equals(b.boneInverses[index]));
}

function loadAnimal(species: AuthoredSpecies) {
  let pending = prototypes.get(species);
  if (!pending) {
    pending = loader.loadAsync(`${import.meta.env.BASE_URL}assets/animals/${sources[species].file.replace('.glb', '-lod.glb')}`).then(model => {
      for (const name of sources[species].clips) {
        if (!model.animations.some(clip => clip.name === name)) throw new Error(`${species} animation missing: ${name}`);
      }
      if (species === 'cow') {
        const materials = new Map<THREE.Material, THREE.Material>();
        const coat = (source: THREE.Material) => {
          let material = materials.get(source);
          if (!material) { material = createCowCoatMaterial(source); materials.set(source, material); }
          return material;
        };
        model.scene.traverse(object => {
          if (object instanceof THREE.Mesh) object.material = Array.isArray(object.material)
            ? object.material.map(coat) : coat(object.material);
        });
      }
      return model;
    }).catch(error => {
      prototypes.delete(species);
      throw error;
    });
    prototypes.set(species, pending);
  }
  return pending;
}

export function attachAuthoredAnimal(root: THREE.Group, species: Species, variant: number,
  onError: (error: unknown) => void = error => console.error(`Could not load authored ${species}`, error)) {
  if (species !== 'sheep' && species !== 'rabbit' && species !== 'cow' && species !== 'bird'
    && species !== 'squirrel' && species !== 'wolf' && species !== 'fox' && species !== 'deer'
    && species !== 'moose' && species !== 'bear' && species !== 'reindeer' && species !== 'horse' && species !== 'snake') return;
  disposeAuthoredAnimal(root);
  if (!Number.isFinite(root.scale.x) || root.scale.x <= 0) {
    onError(new Error('Animal base scale must be positive'));
    return;
  }
  const animal: AnimalArt = { disposed: false, actions: new Map(), skeletons: new Set(), species, poseWeight: 0, poseBones: [], fallback: [],
    rest: variant % 2 ? species === 'bird' ? 'peck' : species === 'rabbit' || species === 'wolf' || species === 'fox' || species === 'bear' || species === 'snake' ? 'idle'
      : species === 'squirrel' ? 'sniff' : 'graze' : 'idle' };
  root.userData.authoredAnimal = animal;
  instances.set(root, animal);
  const fallback = [...root.children];
  animal.fallback = fallback.map(object => ({ object, visible: object.visible }));
  const baseScale = root.scale.x;
  void loadAnimal(species).then(model => {
    if (animal.disposed || instances.get(root) !== animal) return;
    const clips = sources[species].clips.map(name => {
      const clip = model.animations.find(item => item.name === name);
      if (!clip) throw new Error(`${species} animation missing: ${name}`);
      return clip;
    });
    const visual = clone(model.scene);
    visual.name = 'authored-animal';
    installCreatureLOD(visual, CREATURE_LOD.wildlife);
    visual.scale.multiplyScalar(1 / baseScale);
    visual.traverse(object => {
      object.userData.animalShared = true;
      if (object instanceof THREE.SkinnedMesh) {
        const shared = [...animal.skeletons].find(skeleton => sameSkeleton(skeleton, object.skeleton));
        if (shared) {
          object.skeleton.dispose();
          object.skeleton = shared;
        } else animal.skeletons.add(object.skeleton);
      }
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
      if (object instanceof THREE.Bone) animal.poseBones.push({ bone: object });
    });
    const mixer = new THREE.AnimationMixer(visual);
    clips.forEach(clip => animal.actions.set(clip.name, mixer.clipAction(clip)));
    animal.mixer = mixer;
    animal.visual = visual;
    root.add(visual);
    root.userData.wildlifeArtFallback = false;
    if (species === 'horse') root.name = 'horse';
    fallback.forEach(object => { object.visible = false; });
  }).catch(error => { if (!animal.disposed) onError(error); });
}

/** A blocked fleeing/chasing animal should not start grazing merely because its speed is zero. */
export function authoredAnimalAction(species: AuthoredSpecies, speed: number, behavior: AnimalBehavior, rest: RestAction) {
  if (species === 'bird') return behavior === 'fly' ? 'fly' : behavior === 'rest' && speed < 0.025 ? rest : 'idle';
  if (behavior === 'rest' && speed < 0.025) return rest;
  if (speed < 0.025) return 'idle';
  if (species === 'snake') return 'slither';
  if (species === 'rabbit') return 'hop';
  if (species === 'squirrel') return speed < 2 ? 'walk' : 'run';
  if ((species === 'wolf' || species === 'bear') && speed >= 3.8) return 'run';
  if (species === 'horse' && speed >= 5) return 'gallop';
  // The cow's authored walk is 1.1 m/s: selecting trot at 1 m/s made
  // even a normal walk play a very slow, weightless diagonal gait.
  return speed < (species === 'cow' ? 1.8 : species === 'horse' ? 2 : 1) ? 'walk' : 'trot';
}

export function authoredAnimalPlayback(species: AuthoredSpecies, name: string, speed: number) {
  const nominal = name === 'walk' ? (species === 'cow' ? 1.1 : species === 'moose' ? 1.5
    : species === 'horse' ? 1.2 : species === 'squirrel' || species === 'deer' || species === 'reindeer' ? 1.2 : 1)
    : name === 'trot' ? (species === 'cow' ? 2.6 : species === 'horse' ? 3.12 : species === 'deer' ? 3
      : species === 'reindeer' ? 3.2 : species === 'moose' ? 4 : 2.5)
      : name === 'hop' ? 4 : name === 'slither' ? 1.2 : name === 'run' ? (species === 'wolf' ? 5 : species === 'bear' ? 4.5 : 3.4)
        : name === 'gallop' ? 9.1 : undefined;
  // Horse calibration: median backwards speed of low stance hooves measured
  // across the real clips by scripts/audit-request-quadrupeds.mjs.
  // This reduces foot sliding; uneven-ground contact still needs visual review.
  return nominal === undefined ? 1 : Math.max(0, speed) / nominal;
}

export function updateAuthoredAnimal(root: THREE.Group, dt: number, speed: number, behavior: AnimalBehavior, nearby: boolean,
  riding?: { rear: boolean }, activity?: 'home' | 'sleep' | 'feed') {
  const animal = instances.get(root);
  if (!animal || animal.disposed || !animal.mixer || !animal.visual) return false;
  if (!Number.isFinite(dt) || dt < 0 || !Number.isFinite(speed) || speed < 0) return true;
  if (!nearby) return true;
  restoreCreatureChainTerrain(root);
  // Restore the pre-overlay values before advancing animation. This also
  // handles partially keyed rigs without accumulating joint rotations.
  for (const entry of animal.poseBones) if (entry.previous) {
    entry.bone.quaternion.copy(entry.previous);
    delete entry.previous;
  }
  // Feeding is a real simulation activity, not the instance's random idle
  // variant. Previously half the hungry cows/horses kept their head upright,
  // while sated resting animals could loop graze indefinitely.
  const feeding = activity === 'feed';
  // Birds/squirrels have no appetite simulation: keep their ambient authored
  // rest variants without turning those visual actions into resource feeding.
  const rest: RestAction = feeding && animal.actions.has('graze') ? 'graze'
    : feeding && animal.species === 'bird' ? 'peck' : feeding && animal.species === 'squirrel' ? 'sniff'
      : animal.species === 'bird' || animal.species === 'squirrel' ? animal.rest : 'idle';
  const name = riding?.rear && animal.species === 'horse' ? 'rear'
    : riding && animal.species === 'horse' && speed < 0.025 ? 'idle'
      : authoredAnimalAction(animal.species, speed, behavior, rest);
  const action = animal.actions.get(name);
  if (!action) throw new Error(`Missing animal animation: ${name}`);
  const playback = authoredAnimalPlayback(animal.species, name, speed);
  if (name !== animal.current) {
    if (animal.current) animal.actions.get(animal.current)?.fadeOut(0.16);
    action.reset().setEffectiveWeight(1).fadeIn(0.16).play();
    animal.current = name;
    animal.visual.userData.animation = name;
  }
  action.setEffectiveTimeScale(playback);
  animal.mixer.update(dt);
  return true;
}

/** Call before rendering, including for sleeping/physics-posed animals.
 * The mesh and live skeleton remain the same object at every distance. */
export function updateAuthoredAnimalLOD(root: THREE.Object3D, distance: number, quality: 'low' | 'medium' | 'high' = 'high') {
  const visual = instances.get(root)?.visual;
  if (visual) updateCreatureLOD(visual, distance, quality);
}

export function updateAuthoredSnakeTerrain(root: THREE.Object3D, heightAt: (x: number, z: number) => number) {
  const state = instances.get(root);
  if (state?.disposed || state?.species !== 'snake' || !state.visual) return;
  const chain = state.poseBones.map(e => e.bone).filter(b => /^snake_\d\d$/.test(b.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (chain.length === 16) poseCreatureChainTerrain(root, chain, heightAt);
}

const hinge = new THREE.Quaternion();
const hingeAxis = new THREE.Vector3(1, 0, 0);

/** Art prototype: articulated rest/feeding overlays, NOT authored sleep/death acceptance. */
export function updateAuthoredAnimalPose(root: THREE.Group, activity: 'home' | 'sleep' | 'feed' | undefined, dt: number, time: number) {
  const animal = instances.get(root);
  if (!animal?.visual || animal.disposed || !Number.isFinite(dt) || dt < 0) return;
  if (animal.species === 'snake') return; // Never apply quadruped sinking/fold overlays to a continuous chain.
  const sleeping = activity === 'sleep';
  animal.poseWeight = THREE.MathUtils.damp(animal.poseWeight, sleeping ? 1 : 0, 5, dt);
  const weight = animal.poseWeight;
  const quadruped = animal.species !== 'bird' && animal.species !== 'squirrel' && animal.species !== 'rabbit';
  const drop = animal.species === 'cow' ? 0.62 : animal.species === 'moose' ? 0.7 : animal.species === 'horse' ? 0.65
    : animal.species === 'fox' ? 0.2 : animal.species === 'wolf' || animal.species === 'sheep' ? 0.32 : 0.48;
  animal.visual.position.y = quadruped ? -drop * weight : -0.05 * weight;
  for (const entry of animal.poseBones) {
    if (entry.previous) {
      entry.bone.quaternion.copy(entry.previous);
      delete entry.previous;
    }
    const name = entry.bone.name.toLowerCase();
    let angle = 0;
    if (quadruped) {
      if (/upperarm|front_upper/.test(name)) angle = -0.95 * weight;
      else if (/forearm|front_lower/.test(name)) angle = 1.9 * weight;
      else if (/front_cannon/.test(name)) angle = -0.8 * weight;
      else if (/thigh|hind_upper/.test(name)) angle = 0.9 * weight;
      else if (/shin|hind_lower/.test(name)) angle = -1.7 * weight;
      else if (/hind_cannon/.test(name)) angle = 0.7 * weight;
    }
    if (name === 'head') angle += 0.22 * weight;
    // Authored grazers already key the complete neck/head/jaw chain. Adding
    // the generic overlay on top doubled the neck bend and buried muzzles.
    const feedingOverlay = activity === 'feed' && !animal.actions.has('graze') && quadruped;
    if (feedingOverlay && (name === 'neck' || name === 'neck1' || name === 'neck2')) angle += 0.24;
    if (feedingOverlay && name === 'head') angle += 0.2;
    if (feedingOverlay && name === 'jaw') angle += 0.04 + Math.sin(time * 0.008) * 0.025;
    if (angle !== 0) {
      entry.previous = entry.bone.quaternion.clone();
      entry.bone.quaternion.multiply(hinge.setFromAxisAngle(hingeAxis, angle));
    }
  }
}

/**
 * Optional standalone entry point for the same horse used by wildlife presentation.
 * No taming, ownership, bucking or riding claim.
 * A caller may provide its own explicit loading/failure placeholder.
 */
export function createAuthoredHorse(variant = 0, fallback = new THREE.Group(), onError?: (error: unknown) => void) {
  fallback.name = 'horse-art-candidate';
  attachAuthoredAnimal(fallback, 'horse', variant, onError);
  return fallback;
}

export function disposeAuthoredAnimal(root: THREE.Object3D) {
  const animal = instances.get(root);
  if (!animal) return;
  animal.disposed = true;
  if (animal.mixer && animal.visual) {
    animal.mixer.stopAllAction();
    animal.mixer.uncacheRoot(animal.visual);
  }
  animal.skeletons.forEach(skeleton => skeleton.dispose());
  restoreCreatureChainTerrain(root);
  if (animal.visual) releaseCreatureLOD(animal.visual);
  animal.visual?.removeFromParent();
  for (const entry of animal.fallback) entry.object.visible = entry.visible;
  delete root.userData.authoredAnimal;
  instances.delete(root);
}
