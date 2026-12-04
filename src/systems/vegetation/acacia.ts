import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function acaciaGeometry(height: number, variation: number, trunk: THREE.BufferGeometry) {
  const wood = [trunk.translate(0, height / 2, 0)];
  const crowns: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 3; b++) {
    const angle = b * Math.PI * 2 / 3 + variation * 0.62;
    const base = new THREE.Vector3(0, height * (0.62 + b * 0.06), 0);
    const fork = new THREE.Vector3(Math.cos(angle) * 0.58, height + 0.03, Math.sin(angle) * 0.58);
    const end = new THREE.Vector3(Math.cos(angle) * (1.13 + b * 0.13), height + 0.35 - b * 0.1,
      Math.sin(angle) * (1.13 + b * 0.13));
    for (const [from, to, top, bottom] of [[base, fork, 0.083, 0.13], [fork, end, 0.029, 0.083]] as const) {
      const direction = to.clone().sub(from);
      const branch = new THREE.CylinderGeometry(top, bottom, direction.length(), 5, 1, true);
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
      const centre = from.clone().lerp(to, 0.5);
      branch.applyQuaternion(rotation).translate(centre.x, centre.y, centre.z);
      wood.push(branch);
    }

    const vertices: number[] = [];
    for (let i = 0; i < 32; i++) {
      const a = i * GOLDEN_ANGLE + angle;
      const r = Math.sqrt((i + 0.5) / 32);
      const x = end.x * (0.80 + 0.08 * Math.cos(a)) + Math.cos(a) * r * 0.96;
      const z = end.z * (0.80 + 0.08 * Math.cos(a)) + Math.sin(a) * r * 0.96;
      const y = end.y + 0.26 * (1 - r) + 0.11 * Math.sin(i * 6.37 + angle);
      const twist = i * 1.7 + angle;
      const dx = Math.cos(twist) * (0.31 + 0.13 * Math.sin(i * 2.1));
      const dz = Math.sin(twist) * (0.31 + 0.13 * Math.sin(i * 2.1));
      const wx = -dz * 0.36;
      const wz = dx * 0.36;
      vertices.push(x - dx, y - 0.09, z - dz, x + wx, y, z + wz, x + dx, y + 0.06, z + dz,
        x - dx, y - 0.09, z - dz, x + dx, y + 0.06, z + dz, x - wx, y + 0.07, z - wz);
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
