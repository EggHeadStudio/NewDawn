import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { attachAuthoredAnimal, createAuthoredHorse, disposeAuthoredAnimal, updateAuthoredAnimal, updateAuthoredAnimalPose } from './authored-animal';
import { createAnimal, disposeAnimal } from './animal-assets';

const loader = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class { loadAsync() { return loader.load(); } },
}));
vi.mock('three/examples/jsm/utils/SkeletonUtils.js', () => ({
  clone: (object: THREE.Object3D) => object.clone(),
}));

it('keeps juvenile scaling when the authored animal loads asynchronously', async () => {
  let resolve!: (model: { scene: THREE.Group; animations: THREE.AnimationClip[] }) => void;
  loader.load.mockReturnValue(new Promise(res => { resolve = res; }));
  const root = new THREE.Group();
  root.scale.setScalar(0.75);
  attachAuthoredAnimal(root, 'sheep', 0);
  root.scale.setScalar(0.45);
  resolve({ scene: new THREE.Group(), animations: ['idle', 'graze', 'walk', 'trot']
    .map(name => new THREE.AnimationClip(name, 1, [])) });
  await vi.waitFor(() => expect(root.getObjectByName('authored-animal')).toBeDefined());
  expect(root.getObjectByName('authored-animal')!.scale.x * root.scale.x).toBeCloseTo(0.6);
});

it('articulates sleeping joints and feeding jaws without accumulating pose rotations, and wakes again', async () => {
  const scene = new THREE.Group();
  const arm = new THREE.Bone(); arm.name = 'upperarm_L';
  const forearm = new THREE.Bone(); forearm.name = 'forearm_L';
  const jaw = new THREE.Bone(); jaw.name = 'jaw';
  arm.add(forearm); scene.add(arm, jaw);
  loader.load.mockResolvedValue({ scene, animations: ['idle', 'graze', 'walk', 'trot'].map(name => new THREE.AnimationClip(name, 1, [])) });
  const root = new THREE.Group();
  attachAuthoredAnimal(root, 'cow', 0);
  await vi.waitFor(() => expect(root.getObjectByName('authored-animal')).toBeDefined());
  const visual = root.getObjectByName('authored-animal')!;
  const leg = visual.getObjectByName('upperarm_L')!;
  updateAuthoredAnimal(root, 1, 0, 'rest', true);
  updateAuthoredAnimalPose(root, 'sleep', 2, 0);
  expect(visual.position.y).toBeLessThan(-0.4);
  expect(Math.abs(leg.rotation.x)).toBeGreaterThan(0.8);
  const before = leg.quaternion.clone();
  updateAuthoredAnimal(root, 1, 0, 'rest', true);
  updateAuthoredAnimalPose(root, 'sleep', 2, 0);
  expect(before.angleTo(leg.quaternion)).toBeLessThan(0.001);
  updateAuthoredAnimal(root, 1, 0, 'flee', true);
  updateAuthoredAnimalPose(root, undefined, 2, 0);
  expect(Math.abs(visual.position.y)).toBeLessThan(0.001);
  expect(Math.abs(leg.rotation.x)).toBeLessThan(0.001);
  updateAuthoredAnimal(root, 1, 0, 'rest', true);
  updateAuthoredAnimalPose(root, 'feed', 1, 0);
  // This fixture has a real graze clip: the old generic overlay double-bent
  // its authored jaw/neck rather than leaving those channels to the clip.
  expect(visual.getObjectByName('jaw')!.rotation.x).toBeCloseTo(0);
  disposeAuthoredAnimal(root);
  expect(updateAuthoredAnimal(root, 1, 0, 'rest', true)).toBe(false);
});

it('preserves the horse loading fallback on failure and permits a later local retry', async () => {
  loader.load.mockRejectedValueOnce(new Error('offline cache miss'));
  const fallback = new THREE.Group();
  const placeholder = new THREE.Object3D(); fallback.add(placeholder);
  const onError = vi.fn();
  const horse = createAuthoredHorse(0, fallback, onError);
  await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
  expect(placeholder.visible).toBe(true);
  loader.load.mockResolvedValueOnce({ scene: new THREE.Group(), animations: ['idle', 'graze', 'walk', 'trot', 'gallop', 'rear']
    .map(name => new THREE.AnimationClip(name, 1, [])) });
  attachAuthoredAnimal(horse, 'horse', 0, onError);
  await vi.waitFor(() => expect(horse.getObjectByName('authored-animal')).toBeDefined());
  expect(placeholder.visible).toBe(false);
  expect(updateAuthoredAnimal(horse, 0.1, 7, 'flee', true)).toBe(true);
  expect(horse.getObjectByName('authored-animal')!.userData.animation).toBe('gallop');
  disposeAuthoredAnimal(horse);
});

it('does not attach a late load after disposal', async () => {
  let resolve!: (model: { scene: THREE.Group; animations: THREE.AnimationClip[] }) => void;
  loader.load.mockReturnValueOnce(new Promise(res => { resolve = res; }));
  const root = new THREE.Group();
  attachAuthoredAnimal(root, 'rabbit', 0);
  disposeAuthoredAnimal(root);
  resolve({ scene: new THREE.Group(), animations: ['idle', 'hop'].map(name => new THREE.AnimationClip(name, 1, [])) });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(root.getObjectByName('authored-animal')).toBeUndefined();
});

