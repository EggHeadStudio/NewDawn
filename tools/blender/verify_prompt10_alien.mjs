// Structural/deformation check for the standalone GLB; no browser or game state.
// node tools/blender/verify_prompt10_alien.mjs public/assets/aliens/prompt10-alien-candidate-v2.glb
// Append stalker or giant when checking a breach variant's distinct clip contract.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const filename = process.argv[2];
assert.ok(filename, 'Expected GLB filename');
const variant = process.argv[3];
assert.ok(variant === undefined || variant === 'stalker' || variant === 'giant', 'Unknown breach variant');
const bytes = readFileSync(filename);
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(buffer, '', resolve, reject));
const meshes = [];
gltf.scene.traverse(obj => { if (obj.isMesh) meshes.push(obj); });
assert.ok(meshes.length > 0 && meshes.every(m => m.isSkinnedMesh), 'Every creature mesh must be skinned');
assert.ok(meshes.every(m => m.skeleton.bones.length === 16), 'The shared 16-joint skeleton must remain intact');
const triangles = meshes.reduce((sum, m) => sum + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
const names = gltf.animations.map(clip => clip.name).sort();
assert.deepEqual(names, variant === 'stalker' ? ['attack', 'concealed', 'death', 'hurt', 'idle', 'run', 'stalk']
  : variant === 'giant' ? ['attack', 'death', 'hurt', 'idle', 'run'] : ['attack', 'idle', 'run', 'walk']);
assert.ok(triangles < (variant ? 10000 : 16000), `Unexpected triangle count ${triangles}`);
assert.ok(meshes.length <= 4, 'Alien exceeds its four skinned draw budget');
assert.equal(gltf.cameras.length, 0, 'Studio camera must not be exported');
const mixer = new THREE.AnimationMixer(gltf.scene);
const p = new THREE.Vector3();
function sample() {
  gltf.scene.updateMatrixWorld(true);
  const result = [];
  for (const mesh of meshes) {
    mesh.skeleton.update();
    const position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      mesh.applyBoneTransform(i, p);
      mesh.localToWorld(p);
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
      result.push(p.x, p.y, p.z);
    }
  }
  return result;
}

for (const clip of gltf.animations) {
  assert.ok(clip.duration > .2 && clip.tracks.length > 0);
  mixer.stopAllAction();
  const action = mixer.clipAction(clip).reset().play();
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  mixer.setTime(0);
  const first = sample();
  let maxMovement = 0, minY = Infinity, maxY = -Infinity, loopDelta = 0;
  for (const fraction of [.125, .25, .375, .5, .625, .75, .875, 1]) {
    mixer.setTime(clip.duration * fraction);
    const current = sample();
    for (let i = 0; i < current.length; i += 3) {
      const d = Math.hypot(current[i] - first[i], current[i+1] - first[i+1], current[i+2] - first[i+2]);
      maxMovement = Math.max(maxMovement, d);
      if (fraction === 1) loopDelta = Math.max(loopDelta, d);
      minY = Math.min(minY, current[i+1]);
      maxY = Math.max(maxY, current[i+1]);
    }
  }
  assert.ok(maxMovement > .002, `${clip.name} has no visible deformation`);
  if (clip.name === 'death') assert.ok(loopDelta > .2, 'Defeat must finish collapsed, not reset upright');
  else assert.ok(loopDelta < .003, `${clip.name} ends away from its starting pose: ${loopDelta}m`);
  console.log(`${clip.name}: ${clip.duration.toFixed(3)}s, max vertex movement ${maxMovement.toFixed(3)}m, sampled vertical ${minY.toFixed(3)}..${maxY.toFixed(3)}m, end delta ${loopDelta.toFixed(4)}m`);
}
console.log(`PASS ${triangles} triangles; ${meshes.length} skinned draws; ${bytes.length} bytes`);
console.log('Sampling is a structural check only, not a gait/ground-contact or gameplay acceptance test.');
