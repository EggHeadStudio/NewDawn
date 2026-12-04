import { Group, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { Ragdoll } from './body-ragdoll';

export function applyCorpseTerminalRotation(model: Group, bone: Object3D, frame: Quaternion,
  rotation: Quaternion, parent: Quaternion) {
  rotation.copy(frame);
  if (model.parent) rotation.premultiply(model.parent.getWorldQuaternion(parent));
  if (bone.parent) bone.parent.getWorldQuaternion(parent); else parent.identity();
  bone.quaternion.copy(parent.invert().multiply(rotation).normalize());
}

/** Drive the authored hierarchy in the active model-parent frame, including
 * non-uniform avatar/growth scale. The simulation owns every sampled endpoint. */
export function createCorpseBoneDriver(model: Group, bones: readonly Object3D[],
  links: readonly (readonly [number, number])[], references: readonly (readonly [number, number, number])[] = [],
  skipRoot = false, tips: readonly { bone: number; offset: Vector3 }[] = []) {
  const twists = Array<number>(bones.length).fill(0);
  const scales = bones.map(bone => bone.scale.clone());
  const position = new Vector3(), current = new Vector3(), target = new Vector3();
  const localCurrent = new Vector3(), localTarget = new Vector3(), inverseParent = new Matrix4();
  const axis = new Vector3(), desiredAxis = new Vector3();
  const parent = new Quaternion(), rotation = new Quaternion(), turn = new Quaternion();
  function apply(physics: Ragdoll, origin: Vector3) {
    for (let a = skipRoot ? 1 : 0; a < bones.length; a++) {
      const joint = bones[a];
      position.copy(physics.points[a]).add(origin);
      if (model.parent) model.parent.localToWorld(position);
      if (joint.parent) joint.parent.worldToLocal(position);
      joint.position.copy(position); joint.updateWorldMatrix(true, true);
      const link = links.find(([from]) => from === a);
      if (link) {
        joint.getWorldPosition(position);
        const child = bones[link[1]];
        if (child) current.copy(child.getWorldPosition(current)).sub(position);
        else current.set(0, 1, 0).applyMatrix4(joint.matrixWorld).sub(position);
        target.copy(physics.points[link[1]]).add(origin);
        if (model.parent) model.parent.localToWorld(target);
        target.sub(position);
        if (current.lengthSq() > 1e-10 && target.lengthSq() > 1e-10) {
          localCurrent.copy(current); localTarget.copy(target);
          if (joint.parent) {
            inverseParent.copy(joint.parent.matrixWorld).invert();
            localCurrent.transformDirection(inverseParent); localTarget.transformDirection(inverseParent);
          }
          turn.setFromUnitVectors(localCurrent.normalize(), localTarget.normalize());
          joint.quaternion.premultiply(turn).normalize();
          joint.updateWorldMatrix(false, true);
          const reference = references.find(([bone]) => bone === a);
          if (reference) {
            bones[reference[2]].getWorldPosition(axis).sub(bones[reference[1]].getWorldPosition(current));
            desiredAxis.subVectors(physics.points[reference[2]], physics.points[reference[1]]);
            if (model.parent) desiredAxis.transformDirection(model.parent.matrixWorld);
            axis.addScaledVector(target, -axis.dot(target)); desiredAxis.addScaledVector(target, -desiredAxis.dot(target));
            if (axis.lengthSq() > 1e-8 && desiredAxis.lengthSq() > 1e-8) {
              turn.setFromUnitVectors(axis.normalize(), desiredAxis.normalize());
              joint.getWorldQuaternion(rotation);
              if (joint.parent) joint.parent.getWorldQuaternion(parent); else parent.identity();
              joint.quaternion.copy(parent.invert().multiply(turn).multiply(rotation).normalize());
              joint.updateWorldMatrix(false, true);
            }
          }
        }
      }
      if (link) {
        const twist = physics.twist(a);
        joint.quaternion.multiply(turn.setFromAxisAngle(axis.set(0, 1, 0), twist - twists[a]));
        twists[a] = twist;
      } else applyCorpseTerminalRotation(model, joint, physics.rotations[a], rotation, parent);
      joint.updateWorldMatrix(false, true);
      const tip = tips.find(tip => tip.bone === a);
      if (tip && link) {
        joint.getWorldPosition(position);
        current.copy(tip.offset).applyMatrix4(joint.matrixWorld).sub(position);
        const length = physics.points[a].distanceTo(physics.points[link[1]]);
        if (current.length() > 1e-8) joint.scale.y *= length / current.length();
        joint.updateWorldMatrix(false, true);
      }
    }
  }
  return { apply, restore() { twists.fill(0); bones.forEach((bone, i) => bone.scale.copy(scales[i])); } };
}
