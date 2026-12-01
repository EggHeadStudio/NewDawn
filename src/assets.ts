import * as THREE from 'three';
import { createRoverVisual } from './rover';
import { STORAGE_CAPACITY, type ResourceStock } from './storage';
export { createCharacter } from './characters';
export { createEnemy } from './enemies';
export type { Outfit } from './appearance';

function mat(color: string, roughness = 0.82) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}

export function createShelter() {
  const root = new THREE.Group();
  const wood = mat('#79543a');
  const wall = mat('#a77a4d');
  const roof = mat('#b85f43');
  const floor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 3.2), wood);
  floor.position.y = 0.09;
  floor.castShadow = true;
  floor.receiveShadow = true;
  root.add(floor);
  [[-1.35,-1.35],[1.35,-1.35],[-1.35,1.35],[1.35,1.35]].forEach(([x,z]) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 0.18), wood);
    post.position.set(x, 1.1, z);
    post.castShadow = true;
    root.add(post);
  });
  [-1.35, 1.35].forEach(z => {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.7, 0.12), wall);
    panel.position.set(0, 0.95, z);
    panel.castShadow = true;
    root.add(panel);
  });
  for (const z of [-0.75, 0, 0.75]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.7), wood);
    beam.position.set(z, 1.9, 0);
    root.add(beam);
  }
  const roofMesh = new THREE.Mesh(new THREE.ConeGeometry(2.55, 1.45, 4), roof);
  roofMesh.position.y = 2.35;
  roofMesh.rotation.y = Math.PI / 4;
  roofMesh.scale.z = 1.12;
  roofMesh.castShadow = true;
  root.add(roofMesh);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.45, 0.08), mat('#5a3b27'));
  door.position.set(0, 0.82, 1.42);
  root.add(door);
  root.userData.building = 'shelter';
  return root;
}

export function createStorage() {
  const root = new THREE.Group();
  const wood = mat('#8a5f3d');
  const trim = mat('#5a4030');
  const panel = (width: number, height: number, depth: number, x: number, y: number, z: number,
    material = wood) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  for (const y of [0.24, 1.55]) panel(2.4, 0.16, 0.12, 0, y, -1.04);
  for (const x of [-1.14, 1.14]) {
    for (const y of [0.24, 1.55]) panel(0.12, 0.16, 2.1, x, y, 0);
    for (const z of [-1, 1]) panel(0.14, 1.85, 0.14, x, 0.98, z, trim);
  }
  for (const y of [0.12, 0.6, 1.08]) panel(2.24, 0.1, 2.04, 0, y, 0, trim);
  const roof = panel(2.6, 0.16, 2.35, 0, 1.91, 0, trim);
  roof.rotation.x = 0.09;
  panel(2.4, 0.2, 0.12, 0, 1.71, 1.02, trim);
  const piles = [
    ['storage-wood', new THREE.CylinderGeometry(0.17, 0.17, 0.64, 7), mat('#b48b60')],
    ['storage-stone', new THREE.DodecahedronGeometry(0.25, 0), mat('#85877d')],
    ['storage-supplies', new THREE.BoxGeometry(0.5, 0.34, 0.45), mat('#aa9670')],
  ] as const;
  for (const [name, geometry, material] of piles) {
    const mesh = new THREE.InstancedMesh(geometry, material, 18);
    mesh.name = name;
    mesh.userData.storageContents = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.castShadow = true;
    root.add(mesh);
  }
  root.userData.building = 'storage';
  return root;
}

