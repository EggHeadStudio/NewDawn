import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const UP = new THREE.Vector3(0, 1, 0);

export function tropicalGeometry(height: number, variation: number, trunk: THREE.BufferGeometry) {
  const wood = [trunk.translate(0, height / 2, 0)];
  const crowns: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 3; b++) {
    const angle = b * GOLDEN_ANGLE + variation;
    const radius = 0.62 + b * 0.22;
    const tip = new THREE.Vector3(Math.cos(angle) * radius, height + 0.78 - b * 0.19, Math.sin(angle) * radius);
    const start = new THREE.Vector3(0, height * (0.89 - b * 0.1), 0);
    const bend = start.clone().lerp(tip, 0.52);
    bend.y += 0.16;
    for (const [from, to, top, bottom] of [[start, bend, 0.075, 0.122], [bend, tip, 0.025, 0.075]] as const) {
      const direction = to.clone().sub(from);
      const branch = new THREE.CylinderGeometry(top, bottom, direction.length(), 5, 1, true);
      branch.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize()));
      const centre = from.clone().lerp(to, 0.5);
      wood.push(branch.translate(centre.x, centre.y, centre.z));
    }

    const vertices: number[] = [];
    for (let i = 0; i < 64; i++) {
      const a = i * GOLDEN_ANGLE + angle;
      const v = (i + 0.5) / 32 - 1;
      const r = Math.sqrt(1 - v * v) * (0.62 + 0.36 * (0.5 + 0.5 * Math.sin(i * 6.13 + angle)));
      const x = tip.x + Math.cos(a) * r;
      const y = tip.y + v * 0.45;
      const z = tip.z + Math.sin(a) * r;
      const length = 0.18 + 0.08 * (0.5 + 0.5 * Math.sin(i * 2.43));
      const dx = Math.cos(a) * length;
      const dz = Math.sin(a) * length;
      const wx = -dz * 0.43;
      const wz = dx * 0.43;
      vertices.push(x - dx, y + 0.055, z - dz, x + wx, y - 0.015, z + wz, x + dx, y - 0.15, z + dz,
        x - dx, y + 0.055, z - dz, x + dx, y - 0.15, z + dz, x - wx, y - 0.015, z - wz);
    }
    const crown = new THREE.BufferGeometry();
    crown.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    crown.computeVertexNormals();
    crowns.push(crown);
  }
  const branches = mergeGeometries(wood);
  for (const part of wood) part.dispose();
  return { branches, crowns };
}
