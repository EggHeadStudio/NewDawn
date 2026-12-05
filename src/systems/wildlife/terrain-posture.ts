import * as THREE from 'three';
import type { Species } from '../../wildlife';

// Neutral stance landmarks in metres from the shipped hoof/paw rigs.
const footprints: Partial<Record<Species, { halfWidth: number; front: number; rear: number }>> = {
  cow: { halfWidth: 0.20, front: 0.65, rear: -0.68 },
  horse: { halfWidth: 0.21, front: 0.408, rear: -0.717 },
  sheep: { halfWidth: 0.09, front: 0.245, rear: -0.34 },
  deer: { halfWidth: 0.08, front: 0.275, rear: -0.35 },
  reindeer: { halfWidth: 0.143, front: 0.333, rear: -0.443 },
  moose: { halfWidth: 0.238, front: 0.59, rear: -0.77 },
  bear: { halfWidth: 0.161, front: 0.409, rear: -0.702 },
  wolf: { halfWidth: 0.078, front: 0.259, rear: -0.497 },
  fox: { halfWidth: 0.054, front: 0.172, rear: -0.252 },
  rabbit: { halfWidth: 0.046, front: 0.118, rear: 0.012 },
  squirrel: { halfWidth: 0.017, front: 0.031, rear: -0.062 },
};
const MAX_TILT = 0.25;
const point = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Place the real metre-scale quadruped on its four-foot support plane.
 * The old centre-only height left many animals upright with floating/buried downhill legs.
 * This is bounded body posture, not foot IK, a topology change or final art acceptance.
 */
export function updateQuadrupedTerrainPose(model: THREE.Group, species: Species,
  heightAt: (x: number, z: number) => number, dt: number, enabled = true, growthScale = 1) {
  const footprint = footprints[species];
  if (!footprint || !Number.isFinite(dt) || dt < 0) return false;
  if (!Number.isFinite(growthScale) || growthScale <= 0 || growthScale > 1) return false;
  model.rotation.order = 'YXZ';
  const yaw = model.rotation.y;
  if (!enabled) {
    model.rotation.x = THREE.MathUtils.damp(model.rotation.x, 0, 8, dt);
    model.rotation.z = THREE.MathUtils.damp(model.rotation.z, 0, 8, dt);
    return false;
  }
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const samples = [-1, 1].flatMap(side => [footprint.rear, footprint.front].map(longitudinal => {
    const z = longitudinal * growthScale;
    const x = side * footprint.halfWidth * growthScale;
    return { x, z, height: heightAt(model.position.x + cos * x + sin * z, model.position.z - sin * x + cos * z) };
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
