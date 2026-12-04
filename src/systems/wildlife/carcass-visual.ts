import * as THREE from 'three';
import { CARCASS_BONES_SECONDS, CARCASS_FRESH_SECONDS, carcassStage, type CarcassStage } from './carcass';
import { scavengerFlyActivity, type WildlifeEnvironment } from './environment';

type Pose = {
  progress: number; children: number; unscaledLift: number; unscaledTop: number;
  scale: THREE.Vector3; stage?: CarcassStage;
  bones?: THREE.InstancedMesh; soil?: THREE.Mesh;
  visibility: Map<THREE.Object3D, boolean>;
  suspended?: boolean;
};
export const MAX_CARCASS_SWARMS = 8;

/** Staged bounded visual proxies; no persistent rigid bodies or extra harvestable loot. */
export function createCarcassVisuals(scene: THREE.Scene) {
  const poses = new Map<string, Pose>();
  const flies = new Map<string, THREE.Points>();
  const bounds = new THREE.Box3();
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([
    -0.33, 0.08, 0.04, 0.27, 0.17, 0.28, 0.05, 0.29, -0.37,
    -0.19, 0.35, -0.21, 0.39, 0.04, -0.05,
  ], 3));
  const material = new THREE.PointsMaterial({ color: 0x29251f, size: 0.035, sizeAttenuation: true });
  const boneGeometry = new THREE.CylinderGeometry(0.018, 0.025, 1, 5);
  const boneMaterial = new THREE.MeshStandardMaterial({ color: '#bcb29a', roughness: 1 });
  const soilGeometry = new THREE.CircleGeometry(0.6, 12);
  const soilMaterial = new THREE.MeshStandardMaterial({ color: '#554735', roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const boneStart = new THREE.Vector3(), boneEnd = new THREE.Vector3();
  let disposed = false;

  function skeletonProxy(model: THREE.Group) {
    let skeleton: THREE.Skeleton | undefined;
    model.traverse(object => {
      if (!skeleton && object instanceof THREE.SkinnedMesh) skeleton = object.skeleton;
    });
    const segments: Array<[THREE.Vector3, THREE.Vector3]> = [];
    const joints: Array<[THREE.Object3D, THREE.Object3D]> = [];
    if (skeleton) {
      model.updateWorldMatrix(true, true);
      for (const bone of skeleton.bones) {
        if (!(bone.parent instanceof THREE.Bone)) continue;
        const a = model.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
        const b = model.worldToLocal(bone.parent.getWorldPosition(new THREE.Vector3()));
        if (a.distanceTo(b) > 0.04) { segments.push([a, b]); joints.push([bone, bone.parent]); }
        if (segments.length === 64) break;
      }
    } else {
      // Explicit coarse fallback, not an anatomical skeleton asset.
      segments.push([new THREE.Vector3(0, 0.8, -0.5), new THREE.Vector3(0, 0.8, 0.5)]);
      for (const side of [-1, 1]) for (const z of [-0.35, 0.35]) {
        segments.push([new THREE.Vector3(0, 0.8, z), new THREE.Vector3(side * 0.3, 0.2, z)]);
      }
    }
    const proxy = new THREE.InstancedMesh(boneGeometry, boneMaterial, segments.length);
    proxy.userData.animalShared = true;
    proxy.userData.carcassJoints = joints;
    proxy.name = 'carcass-bones-proxy';
    segments.forEach(([a, b], index) => {
      dummy.position.copy(a).add(b).multiplyScalar(0.5);
      dummy.scale.set(1, a.distanceTo(b), 1);
      dummy.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
      dummy.updateMatrix();
      proxy.setMatrixAt(index, dummy.matrix);
    });
    model.add(proxy);
    return proxy;
  }

  /** Corpse physics owns the pose even after the skin has decayed away. */
  function poseSkeleton(id: string, model: THREE.Group) {
    const proxy = poses.get(id)?.bones;
    if (!proxy?.visible) return;
    const joints = proxy.userData.carcassJoints as Array<[THREE.Object3D, THREE.Object3D]>;
    if (!joints?.length) return; // Procedural animal fallback remains a static proxy.
    model.updateWorldMatrix(true, true);
    for (let index = 0; index < joints.length; index++) {
      const [a, b] = joints[index];
      model.worldToLocal(a.getWorldPosition(boneStart));
      model.worldToLocal(b.getWorldPosition(boneEnd));
      dummy.position.copy(boneStart).add(boneEnd).multiplyScalar(0.5);
      dummy.scale.set(1, boneStart.distanceTo(boneEnd), 1);
      dummy.quaternion.setFromUnitVectors(up, boneEnd.sub(boneStart).normalize());
      dummy.updateMatrix();
      proxy.setMatrixAt(index, dummy.matrix);
    }
    proxy.instanceMatrix.needsUpdate = true;
    proxy.frustumCulled = false;
  }

  function update(id: string, model: THREE.Group, age: number, ground: number, nearby: boolean, time: number, environment?: WildlifeEnvironment, suspended = false) {
    if (disposed || !Number.isFinite(age) || !Number.isFinite(ground)) return;
    const progress = Math.max(0, Math.min(1, age / 1.2));
    const stage = carcassStage(age);
    const rot = Math.max(0, Math.min(1, (age - CARCASS_FRESH_SECONDS) / (CARCASS_BONES_SECONDS - CARCASS_FRESH_SECONDS)));
    const decay = stage === 'fresh' ? 1 : stage === 'decaying' ? 1 - rot * 0.15 : 0.85;
    let pose = poses.get(id);
    if (!pose) {
      pose = { progress: -1, children: -1, unscaledLift: 0, unscaledTop: 0, scale: model.scale.clone(), visibility: new Map() };
      poses.set(id, pose);
    }
    model.userData.carcassStage = stage;
    if (!suspended) model.rotation.z = model.userData.carcassGroundedPose ? 0 : -Math.PI / 2 * progress;
    model.scale.copy(pose.scale).multiplyScalar(decay);
    model.position.y = ground;
    const skeletal = stage === 'bones' || stage === 'soil' || stage === 'cleanup';
    if (skeletal) {
      // The GLB may finish loading after the death or stage transition.
      if (!pose.bones || model.children.some(child => !pose!.visibility.has(child) && child !== pose!.bones)) {
        if (pose.bones) { model.remove(pose.bones); pose.bones.dispose(); }
        pose.bones = skeletonProxy(model);
      }
      for (const child of model.children) if (child !== pose.bones) {
        if (!pose.visibility.has(child)) pose.visibility.set(child, child.visible);
        child.visible = false;
      }
      pose.bones.visible = stage === 'bones';
      if (!pose.soil) {
        pose.soil = new THREE.Mesh(soilGeometry, soilMaterial);
        pose.soil.name = 'carcass-soil';
        pose.soil.rotation.x = -Math.PI / 2;
        scene.add(pose.soil);
      }
      pose.soil.position.set(model.position.x, ground + 0.015, model.position.z);
      pose.soil.visible = stage === 'soil';
    }
    if (!suspended && (pose.suspended || pose.progress !== progress || pose.children !== model.children.length || pose.stage !== stage)) {
      model.updateWorldMatrix(true, true);
      // Proxy and previously hidden fallback bounds must not affect collapse placement.
      bounds.makeEmpty();
      for (const child of model.children) if (child.visible) bounds.expandByObject(child);
      pose.unscaledLift = bounds.isEmpty() ? 0 : Math.max(0, ground - bounds.min.y) / decay;
      pose.unscaledTop = bounds.isEmpty() ? 0 : Math.max(0, bounds.max.y - ground) / decay;
      pose.progress = progress;
      pose.children = model.children.length;
      pose.stage = stage;
    }
    pose.suspended = suspended;
    if (!suspended) model.position.y += pose.unscaledLift * decay;
    const activity = scavengerFlyActivity(environment);
    const showFlies = nearby && stage === 'decaying' && activity > 0.05;
    let swarm = flies.get(id);
    if (swarm && !showFlies) {
      scene.remove(swarm);
      flies.delete(id);
      swarm = undefined;
    }
    if (!swarm && showFlies && flies.size < MAX_CARCASS_SWARMS) {
      swarm = new THREE.Points(geometry, material);
      swarm.name = 'carcass-flies';
      swarm.userData.carcassId = id;
      scene.add(swarm);
      flies.set(id, swarm);
    }
    if (swarm) {
      swarm.visible = showFlies;
      swarm.position.set(model.position.x, ground + (suspended ? 0.75 : (pose.unscaledTop + pose.unscaledLift) * decay) + 0.1, model.position.z);
      swarm.rotation.y = time * 0.0015;
      swarm.scale.setScalar(0.7 + 0.3 * activity);
    }
  }

  function remove(id: string) {
    const pose = poses.get(id);
    if (pose?.bones) { pose.bones.removeFromParent(); pose.bones.dispose(); }
    pose?.soil?.removeFromParent();
    poses.delete(id);
    const swarm = flies.get(id);
    if (swarm) scene.remove(swarm);
    flies.delete(id);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const id of poses.keys()) remove(id);
    geometry.dispose(); material.dispose(); boneGeometry.dispose(); boneMaterial.dispose();
    soilGeometry.dispose(); soilMaterial.dispose();
  }
  return { update, poseSkeleton, remove, dispose };
}
