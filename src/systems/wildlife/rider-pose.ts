import * as THREE from 'three';

const overlays = new WeakMap<THREE.Object3D, Map<THREE.Object3D, THREE.Quaternion>>();
/** Restore even partially keyed ankle/hand rigs before the base animator runs. */
export function restoreHorseRider(player: THREE.Group) {
  const previous = overlays.get(player);
  previous?.forEach((rotation, bone) => bone.quaternion.copy(rotation));
  overlays.delete(player);
}

/** Analytic two-link reach, with an explicit knee/elbow pole (no mirrored
 * backwards knees when the base pose's limbs are straight). */
export function poseRiderLimb(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D,
  target: THREE.Vector3, pole: THREE.Vector3) {
  upper.updateWorldMatrix(true, true);
  const start = upper.getWorldPosition(new THREE.Vector3());
  const joint = lower.getWorldPosition(new THREE.Vector3());
  const tip = end.getWorldPosition(new THREE.Vector3());
  const a = start.distanceTo(joint), b = joint.distanceTo(tip);
  const direction = target.clone().sub(start);
  if (a < 0.001 || b < 0.001 || direction.lengthSq() < 1e-8) return;
  const distance = THREE.MathUtils.clamp(direction.length(), Math.abs(a - b) + 0.001, a + b - 0.001);
  direction.normalize();
  const along = (a * a - b * b + distance * distance) / (2 * distance);
  const bend = pole.clone().sub(start);
  bend.addScaledVector(direction, -bend.dot(direction));
  if (bend.lengthSq() < 1e-8) return;
  const goal = start.clone().addScaledVector(direction, along)
    .addScaledVector(bend.normalize(), Math.sqrt(Math.max(0, a * a - along * along)));
  const align = (bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) => {
    if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return;
    const world = bone.getWorldQuaternion(new THREE.Quaternion());
    const parent = bone.parent?.getWorldQuaternion(new THREE.Quaternion()) ?? new THREE.Quaternion();
    bone.quaternion.copy(parent.invert().multiply(new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize())).multiply(world));
    bone.updateWorldMatrix(false, true);
  };
  align(upper, joint.clone().sub(start), goal.sub(start));
  const elbow = lower.getWorldPosition(new THREE.Vector3());
  align(lower, end.getWorldPosition(new THREE.Vector3()).sub(elbow), start.addScaledVector(direction, distance).sub(elbow));
}

/** Bareback articulated prototype on the actual character skeleton. The rider
 * follows the animated horse's spine, not a standing/walking avatar on its back.
 * No claim of authored mounting clips or final hand/seat art acceptance.
 */
export function poseHorseRider(player: THREE.Group, horse: THREE.Group,
  transition?: { remaining: number; origin: { x: number; y: number; z: number } }) {
  restoreHorseRider(player);
  const previous = new Map<THREE.Object3D, THREE.Quaternion>();
  const remember = (...bones: THREE.Object3D[]) => bones.forEach(bone => previous.set(bone, bone.quaternion.clone()));
  overlays.set(player, previous);
  horse.updateWorldMatrix(true, true);
  const spine = horse.getObjectByName('Spine');
  const seat = spine ? spine.getWorldPosition(new THREE.Vector3()) : horse.localToWorld(new THREE.Vector3(0, 1.38, -0.13));
  seat.add(new THREE.Vector3(0, 0.23, 0).applyQuaternion(horse.quaternion));
  const rotation = horse.getWorldQuaternion(new THREE.Quaternion());
  player.quaternion.copy(rotation);
  player.position.copy(seat).sub(new THREE.Vector3(0, 0.96, 0).applyQuaternion(rotation));
  if (transition && transition.remaining > 0) {
    const blend = THREE.MathUtils.smoothstep(1 - transition.remaining / 0.45, 0, 1);
    player.position.lerpVectors(new THREE.Vector3().copy(transition.origin), player.position.clone(), blend);
    player.position.y += Math.sin(blend * Math.PI) * 0.22;
  }
  player.updateWorldMatrix(true, true);
  const local = (x: number, y: number, z: number) => player.localToWorld(new THREE.Vector3(x, y, z));
  // Every split body/clothing/hair rig must follow the same pose.
  const rigs = new Set<THREE.Object3D>();
  player.traverse(object => { if (object.name === 'thigh_l' && object.parent) rigs.add(object.parent); });
  for (const rig of rigs) for (const side of [-1, 1]) {
    const suffix = side < 0 ? 'l' : 'r';
    const thigh = rig.getObjectByName(`thigh_${suffix}`), calf = rig.getObjectByName(`calf_${suffix}`), foot = rig.getObjectByName(`foot_${suffix}`);
    const upper = rig.getObjectByName(`upperarm_${suffix}`), lower = rig.getObjectByName(`lowerarm_${suffix}`), hand = rig.getObjectByName(`hand_${suffix}`);
    if (thigh && calf && foot) {
      remember(thigh, calf, foot);
      // Quaternius' "left" is +X in this imported basis. Never assume that
      // the bone suffix and a procedural character use the same handedness.
      const actualSide = Math.sign(player.worldToLocal(thigh.getWorldPosition(new THREE.Vector3())).x) || side;
      const footRotation = foot.getWorldQuaternion(new THREE.Quaternion());
      poseRiderLimb(thigh, calf, foot, local(actualSide * 0.43, 0.25, 0.05), local(actualSide * 0.65, 0.5, 0.9));
      foot.quaternion.copy((foot.parent?.getWorldQuaternion(new THREE.Quaternion()) ?? new THREE.Quaternion()).invert().multiply(footRotation));
    }
    if (upper && lower && hand) {
      remember(upper, lower, hand);
      const actualSide = Math.sign(player.worldToLocal(upper.getWorldPosition(new THREE.Vector3())).x) || side;
      poseRiderLimb(upper, lower, hand, local(actualSide * 0.16, 1.12, 0.57), local(actualSide * 0.65, 1.15, 0.15));
    }
  }
}
