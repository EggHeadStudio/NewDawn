import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CharacterAppearance } from './appearance';

export type OwnedCharacterAssets = {
  materials: Set<THREE.Material>;
  geometries: Set<THREE.BufferGeometry>;
};

const skinColors = { light: '#d8ad98', warm: '#b98369', brown: '#8b5e49', deep: '#603f35' } as const;
const hairColors = { dark: '#282727', brown: '#49362c', blond: '#a98a60', red: '#874d39', silver: '#a6a49a' } as const;
const jacketColors = { ember: '#765347', sage: '#596c58', azure: '#4c6873' } as const;
const workColors = { ember: '#ad8d70', sage: '#828b6c', azure: '#71878a' } as const;

let clothTexture: THREE.DataTexture | undefined;
let denimTextures: { color: THREE.Texture; normal: THREE.Texture } | undefined;
let fieldFabricTextures: { color: THREE.Texture; normal: THREE.Texture } | undefined;

function fieldFabric() {
  if (fieldFabricTextures || typeof document === 'undefined') return fieldFabricTextures;
  const loader = new THREE.TextureLoader();
  const load = (name: string) => {
    const path = `${import.meta.env.BASE_URL}assets/characters/equipment/field-fabric-${name}.jpg`;
    return loader.load(path, undefined, undefined, error => console.error(`Failed to load field fabric texture ${path}`, error));
  };
  const color = load('color');
  color.colorSpace = THREE.SRGBColorSpace;
  fieldFabricTextures = { color, normal: load('normal') };
  return fieldFabricTextures;
}

function denim() {
  if (denimTextures || typeof document === 'undefined') return denimTextures;
  const loader = new THREE.TextureLoader();
  const load = (name: string) => {
    const path = `${import.meta.env.BASE_URL}assets/characters/equipment/denim-${name}.jpg`;
    return loader.load(path, undefined, undefined, error => console.error(`Failed to load denim texture ${path}`, error));
  };
  const color = load('color');
  color.colorSpace = THREE.SRGBColorSpace;
  denimTextures = { color, normal: load('normal') };
  return denimTextures;
}

function cloth() {
  if (clothTexture) return clothTexture;
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const noise = Math.sin(x * 91.7 + y * 31.3) * 43758.5453;
    const wear = 0.79 + (noise - Math.floor(noise)) * 0.17 + ((x + y * 2) % 13 === 0 ? 0.04 : 0);
    const index = (y * size + x) * 4;
    pixels[index] = pixels[index + 1] = pixels[index + 2] = Math.round(wear * 255);
    pixels[index + 3] = 255;
  }
  clothTexture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  clothTexture.colorSpace = THREE.SRGBColorSpace;
  clothTexture.needsUpdate = true;
  return clothTexture;
}

function surface(owned: OwnedCharacterAssets, color: string, fabric = false) {
  const result = new THREE.MeshStandardMaterial({ color, roughness: 0.95, ...(fabric ? { map: cloth() } : {}) });
  owned.materials.add(result);
  return result;
}

function armsGeometry(mesh: THREE.SkinnedMesh, appearance: CharacterAppearance, owned: OwnedCharacterAssets) {
  const geometry = mesh.geometry.clone();
  const position = geometry.getAttribute('position');
  const original = geometry.index;
  if (!original) throw new Error('Character arms have no triangle index');
  const sleeveEnd = appearance.clothing === 'jacket'
    ? (appearance.body === 'feminine' ? 0.70 : 0.79)
    : (appearance.body === 'feminine' ? 0.47 : 0.52);
  const groups: number[][] = [[], []];
  for (let index = 0; index < original.count; index += 3) {
    const triangle = [original.getX(index), original.getX(index + 1), original.getX(index + 2)];
    const x = Math.abs(triangle.reduce((sum, vertex) => sum + position.getX(vertex), 0) / 3);
    groups[x > sleeveEnd ? 1 : 0].push(...triangle);
  }
  geometry.setIndex([...groups[0], ...groups[1]]);
  geometry.clearGroups();
  geometry.addGroup(0, groups[0].length, 0);
  geometry.addGroup(groups[0].length, groups[1].length, 1);
  owned.geometries.add(geometry);
  return geometry;
}

