import * as THREE from 'three';
import { CARCASS_LIFETIME_SECONDS } from './carcass';

type Pose = { progress: number; children: number; unscaledLift: number; unscaledTop: number; scale: THREE.Vector3 };

export function createCarcassVisuals(scene: THREE.Scene) {
  const poses = new Map<string, Pose>();
  const flies = new Map<string, THREE.Points>();
  const bounds = new THREE.Box3();
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([
    -0.33, 0.08, 0.04, 0.27, 0.17, 0.28, 0.05, 0.29, -0.37,
    -0.19, 0.35, -0.21, 0.39, 0.04, -0.05,
  ], 3));
  const material = new THREE.PointsMaterial({ color: 0x29251f, size: 0.06, sizeAttenuation: true });

  function update(id: string, model: THREE.Group, age: number, ground: number, nearby: boolean, time: number) {
    const progress = Math.min(1, age / 1.2);
    const decay = 1 - 0.6 * Math.max(0, age - 300) / (CARCASS_LIFETIME_SECONDS - 300);
    let pose = poses.get(id);
    if (!pose) {
      pose = { progress: -1, children: -1, unscaledLift: 0, unscaledTop: 0, scale: model.scale.clone() };
      poses.set(id, pose);
    }
    model.rotation.z = -Math.PI / 2 * progress;
    model.scale.copy(pose.scale).multiplyScalar(decay);
    model.position.y = ground;
    if (pose.progress !== progress || pose.children !== model.children.length) {
      model.updateWorldMatrix(true, true);
      bounds.setFromObject(model);
      pose.unscaledLift = bounds.isEmpty() ? 0 : Math.max(0, ground - bounds.min.y) / decay;
      pose.unscaledTop = bounds.isEmpty() ? 0 : Math.max(0, bounds.max.y - ground) / decay;
      pose.progress = progress;
      pose.children = model.children.length;
    }
    model.position.y += pose.unscaledLift * decay;
    let swarm = flies.get(id);
    if (!swarm && nearby && age >= 30) {
      swarm = new THREE.Points(geometry, material);
      swarm.name = 'carcass-flies';
      scene.add(swarm);
      flies.set(id, swarm);
    }
    if (swarm) {
      swarm.visible = nearby && age >= 30;
      swarm.position.set(model.position.x, ground + (pose.unscaledTop + pose.unscaledLift) * decay + 0.1, model.position.z);
      swarm.rotation.y = time * 0.0015;
    }
  }

  function remove(id: string) {
    poses.delete(id);
    const swarm = flies.get(id);
    if (swarm) scene.remove(swarm);
    flies.delete(id);
  }

  return { update, remove };
}
