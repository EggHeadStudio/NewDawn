import * as THREE from 'three';

type Transform = { bone: THREE.Bone; position: THREE.Vector3; quaternion: THREE.Quaternion };
const overlays = new WeakMap<THREE.Object3D, Transform[]>();
const a = new THREE.Vector3(), b = new THREE.Vector3(), direction = new THREE.Vector3(), desired = new THREE.Vector3();
const turn = new THREE.Quaternion(), parentRotation = new THREE.Quaternion();

/** Undo only our last cosmetic terrain overlay before the authored mixer.
 * Physics owns dead chains and must not call this over its own solved pose. */
export function restoreCreatureChainTerrain(root: THREE.Object3D) {
  const saved = overlays.get(root);
  if (!saved) return;
  for (const entry of saved) {
    entry.bone.position.copy(entry.position);
    entry.bone.quaternion.copy(entry.quaternion);
  }
  overlays.delete(root);
}

/** Bounded presentation-only pitch fitting of a connected snake chain. No
 * segment translations/stretching except the head's vertical ground anchor.
 * Missing terrain leaves the authored pose rather than inventing ground.
 * Height queries use the model-parent frame, not the floating render frame. */
export function poseCreatureChainTerrain(root: THREE.Object3D, chain: readonly THREE.Bone[],
  heightAt: (x: number, z: number) => number) {
  if (chain.length < 2 || chain.length > 20 || overlays.has(root)) return;
  root.parent?.updateWorldMatrix(true, false);
  // SkinnedMesh.updateMatrixWorld also refreshes attached bind inverses after
  // actor movement; updateWorldMatrix alone leaves last frame's inverse.
  root.updateMatrixWorld(true);
  const frame = root.parent;
  const positions = chain.map(bone => {
    const point = bone.getWorldPosition(new THREE.Vector3());
    return frame ? frame.worldToLocal(point) : point;
  });
  const ground = positions.map(p => heightAt(p.x, p.z));
  if (ground.some(n => !Number.isFinite(n))) return;
  const gentle = ground.every((n, i) => !i ||
    Math.abs(n-ground[i-1]) <= positions[i].distanceTo(positions[i-1])*.7);
  overlays.set(root, chain.map(bone => ({ bone, position: bone.position.clone(), quaternion: bone.quaternion.clone() })));
  const head = chain[0];
  a.copy(positions[0]); a.y = ground[0]+.014;
  if (frame) frame.localToWorld(a);
  head.position.copy(head.parent!.worldToLocal(a));
  head.updateWorldMatrix(false, true);
  for (let i = 0; gentle && i < chain.length-1; i++) {
    const bone = chain[i], next = chain[i+1];
    bone.getWorldPosition(a); next.getWorldPosition(b);
    if (frame) { frame.worldToLocal(a); frame.worldToLocal(b); }
    direction.copy(b).sub(a).normalize();
    desired.copy(direction);
    // Keep original neck/body taper offsets while following terrain slope.
    const length = positions[i].distanceTo(positions[i+1]);
    desired.y = (ground[i+1]-ground[i]+positions[i+1].y-positions[i].y)/Math.max(.001, length);
    desired.normalize();
    if (frame) {
      direction.transformDirection(frame.matrixWorld);
      desired.transformDirection(frame.matrixWorld);
    }
    turn.setFromUnitVectors(direction, desired);
    const worldRotation = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(turn);
    parentRotation.copy(bone.parent!.getWorldQuaternion(new THREE.Quaternion())).invert();
    bone.quaternion.copy(parentRotation.multiply(worldRotation));
    bone.updateWorldMatrix(false, true);
  }
  // Bone centres omit body width and blended-skin sag. Bound this final
  // clearance correction to the nearby, sub-1,000-triangle authored snake.
  let lift = 0;
  root.traverse(object => {
    if (!(object instanceof THREE.SkinnedMesh) || !object.visible) return;
    const vertices = object.geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      a.fromBufferAttribute(vertices, i);
      object.applyBoneTransform(i, a);
      object.localToWorld(a);
      if (frame) frame.worldToLocal(a);
      const height = heightAt(a.x, a.z);
      if (Number.isFinite(height)) lift = Math.max(lift, height + .002 - a.y);
    }
  });
  if (lift > 0) {
    head.getWorldPosition(a);
    if (frame) frame.worldToLocal(a);
    a.y += lift;
    if (frame) frame.localToWorld(a);
    head.position.copy(head.parent!.worldToLocal(a));
    head.updateWorldMatrix(false, true);
  }
}
