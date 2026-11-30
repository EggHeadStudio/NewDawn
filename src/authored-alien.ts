import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ALIEN_ATTACK_DURATION } from './alien';

type AlienVisual = {
  disposed: boolean;
  mixer?: THREE.AnimationMixer;
  visual?: THREE.Object3D;
  actions: Map<string, THREE.AnimationAction>;
  skeletons: Set<THREE.Skeleton>;
  current?: string;
};

const loader = new GLTFLoader();
let prototype: Promise<GLTF> | undefined;

function loadAlien() {
  if (!prototype) {
    prototype = loader.loadAsync(`${import.meta.env.BASE_URL}assets/aliens/prompt10-alien-refined-v3.glb`).catch(error => {
      prototype = undefined;
      throw error;
    });
  }
  return prototype;
}

export function attachAuthoredAlien(root: THREE.Group) {
  const state: AlienVisual = { disposed: false, actions: new Map(), skeletons: new Set() };
  root.userData.authoredAlien = state;
  const fallback = [...root.children];
  void loadAlien().then(gltf => {
    if (state.disposed) return;
    const clips = ['idle', 'run', 'attack'].map(name => {
      const clip = gltf.animations.find(item => item.name === name);
      if (!clip) throw new Error(`Alien animation missing: ${name}`);
      return clip;
    });
    const visual = clone(gltf.scene);
    visual.name = 'authored-alien';
    visual.traverse(object => {
      object.userData.authoredShared = true;
      if (object instanceof THREE.SkinnedMesh) state.skeletons.add(object.skeleton);
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    const mixer = new THREE.AnimationMixer(visual);
    for (const clip of clips) state.actions.set(clip.name, mixer.clipAction(clip));
    state.mixer = mixer;
    state.visual = visual;
    root.add(visual);
    fallback.forEach(object => { object.visible = false; });
  }).catch(error => {
    if (!state.disposed) console.error('Could not load authored alien', error);
  });
}

export function updateAuthoredAlien(root: THREE.Group, dt: number, moving: boolean, attacking: boolean) {
  const state = root.userData.authoredAlien as AlienVisual | undefined;
  if (!state?.mixer || !state.visual || state.disposed) return false;
  const name = attacking ? 'attack' : moving ? 'run' : 'idle';
  const action = state.actions.get(name);
  if (!action) throw new Error(`Missing alien animation: ${name}`);
  if (name !== state.current) {
    if (state.current) state.actions.get(state.current)?.fadeOut(0.08);
    action.reset().setEffectiveWeight(1);
    if (name === 'attack') {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.time = action.getClip().duration * 0.25;
      action.setEffectiveTimeScale(action.getClip().duration * 0.75 / ALIEN_ATTACK_DURATION);
    } else action.setEffectiveTimeScale(1);
    action.fadeIn(0.08).play();
    state.current = name;
    state.visual.userData.animation = name;
  }
  state.mixer.update(dt);
  return true;
}

export function disposeAuthoredAlien(root: THREE.Object3D) {
  const state = root.userData.authoredAlien as AlienVisual | undefined;
  if (!state) return;
  state.disposed = true;
  if (state.mixer && state.visual) {
    state.mixer.stopAllAction();
    state.mixer.uncacheRoot(state.visual);
  }
  state.skeletons.forEach(skeleton => skeleton.dispose());
}