export function updateStorageVisual(root: THREE.Group, stock?: ResourceStock) {
  const meshes = ['storage-wood', 'storage-stone', 'storage-supplies'].map(name => root.getObjectByName(name));
  if (!meshes.every((mesh): mesh is THREE.InstancedMesh => mesh instanceof THREE.InstancedMesh)) {
    throw new Error('Storage visual is missing its stock meshes');
  }
  const groups = stock ? [
    [stock.wood],
    [stock.stone, stock.clay, stock.sand, stock.coal, stock.copperOre, stock.ironOre, stock.limestone],
    [stock.food, stock.water, stock.iron, stock.copper, stock.glass, stock.throwingStones],
  ] : [[], [], []];
  const largest = Math.max(0, ...groups.flat());
  const [wood, stone, supplies] = largest
    ? groups.map(group => group.reduce((sum, amount) => sum + amount / largest, 0))
    : [0, 0, 0];
  const total = wood + stone + supplies;
  const visible = !largest ? 0 : largest >= STORAGE_CAPACITY
    ? 18 : Math.min(18, Math.max(1, Math.ceil(largest * total * 18 / STORAGE_CAPACITY)));
  const counts = [0, 0, 0];
  const item = new THREE.Object3D();
  for (let slot = 0; slot < visible; slot++) {
    const sample = (slot + 0.5) * total / visible;
    const kind = sample < wood ? 0 : sample < wood + stone ? 1 : 2;
    item.position.set(-0.74 + Math.floor(slot / 3) % 3 * 0.74, 1.3 - slot % 3 * 0.48,
      0.84 - Math.floor(slot / 9) * 1.05);
    item.rotation.set(0, 0, kind === 0 ? Math.PI / 2 : 0);
    item.updateMatrix();
    meshes[kind].setMatrixAt(counts[kind]++, item.matrix);
  }
  meshes.forEach((mesh, index) => {
    mesh.count = counts[index];
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  });
}

export function createLamp() {
  const root = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 2.4, 8), mat('#3e4b50'));
  pole.position.y = 1.2;
  pole.castShadow = true;
  root.add(pole);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mat('#ffd98a', 0.25));
  bulb.position.y = 2.45;
  root.add(bulb);
  const glow = new THREE.PointLight('#ffc66b', 0, 7);
  glow.position.copy(bulb.position);
  root.add(glow);
  root.userData.light = glow;
  root.userData.building = 'lamp';
  return root;
}

export function createGenerator() {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 1.2), mat('#55717a'));
  body.position.y = 0.6;
  body.castShadow = true;
  root.add(body);
  [-0.72, 0.72].forEach(x => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 10), mat('#2d3b40'));
    wheel.position.set(x, 0.3, 0.62);
    wheel.rotation.x = Math.PI / 2;
    root.add(wheel);
  });
  root.userData.building = 'generator';
  return root;
}

export function createSmelter() {
  const root = new THREE.Group();
  const stone = mat('#767b70');
  const dark = mat('#303b39');
  const fire = new THREE.MeshStandardMaterial({ color: '#b66b3e', emissive: '#71311b', emissiveIntensity: 0.7, roughness: 1 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.35, 8), stone);
  base.position.y = 0.18;
  root.add(base);
  const furnace = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.82, 1.35, 8), stone);
  furnace.position.y = 1;
  furnace.castShadow = true;
  root.add(furnace);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 0.7, 8), dark);
  chimney.position.y = 2.03;
  root.add(chimney);
  const opening = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.5, 0.08), dark);
  opening.position.set(0, 0.72, 0.75);
  root.add(opening);
  const embers = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.15, 0.09), fire);
  embers.position.set(0, 0.58, 0.8);
  embers.visible = false;
  root.add(embers);
  root.userData.embers = embers;
  root.userData.building = 'smelter';
  return root;
}

export function createBattery() {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.1, 0.8), mat('#3c6062'));
  body.position.y = 0.55;
  body.castShadow = true;
  root.add(body);
  for (const x of [-0.28, 0.28]) {
    const terminal = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 8), mat('#d4ad62'));
    terminal.position.set(x, 1.16, 0);
    root.add(terminal);
  }
  root.userData.building = 'battery';
  return root;
}

export function createCable() {
  const root = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.18, 8), mat('#536c69'));
  base.position.y = 0.09;
  root.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.75, 8), mat('#9f8560'));
  pole.position.y = 0.5;
  root.add(pole);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mat('#d8b15e'));
  top.position.y = 0.9;
  root.add(top);
  root.userData.building = 'cable';
  return root;
}

export function createWindTurbine() {
  const root = new THREE.Group();
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 3.8, 8), mat('#d4ddd7'));
  mast.position.y = 1.9;
  mast.castShadow = true;
  root.add(mast);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mat('#5d6b72'));
  hub.position.set(0, 3.8, 0.15);
  root.add(hub);
  const blades = new THREE.Group();
  blades.position.set(0, 3.8, 0.22);
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.55, 0.05), mat('#edf1ed'));
    blade.position.y = 0.78;
    blade.rotation.z = i * Math.PI * 2 / 3;
    blade.castShadow = true;
    blades.add(blade);
  }
  root.add(blades);
  root.userData.blades = blades;
  root.userData.building = 'turbine';
  return root;
}

export function createVehicle() {
  return createRoverVisual().root;
}

