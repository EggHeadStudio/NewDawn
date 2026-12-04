import * as THREE from 'three';

const SIDES = 16;
const SEGMENTS = 12;

function cactusGeometry(variant: number) {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const green = new THREE.Color(['#557f52', '#67875a', '#467354'][variant]);
  const spine = new THREE.Color('#d4cba3');
  const up = new THREE.Vector3(0, 1, 0);

  function tube(curve: (t: number) => THREE.Vector3, radius: number, barrel = false) {
    const start = positions.length / 3;
    for (let row = 0; row <= SEGMENTS; row++) {
      const t = row / SEGMENTS;
      const center = curve(t);
      const tangent = curve(Math.min(1, t + 0.001)).sub(curve(Math.max(0, t - 0.001))).normalize();
      const orientation = new THREE.Quaternion().setFromUnitVectors(up, tangent);
      const crown = barrel ? Math.pow(Math.sin(Math.PI * (0.25 + 0.75 * t)), 0.58)
        : t < 0.83 ? 1 - 0.09 * t : 0.925 * Math.sqrt(Math.max(0, 1 - ((t - 0.83) / 0.17) ** 2));
      for (let column = 0; column < SIDES; column++) {
        const angle = column * Math.PI * 2 / SIDES;
        const ridge = 0.88 + 0.12 * Math.cos(angle * 8);
        const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)).applyQuaternion(orientation);
        const point = center.clone().addScaledVector(radial, radius * crown * ridge);
        positions.push(point.x, point.y, point.z);
        const shade = 0.66 + ridge * 0.32 + 0.09 * Math.sin(row * 0.68 + column * 0.9 + variant);
        const baseTan = Math.max(0, 1 - t * 5) * 0.12;
        colors.push(green.r * shade + baseTan, green.g * shade + baseTan * 0.46, green.b * shade);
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
    for (let row = 2; row < 11; row += 2) for (let column = 0; column < SIDES; column += 2) {
      const pointIndex = start + row * SIDES + column;
      const point = new THREE.Vector3(positions[pointIndex * 3], positions[pointIndex * 3 + 1], positions[pointIndex * 3 + 2]);
      const center = curve(row / SEGMENTS);
      const radial = point.clone().sub(center).normalize();
      const tangent = curve(Math.min(1, row / SEGMENTS + 0.001)).sub(curve(Math.max(0, row / SEGMENTS - 0.001))).normalize();
      const edge = new THREE.Vector3().crossVectors(radial, tangent).normalize().multiplyScalar(0.006);
      const tip = point.clone().addScaledVector(radial, 0.033).addScaledVector(tangent, 0.014);
      const spike = positions.length / 3;
      for (const vertex of [point.clone().sub(edge), point.clone().add(edge), tip]) {
        positions.push(vertex.x, vertex.y, vertex.z);
        colors.push(spine.r, spine.g, spine.b);
      }
      indices.push(spike, spike + 1, spike + 2);
    }
  }

  const barrel = variant === 0;
  tube(t => new THREE.Vector3((barrel ? 0.018 : 0.059) * Math.sin(t * Math.PI / 2),
    t * (barrel ? 0.91 : 1.45), 0.027 * t * t), barrel ? 0.24 : 0.18, barrel);
  const branches = variant === 0 ? [] : variant === 1 ? [-1] : [-1, 1];
  for (const side of branches) {
    tube(t => new THREE.Vector3(side * (0.095 + 0.242 * Math.sin(Math.min(1, t * 1.65) * Math.PI / 2)),
      (side < 0 ? 0.5 : 0.75) + t * (side < 0 ? 0.70 : 0.42),
      side * 0.11 * Math.sin(t * Math.PI / 2)), side < 0 ? 0.098 : 0.077);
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
  private readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });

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