function lowerLegGeometry(mesh: THREE.SkinnedMesh, owned: OwnedCharacterAssets) {
  const geometry = mesh.geometry.clone();
  const position = geometry.getAttribute('position');
  const original = geometry.index;
  if (!original) throw new Error('Character boots have no triangle index');
  const groups: number[][] = [[], []];
  for (let index = 0; index < original.count; index += 3) {
    const triangle = [original.getX(index), original.getX(index + 1), original.getX(index + 2)];
    const y = triangle.reduce((sum, vertex) => sum + position.getY(vertex), 0) / 3;
    groups[y > 0.19 ? 1 : 0].push(...triangle);
  }
  geometry.setIndex([...groups[0], ...groups[1]]);
  geometry.clearGroups();
  geometry.addGroup(0, groups[0].length, 0);
  geometry.addGroup(groups[0].length, groups[1].length, 1);
  owned.geometries.add(geometry);
  return geometry;
}

function tailoredTorso(source: THREE.BufferGeometry, appearance: CharacterAppearance) {
  const positions = source.getAttribute('position');
  const joints = source.getAttribute('skinIndex');
  const weights = source.getAttribute('skinWeight');
  if (!positions || !joints || !weights) throw new Error('Character torso has no skinning attributes');
  const feminine = appearance.body === 'feminine';
  const jacket = appearance.clothing === 'jacket';
  const width = (feminine ? 0.94 : 1) * (jacket ? 1.07 : 1);
  const rings: Array<[number, number, number]> = [
    [1.035, jacket ? 0.175 : 0.158, jacket ? 0.13 : 0.12],
    [1.09, jacket ? 0.17 : 0.16, 0.115], [1.19, 0.15, 0.112],
    [1.30, 0.175, 0.13], [1.39, 0.195, 0.13], [1.45, 0.18, 0.105],
    [1.49, 0.12, 0.09], [feminine ? 1.51 : 1.54, 0.085, 0.075],
  ];
  const segments = 24;
  const vertices: number[] = [], uv: number[] = [], jointValues: number[] = [], weightValues: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring < rings.length; ring++) {
    const [y, radiusX, radiusZ] = rings[ring];
    for (let segment = 0; segment <= segments; segment++) {
      const angle = segment * Math.PI * 2 / segments;
      const x = Math.sin(angle) * radiusX * width;
      const z = Math.cos(angle) * radiusZ - 0.025;
      vertices.push(x, y, z);
      uv.push(segment / segments, ring / (rings.length - 1));

      const closest: Array<{ index: number; distance: number }> = [];
      for (let index = 0; index < positions.count; index++) {
        const distance = (positions.getX(index) - x) ** 2 + (positions.getY(index) - y) ** 2
          + (positions.getZ(index) - z) ** 2;
        if (closest.length === 4 && distance >= closest[3].distance) continue;
        closest.push({ index, distance });
        closest.sort((a, b) => a.distance - b.distance);
        if (closest.length > 4) closest.pop();
      }
      const influences = new Map<number, number>();
      for (const match of closest) {
        const proximity = 1 / (match.distance + 0.0001);
        for (let component = 0; component < 4; component++) {
          const bone = joints.getComponent(match.index, component);
          const weight = weights.getComponent(match.index, component) * proximity;
          if (weight > 0) influences.set(bone, (influences.get(bone) ?? 0) + weight);
        }
      }
      const selected = [...influences].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = selected.reduce((sum, [, weight]) => sum + weight, 0);
      if (!total) throw new Error('Character torso has unweighted vertices');
      for (let component = 0; component < 4; component++) {
        jointValues.push(selected[component]?.[0] ?? 0);
        weightValues.push((selected[component]?.[1] ?? 0) / total);
      }
      if (ring < rings.length - 1 && segment < segments) {
        const a = ring * (segments + 1) + segment;
        const b = a + segments + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(jointValues, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weightValues, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function dressModernCharacter(model: THREE.Object3D, appearance: CharacterAppearance, owned: OwnedCharacterAssets) {
  const jacket = appearance.clothing === 'jacket';
  const top = surface(owned, jacket ? jacketColors[appearance.outfit] : workColors[appearance.outfit], true);
  const trousers = surface(owned, jacket ? '#435d69' : '#595647', true);
  const fabric = fieldFabric();
  if (fabric) {
    top.map = fabric.color;
    top.normalMap = fabric.normal;
    top.normalScale.set(0.45, 0.45);
    trousers.map = fabric.color;
    trousers.normalMap = fabric.normal;
    trousers.normalScale.set(0.35, 0.35);
  }
  const jeans = jacket ? denim() : undefined;
  if (jeans) {
    trousers.color.set('#c8c8c8');
    trousers.map = jeans.color;
    trousers.normalMap = jeans.normal;
    trousers.normalScale.set(0.5, 0.5);
  }
  const boots = surface(owned, jacket ? '#393632' : '#493e31');
  const skin = surface(owned, skinColors[appearance.skin]);
  model.traverse(object => {
    if (!(object instanceof THREE.SkinnedMesh)) return;
    const name = object.name.toLowerCase();
    if (name.includes('arms')) {
      object.geometry = armsGeometry(object, appearance, owned);
      object.material = [top, skin];
    } else if (name.includes('body')) {
      const geometry = tailoredTorso(object.geometry, appearance);
      owned.geometries.add(geometry);
      object.geometry = geometry;
      object.material = top;
    } else if (name.includes('legs')) object.material = trousers;
    else if (name.includes('feet')) {
      object.geometry = lowerLegGeometry(object, owned);
      object.material = [boots, trousers];
    }
  });
}

function anchor(model: THREE.Object3D, boneName: string, position: THREE.Vector3, name: string) {
  const bone = model.getObjectByName(boneName);
  if (!bone) throw new Error(`Character is missing the ${boneName} bone`);
  model.updateMatrixWorld(true);
  const group = new THREE.Group();
  group.name = name;
  group.position.copy(bone.worldToLocal(model.localToWorld(position.clone())));
  group.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()).invert()
    .multiply(model.getWorldQuaternion(new THREE.Quaternion())));
  bone.add(group);
  return group;
}

function addDetail(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material,
  position: [number, number, number], rotation = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.z = rotation;
  mesh.castShadow = true;
  group.add(mesh);
}

function batchDetails(group: THREE.Group, owned: OwnedCharacterAssets) {
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const object of [...group.children]) {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) continue;
    object.updateMatrix();
    const geometries = batches.get(object.material) ?? [];
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry;
    if (geometry !== object.geometry) object.geometry.dispose();
    geometries.push(geometry.applyMatrix4(object.matrix));
    batches.set(object.material, geometries);
    group.remove(object);
  }
  for (const [material, geometries] of batches) {
    const merged = mergeGeometries(geometries);
    geometries.forEach(geometry => geometry.dispose());
    if (!merged) throw new Error('Unable to build character details');
    owned.geometries.add(merged);
    const mesh = new THREE.Mesh(merged, material);
    mesh.userData.authoredShared = true;
    mesh.castShadow = true;
    group.add(mesh);
  }
}

