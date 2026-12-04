import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { movePlanetPosition, planetPositionToGeographic } from '../src/planet';
import { createWildlifePresentation } from '../src/systems/wildlife/presentation';
import { createWildlife, isWildlifeState } from '../src/wildlife';
import { safeSpawn, terrainHeight } from '../src/world';

async function loadGeometry(file: string) {
  const buffer = await readFile(new URL(`../public/assets/animals/${file}`, import.meta.url));
  const metadata: unknown = JSON.parse(buffer.subarray(20, 20 + buffer.readUInt32LE(12)).toString());
  if (!metadata || typeof metadata !== 'object' || !('meshes' in metadata) || !Array.isArray(metadata.meshes)) throw new Error('Invalid GLB');
  // Only strip materials in this NODE unit test, not the bundled runtime file.
  // Production still uses all original locally embedded maps via GLTFLoader.
  for (const mesh of metadata.meshes) {
    if (!mesh || typeof mesh !== 'object' || !('primitives' in mesh) || !Array.isArray(mesh.primitives)) throw new Error('Invalid mesh');
    for (const primitive of mesh.primitives) delete primitive.material;
  }
  const text = JSON.stringify(metadata);
  const padded = Buffer.from(text + ' '.repeat((4 - Buffer.byteLength(text) % 4) % 4));
  const binary = buffer.subarray(20 + buffer.readUInt32LE(12));
  const glb = Buffer.alloc(20 + padded.byteLength + binary.byteLength);
  glb.writeUInt32LE(0x46546c67, 0); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(glb.byteLength, 8);
  glb.writeUInt32LE(padded.byteLength, 12); glb.writeUInt32LE(0x4e4f534a, 16);
  padded.copy(glb, 20); binary.copy(glb, 20 + padded.byteLength);
  const model = await new GLTFLoader().parseAsync(glb.buffer, '');
  return { model, buffer };
}

