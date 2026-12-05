/**
 * Actual GLB verifier, no browser/network. Usage:
 * node scripts/verify-creature-lods.mjs /absolute/session/artifact/directory
 * Removes images ONLY from an in-memory validation copy so Node's GLTFLoader
 * can exercise real Three.js skinning without a browser image shim.
 */
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const output = process.argv[2];
assert.ok(output && output.startsWith('/'), 'Supply absolute artifact directory');
await mkdir(output, { recursive: true });
const sources = JSON.parse(await readFile('art-source/creature-release/lod-sources.json', 'utf8'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), report = [];
const channels = root => root.listAnimations().flatMap(a => a.listChannels().map(c => ({
  key: `${a.getName()}/${c.getTargetNode().getName()}/${c.getTargetPath()}`,
  input: [...c.getSampler().getInput().getArray()], output: [...c.getSampler().getOutput().getArray()],
  interpolation: c.getSampler().getInterpolation(),
})));
function close(a, b, label, epsilon = 1e-5) {
  assert.equal(a.length, b.length, label);
  a.forEach((value, i) => assert.ok(Math.abs(value-b[i]) <= epsilon, `${label} ${i}: ${value} != ${b[i]}`));
}
for (const spec of sources) {
  const doc = await io.read(spec.output), root = doc.getRoot();
  const source = (await io.read(spec.input)).getRoot();
  const baseline = (await io.read(spec.baseline ?? spec.input)).getRoot();
  assert.equal(root.listSkins().length, baseline.listSkins().length, 'No additional skeletons');
  for (let i = 0; i < root.listSkins().length; i++) {
    const joints = root.listSkins()[i].listJoints(), original = baseline.listSkins()[i].listJoints();
    for (const old of original) {
      const joint = joints.find(j => j.getName() === old.getName());
      assert.ok(joint, `Missing primary joint ${old.getName()}`);
      close(joint.getTranslation(), old.getTranslation(), `${old.getName()} rest translation`);
      close(joint.getRotation(), old.getRotation(), `${old.getName()} rest rotation`);
      assert.equal(joint.getParentNode()?.getName(), old.getParentNode()?.getName(), 'Primary parent unchanged');
    }
  }
  const originalChannels = channels(baseline), authoredChannels = channels(source), preparedChannels = channels(root);
  const byChannel = new Map(preparedChannels.map(c => [c.key, c]));
  assert.equal(byChannel.size, authoredChannels.length, 'One output channel per authored channel');
  for (const channel of authoredChannels) {
    const current = byChannel.get(channel.key);
    assert.deepEqual(current, channel, `Pack preserves authored channel ${channel.key}`);
  }
  if (spec.reanimated) {
    assert.ok(spec.baseline && spec.baseline !== spec.input, 'A new animation needs its original reference rig');
    assert.deepEqual(root.listAnimations().map(a => a.getName()).sort(),
      baseline.listAnimations().map(a => a.getName()).sort(), 'Original clip names remain available');
  }
  for (const channel of originalChannels) {
    const current = byChannel.get(channel.key);
    assert.ok(current, `Missing clip channel ${channel.key}`);
    if (spec.reanimated) {
      close([current.input[0], current.input.at(-1)], [channel.input[0], channel.input.at(-1)],
        `${channel.key} behavior clip boundaries`);
    } else {
      close(current.input, channel.input, `${channel.key} timing`);
      close(current.output, channel.output, `${channel.key} values`);
    }
  }
  assert.equal(root.listTextures().length, source.listTextures().length, 'No texture inflation');
  root.listTextures().forEach((texture, i) => {
    const original = source.listTextures()[i];
    assert.equal(texture.getMimeType(), original.getMimeType(), 'Texture format unchanged');
    assert.deepEqual(texture.getImage(), original.getImage(), 'Embedded texture bytes unchanged');
  });
  const base = root.listNodes().filter(n => n.getMesh() && !n.getExtras().newdawnLodStorage);
  const sourceMeshes = source.listNodes().filter(n => n.getMesh());
  let triangles = [0, 0, 0], draws = 0;
  for (const [baseIndex, node] of base.entries()) {
    const primitives = node.getMesh().listPrimitives();
    const original = sourceMeshes[baseIndex].getMesh().listPrimitives();
    assert.equal(primitives.length, original.length);
    for (const [i, primitive] of primitives.entries()) {
      for (const semantic of original[i].listSemantics()) {
        assert.deepEqual(primitive.getAttribute(semantic).getArray(), original[i].getAttribute(semantic).getArray(),
          `LOD0 ${semantic} bytes unchanged`);
      }
      assert.deepEqual(primitive.getIndices().getArray(), original[i].getIndices().getArray(), 'LOD0 topology unchanged');
    }
    draws += primitives.length;
    for (const p of primitives) triangles[0] += p.getIndices().getCount()/3;
    for (const level of [1, 2]) {
      const low = node.listChildren().find(n => n.getExtras().newdawnLodStorage === level);
      assert.ok(low);
      assert.equal(low.getSkin(), node.getSkin(), 'Same exact glTF Skin');
      assert.equal(low.listChildren().length, 0, 'No duplicated bone hierarchies');
      const reduced = low.getMesh().listPrimitives();
      assert.equal(reduced.length, primitives.length, 'Draw count unchanged');
      for (let i = 0; i < reduced.length; i++) {
        const p = reduced[i], old = primitives[i];
        triangles[level] += p.getIndices().getCount()/3;
        assert.equal(p.getMaterial(), old.getMaterial());
        for (const semantic of old.listSemantics()) {
          assert.equal(p.getAttribute(semantic), old.getAttribute(semantic), `Shared ${semantic}`);
        }
        assert.ok([...p.getIndices().getArray()].every(i => i < p.getAttribute('POSITION').getCount()));
      }
    }
  }
  assert.ok(triangles[1] < triangles[0]*.9 && triangles[2] < triangles[1]*.9);
  // Make a texture-free, in-memory copy; never edit the release GLB.
  for (const texture of [...root.listTextures()]) texture.dispose();
  const binary = await io.writeBinary(doc);
  const gltf = await new GLTFLoader().parseAsync(binary.buffer.slice(binary.byteOffset, binary.byteOffset+binary.byteLength), '');
  const names = [], meshes = [];
  gltf.scene.traverse(o => {
    if (o.isBone) names.push(o.name);
    if (o.isSkinnedMesh && !o.userData.newdawnLodStorage) meshes.push(o);
  });
  assert.equal(new Set(names).size, names.length, 'No ambiguous live bone names');
  const mixer = new THREE.AnimationMixer(gltf.scene), vertex = new THREE.Vector3();
  function sample() {
    gltf.scene.updateMatrixWorld(true);
    const result = [];
    for (const mesh of meshes) {
      mesh.skeleton.update();
      const positions = mesh.geometry.attributes.position;
      // Sample all retained vertices; this is also the entire low LOD vertex
      // pool. Their weights/attributes are byte-identical across all levels.
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i);
        mesh.applyBoneTransform(i, vertex).applyMatrix4(mesh.matrixWorld);
        assert.ok(Number.isFinite(vertex.lengthSq()), 'Finite actual skinned vertices');
        result.push(vertex.x, vertex.y, vertex.z);
      }
    }
    return result;
  }
  const clips = [];
  for (const clip of gltf.animations) {
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).reset().play().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    mixer.setTime(0);
    const first = sample();
    let motion = 0, seam = 0;
    for (let step = 1; step <= 16; step++) {
      mixer.setTime(clip.duration*step/16);
      const current = sample();
      const delta = current.reduce((max, value, i) => Math.max(max, Math.abs(value-first[i])), 0);
      motion = Math.max(motion, delta);
      if (step === 16) seam = delta;
    }
    assert.ok(motion > 1e-6, `${clip.name} has actual deformation`);
    if (!/death/i.test(clip.name)) assert.ok(seam <= .0031, `${clip.name}: broken loop seam ${seam}m`);
    clips.push({ name: clip.name, seconds: clip.duration, motion, seam });
  }
  mixer.stopAllAction();
  mixer.setTime(0);
  const weightedAppendages = [];
  for (const name of names.filter(n => n.startsWith('digit_') || n.startsWith('tail_'))) {
    const bone = gltf.scene.getObjectByName(name), old = bone.quaternion.clone();
    const first = sample();
    bone.rotateX(.4);
    const deformed = sample();
    const delta = deformed.reduce((max, value, i) => Math.max(max, Math.abs(value-first[i])), 0);
    bone.quaternion.copy(old);
    assert.ok(delta > .0001, `${name} must move actual skin, not an empty physics bone`);
    weightedAppendages.push({ name, displacement: delta });
  }
  report.push({ file: spec.output, triangles, draws, joints: names.length, clips, weightedAppendages });
  console.log(`PASS ${spec.output} ${triangles.join('/')} triangles, ${draws} draws, ${names.length} unique bones`);
}
await writeFile(resolve(output, 'verified-glb.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log('Structural/deformation verification only; not final art, contact or device acceptance.');