export function attachModernDetails(model: THREE.Object3D, appearance: CharacterAppearance, owned: OwnedCharacterAssets) {
  const jacket = appearance.clothing === 'jacket';
  const top = jacket ? jacketColors[appearance.outfit] : workColors[appearance.outfit];
  const trim = surface(owned, jacket ? '#3d4541' : '#554638', true);
  const pocket = surface(owned, top, true);
  const metal = surface(owned, '#a69e87');
  const front = anchor(model, 'spine_02', new THREE.Vector3(0, 1.27, 0.13), `modern-${appearance.clothing}`);
  if (jacket) {
    addDetail(front, new THREE.BoxGeometry(0.012, 0.35, 0.012), metal, [0, -0.02, 0.018]);
    for (const side of [-1, 1]) {
      addDetail(front, new THREE.BoxGeometry(0.09, 0.105, 0.025), pocket, [side * 0.105, -0.14, 0.012]);
      addDetail(front, new THREE.BoxGeometry(0.09, 0.018, 0.028), trim, [side * 0.105, -0.09, 0.02]);
      addDetail(front, new THREE.BoxGeometry(0.07, 0.075, 0.018), pocket, [side * 0.105, 0.045, 0.01]);
      addDetail(front, new THREE.BoxGeometry(0.07, 0.015, 0.022), trim, [side * 0.105, 0.08, 0.018]);
      addDetail(front, new THREE.BoxGeometry(0.035, 0.11, 0.025), trim, [side * 0.055, 0.15, 0.012], side * 0.35);
    }
    addDetail(front, new THREE.BoxGeometry(0.32, 0.025, 0.02), trim, [0, -0.22, 0.01]);
  } else {
    addDetail(front, new THREE.BoxGeometry(0.012, 0.28, 0.016), trim, [0, -0.03, 0.014]);
    for (let button = 0; button < 4; button++) {
      addDetail(front, new THREE.BoxGeometry(0.016, 0.012, 0.02), metal, [0, 0.06 - button * 0.065, 0.025]);
    }
    for (const side of [-1, 1]) {
      addDetail(front, new THREE.BoxGeometry(0.085, 0.09, 0.025), pocket, [side * 0.085, 0.03, 0.012]);
      addDetail(front, new THREE.BoxGeometry(0.085, 0.018, 0.028), trim, [side * 0.085, 0.07, 0.016]);
      addDetail(front, new THREE.BoxGeometry(0.035, 0.09, 0.02), trim, [side * 0.055, 0.15, 0.012], side * 0.35);
    }
    for (const [side, bone] of [[1, 'thigh_l'], [-1, 'thigh_r']] as const) {
      const cargo = anchor(model, bone, new THREE.Vector3(side * 0.12, 0.71, 0.10), 'work-cargo-pocket');
      addDetail(cargo, new THREE.BoxGeometry(0.105, 0.15, 0.025), pocket, [0, 0, 0]);
      addDetail(cargo, new THREE.BoxGeometry(0.105, 0.025, 0.03), trim, [0, 0.06, 0.006]);
      batchDetails(cargo, owned);
    }
  }
  batchDetails(front, owned);
}

