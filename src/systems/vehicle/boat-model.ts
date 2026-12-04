import * as THREE from 'three';

const rings = [
  [-1.77, 0.79, 0.48], [-1.05, 0.89, 0.49], [0.35, 0.91, 0.53],
  [1.32, 0.66, 0.63], [1.88, 0.25, 0.76], [2.12, 0.025, 0.82],
];

export function createOutboardBoat() {
  const root = new THREE.Group();
  root.name = 'wooden-outboard-boat';
  root.rotation.order = 'YXZ';
  const materials = {
    outer: new THREE.MeshStandardMaterial({ color: '#62402a', roughness: 0.83, side: THREE.DoubleSide, vertexColors: true }),
    inside: new THREE.MeshStandardMaterial({ color: '#8a694b', roughness: 0.9, side: THREE.DoubleSide }),
    board: new THREE.MeshStandardMaterial({ color: '#957451', roughness: 0.87 }),
    trim: new THREE.MeshStandardMaterial({ color: '#ab8053', roughness: 0.78 }),
    dark: new THREE.MeshStandardMaterial({ color: '#292f30', roughness: 0.46, metalness: 0.28 }),
    motor: new THREE.MeshStandardMaterial({ color: '#6f2420', roughness: 0.46, metalness: 0.16 }),
  };
  const box = (w: number, h: number, l: number, x: number, y: number, z: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), material);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };
  const planks = new THREE.BufferGeometry();
  const positions: number[] = [], colors: number[] = [];
  function face(a: number[], b: number[], c: number[], d: number[], shade: number) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) colors.push(shade, shade * 0.97, shade * 0.92);
  }
  function section([z, width, rail]: number[], sign: number) {
    return [[0, -0.31 + Math.max(0, z - 1) * 0.39, z], [width * sign * 0.73, -0.21, z],
      [width * sign * 0.92, 0.02, z], [width * sign * 0.98, 0.23, z], [width * sign, rail, z]];
  }
  for (const sign of [-1, 1]) for (let i = 1; i < rings.length; i++) {
    const from = section(rings[i - 1], sign), to = section(rings[i], sign);
    for (let j = 0; j < 4; j++) face(from[j], to[j], to[j + 1], from[j + 1], [0.68, 0.87, 0.99, 0.82][j]);
    const a = new THREE.Vector3(...from[4]), b = new THREE.Vector3(...to[4]);
    const mid = a.clone().lerp(b, 0.5), direction = b.sub(a);
    box(0.08, 0.078, direction.length() + 0.028, mid.x, mid.y, mid.z, materials.trim)
      .quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction.normalize());
  }
  const left = section(rings[0], -1), right = section(rings[0], 1);
  for (let j = 0; j < 4; j++) face(left[j], right[j], right[j + 1], left[j + 1], 0.83 + j * 0.04);
  const stemL = section(rings.at(-1)!, -1), stemR = section(rings.at(-1)!, 1);
  for (let j = 0; j < 4; j++) face(stemR[j], stemL[j], stemL[j + 1], stemR[j + 1], 0.85);
  planks.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  planks.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  planks.computeVertexNormals();
  const hull = new THREE.Mesh(planks, materials.outer);
  hull.castShadow = true;
  hull.receiveShadow = true;
  root.add(hull);
  const sole = new THREE.Shape();
  sole.moveTo(-0.74, -1.73);
  for (const [z, width] of rings.slice(1)) sole.lineTo(-width * 0.91, z);
  for (const [z, width] of [...rings].reverse()) sole.lineTo(width * 0.91, z);
  sole.closePath();
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(sole), materials.inside);
  floor.rotation.x = Math.PI / 2;
  floor.position.y = 0.218;
  root.add(floor);
  for (let i = -3; i <= 3; i++) {
    box(0.176, 0.03, 2.91 - Math.abs(i) * 0.11, i * 0.181, 0.224, -0.25, materials.board);
  }
  box(1.23, 0.075, 0.24, 0, 0.47, 1.35, materials.trim);
  box(1.47, 0.075, 0.25, 0, 0.47, -1.65, materials.trim);
  const engine = box(0.52, 0.42, 0.45, 0, 0.59, -1.99, materials.motor);
  engine.name = 'outboard-engine';
  box(0.4, 0.055, 0.44, 0, 0.574, -1.64, materials.dark);
  box(0.24, 0.65, 0.28, 0, 0.075, -2.02, materials.dark);
  box(0.11, 0.26, 0.47, 0, -0.32, -2.05, materials.dark);
  const tiller = box(0.085, 0.067, 0.89, 0.29, 0.82, -1.48, materials.dark);
  tiller.rotation.set(-0.22, 0.53, 0);
  const grip = new THREE.Object3D();
  grip.position.z = 0.42;
  tiller.add(grip);
  return {
    root, grip,
    dispose() {
      root.removeFromParent();
      root.traverse(object => { if (object instanceof THREE.Mesh) object.geometry.dispose(); });
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}
