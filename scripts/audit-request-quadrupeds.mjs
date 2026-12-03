import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';

// CPU-only source animation audit. No browser, renderer, image export or server.
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const samples = accessor => {
  const values = [];
  for (let i = 0; i < accessor.getCount(); i++) values.push(...accessor.getElement(i, []));
  return values;
};
for (const file of ['dairy-cow.glb', 'bay-horse.glb']) {
  const document = await io.read(`public/assets/animals/${file}`);
  const nodes = new Map(document.getRoot().listNodes().map(node => {
    const object = new THREE.Object3D();
    object.name = node.getName();
    object.position.fromArray(node.getTranslation());
    object.quaternion.fromArray(node.getRotation());
    object.scale.fromArray(node.getScale());
    return [node, object];
  }));
  for (const [node, object] of nodes) for (const child of node.listChildren()) object.add(nodes.get(child));
  const root = new THREE.Group();
  for (const [node, object] of nodes) if (!node.getParentNode()) root.add(object);
  const clips = document.getRoot().listAnimations().map(animation => new THREE.AnimationClip(animation.getName(), -1,
    animation.listChannels().map(channel => {
      const sampler = channel.getSampler(), node = channel.getTargetNode(), path = channel.getTargetPath();
      if (sampler.getInterpolation() !== 'LINEAR') throw new Error('Audit requires LINEAR source tracks');
      const name = `${nodes.get(node).uuid}.${path === 'translation' ? 'position' : path === 'rotation' ? 'quaternion' : 'scale'}`;
      const Track = path === 'rotation' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
      return new Track(name, samples(sampler.getInput()), samples(sampler.getOutput()));
    })));
  const mixer = new THREE.AnimationMixer(root);
  const hooves = [...nodes.values()].filter(node => /hoof/i.test(node.name));
  const records = [];
  for (const clip of clips.filter(clip => ['idle', 'walk', 'trot', 'gallop'].includes(clip.name))) {
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    const positions = new Map(hooves.map(hoof => [hoof.name, []]));
    for (let frame = 0; frame < 60; frame++) {
      mixer.setTime(frame / 60 * clip.duration);
      root.updateMatrixWorld(true);
      for (const hoof of hooves) positions.get(hoof.name).push(hoof.getWorldPosition(new THREE.Vector3()));
    }
    records.push({ clip: clip.name, duration: clip.duration, hooves: [...positions].map(([name, points]) => {
      const minY = Math.min(...points.map(point => point.y));
      const stanceSpeeds = points.slice(1).flatMap((point, index) => {
        const previous = points[index];
        const speed = -(point.z - previous.z) / (clip.duration / 60);
        return point.y < minY + 0.025 && previous.y < minY + 0.025 && speed > 0.05 ? [speed] : [];
      }).sort((a, b) => a - b);
      return { name, minY, maxY: Math.max(...points.map(point => point.y)),
        minZ: Math.min(...points.map(point => point.z)), maxZ: Math.max(...points.map(point => point.z)),
        medianLowHoofBackspeed: stanceSpeeds.length ? stanceSpeeds[Math.floor(stanceSpeeds.length / 2)] : null };
    }) });
  }
  console.log(file, JSON.stringify(records, null, 2));
}
