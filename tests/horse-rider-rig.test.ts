import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { attachAuthoredAnimal, disposeAuthoredAnimal, updateAuthoredAnimal, updateAuthoredAnimalPose } from '../src/authored-animal';
import { poseHorseRider, restoreHorseRider } from '../src/systems/wildlife/rider-pose';

async function geometry(path: string) {
  const file = await readFile(new URL(`../public/assets/${path}`, import.meta.url));
  const gltf = path.endsWith('.gltf');
  const metadata = JSON.parse(gltf ? file.toString() : file.subarray(20, 20 + file.readUInt32LE(12)).toString());
  const binary = gltf
    ? await readFile(new URL(`../public/assets/characters/quaternius/${metadata.buffers[0].uri}`, import.meta.url))
    : file.subarray(28 + file.readUInt32LE(12));
  // Node-only geometric audit; runtime materials and licensed local files are
  // not altered. Pack the existing external character .bin into a temporary GLB.
  delete metadata.buffers[0].uri;
  for (const mesh of metadata.meshes) for (const primitive of mesh.primitives) delete primitive.material;
  const text = JSON.stringify(metadata);
  const padded = Buffer.from(text + ' '.repeat((4 - Buffer.byteLength(text) % 4) % 4));
  const paddedBin = Buffer.concat([binary, Buffer.alloc((4 - binary.length % 4) % 4)]);
  const output = Buffer.alloc(28 + padded.length + paddedBin.length);
  output.writeUInt32LE(0x46546c67, 0); output.writeUInt32LE(2, 4); output.writeUInt32LE(output.length, 8);
  output.writeUInt32LE(padded.length, 12); output.writeUInt32LE(0x4e4f534a, 16); padded.copy(output, 20);
  output.writeUInt32LE(paddedBin.length, 20 + padded.length); output.writeUInt32LE(0x004e4942, 24 + padded.length);
  paddedBin.copy(output, 28 + padded.length);
  return new GLTFLoader().parseAsync(output.buffer, '');
}

describe('real bundled rider and horse rigs, not visual acceptance', () => {
  it('uses the actual grazing clip for a hungry idle-variant horse without double-bending the authored neck/jaw', async () => {
    const source = await geometry('animals/bay-horse.glb');
    const loader = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue(source);
    const horse = new THREE.Group();
    try {
      attachAuthoredAnimal(horse, 'horse', 0); // previously permanently selected idle while feeding
      await vi.waitFor(() => expect(horse.getObjectByName('Head')).toBeDefined());
      updateAuthoredAnimal(horse, 0.2, 0, 'rest', true);
      const idleHead = horse.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3()).y;
      let minimumHead = idleHead;
      for (let frame = 0; frame < 30; frame++) {
        updateAuthoredAnimal(horse, 0.1, 0, 'rest', true, undefined, 'feed');
        const neck = horse.getObjectByName('Neck1')!, jaw = horse.getObjectByName('Jaw')!;
        const neckRotation = neck.quaternion.clone(), jawRotation = jaw.quaternion.clone();
        updateAuthoredAnimalPose(horse, 'feed', 0.1, frame * 100);
        expect(neck.quaternion.angleTo(neckRotation)).toBeLessThan(0.001);
        expect(jaw.quaternion.angleTo(jawRotation)).toBeLessThan(0.001);
        minimumHead = Math.min(minimumHead, horse.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3()).y);
      }
      expect(horse.getObjectByName('authored-animal')!.userData.animation).toBe('graze');
      expect(minimumHead).toBeLessThan(idleHead - 0.3);
      updateAuthoredAnimal(horse, 0.3, 0, 'rest', true);
      expect(horse.getObjectByName('authored-animal')!.userData.animation).toBe('idle');
    } finally { disposeAuthoredAnimal(horse); loader.mockRestore(); }
  });
  it('straddles the actual horse without crossed legs, puts knees forward and follows its animated spine during rear', async () => {
    const source = await geometry('animals/bay-horse.glb');
    const character = await geometry('characters/quaternius/Male_Peasant.gltf');
    const player = new THREE.Group(), horse = new THREE.Group();
    player.add(character.scene);
    const loader = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue(source);
    try {
      attachAuthoredAnimal(horse, 'horse', 1);
      await vi.waitFor(() => expect(horse.getObjectByName('Spine')).toBeDefined());
      updateAuthoredAnimal(horse, 0.1, 0, 'rest', true, { rear: false });
      expect(horse.getObjectByName('authored-animal')!.userData.animation).toBe('idle'); // never ridden graze
      const thigh = character.scene.getObjectByName('thigh_l')!;
      const calf = character.scene.getObjectByName('calf_l')!;
      const foot = character.scene.getObjectByName('foot_l')!;
      const originalFoot = foot.quaternion.clone();
      const originalThigh = thigh.quaternion.clone();
      const length = thigh.getWorldPosition(new THREE.Vector3()).distanceTo(calf.getWorldPosition(new THREE.Vector3()));
      poseHorseRider(player, horse);
      const hip = player.worldToLocal(thigh.getWorldPosition(new THREE.Vector3()));
      const ankle = player.worldToLocal(foot.getWorldPosition(new THREE.Vector3()));
      const knee = player.worldToLocal(calf.getWorldPosition(new THREE.Vector3()));
      expect(Math.sign(ankle.x)).toBe(Math.sign(hip.x));
      expect(Math.abs(ankle.x)).toBeGreaterThan(0.35);
      expect(knee.z).toBeGreaterThan(0.15);
      expect(thigh.getWorldPosition(new THREE.Vector3()).distanceTo(calf.getWorldPosition(new THREE.Vector3()))).toBeCloseTo(length, 5);
      const before = player.position.clone();
      updateAuthoredAnimal(horse, 0.6, 0, 'rest', true, { rear: true });
      poseHorseRider(player, horse);
      expect(horse.getObjectByName('authored-animal')!.userData.animation).toBe('rear');
      expect(player.position.distanceTo(before)).toBeGreaterThan(0.05);
      const pelvis = character.scene.getObjectByName('pelvis')!.getWorldPosition(new THREE.Vector3());
      const spine = horse.getObjectByName('Spine')!.getWorldPosition(new THREE.Vector3());
      expect(pelvis.distanceTo(spine)).toBeLessThan(0.4);
      restoreHorseRider(player);
      expect(foot.quaternion.angleTo(originalFoot)).toBeLessThan(0.001);
      expect(thigh.quaternion.angleTo(originalThigh)).toBeLessThan(0.001);
    } finally { disposeAuthoredAnimal(horse); loader.mockRestore(); }
  });
});
