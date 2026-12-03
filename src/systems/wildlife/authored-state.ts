import type * as THREE from 'three';
import type { AuthoredSpecies } from '../../authored-animal';

export type RestAction = 'idle' | 'graze' | 'peck' | 'sniff';
export interface AnimalArt {
  disposed: boolean;
  mixer?: THREE.AnimationMixer;
  visual?: THREE.Object3D;
  actions: Map<string, THREE.AnimationAction>;
  skeletons: Set<THREE.Skeleton>;
  current?: string;
  species: AuthoredSpecies;
  rest: RestAction;
  poseWeight: number;
  poseBones: Array<{ bone: THREE.Bone; previous?: THREE.Quaternion }>;
  fallback: Array<{ object: THREE.Object3D; visible: boolean }>;
}

// Keep actor ownership separate from the loader module. Cache-busted loader
// imports must still be disposable through the ordinary animal-assets path.
export const authoredAnimalInstances = new WeakMap<THREE.Object3D, AnimalArt>();
