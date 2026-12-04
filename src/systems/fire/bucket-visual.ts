import * as THREE from 'three';
import type { BucketState } from './bucket';
import { attachLeftHandProp } from './renderer';

const POUR_SECONDS = 0.65;

function makeBucket() {
  const group = new THREE.Group();
  group.name = 'carried-water-bucket';
  const wood = new THREE.MeshStandardMaterial({ color: '#765139', roughness: 0.88 });
  const iron = new THREE.MeshStandardMaterial({ color: '#454644', metalness: 0.55, roughness: 0.68 });
  const profile = [[0, -0.35], [0.096, -0.35], [0.132, -0.14], [0.117, -0.14], [0.084, -0.33], [0, -0.33]];
  group.add(new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 12), wood));
  for (const [radius, y] of [[0.126, -0.171], [0.103, -0.315]]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.006, radius, 0.015, 12, 1, true), iron);
    band.position.y = y;
    group.add(band);
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.009, 5, 14, Math.PI), iron);
  handle.position.y = -0.139;
  group.add(handle);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.111, 12),
    new THREE.MeshStandardMaterial({ color: '#548ca0', metalness: 0.1, roughness: 0.28 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.168;
  group.add(water);
  return { group, water };
}

export function createBucketVisual() {
  const props = new WeakMap<THREE.Group, ReturnType<typeof makeBucket>>();
  let pouringPlayer: THREE.Group | undefined;
  let remaining = 0;
  return {
    pour(player: THREE.Group) { pouringPlayer = player; remaining = POUR_SECONDS; },
    update(player: THREE.Group, load: BucketState['load'], handFree: boolean, dt: number) {
      const pouring = pouringPlayer === player && remaining > 0;
      if (pouring) remaining -= dt;
      if (!pouring) pouringPlayer = undefined;
      const visible = handFree && (load === 'water' || pouring);
      let prop = props.get(player);
      if (!prop && visible) {
        prop = makeBucket();
        props.set(player, prop);
      }
      if (!prop) return;
      prop.group.visible = visible;
      if (!visible) return;
      attachLeftHandProp(player, prop.group);
      prop.water.visible = load === 'water';
      if (pouring) prop.group.rotateX(1.48 * Math.sin(Math.PI * Math.max(0, remaining) / POUR_SECONDS));
    },
  };
}
