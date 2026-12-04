import * as THREE from 'three';
import { authoredRightShoulder } from '../../authored-character';
import { corpseJoint } from './body-rig';

const shoulder = new THREE.Vector3();
const anchor = new THREE.Vector3();
const lean = new THREE.Euler(0, 0, 0, 'YXZ');

export function placeShoulderedBody(model: THREE.Group, player: THREE.Group, lift: number, size: number) {
  const joint = authoredRightShoulder(player) ?? player.getObjectByName('armR');
  if (joint) player.worldToLocal(joint.getWorldPosition(shoulder));
  else shoulder.set(0.275, 1.47, 0);
  shoulder.y += 0.1 * size;
  const pose = lean.set(1.82, player.rotation.y + 0.18, 0.09);
  model.rotation.copy(pose);
  // Place the torso, not the feet, on the shoulder.
  anchor.set(0, 1.02 * size, 0).applyEuler(pose);
  player.localToWorld(shoulder);
  model.parent?.worldToLocal(shoulder);
  model.position.copy(shoulder).sub(anchor);
  model.position.y -= (1 - lift) * 0.95;
}

export interface BodyDrop {
  height: number;
  velocity: number;
  pitch: number;
  roll: number;
}

export function advanceBodyDrop(drop: BodyDrop, dt: number) {
  const elapsed = Math.min(0.1, Math.max(0, dt));
  drop.height += (drop.velocity - 4.905 * elapsed) * elapsed;
  drop.velocity -= 9.81 * elapsed;
  if (drop.height <= 0) { drop.height = 0; drop.velocity = 0; return false; }
  drop.pitch += 1.3 * elapsed;
  drop.roll -= 2.4 * elapsed;
  return true;
}

type JointPose = { joint: THREE.Object3D; child: THREE.Object3D; rest: THREE.Quaternion };
type BonePose = { bone: THREE.Bone; position: THREE.Vector3; rotation: THREE.Quaternion; scale: THREE.Vector3 };
type LimpPose = { visual?: THREE.Object3D; joints: JointPose[]; bones: BonePose[] };
const limp = new WeakMap<THREE.Group, LimpPose>();
const down = new THREE.Vector3(0, -1, 0);
const position = new THREE.Vector3(), direction = new THREE.Vector3();
const rotation = new THREE.Quaternion(), parent = new THREE.Quaternion(), turn = new THREE.Quaternion();
const identity = new THREE.Quaternion();
const limbs = [
  [['upperarm_l', 'lowerarm_l'], ['upper_arm.L', 'forearm.L'], ['armL', 'elbowL']],
  [['upperarm_r', 'lowerarm_r'], ['upper_arm.R', 'forearm.R'], ['armR', 'elbowR']],
  [['thigh_l', 'calf_l'], ['thigh.L', 'shin.L'], ['legL', 'kneeL']],
  [['thigh_r', 'calf_r'], ['thigh.R', 'shin.R'], ['legR', 'kneeR']],
];

export function poseLimpBody(model: THREE.Group) {
  const visual = model.getObjectByName('authored-character') ?? model.getObjectByName('authored-alien');
  let rest = limp.get(model);
  if (!rest || rest.visual !== visual) {
    releaseLimpBody(model);
    rest = { visual, joints: [], bones: [] };
    limp.set(model, rest);
    if (visual && model.userData.carcassGroundedPose) {
      const skeletons = new Set<THREE.Skeleton>();
      visual.traverse(object => { if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton); });
      const bones = new Set([...skeletons].flatMap(skeleton => skeleton.bones));
      for (const bone of bones) rest.bones.push({ bone, position: bone.position.clone(), rotation: bone.quaternion.clone(), scale: bone.scale.clone() });
      for (const skeleton of skeletons) skeleton.pose();
    }
    const rigs = visual?.name === 'authored-character' ? visual.children : [visual ?? model];
    for (const rig of rigs) for (const names of limbs) {
      for (const [upper, lower] of names) {
        const joint = corpseJoint(rig, upper), child = joint && corpseJoint(joint, lower);
        if (!joint || !child) continue;
        rest.joints.push({ joint, child, rest: joint.quaternion.clone() });
        break;
      }
    }
  }
  for (const { joint, child, rest: base } of rest.joints) {
    joint.quaternion.copy(base);
    joint.getWorldPosition(position);
    child.getWorldPosition(direction).sub(position).normalize();
    if (direction.lengthSq() < 0.5) continue;
    turn.setFromUnitVectors(direction, down);
    joint.getWorldQuaternion(rotation);
    if (joint.parent) joint.parent.getWorldQuaternion(parent);
    else parent.copy(identity);
    joint.quaternion.copy(parent.invert().multiply(turn).multiply(rotation).normalize()).slerp(base, 0.12);
  }
}

export function releaseLimpBody(model: THREE.Group) {
  const pose = limp.get(model);
  if (!pose) return;
  for (const { joint, rest } of pose.joints) joint.quaternion.copy(rest);
  for (const saved of pose.bones) {
    saved.bone.position.copy(saved.position);
    saved.bone.quaternion.copy(saved.rotation);
    saved.bone.scale.copy(saved.scale);
  }
  limp.delete(model);
}
