import * as THREE from 'three';
import { movePlanetPosition } from '../../planet';
import type { Species } from '../../wildlife';

const footprints = {
  cow: { halfWidth: 0.20, front: 0.65, rear: -0.68 },
  horse: { halfWidth: 0.21, front: 0.408, rear: -0.717 },
};
const MAX_TILT = 0.25;
const point = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Place the real metre-scale quadruped on its four-foot support plane.
 * The old centre-only height left cows upright with floating/buried downhill legs.
 * This is bounded body posture, not foot IK, a topology change or final art acceptance.
 */
export function updateQuadrupedTerrainPose(model: THREE.Group, species: Species,
  heightAt: (x: number, z: number) => number, dt: number, enabled = true, growthScale = 1) {
  if ((species !== 'cow' && species !== 'horse') || !Number.isFinite(dt) || dt < 0) return false;
  if (!Number.isFinite(growthScale) || growthScale <= 0 || growthScale > 1) return false;
  const footprint = footprints[species];
  model.rotation.order = 'YXZ';
  const yaw = model.rotation.y;
  if (!enabled) {
    model.rotation.x = THREE.MathUtils.damp(model.rotation.x, 0, 8, dt);
    model.rotation.z = THREE.MathUtils.damp(model.rotation.z, 0, 8, dt);
    return false;
  }
  const samples = [-1, 1].flatMap(side => [footprint.rear, footprint.front].map(longitudinal => {
    const z = longitudinal * growthScale;
    const x = side * footprint.halfWidth * growthScale;
    const position = movePlanetPosition({ x: model.position.x, z: model.position.z },
      yaw * 180 / Math.PI + Math.atan2(x, z) * 180 / Math.PI, Math.hypot(x, z));
    return { x, z, height: heightAt(position.x, position.z) };
  }));
  if (samples.some(sample => !Number.isFinite(sample.height))) return false;
  const [leftRear, leftFront, rightRear, rightFront] = samples;
  const fore = (leftFront.height + rightFront.height) / 2;
  const rear = (leftRear.height + rightRear.height) / 2;
  const left = (leftFront.height + leftRear.height) / 2;
  const right = (rightFront.height + rightRear.height) / 2;
  const pitch = THREE.MathUtils.clamp(-Math.atan2(fore - rear, (footprint.front - footprint.rear) * growthScale), -MAX_TILT, MAX_TILT);
  const roll = THREE.MathUtils.clamp(Math.atan2(right - left, footprint.halfWidth * 2 * growthScale), -MAX_TILT, MAX_TILT);
  model.rotation.x = THREE.MathUtils.damp(model.rotation.x, pitch, 8, dt);
  model.rotation.z = THREE.MathUtils.damp(model.rotation.z, roll, 8, dt);
  rotation.setFromEuler(euler.set(model.rotation.x, yaw, model.rotation.z, 'YXZ'));
  const requiredHeights = samples.map(sample => sample.height - point.set(sample.x, 0, sample.z).applyQuaternion(rotation).y);
  const target = Math.max(...requiredHeights);
  // Discontinuous terrain is not a reason to levitate the animal by metres.
  model.position.y += THREE.MathUtils.clamp(target - model.position.y, -0.2 * growthScale, 0.2 * growthScale);
  return true;
}
