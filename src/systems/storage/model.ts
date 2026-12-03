import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STORAGE_CAPACITY, type ResourceStock } from '../../storage';
import { STORAGE_RENDER_SOLIDS, storageStockSlot } from './layout';

export function createStorage() {
  const root = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#8a5f3d', roughness: 0.9 });
  const trim = new THREE.MeshStandardMaterial({ color: '#5a4030', roughness: 0.86 });
  const woodParts: THREE.BufferGeometry[] = [], trimParts: THREE.BufferGeometry[] = [];
  const panel = (name: string, width: number, height: number, depth: number, x: number, y: number, z: number,
    material = wood) => {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    geometry.name = name;
    geometry.translate(x, y, z);
    (material === wood ? woodParts : trimParts).push(geometry);
  };
  const batch = (name: string, parts: THREE.BufferGeometry[], material: THREE.MeshStandardMaterial) => {
    const geometry = mergeGeometries(parts);
    parts.forEach(part => part.dispose());
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  };
  for (const solid of STORAGE_RENDER_SOLIDS) {
    panel(solid.name, solid.width, solid.height, solid.depth, solid.x, solid.y, solid.z,
      solid.role === 'wall' ? wood : trim);
  }
  batch('storage-walls', woodParts, wood);
  batch('storage-frame', trimParts, trim);
  // Earthen floor: no decorative slab for actors to fall through on old terrain.
  const piles = [
    ['storage-wood', new THREE.CylinderGeometry(0.12, 0.12, 0.48, 7), '#b48b60'],
    ['storage-stone', new THREE.DodecahedronGeometry(0.16, 0), '#85877d'],
    ['storage-supplies', new THREE.BoxGeometry(0.28, 0.3, 0.44), '#aa9670'],
  ] as const;
  for (const [name, geometry, color] of piles) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.9 }), 18);
    mesh.name = name;
    mesh.userData.storageContents = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  root.userData.building = 'storage';
  return root;
}

/** Call from reset/demolition cleanup; releases instance buffers as well as assets. */
export function disposeStorageVisual(root: THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object instanceof THREE.InstancedMesh) object.dispose();
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
  root.clear();
}

export function updateStorageVisual(root: THREE.Group, stock?: ResourceStock) {
  const meshes = ['storage-wood', 'storage-stone', 'storage-supplies'].map(name => root.getObjectByName(name));
  if (!meshes.every((mesh): mesh is THREE.InstancedMesh => mesh instanceof THREE.InstancedMesh)) {
    throw new Error('Storage visual is missing its stock meshes');
  }
  const groups = (stock ? [
    [stock.wood],
    [stock.stone, stock.clay, stock.sand, stock.coal, stock.copperOre, stock.ironOre, stock.limestone],
    [stock.food, stock.water, stock.iron, stock.copper, stock.glass, stock.throwingStones],
  ] : [[], [], []]).map(group => group.map(value => Number.isFinite(value) && value > 0 ? value : 0));
  const largest = Math.max(0, ...groups.flat());
  const [wood, stone, supplies] = largest
    ? groups.map(group => group.reduce((sum, amount) => sum + amount / largest, 0)) : [0, 0, 0];
  const total = wood + stone + supplies;
  const visible = !largest ? 0 : largest >= STORAGE_CAPACITY
    ? 18 : Math.min(18, Math.max(1, Math.ceil(largest * total * 18 / STORAGE_CAPACITY)));
  const counts = [0, 0, 0];
  const item = new THREE.Object3D();
  for (let slot = 0; slot < visible; slot++) {
    const sample = (slot + 0.5) * total / visible;
    const kind = sample < wood ? 0 : sample < wood + stone ? 1 : 2;
    const position = storageStockSlot(slot);
    item.position.set(position.x, position.y, position.z);
    item.rotation.set(kind === 0 ? Math.PI / 2 : 0, 0, 0);
    item.updateMatrix();
    meshes[kind].setMatrixAt(counts[kind]++, item.matrix);
  }
  meshes.forEach((mesh, index) => {
    mesh.count = counts[index];
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  });
}