it('uses the original connected snake skin and movement-linked slither, never quadruped sinking', async () => {
  const scene = new THREE.Group();
  const head = new THREE.Bone(); head.name = 'snake_00'; scene.add(head);
  let parent = head;
  for (let i = 1; i < 16; i++) {
    const bone = new THREE.Bone(); bone.name = `snake_${String(i).padStart(2, '0')}`;
    bone.position.z = -.12; parent.add(bone); parent = bone;
  }
  loader.load.mockResolvedValueOnce({ scene, animations: ['idle', 'slither'].map(name => new THREE.AnimationClip(name, 2, [])) });
  const root = new THREE.Group();
  attachAuthoredAnimal(root, 'snake', 1);
  await vi.waitFor(() => expect(root.getObjectByName('authored-animal')).toBeDefined());
  const visual = root.getObjectByName('authored-animal')!;
  updateAuthoredAnimal(root, .1, 0, 'rest', true);
  expect(visual.userData.animation).toBe('idle');
  updateAuthoredAnimal(root, .1, 1.2, 'wander', true);
  expect(visual.userData.animation).toBe('slither');
  updateAuthoredAnimalPose(root, 'sleep', 10, 0);
  expect(visual.position.y).toBe(0);
  disposeAuthoredAnimal(root);
});

it('preserves ambient bird peck and squirrel sniff variants without a nutrition activity', async () => {
  for (const [species, ambient, clips] of [
    ['bird', 'peck', ['idle', 'peck', 'fly']],
    ['squirrel', 'sniff', ['idle', 'sniff', 'walk', 'run']],
  ] as const) {
    loader.load.mockResolvedValue({ scene: new THREE.Group(),
      animations: clips.map(name => new THREE.AnimationClip(name, 1, [])) });
    for (const variant of [0, 1]) {
      const root = new THREE.Group();
      attachAuthoredAnimal(root, species, variant);
      try {
        await vi.waitFor(() => expect(root.getObjectByName('authored-animal')).toBeDefined());
        const visual = root.getObjectByName('authored-animal')!;
        updateAuthoredAnimal(root, 0.1, 0, 'rest', true);
        expect(visual.userData.animation).toBe(variant ? ambient : 'idle');
        updateAuthoredAnimal(root, 0.1, 0, 'flee', true);
        expect(visual.userData.animation).toBe('idle');
        updateAuthoredAnimal(root, 0.1, 0, 'rest', true);
        expect(visual.userData.animation).toBe(variant ? ambient : 'idle');
      } finally { disposeAuthoredAnimal(root); }
    }
  }
});

it('disposes cache-busted loader actors through the canonical path during failure, retry and cached late attachment', async () => {
  const recoveryPath = './authored-animal?release-disposal-regression';
  const recovery: typeof import('./authored-animal') = await import(recoveryPath);
  expect(recovery.attachAuthoredAnimal).not.toBe(attachAuthoredAnimal);
  const errors = vi.fn();
  loader.load.mockRejectedValueOnce(new Error('offline bird cache miss'));
  const first = createAnimal('bird', 0);
  recovery.attachAuthoredAnimal(first, 'bird', 0, errors);
  await vi.waitFor(() => expect(errors).toHaveBeenCalledOnce());
  expect(first.children.some(child => child.visible)).toBe(true);

  let resolve!: (model: { scene: THREE.Group; animations: THREE.AnimationClip[] }) => void;
  loader.load.mockReturnValueOnce(new Promise(res => { resolve = res; }));
  const retry = createAnimal('bird', 1), pending = createAnimal('bird', 2);
  recovery.attachAuthoredAnimal(retry, 'bird', 1, errors);
  recovery.attachAuthoredAnimal(pending, 'bird', 2, errors);
  disposeAnimal(pending);
  resolve({ scene: new THREE.Group(), animations: ['idle', 'peck', 'fly'].map(name => new THREE.AnimationClip(name, 1, [])) });
  await vi.waitFor(() => expect(retry.getObjectByName('authored-animal')).toBeDefined());
  expect(pending.getObjectByName('authored-animal')).toBeUndefined();
  // The cache-hit microtask must respect the same disposal contract.
  const cached = createAnimal('bird', 3);
  recovery.attachAuthoredAnimal(cached, 'bird', 3, errors);
  disposeAnimal(cached);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(cached.getObjectByName('authored-animal')).toBeUndefined();
  expect(updateAuthoredAnimal(retry, 0.1, 0, 'rest', true)).toBe(true);
  disposeAnimal(retry);
  expect(retry.getObjectByName('authored-animal')).toBeUndefined();
  expect(updateAuthoredAnimal(retry, 0.1, 0, 'rest', true)).toBe(false);
  expect(errors).toHaveBeenCalledOnce();
  disposeAnimal(first);
});
