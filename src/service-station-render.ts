import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function serviceStationWall(x: number, z: number, center: { x: number; z: number }, radius = 0): boolean {
  const dx = x - center.x;
  const dz = z - center.z;
  return (Math.abs(Math.abs(dx) - 2.2) < 0.38 + radius && Math.abs(dz) < 2.55 + radius)
    || (Math.abs(dz + 2.35) < 0.38 + radius && Math.abs(dx) < 2.55 + radius)
    || (Math.abs(dz - 2.35) < 0.38 + radius && Math.abs(dx) > 0.9 - radius && Math.abs(dx) < 2.55 + radius);
}

export function createServiceStationModel() {
  const root = new THREE.Group();
  root.name = 'old-service-station';
  const pixels = new Uint8Array(128 * 128 * 4);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const grain = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    const noise = grain - Math.floor(grain);
    const stain = Math.max(0, Math.sin(x * 0.18 + Math.sin(y * 0.03)) - 0.7) * (y / 128) * 0.3;
    const value = Math.max(0.35, 0.75 + noise * 0.25 - stain);
    const index = (y * 128 + x) * 4;
    pixels[index] = Math.round(153 * value);
    pixels[index + 1] = Math.round(161 * value);
    pixels[index + 2] = Math.round(143 * value);
    pixels[index + 3] = 255;
  }
  const plaster = new THREE.DataTexture(pixels, 128, 128, THREE.RGBAFormat);
  plaster.colorSpace = THREE.SRGBColorSpace;
  plaster.needsUpdate = true;
  const wall = new THREE.MeshStandardMaterial({ map: plaster, roughness: 0.95 });
  const frame = new THREE.MeshStandardMaterial({ color: '#494f47', roughness: 0.95 });
  const rust = new THREE.MeshStandardMaterial({ color: '#805f4d', roughness: 0.93, metalness: 0.18 });
  const roofMaterial = new THREE.MeshStandardMaterial({ color: '#a99380', roughness: 0.93, metalness: 0.15 });
  const metal = new THREE.MeshStandardMaterial({ color: '#82928a', roughness: 0.8, metalness: 0.25 });
  const leaf = new THREE.MeshStandardMaterial({ color: '#536f43', roughness: 1, side: THREE.DoubleSide });
  const paper = new THREE.MeshStandardMaterial({ color: '#c9bea0', roughness: 1 });
  const materials: THREE.Material[] = [wall, frame, rust, roofMaterial, metal, leaf, paper];
  const frontWall = wall.clone(), frontFrame = frame.clone(), backWall = wall.clone();
  const leftWall = wall.clone(), leftFrame = frame.clone(), rightWall = wall.clone(), rightFrame = frame.clone();
  materials.push(frontWall, frontFrame, backWall, leftWall, leftFrame, rightWall, rightFrame);
  const wallMaterials = [wall, frontWall, backWall, leftWall, rightWall];
  const stationTextures: THREE.Texture[] = [plaster];
  if (typeof document !== 'undefined') {
    for (const [name, property] of [['color', 'map'], ['normal', 'normalMap']] as const) {
      const path = `${import.meta.env.BASE_URL}assets/environment/construction/station-concrete-${name}.jpg`;
      new THREE.TextureLoader().load(path, texture => {
        if (root.userData.stationDisposed) { texture.dispose(); return; }
        if (property === 'map') texture.colorSpace = THREE.SRGBColorSpace;
        stationTextures.push(texture);
        for (const material of wallMaterials) {
          material[property] = texture;
          if (property === 'normalMap') material.normalScale.set(0.55, 0.55);
          material.needsUpdate = true;
        }
      }, undefined, error => console.error(`Failed to load station texture ${path}`, error));
    }
    for (const [name, property] of [['color', 'map'], ['normal', 'normalMap']] as const) {
      const path = `${import.meta.env.BASE_URL}assets/environment/construction/station-rusted-roof-${name}.jpg`;
      new THREE.TextureLoader().load(path, texture => {
        if (root.userData.stationDisposed) { texture.dispose(); return; }
        if (property === 'map') texture.colorSpace = THREE.SRGBColorSpace;
        stationTextures.push(texture);
        roofMaterial[property] = texture;
        if (property === 'normalMap') roofMaterial.normalScale.set(0.65, 0.65);
        roofMaterial.needsUpdate = true;
      }, undefined, error => console.error(`Failed to load station texture ${path}`, error));
    }
  }
  const box = (width: number, height: number, depth: number, x: number, y: number, z: number,
    material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  box(4.5, 2.45, 0.14, 0, 1.13, -2.35, backWall);
  for (const side of [-1, 1]) {
    const sideWall = side < 0 ? leftWall : rightWall;
    const sideFrame = side < 0 ? leftFrame : rightFrame;
    box(0.14, 1.05, 4.8, side * 2.2, 0.43, 0, sideWall);
    box(0.14, 0.55, 4.8, side * 2.2, 2.08, 0, sideWall);
    for (const end of [-1, 1]) box(0.14, 0.85, 1.35, side * 2.2, 1.38, end * 1.72, sideWall);
    box(0.18, 0.06, 2.0, side * 2.2, 0.98, 0, sideFrame);
    box(0.18, 0.06, 2.0, side * 2.2, 1.81, 0, sideFrame);
    box(0.18, 0.85, 0.06, side * 2.2, 1.39, 0, sideFrame);
    const shutter = box(0.08, 0.09, 1.45, side * 2.1, 1.34, side * 0.12, sideFrame);
    shutter.rotation.x = side * 0.28;
    box(1.3, 2.45, 0.14, side * 1.6, 1.13, 2.35, frontWall);
    box(0.14, 2.6, 0.14, side * 2.13, 1.2, 2.28, frontFrame);
    box(0.12, 2.6, 0.12, side * 0.9, 1.2, 2.28, frontFrame);
  }
  box(4.55, 0.16, 0.18, 0, 2.4, 2.3, frontFrame);
  box(0.9, 0.32, 0.05, 1.55, 2.16, 2.4, frontFrame);
  for (const [x, z, depth] of [[-1.2, -1.05, 2.7], [1.2, -0.45, 1.5]]) {
    const sheet = box(2.4, 0.05, depth, x, 2.48 + (z + 1.05) * 0.08, z, roofMaterial);
    sheet.rotation.x = -0.08;
  }
  for (const z of [-2.15, -1.05, 0.05]) box(4.5, 0.09, 0.09, 0, 2.4 + (z + 1.05) * 0.08, z, frame);

  box(1.05, 0.8, 0.65, -1.35, 0.4, -1.65, frame);
  box(1.1, 0.08, 0.7, -1.35, 0.84, -1.65, rust);
  box(0.38, 0.06, 0.28, -1.35, 0.91, -1.65, paper);
  box(0.7, 0.92, 0.5, 1.45, 0.46, -1.65, metal);
  box(0.61, 0.68, 0.025, 1.45, 0.46, -1.39, frame);
  box(0.57, 0.64, 0.025, 1.45, 0.46, -1.37, metal);
  box(0.08, 0.04, 0.025, 1.65, 0.7, -1.35, rust);
  box(0.58, 0.025, 0.37, 1.45, 0.94, -1.65, frame);
  for (const x of [1.12, 1.78]) box(0.04, 0.09, 0.5, x, 0.97, -1.65, metal);
  for (const z of [-1.88, -1.42]) box(0.62, 0.09, 0.04, 1.45, 0.97, z, metal);
  const tap = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.45, 0.98, -1.84),
    new THREE.Vector3(1.45, 1.18, -1.84),
    new THREE.Vector3(1.45, 1.23, -1.77),
    new THREE.Vector3(1.45, 1.18, -1.69),
  ]), 12, 0.025, 6, false), rust);
  tap.castShadow = true;
  root.add(tap);
  box(0.16, 0.035, 0.035, 1.45, 1.09, -1.84, rust);
  box(0.08, 1.2, 0.08, 1.05, 0.75, -1.95, rust);
  box(0.58, 0.08, 0.08, 1.3, 1.31, -1.95, rust);
  box(0.55, 0.4, 0.45, -1.4, 0.22, 0.1, rust);
  box(0.22, 0.04, 0.46, -1.4, 0.44, 0.1, metal);
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, -0.13);
  leafShape.quadraticCurveTo(0.09, -0.04, 0, 0.13);
  leafShape.quadraticCurveTo(-0.09, -0.04, 0, -0.13);
  for (let index = 0; index < 7; index++) {
    const vine = box(0.025, 1.2 + (index % 3) * 0.25, 0.025, -2.1 + index * 0.6, 1.5, -2.24, leaf);
    vine.rotation.z = (index % 2 ? 1 : -1) * 0.16;
    for (let branch = 0; branch < 3; branch++) {
      const foliage = new THREE.Mesh(new THREE.ShapeGeometry(leafShape, 4), leaf);
      foliage.position.set(vine.position.x + (branch % 2 ? -0.09 : 0.09), 0.9 + branch * 0.4, -2.18);
      foliage.rotation.z = branch % 2 ? 0.65 : -0.65;
      foliage.castShadow = true;
      root.add(foliage);
    }
  }
  for (const side of [-1, 1]) for (let index = 0; index < 3; index++) {
    const z = -1.85 + index * 1.7;
    const vine = box(0.025, 1.35 + index * 0.15, 0.025, side * 2.29, 1.3, z, leaf);
    vine.rotation.x = (index % 2 ? 1 : -1) * 0.14;
    for (let branch = 0; branch < 3; branch++) {
      const foliage = new THREE.Mesh(new THREE.ShapeGeometry(leafShape, 4), leaf);
      foliage.position.set(side * 2.32, 0.8 + branch * 0.4, z + (branch % 2 ? -0.09 : 0.09));
      foliage.rotation.y = Math.PI / 2;
      foliage.rotation.z = branch % 2 ? 0.65 : -0.65;
      foliage.castShadow = true;
      root.add(foliage);
    }
  }
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const object of [...root.children]) {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) continue;
    object.updateMatrix();
    const geometries = batches.get(object.material) ?? [];
    geometries.push(object.geometry.applyMatrix4(object.matrix));
    batches.set(object.material, geometries);
    root.remove(object);
  }
  for (const [material, geometries] of batches) {
    const merged = mergeGeometries(geometries);
    geometries.forEach(geometry => geometry.dispose());
    if (!merged) throw new Error('Unable to build service station geometry');
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  root.userData.stationMaterials = materials;
  root.userData.stationTextures = stationTextures;
  root.userData.stationWalls = {
    front: [frontWall, frontFrame], back: [backWall], left: [leftWall, leftFrame], right: [rightWall, rightFrame],
  };
  if (typeof document !== 'undefined') {
    const path = `${import.meta.env.BASE_URL}assets/environment/construction/station-utility-box.glb`;
    new GLTFLoader().load(path, ({ scene }) => {
      const ownedMaterials = new Set<THREE.Material>();
      const ownedTextures = new Set<THREE.Texture>();
      scene.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = true;
        object.receiveShadow = true;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          ownedMaterials.add(material);
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) ownedTextures.add(value);
        }
      });
      if (root.userData.stationDisposed) {
        scene.traverse(object => { if (object instanceof THREE.Mesh) object.geometry.dispose(); });
        ownedMaterials.forEach(material => material.dispose());
        ownedTextures.forEach(texture => texture.dispose());
        return;
      }
      scene.name = 'station-utility-box';
      scene.position.set(0, 0, -2.05);
      root.add(scene);
      materials.push(...ownedMaterials);
      stationTextures.push(...ownedTextures);
    }, undefined, error => console.error(`Failed to load station model ${path}`, error));
  }
  return root;
}

