import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ALIEN_ATTACK_DURATION } from './alien';
import type { AlienVariant } from './systems/aliens/variants';

type AlienVisual = {
  disposed: boolean;
  mixer?: THREE.AnimationMixer;
  visual?: THREE.Object3D;
  actions: Map<string, THREE.AnimationAction>;
  skeletons: Set<THREE.Skeleton>;
  current?: string;
};

const loader = new GLTFLoader();
const prototypes = new Map<AlienVariant, Promise<GLTF>>();
const assets = {
  small: 'prompt10-alien-refined-v3.glb',
  stalker: 'breach-stalker.glb',
  giant: 'breach-giant.glb',
};

function loadAlien(variant: AlienVariant) {
  let prototype = prototypes.get(variant);
  if (!prototype) {
    prototype = loader.loadAsync(`${import.meta.env.BASE_URL}assets/aliens/${assets[variant]}`).catch(error => {
      prototypes.delete(variant);
      throw error;
    });
    prototypes.set(variant, prototype);
  }
  return prototype;
}

export function attachAuthoredAlien(root: THREE.Group, variant: AlienVariant = 'small', size = { radius: 0.35, height: 1 }) {
  const state: AlienVisual = { disposed: false, actions: new Map(), skeletons: new Set() };
  root.userData.authoredAlien = state;
  const fallback = [...root.children];
  if (variant !== 'small') {
    const wrapper = new THREE.Group();
    wrapper.scale.set(size.radius / 0.35, size.height, size.radius / 0.35);
    wrapper.add(...fallback);
    root.add(wrapper);
  }
  void loadAlien(variant).then(gltf => {
    if (state.disposed) return;
    const names = ['idle', 'run', 'attack'];
    if (variant !== 'small') names.push('hurt', 'death');
    if (variant === 'stalker') names.push('stalk', 'concealed');
    const clips = names.map(name => {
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

export function updateAuthoredAlien(root: THREE.Group, dt: number, moving: boolean, attacking: boolean,
  timing?: { variant: AlienVariant; duration: number; attack: number; hurt: number; deathProgress?: number;
    stalking?: boolean; concealed?: boolean; locomotionScale?: number }) {
  const state = root.userData.authoredAlien as AlienVisual | undefined;
  if (!state?.mixer || !state.visual || state.disposed) return false;
  if (!Number.isFinite(dt) || dt < 0) return true;
  const timed = timing && timing.variant !== 'small' ? timing : undefined;
  const name = timed?.deathProgress !== undefined ? 'death'
    : attacking ? 'attack' : timed && timed.hurt > 0 ? 'hurt'
      : moving ? timed?.stalking ? 'stalk' : 'run' : timed?.concealed ? 'concealed' : 'idle';
  const action = state.actions.get(name);
  if (!action) throw new Error(`Missing alien animation: ${name}`);
  if (name !== state.current) {
    if (state.current) state.actions.get(state.current)?.fadeOut(0.08);
    action.reset().setEffectiveWeight(1);
    if (name === 'attack' || name === 'hurt' || name === 'death') {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      if (timed) action.paused = true;
      else {
        action.time = action.getClip().duration * 0.25;
        action.setEffectiveTimeScale(action.getClip().duration * 0.75 / ALIEN_ATTACK_DURATION);
      }
    } else action.setEffectiveTimeScale(1);
    action.fadeIn(0.08).play();
    state.current = name;
    state.visual.userData.animation = name;
  }
  if (timed && (name === 'attack' || name === 'hurt' || name === 'death')) {
    const clip = action.getClip();
    const start = clip.tracks[0].times[0];
    const progress = timed.deathProgress ?? (name === 'attack' ? 1 - timed.attack / timed.duration : 1 - timed.hurt / 0.35);
    action.time = start + (clip.duration - start) * THREE.MathUtils.clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  }
  // Collision may accept only part of an intended step. Previously even a
  // millimetre of sliding played a full-speed stride, visibly skating at cover.
  // Re-evaluate without resetting the action when the accepted speed changes.
  if (name === 'run' || name === 'stalk') {
    const scale = timing?.locomotionScale ?? 1;
    action.setEffectiveTimeScale(Number.isFinite(scale) ? THREE.MathUtils.clamp(scale, 0, 1.5) : 0);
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
