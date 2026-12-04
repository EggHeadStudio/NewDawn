import * as THREE from 'three';
import { humanoidRagdollSpec, type Ragdoll } from './body-ragdoll';
import { bindCorpseAppendages } from './corpse-appendages';
import { applyCorpseTerminalRotation } from './corpse-bone-driver';

const human = ['pelvis', 'spine_03', 'neck_01', 'Head', 'upperarm_l', 'lowerarm_l', 'hand_l',
  'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'];
const alien = ['root', 'spine', 'neck', 'head', 'upper_arm.L', 'forearm.L', 'hand.L',
  'upper_arm.R', 'forearm.R', 'hand.R', 'thigh.L', 'shin.L', 'foot.L', 'thigh.R', 'shin.R', 'foot.R'];
const pairs = [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [7, 8], [8, 9], [10, 11], [11, 12], [13, 14], [14, 15]] as const;

/** GLTFLoader removes reserved track-name characters, including alien ".L/.R". */
export function corpseJoint(root: THREE.Object3D, name: string) {
  return root.getObjectByName(name) ?? root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
}

/** Each outfit/head layer has its OWN skeleton; drive all, not just the first. */
export function bindBodyRig(model: THREE.Group) {
  const visual = model.getObjectByName('authored-character') ?? model.getObjectByName('authored-alien');
  if (!visual) return undefined;
  const layers = visual.name === 'authored-character' ? visual.children : [visual];
  const names = visual.name === 'authored-character' ? human : alien;
  const rigs = layers.map(layer => names.map(name => corpseJoint(layer, name)))
    .filter((rig): rig is THREE.Object3D[] => rig.every(Boolean));
  if (!rigs.length) return undefined; // Never advertise an unrigged root as ragdoll.
  const all = new Map<THREE.Object3D, { position: THREE.Vector3; rotation: THREE.Quaternion }>();
  const culling = new Map<THREE.SkinnedMesh, boolean>();
  visual.traverse(object => {
    if (object instanceof THREE.SkinnedMesh) {
      culling.set(object, object.frustumCulled);
      // Skin bounds from the upright clip do not cover a physically spread body.
      // Visibility is already hard-capped by the corpse runtime.
      object.frustumCulled = false;
    }
  });
  for (const rig of rigs) rig[0].parent?.traverse(bone => {
    if (bone instanceof THREE.Bone && !all.has(bone)) all.set(bone, { position: bone.position.clone(), rotation: bone.quaternion.clone() });
  });
  const scenePoint = (object: THREE.Object3D) => {
    const p = object.getWorldPosition(new THREE.Vector3());
    return model.parent ? model.parent.worldToLocal(p) : p;
  };
  const seed = rigs[0].map(scenePoint);
  const origin = model.position.clone();
  seed.forEach(p => p.sub(origin));
  const sceneRotation = model.parent?.getWorldQuaternion(new THREE.Quaternion()).invert() ?? new THREE.Quaternion();
  const frames = rigs[0].map(joint => joint.getWorldQuaternion(new THREE.Quaternion()).premultiply(sceneRotation).normalize());
  for (const [a, b] of pairs) {
    const from = new THREE.Vector3(0, 1, 0).applyQuaternion(frames[a]);
    const to = new THREE.Vector3().subVectors(seed[b], seed[a]).normalize();
    frames[a].premultiply(new THREE.Quaternion().setFromUnitVectors(from, to));
  }
  const appliedTwists = rigs.map(() => Array<number>(16).fill(0));
  const appendages = bindCorpseAppendages(model, rigs[0], frames, rigs);
  const position = new THREE.Vector3(), current = new THREE.Vector3(), target = new THREE.Vector3();
  const rotation = new THREE.Quaternion(), parent = new THREE.Quaternion(), turn = new THREE.Quaternion();
  const axis = new THREE.Vector3(), desiredAxis = new THREE.Vector3();
  function apply(physics: Ragdoll, origin: THREE.Vector3) {
    // Skin deformation moves the corpse; its scene root is NOT independently spun.
    for (const [layer, rig] of rigs.entries()) {
      for (const [a, b] of pairs) {
        const joint = rig[a], child = rig[b];
        position.copy(physics.points[a]).add(origin);
        if (model.parent) model.parent.localToWorld(position);
        if (joint.parent) joint.parent.worldToLocal(position);
        joint.position.copy(position);
        joint.updateWorldMatrix(true, true);
        joint.getWorldPosition(position);
        current.copy(child.getWorldPosition(current)).sub(position);
        target.copy(physics.points[b]).add(origin);
        if (model.parent) model.parent.localToWorld(target);
        target.sub(position);
        if (current.lengthSq() < 1e-9 || target.lengthSq() < 1e-9) continue;
        turn.setFromUnitVectors(current.normalize(), target.normalize());
        joint.getWorldQuaternion(rotation);
        if (joint.parent) joint.parent.getWorldQuaternion(parent); else parent.identity();
        joint.quaternion.copy(parent.invert().multiply(turn).multiply(rotation).normalize());
        joint.updateWorldMatrix(false, true);
        if (a === 0) {
          // Resolve torso roll from the shoulder span, not just its spine axis.
          rig[7].getWorldPosition(axis).sub(rig[4].getWorldPosition(current));
          desiredAxis.subVectors(physics.points[7], physics.points[4]);
          if (model.parent) desiredAxis.transformDirection(model.parent.matrixWorld);
          axis.addScaledVector(target, -axis.dot(target));
          desiredAxis.addScaledVector(target, -desiredAxis.dot(target));
          if (axis.lengthSq() > 1e-8 && desiredAxis.lengthSq() > 1e-8) {
            turn.setFromUnitVectors(axis.normalize(), desiredAxis.normalize());
            joint.getWorldQuaternion(rotation);
            if (joint.parent) joint.parent.getWorldQuaternion(parent); else parent.identity();
            joint.quaternion.copy(parent.invert().multiply(turn).multiply(rotation).normalize());
            joint.updateWorldMatrix(false, true);
          }
        }
        const twist = physics.twist(a);
        joint.quaternion.multiply(turn.setFromAxisAngle(axis.set(0, 1, 0), twist - appliedTwists[layer][a]));
        appliedTwists[layer][a] = twist;
        joint.updateWorldMatrix(false, true);
        // Height customization uses a non-uniform root scale. Quaternion-only
        // retargeting would otherwise shorten a horizontal shin/forearm and leave
        // its foot/hand off the physical contact point.
        for (const i of [3, 6, 9, 12, 15]) {
          position.copy(physics.points[i]).add(origin);
          if (model.parent) model.parent.localToWorld(position);
          if (rig[i].parent) rig[i].parent!.worldToLocal(position);
          rig[i].position.copy(position);
          rig[i].updateWorldMatrix(false, true);
        }
      }
      for (const index of [3, 6, 9, 12, 15]) {
        applyCorpseTerminalRotation(model, rig[index], physics.rotations[index], rotation, parent);
        rig[index].updateWorldMatrix(false, true);
      }
    }
    appendages.apply(physics, origin);
  }
  return { visual, seed, specification: () => ({ ...humanoidRagdollSpec(seed, frames, visual.name === 'authored-alien'),
    attachments: appendages.specifications }), apply, restore() {
    appendages.restore();
    appliedTwists.forEach(twists => twists.fill(0));
    for (const [bone, rest] of all) { bone.position.copy(rest.position); bone.quaternion.copy(rest.rotation); }
    for (const [mesh, culled] of culling) mesh.frustumCulled = culled;
  } };
}
export type BodyRig = NonNullable<ReturnType<typeof bindBodyRig>>;
