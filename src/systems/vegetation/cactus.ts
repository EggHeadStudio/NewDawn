import * as THREE from 'three';

const SIDES = 16;
const SEGMENTS = 16;

function cactusGeometry(variant: number) {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const green = new THREE.Color(['#557f52', '#67875a', '#467354'][variant]);
  const spine = new THREE.Color('#d4cba3');
  const up = new THREE.Vector3(0, 1, 0);

  function tube(curve: (t: number) => THREE.Vector3, radius: number, ribCount: number) {
    const start = positions.length / 3;
    for (let row = 0; row <= SEGMENTS; row++) {
      const t = row / SEGMENTS;
      const center = curve(t);
      const tangent = curve(Math.min(1, t + 0.001)).sub(curve(Math.max(0, t - 0.001))).normalize();
      const orientation = new THREE.Quaternion().setFromUnitVectors(up, tangent);
      const crown = t < 0.875 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.875) / 0.125) ** 2));
      for (let column = 0; column < SIDES; column++) {
        const angle = column * Math.PI * 2 / SIDES;
        const ridge = 0.88 + 0.12 * Math.cos(angle * ribCount);
        const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)).applyQuaternion(orientation);
        const point = center.clone().addScaledVector(radial, radius * crown * ridge);
        positions.push(point.x, point.y, point.z);
        const shade = 0.87 + ridge * 0.13 + 0.05 * Math.sin(row * 0.7 + column * 0.9 + variant);
        colors.push(green.r * shade, green.g * shade, green.b * shade);
      }
    }
    for (let row = 0; row < SEGMENTS; row++) for (let column = 0; column < SIDES; column++) {
      const next = (column + 1) % SIDES;
      const a = start + row * SIDES + column;
      const b = start + (row + 1) * SIDES + column;
      const c = start + row * SIDES + next;
      const d = start + (row + 1) * SIDES + next;
      indices.push(a, b, c, c, b, d);
    }
    for (let row = 2; row < 14; row += 3) for (let column = 0; column < SIDES; column += 2) {
      const pointIndex = start + row * SIDES + column;
      const point = new THREE.Vector3(positions[pointIndex * 3], positions[pointIndex * 3 + 1], positions[pointIndex * 3 + 2]);
      const center = curve(row / SEGMENTS);
      const radial = point.clone().sub(center).normalize();
      const tangent = curve(Math.min(1, row / SEGMENTS + 0.001)).sub(curve(Math.max(0, row / SEGMENTS - 0.001))).normalize();
      const edge = new THREE.Vector3().crossVectors(radial, tangent).normalize().multiplyScalar(0.006);
      const tip = point.clone().addScaledVector(radial, 0.035).addScaledVector(tangent, 0.008);
      const spike = positions.length / 3;
      for (const vertex of [point.clone().sub(edge), point.clone().add(edge), tip]) {
        positions.push(vertex.x, vertex.y, vertex.z);
        colors.push(spine.r, spine.g, spine.b);
      }
      indices.push(spike, spike + 1, spike + 2);
    }
  }

  tube(t => new THREE.Vector3(0.015 * Math.sin(t * Math.PI), t * 1.45, 0), 0.19, 8);
  const branches = variant === 0 ? [] : variant === 1 ? [-1] : [-1, 1];
  for (const side of branches) {
    tube(t => new THREE.Vector3(side * (0.12 + 0.24 * Math.sin(Math.min(1, t * 2) * Math.PI / 2)),
      0.58 + t * (side < 0 ? 0.64 : 0.48), 0), 0.095, 8);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export class CactusAssets {
  private readonly geometries = new Map<number, THREE.BufferGeometry>();
  private readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });

  create(variant: number) {
    let geometry = this.geometries.get(variant);
    if (!geometry) {
      geometry = cactusGeometry(variant);
      this.geometries.set(variant, geometry);
    }
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.userData.natureSharedGeometry = true;
    mesh.userData.natureSharedMaterial = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  dispose() {
    for (const geometry of this.geometries.values()) geometry.dispose();
    this.geometries.clear();
    this.material.dispose();
  }
}
