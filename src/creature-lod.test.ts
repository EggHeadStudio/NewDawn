import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { creatureLODGeometries, creatureLODLevel, installCreatureLOD, releaseCreatureLOD, updateCreatureLOD } from './creature-lod';

function pack() {
  const scene = new THREE.Group(), bone = new THREE.Bone();
  bone.name = 'handL';
  const skeleton = new THREE.Skeleton([bone]);
  const geometry = new THREE.BoxGeometry();
  const indices = geometry.index!;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(geometry.attributes.position.count * 4), 4));
  const weights = new Float32Array(geometry.attributes.position.count * 4);
  for (let i = 0; i < weights.length; i += 4) weights[i] = 1;
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  const base = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
  base.userData.newdawnLodBase = 0;
  scene.add(bone, base);
  base.bind(skeleton);
  for (const [level, count] of [[1, 18], [2, 6]]) {
    const lowGeometry = geometry.clone();
    lowGeometry.setIndex(Array.from(indices.array.slice(0, count)));
    const low = new THREE.SkinnedMesh(lowGeometry, base.material);
    low.bind(skeleton);
    low.userData = { newdawnLodStorage: level, newdawnLodBase: 0 };
    base.add(low);
  }
  return { scene, bone, skeleton, base, geometry };
}

describe('real creature LOD', () => {
  it('swaps reduced indices without touching live bones, weights, materials or physics pose', () => {
    const { scene, bone, base, skeleton, geometry } = pack();
    const dispose = vi.spyOn(geometry, 'dispose');
    expect(installCreatureLOD(scene, [20, 40])).toBe(true);
    const meshes: THREE.Mesh[] = [], bones: THREE.Bone[] = [];
    scene.traverse(o => {
      if (o instanceof THREE.Mesh) meshes.push(o);
      if (o instanceof THREE.Bone) bones.push(o);
    });
    expect(meshes).toEqual([base]);
    expect(bones).toEqual([bone]); // No ambiguous names for corpse binding.
    const material = base.material, inverse = skeleton.boneInverses[0].clone();
    bone.rotation.x = .6;
    base.castShadow = true; // Owner configures shadow policy after extraction.
    updateCreatureLOD(scene, 100);
    expect(base.geometry.index!.count).toBe(6);
    expect(base.castShadow).toBe(false);
    expect(base.skeleton).toBe(skeleton);
    expect(base.material).toBe(material);
    expect(bone.rotation.x).toBe(.6);
    expect(skeleton.boneInverses[0].equals(inverse)).toBe(true);
    expect(creatureLODGeometries(scene)).toHaveLength(3);
    updateCreatureLOD(scene, 30);
    expect(base.geometry.index!.count).toBe(18);
    expect(base.castShadow).toBe(true);
    updateCreatureLOD(scene, 2, 'low');
    expect(base.geometry).toBe(geometry);
    releaseCreatureLOD(scene);
    expect(dispose).not.toHaveBeenCalled(); // Shared prototype resource.
    expect(creatureLODGeometries(scene)).toEqual([]);
  });

  it('uses hysteresis, both-boundary teleports and reversible Low/Medium/High', () => {
    expect(creatureLODLevel(21, [20, 40], 0)).toBe(0);
    expect(creatureLODLevel(23, [20, 40], 0)).toBe(1);
    expect(creatureLODLevel(19, [20, 40], 1)).toBe(1);
    expect(creatureLODLevel(17, [20, 40], 1)).toBe(0);
    expect(creatureLODLevel(100, [20, 40], 0)).toBe(2);
    expect(creatureLODLevel(1, [20, 40], 2)).toBe(0);
    expect(creatureLODLevel(18, [20, 40], 0, 'low')).toBe(1);
    expect(creatureLODLevel(18, [20, 40], 0, 'high')).toBe(0);
    for (const invalid of [-1, NaN, Infinity]) expect(creatureLODLevel(invalid, [20, 40], 1)).toBe(1);
  });

  it('supports legacy assets and rejects malformed packs rather than hiding a creature', () => {
    expect(installCreatureLOD(new THREE.Group(), [20, 40])).toBe(false);
    const { scene, base } = pack();
    base.children[0].removeFromParent();
    expect(() => installCreatureLOD(scene, [20, 40])).toThrow('Incomplete');
    expect(base.visible).toBe(true);
  });
});