export function attachFurCollar(model: THREE.Object3D, owned: OwnedCharacterAssets) {
  const collar = anchor(model, 'spine_02', new THREE.Vector3(0, 1.48, 0), 'fur-collar');
  const fur = surface(owned, '#a99a80', true);
  for (let index = 0; index < 10; index++) {
    const angle = index * Math.PI * 2 / 10;
    const tuft = new THREE.IcosahedronGeometry(0.055, 1);
    tuft.scale(1.25, 0.65, 1);
    addDetail(collar, tuft, fur, [Math.cos(angle) * 0.14, 0, Math.sin(angle) * 0.10]);
  }
  batchDetails(collar, owned);
}

export function attachAppearanceDetails(model: THREE.Object3D, appearance: CharacterAppearance, owned: OwnedCharacterAssets) {
  const headY = appearance.body === 'feminine' ? 1.65 : 1.695;
  const hair = surface(owned, hairColors[appearance.hairColor]);
  const head = anchor(model, 'Head', new THREE.Vector3(0, headY, 0), 'appearance-details');
  if (appearance.hair === 'curly') {
    for (let index = 0; index < 12; index++) {
      const covered = appearance.hat !== 'none';
      const angle = covered ? Math.PI / 2 + index * Math.PI / 11 : index * Math.PI * 2 / 12;
      addDetail(head, new THREE.IcosahedronGeometry(covered ? 0.026 : 0.035, 1), hair,
        covered ? [Math.sin(angle) * 0.10, 0.035, Math.cos(angle) * 0.095 - 0.015]
          : [Math.sin(angle) * 0.075, 0.12 + (index % 2) * 0.025, Math.cos(angle) * 0.07 - 0.025]);
    }
    head.userData.curlyHair = true;
  } else if (appearance.hair === 'braided') {
    for (let index = 0; index < 8; index++) {
      addDetail(head, new THREE.SphereGeometry(0.026, 8, 6), hair,
        [(index % 2 ? 1 : -1) * 0.014, -0.11 - index * 0.035, -0.12]);
    }
    head.userData.braidedHair = true;
  }
  if (appearance.facialHair === 'moustache') {
    for (const side of [-1, 1]) {
      addDetail(head, new THREE.CapsuleGeometry(0.012, 0.045, 3, 6), hair,
        [side * 0.027, -0.065, 0.11], side * 1.2);
    }
    head.userData.moustache = true;
  } else if (appearance.facialHair === 'braided') {
    for (let index = 0; index < 7; index++) {
      addDetail(head, new THREE.SphereGeometry(0.026, 8, 6), hair,
        [(index % 2 ? 1 : -1) * 0.014, -0.17 - index * 0.035, 0.13]);
    }
    head.userData.braidedBeard = true;
  }
  if (appearance.hat !== 'none') {
    const hat = surface(owned, appearance.hat === 'helmet' ? '#747a74'
      : appearance.clothing === 'jacket' ? jacketColors[appearance.outfit] : workColors[appearance.outfit],
    appearance.hat !== 'helmet');
    if (appearance.hat === 'helmet') { hat.roughness = 0.72; hat.metalness = 0.3; }
    if (appearance.hat !== 'hood') {
      const dome = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
      dome.scale(0.11, appearance.hat === 'cap' ? 0.078 : 0.09, 0.115);
      addDetail(head, dome, hat, [0, 0.075, -0.015]);
      if (appearance.hat === 'cap') {
        const brim = new THREE.SphereGeometry(1, 16, 8);
        brim.scale(0.095, 0.008, 0.065);
        addDetail(head, brim, hat, [0, 0.075, 0.105]);
      } else if (appearance.hat === 'beanie') {
        const rim = new THREE.TorusGeometry(0.108, 0.012, 6, 18);
        rim.rotateX(Math.PI / 2);
        addDetail(head, rim, hat, [0, 0.075, -0.015]);
      } else {
        const strap = surface(owned, '#393932');
        for (const side of [-1, 1]) {
          addDetail(head, new THREE.BoxGeometry(0.012, 0.09, 0.015), strap, [side * 0.098, 0.03, 0.02]);
        }
      }
    } else if (appearance.clothing === 'shirt' || appearance.clothing === 'jacket') {
      hat.side = THREE.DoubleSide;
      const hood = new THREE.SphereGeometry(1, 16, 10, Math.PI, Math.PI, 0, Math.PI * 0.95);
      hood.scale(0.135, 0.14, 0.14);
      addDetail(head, hood, hat, [0, 0.02, -0.03]);
      const opening = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.115, -0.08, 0.015), new THREE.Vector3(-0.13, 0, 0.03),
        new THREE.Vector3(-0.115, 0.09, 0.04), new THREE.Vector3(0, 0.145, 0.045),
        new THREE.Vector3(0.115, 0.09, 0.04), new THREE.Vector3(0.13, 0, 0.03),
        new THREE.Vector3(0.115, -0.08, 0.015),
      ]);
      addDetail(head, new THREE.TubeGeometry(opening, 24, 0.012, 6), hat, [0, 0, 0]);
    }
    head.userData.hat = appearance.hat;
  }
  batchDetails(head, owned);
}