describe('offline authored animal candidates (structural checks, not visual acceptance)', () => {
  it('uses the real horse rig in ordinary presentation, walks it at human scale, and restores it without refilling old saves', async () => {
    const horse = await loadGeometry('bay-horse-lod.glb');
    const cow = await loadGeometry('dairy-cow-lod.glb');
    const loading = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async url =>
      url.endsWith('bay-horse-lod.glb') ? horse.model : cow.model);
    const seed = 1847;
    const states = createWildlife(seed, safeSpawn(seed)!).filter(animal => animal.species === 'horse' || animal.species === 'cow');
    const scene = new THREE.Scene();
    const deps = { scene, world: { heightAt: (x: number, z: number) => terrainHeight(x, z, seed) },
      playerGeographic: states.find(animal => animal.species === 'horse')!.geographic!, wildlife: states };
    const presentation = createWildlifePresentation(deps);
    try {
      presentation.resetWildlife(states);
      const state = deps.wildlife.find(animal => animal.species === 'horse')!;
      const root = presentation.animalModels.get(state.id)!;
      await vi.waitFor(() => expect(root.getObjectByName('authored-animal')).toBeDefined());
      const visual = root.getObjectByName('authored-animal')!;
      expect(root.userData.wildlifeArtFallback).toBe(false);
      expect(visual.getObjectByName('Front_Hoof_L')).toBeInstanceOf(THREE.Bone);
      expect(root.scale.x * visual.scale.x).toBe(1);
      expect(root.children.filter(child => child.name !== 'authored-animal').every(child => !child.visible)).toBe(true);
      for (let frame = 0; frame < 20; frame++) {
        const next = movePlanetPosition(state, 0, 0.15, state.geographic);
        state.x = next.x; state.z = next.z;
        state.geographic = { ...next.geographic, altitude: deps.world.heightAt(next.x, next.z) };
        state.behavior = 'wander'; state.heading = 0;
        presentation.updateAnimalModels(frame * 100, 0.1);
      }
      expect(visual.userData.animation).toBe('walk');
      const saved: unknown = JSON.parse(JSON.stringify(deps.wildlife));
      if (!isWildlifeState(saved)) throw new Error('Normal horse save must validate');
      presentation.resetWildlife(saved);
      expect([...presentation.animalModels.keys()]).toContain(state.id);
      presentation.resetWildlife(saved.filter(animal => animal.species !== 'horse'));
      expect([...presentation.animalModels.keys()].some(id => id.startsWith('horse-'))).toBe(false);
      expect(loading).toHaveBeenCalledTimes(2); // one shared local load per species
      expect(planetPositionToGeographic(state.x, state.z).latitude).toBeCloseTo(state.geographic!.latitude);
    } finally {
      presentation.dispose();
      loading.mockRestore();
    }
  });

  it('retains the licensed horse skeleton, six genuinely deforming clips and human-relative dimensions', async () => {
    const { model, buffer } = await loadGeometry('bay-horse.glb');
    expect(createHash('sha256').update(buffer).digest('hex')).toBe('48a4031c3719d69ccd00c07c905cfd395113e9b06c29b2f207f53720ddfbca0b');
    expect(model.asset.copyright).toContain('vinish.dev');
    expect(model.asset.copyright).toContain('CC BY 4.0');
    expect(model.animations.map(clip => clip.name).sort()).toEqual(['gallop', 'graze', 'idle', 'rear', 'trot', 'walk']);
    const skinned: THREE.SkinnedMesh[] = [];
    model.scene.traverse(object => { if (object instanceof THREE.SkinnedMesh) skinned.push(object); });
    expect(skinned.length).toBeGreaterThan(0);
    expect(skinned[0].skeleton.bones.length).toBe(32);
    const bounds = new THREE.Box3().setFromObject(model.scene);
    const dimensions = bounds.getSize(new THREE.Vector3());
    expect(dimensions.y).toBeGreaterThan(1.7);
    expect(dimensions.y).toBeLessThan(2.5);
    expect(dimensions.z).toBeGreaterThan(2.3);
    expect(dimensions.z).toBeLessThan(3.2);
    const triangles = skinned.reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? 0) / 3, 0);
    expect(triangles).toBeLessThan(20000);
    const mixer = new THREE.AnimationMixer(model.scene);
    const hoof = model.scene.getObjectByName('Front_Hoof_L')!;
    expect(hoof).toBeInstanceOf(THREE.Bone);
    for (const name of ['walk', 'trot', 'gallop']) {
      mixer.stopAllAction();
      const clip = model.animations.find(item => item.name === name)!;
      mixer.clipAction(clip).play();
      mixer.setTime(0); model.scene.updateMatrixWorld(true);
      const start = hoof.getWorldPosition(new THREE.Vector3());
      mixer.setTime(clip.duration * 0.3); model.scene.updateMatrixWorld(true);
      expect(start.distanceTo(hoof.getWorldPosition(new THREE.Vector3()))).toBeGreaterThan(0.02);
    }
    mixer.stopAllAction();
  });

  it('keeps cow walk/trot leg joints animated in its existing metre-scale authored rig', async () => {
    const { model } = await loadGeometry('dairy-cow.glb');
    const dimensions = new THREE.Box3().setFromObject(model.scene).getSize(new THREE.Vector3());
    expect(dimensions.y).toBeGreaterThan(1.3);
    expect(dimensions.y).toBeLessThan(1.8);
    const hoof = model.scene.getObjectByName('front_hoof_L')!;
    expect(hoof).toBeInstanceOf(THREE.Bone);
    const mixer = new THREE.AnimationMixer(model.scene);
    for (const name of ['walk', 'trot']) {
      mixer.stopAllAction();
      const clip = model.animations.find(item => item.name === name)!;
      mixer.clipAction(clip).play();
      mixer.setTime(0); model.scene.updateMatrixWorld(true);
      const start = hoof.getWorldPosition(new THREE.Vector3());
      mixer.setTime(clip.duration * 0.3); model.scene.updateMatrixWorld(true);
      expect(start.distanceTo(hoof.getWorldPosition(new THREE.Vector3()))).toBeGreaterThan(0.02);
    }
  });
});