export function installStationGrowth(root: THREE.Group, kind: 'fern' | 'shrub',
  visual: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial },
  ground: (x: number, z: number) => number) {
  const locations = kind === 'fern'
    ? [[-2.55, -1.9], [-2.5, -0.7], [-2.5, 0.6], [2.55, -1.9], [2.5, -0.7],
      [2.5, 0.6], [-1.4, -2.55], [0, -2.55], [1.4, -2.55]]
    : [[-2.55, -2.3], [2.55, -2.25], [-2.5, 1.65], [2.5, 1.65]];
  const mesh = new THREE.InstancedMesh(visual.geometry, visual.material, locations.length);
  mesh.name = `station-${kind}`;
  const transform = new THREE.Object3D();
  locations.forEach(([x, z], index) => {
    transform.position.set(x, ground(x, z), z);
    transform.rotation.y = index * 2.4;
    const scale = kind === 'fern' ? 0.8 + (index % 3) * 0.12 : 0.72 + (index % 2) * 0.14;
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  root.add(mesh);
  (root.userData.stationMaterials as THREE.Material[]).push(visual.material);
  for (const value of Object.values(visual.material)) {
    if (value instanceof THREE.Texture) (root.userData.stationTextures as THREE.Texture[]).push(value);
  }
}

export function disposeServiceStationModel(root: THREE.Group) {
  root.userData.stationDisposed = true;
  root.traverse(object => {
    if (object instanceof THREE.Mesh) object.geometry.dispose();
  });
  (root.userData.stationMaterials as THREE.Material[]).forEach(material => material.dispose());
  (root.userData.stationTextures as THREE.Texture[]).forEach(texture => texture.dispose());
}
