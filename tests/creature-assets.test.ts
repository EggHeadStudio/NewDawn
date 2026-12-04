import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { expect, it } from 'vitest';
import { creatureLODGeometries, installCreatureLOD, releaseCreatureLOD, updateCreatureLOD } from '../src/creature-lod';

const specs = JSON.parse(readFileSync('art-source/creature-release/lod-sources.json', 'utf8')) as Array<{ output: string }>;
it('keeps the loaded authored snake, including eyes, below the existing mobile triangle budget', async () => {
  const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .read('public/assets/animals/reed-snake-lod.glb')).getRoot();
  const visible = root.listNodes().filter(n => n.getMesh() && !n.getExtras().newdawnLodStorage);
  const body = visible.find(n => n.getName() === 'ReedSnakeSkin');
  expect(body).toBeDefined(); // Inspect actual authored LOD0, never the hidden procedural fallback.
  const triangles = (node: typeof visible[number]) => node.getMesh()!.listPrimitives()
    .reduce((n, p) => n+p.getIndices()!.getCount()/3, 0);
  expect(triangles(body!)).toBeLessThanOrEqual(950);
  expect(visible.reduce((n, node) => n+triangles(node), 0)).toBeLessThan(1000);
  expect(visible.filter(n => n !== body).reduce((n, node) => n+triangles(node), 0)).toBeLessThanOrEqual(80);
  const primitive = body!.getMesh()!.listPrimitives()[0];
  const normals = primitive.getAttribute('NORMAL')!;
  expect(normals).not.toBeNull();
  const uv = primitive.getAttribute('TEXCOORD_0')!;
  const skinJoints = primitive.getAttribute('JOINTS_0')!, weights = primitive.getAttribute('WEIGHTS_0')!;
  const influenced = new Set<number>(), seam = new Map<number, number[]>();
  const normal: number[] = [], texcoord: number[] = [], indices: number[] = [], influence: number[] = [];
  for (let i = 0; i < normals.getCount(); i++) {
    normals.getElement(i, normal); uv.getElement(i, texcoord);
    expect(Math.hypot(...normal)).toBeCloseTo(1, 4);
    if (texcoord[0] < .000001 || texcoord[0] > .999999) {
      const previous = seam.get(texcoord[1]);
      // Blender's stored custom-normal angles quantize adjacent loop values.
      if (previous) normal.forEach((value, k) => expect(value).toBeCloseTo(previous[k], 3));
      else seam.set(texcoord[1], [...normal]);
    }
    skinJoints.getElement(i, indices); weights.getElement(i, influence);
    expect(influence.reduce((a, b) => a+b, 0)).toBeCloseTo(1, 5);
    influence.forEach((weight, k) => { if (weight > .001) influenced.add(indices[k]); });
  }
  expect(influenced.size).toBe(16); // Every living/corpse chain segment still deforms real skin.
  const joints = root.listSkins()[0].listJoints();
  expect(joints.map(j => j.getName())).toEqual(Array.from({ length: 16 }, (_, i) => `snake_${String(i).padStart(2, '0')}`));
  joints.slice(1).forEach((joint, i) => expect(joint.getParentNode()).toBe(joints[i]));
  expect(root.listAnimations().map(a => a.getName()).sort()).toEqual(['idle', 'slither']);
});
for (const spec of specs) it(`extracts one unambiguous live rig and REAL reduced geometry: ${spec.output}`, async () => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(spec.output);
  // Node has no image decoder. This modifies only the in-memory validation
  // copy; actual embedded texture/material bytes are checked by the verifier.
  for (const texture of [...doc.getRoot().listTextures()]) texture.dispose();
  const bytes = await io.writeBinary(doc);
  const model = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength), '');
  const visual = clone(model.scene);
  expect(installCreatureLOD(visual, [18, 38])).toBe(true);
  const meshes: THREE.SkinnedMesh[] = [], bones: THREE.Bone[] = [];
  visual.traverse(o => {
    if (o instanceof THREE.SkinnedMesh) meshes.push(o);
    if (o instanceof THREE.Bone) bones.push(o);
    expect(o.userData.newdawnLodStorage).toBeUndefined();
  });
  expect(new Set(bones.map(b => b.name)).size).toBe(bones.length);
  const skeletons = meshes.map(mesh => mesh.skeleton);
  const boneGraphs = skeletons.map(s => [...s.bones]);
  const high = meshes.reduce((n, mesh) => n+mesh.geometry.index!.count/3, 0);
  updateCreatureLOD(visual, 100);
  const low = meshes.reduce((n, mesh) => n+mesh.geometry.index!.count/3, 0);
  expect(low).toBeLessThan(high*.7);
  meshes.forEach((mesh, i) => {
    expect(mesh.skeleton).toBe(skeletons[i]);
    expect(mesh.skeleton.bones).toEqual(boneGraphs[i]);
  });
  const joint = bones.find(b => b.name.startsWith('digit_') || b.name === 'snake_07') ?? bones[1];
  joint.rotateX(.3); // Mimics external corpse/IK ownership at low LOD.
  const pose = joint.quaternion.clone();
  updateCreatureLOD(visual, 1);
  expect(meshes.reduce((n, mesh) => n+mesh.geometry.index!.count/3, 0)).toBe(high);
  expect(joint.quaternion.equals(pose)).toBe(true);
  const geometries = creatureLODGeometries(visual);
  expect(geometries).toHaveLength(meshes.length*3);
  releaseCreatureLOD(visual);
  geometries.forEach(g => g.dispose());
  new Set(skeletons).forEach(s => s.dispose());
});
