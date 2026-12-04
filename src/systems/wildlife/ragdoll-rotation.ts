import { MathUtils, Quaternion, Vector3 } from 'three';

export interface RagdollJoint {
  parent: number;
  bone: number;
  end?: number;
  /** Degrees in the joint's authored rest frame. Hinges flex about local X. */
  hinge?: readonly [number, number];
  swing?: number;
  twist: readonly [number, number];
}

const up = new Vector3(0, 1, 0);

export function ragdollFrames(points: readonly Vector3[], segments: readonly (readonly [number, number])[]) {
  return points.map((point, index) => {
    const outgoing = segments.find(([a]) => a === index);
    const incoming = segments.find(([, b]) => b === index);
    const edge = outgoing ?? incoming;
    return edge ? new Quaternion().setFromUnitVectors(up,
      new Vector3().subVectors(points[edge[1]], points[edge[0]]).normalize()) : new Quaternion();
  });
}

export function createRagdollRotations(points: Vector3[], weights: readonly number[],
  segments: readonly (readonly [number, number])[], joints: readonly RagdollJoint[],
  frames?: readonly Quaternion[], saved?: readonly number[], references: readonly (readonly [number, number, number])[] = [], damping = 0.985,
  restPose?: { points: readonly Vector3[]; rotations?: readonly number[]; spans?: readonly number[]; lengths: readonly number[] }) {
  const rest = restPose?.rotations
    ? points.map((_, i) => new Quaternion().fromArray(restPose.rotations!, i * 4))
    : frames?.map(q => q.clone()) ?? ragdollFrames(restPose?.points ?? points, segments);
  const rotations = rest.map((q, index) => saved ? new Quaternion().fromArray(saved, index * 4) : q.clone());
  const previous = rotations.map(q => q.clone());
  const velocities = rotations.map(() => new Vector3());
  const anchored = new Map<number, Quaternion>();
  const relativeRest = joints.map(({ parent, bone }) => rest[parent].clone().invert().multiply(rest[bone]));
  const lengths = restPose?.lengths ?? segments.map(([a, b]) => points[a].distanceTo(points[b]));
  const orientationEdges = segments.filter(([a], index) => segments.findIndex(([from]) => from === a) === index);
  const referencePoints = restPose?.points ?? points;
  const spans = references.map(([bone, a, b], i) => restPose?.spans?.length === references.length * 3
    ? new Vector3().fromArray(restPose.spans, i * 3)
    : new Vector3().subVectors(referencePoints[b], referencePoints[a]).normalize().applyQuaternion(rest[bone].clone().invert()));
  const relative = new Quaternion(), inverse = new Quaternion(), swing = new Quaternion(), twist = new Quaternion();
  const delta = new Quaternion(), clamped = new Quaternion(), desired = new Quaternion();
  const axis = new Vector3(), direction = new Vector3(), correction = new Vector3();
  function signedTwist(q: Quaternion, component: 'x' | 'y') {
    const length = Math.hypot(q[component], q.w);
    if (length < 1e-10) return 0;
    let angle = 2 * Math.atan2(q[component] / length, q.w / length);
    if (angle > Math.PI) angle -= 2 * Math.PI;
    if (angle < -Math.PI) angle += 2 * Math.PI;
    return angle;
  }
  function limitRotation(q: Quaternion, joint: RagdollJoint) {
    const yaw = MathUtils.clamp(signedTwist(q, 'y'), MathUtils.degToRad(joint.twist[0]), MathUtils.degToRad(joint.twist[1]));
    twist.setFromAxisAngle(up, signedTwist(q, 'y'));
    swing.copy(q).multiply(twist.clone().invert());
    if (joint.hinge) {
      const flex = MathUtils.clamp(signedTwist(swing, 'x'),
        MathUtils.degToRad(joint.hinge[0]), MathUtils.degToRad(joint.hinge[1]));
      swing.setFromAxisAngle(axis.set(1, 0, 0), flex);
    } else {
      const angle = 2 * Math.acos(MathUtils.clamp(Math.abs(swing.w), 0, 1));
      const maximum = MathUtils.degToRad(joint.swing ?? 180);
      if (angle > maximum) swing.identity().slerp(q.clone().multiply(twist.clone().invert()), maximum / angle);
    }
    return clamped.copy(swing).multiply(twist.setFromAxisAngle(up, yaw)).normalize();
  }
  function integrate(h: number) {
    rotations.forEach((q, i) => {
      previous[i].copy(q);
      if (anchored.has(i)) { q.copy(anchored.get(i)!); velocities[i].set(0, 0, 0); return; }
      velocities[i].multiplyScalar(damping).clampLength(0, 18);
      // Endpoint Verlet motion already integrates swing. Only axial spin is an
      // independent degree of freedom; integrating both would count swing twice.
      axis.copy(up).applyQuaternion(q);
      const speed = velocities[i].dot(axis);
      if (Math.abs(speed) > 1e-8) q.premultiply(delta.setFromAxisAngle(axis, speed * h)).normalize();
    });
  }
  function align() {
    for (const [a, b] of orientationEdges) {
      if (anchored.has(a)) continue;
      direction.subVectors(points[b], points[a]);
      if (direction.lengthSq() < 1e-12) continue;
      axis.copy(up).applyQuaternion(rotations[a]);
      delta.setFromUnitVectors(axis, direction.normalize());
      rotations[a].premultiply(delta).normalize();
    }
    references.forEach(([bone, a, b], i) => {
      if (anchored.has(bone)) return;
      direction.subVectors(points[b], points[a]);
      axis.copy(up).applyQuaternion(rotations[bone]);
      direction.addScaledVector(axis, -direction.dot(axis));
      correction.copy(spans[i]).applyQuaternion(rotations[bone]);
      correction.addScaledVector(axis, -correction.dot(axis));
      if (direction.lengthSq() > 1e-10 && correction.lengthSq() > 1e-10) {
        rotations[bone].premultiply(delta.setFromUnitVectors(correction.normalize(), direction.normalize())).normalize();
      }
    });
  }
  function solve() {
    align();
    joints.forEach((joint, i) => {
      inverse.copy(rotations[joint.parent]).invert();
      relative.copy(relativeRest[i]).invert().multiply(inverse).multiply(rotations[joint.bone]).normalize();
      desired.copy(rotations[joint.parent]).multiply(relativeRest[i]).multiply(limitRotation(relative, joint)).normalize();
      rotations[joint.bone].copy(desired);
      if (joint.end === undefined) return;
      const edge = segments.findIndex(([a, b]) => a === joint.bone && b === joint.end);
      if (edge < 0) return;
      direction.copy(up).applyQuaternion(desired).multiplyScalar(lengths[edge]);
      correction.subVectors(points[joint.end], points[joint.bone]).sub(direction);
      const total = weights[joint.bone] + weights[joint.end];
      if (total <= 0) return;
      points[joint.bone].addScaledVector(correction, weights[joint.bone] / total);
      points[joint.end].addScaledVector(correction, -weights[joint.end] / total);
    });
  }
  function finish(h: number) {
    align();
    rotations.forEach((q, i) => {
      if (anchored.has(i)) { velocities[i].set(0, 0, 0); return; }
      delta.copy(q).multiply(inverse.copy(previous[i]).invert()).normalize();
      if (delta.w < 0) delta.set(-delta.x, -delta.y, -delta.z, -delta.w);
      const sine = Math.hypot(delta.x, delta.y, delta.z);
      if (sine < 1e-8) velocities[i].set(0, 0, 0);
      else velocities[i].set(delta.x, delta.y, delta.z).multiplyScalar(2 * Math.atan2(sine, delta.w) / sine / h).clampLength(0, 18);
    });
  }
  return {
    rotations, rest, spans, velocities, integrate, solve, finish,
    setAnchor(index: number, frame: Quaternion) {
      if (!anchored.has(index)) anchored.set(index, frame.clone());
      else anchored.get(index)!.copy(frame);
      rotations[index].copy(frame); previous[index].copy(frame); velocities[index].set(0, 0, 0);
    },
    twist(index: number) {
      const i = joints.findIndex(joint => joint.bone === index);
      if (i < 0) return 0;
      const joint = joints[i];
      relative.copy(relativeRest[i]).invert().multiply(inverse.copy(rotations[joint.parent]).invert()).multiply(rotations[index]);
      return signedTwist(relative, 'y');
    },
    wake() { previous.forEach((q, i) => q.copy(rotations[i])); velocities.forEach(v => v.set(0, 0, 0)); },
  };
}
