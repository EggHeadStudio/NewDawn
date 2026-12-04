import * as THREE from 'three';
import { expect, it } from 'vitest';
import { poseCreatureChainTerrain, restoreCreatureChainTerrain } from './creature-chain-terrain';

it('fits a connected reptile chain without stretching, accumulating or duplicating joints', () => {
  const root = new THREE.Group();
  const chain = Array.from({ length: 16 }, (_, i) => {
    const bone = new THREE.Bone(); bone.name = `snake_${String(i).padStart(2, '0')}`; return bone;
  });
  root.add(chain[0]); chain[0].position.y = .014;
  for (let i = 1; i < chain.length; i++) {
    chain[i-1].add(chain[i]); chain[i].position.z = -.12;
  }
  const transforms = chain.map(b => ({ p: b.position.clone(), q: b.quaternion.clone() }));
  poseCreatureChainTerrain(root, chain, (_x, z) => z*.1);
  expect(chain[0].position.y).toBeCloseTo(.014);
  expect(Math.abs(chain[0].rotation.x)).toBeGreaterThan(.05);
  for (let i = 1; i < chain.length; i++) expect(chain[i].position.distanceTo(transforms[i].p)).toBe(0);
  const pose = chain.map(b => b.quaternion.clone());
  poseCreatureChainTerrain(root, chain, (_x, z) => z*.1);
  chain.forEach((b, i) => expect(b.quaternion.angleTo(pose[i])).toBeLessThan(1e-6));
  restoreCreatureChainTerrain(root);
  chain.forEach((b, i) => {
    expect(b.quaternion.angleTo(transforms[i].q)).toBeLessThan(1e-6);
    expect(b.position.equals(transforms[i].p)).toBe(true);
  });
  poseCreatureChainTerrain(root, chain, () => NaN);
  chain.forEach((b, i) => expect(b.quaternion.angleTo(transforms[i].q)).toBeLessThan(1e-6));
});

it('keeps the actual weighted skin above cross-slope terrain in a shifted render frame', () => {
  const frame = new THREE.Group(), root = new THREE.Group();
  frame.position.set(1280, -70, -2560);
  frame.rotation.y = .4;
  frame.add(root);
  const head = new THREE.Bone(), tail = new THREE.Bone();
  head.position.y = .014; tail.position.z = -.12;
  root.add(head); head.add(tail);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-.08, .008, 0, .08, .008, 0, 0, .02, -.12], 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array(12).fill(0), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  root.add(mesh); frame.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([head, tail]));
  const rest = head.position.clone(), length = tail.position.length();
  const ground = (x: number) => x * .4;
  root.position.x = -.1;
  poseCreatureChainTerrain(root, [head, tail], ground);
  frame.updateMatrixWorld(true);
  const vertex = new THREE.Vector3();
  for (let i = 0; i < 3; i++) {
    vertex.fromBufferAttribute(geometry.getAttribute('position'), i);
    mesh.applyBoneTransform(i, vertex); mesh.localToWorld(vertex); frame.worldToLocal(vertex);
    expect(vertex.y - ground(vertex.x)).toBeGreaterThan(.0019);
  }
  expect(tail.position.length()).toBe(length);
  restoreCreatureChainTerrain(root);
  expect(head.position.distanceTo(rest)).toBeLessThan(1e-10);
  geometry.dispose(); mesh.material.dispose(); mesh.skeleton.dispose();
});
