import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { attachAuthoredAnimal } from './authored-animal';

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
