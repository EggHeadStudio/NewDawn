import * as THREE from 'three';
import { geographicDistanceMeters, type GeographicPosition } from '../../geography';
import { planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import type { AnimalState } from '../../wildlife';

export interface WildlifeHomeSite {
  x: number;
  z: number;
  y: number;
  kind: 'nest' | 'bed' | 'den';
}
export type WildlifeHomeResolver = (animal: AnimalState) => WildlifeHomeSite | undefined;

/** Do not fabricate ground nests for the current arboreal crow visual. */
export function checkedHomeSite(animal: AnimalState, resolve?: WildlifeHomeResolver) {
  const site = resolve?.(animal);
  if (!site || ![site.x, site.z, site.y].every(Number.isFinite)
    || planetDistanceMeters(site, { x: animal.homeX, z: animal.homeZ }) > 0.75) return undefined;
  return site;
}

/** Original small twig-bowl prototype. Sites must come from real world branches/shelter. */
export function createWildlifeHomes(scene: THREE.Scene, resolve?: WildlifeHomeResolver) {
  const nests = new Map<string, THREE.InstancedMesh>();
  const geometry = new THREE.CylinderGeometry(0.009, 0.013, 0.35, 4);
  const material = new THREE.MeshStandardMaterial({ color: '#69503a', roughness: 1 });
  const dummy = new THREE.Object3D();
  function remove(id: string) {
    const nest = nests.get(id);
    if (nest) { nest.removeFromParent(); nest.dispose(); }
    nests.delete(id);
  }
  function update(animals: readonly AnimalState[], player: GeographicPosition) {
    const visible = new Set<string>();
    for (const animal of animals) {
      if (animal.health <= 0 || animal.species !== 'bird') continue;
      const site = checkedHomeSite(animal, resolve);
      if (!site || site.kind !== 'nest' || geographicDistanceMeters(player, planetPositionToGeographic(site.x, site.z)) > 60) continue;
      visible.add(animal.id);
      let nest = nests.get(animal.id);
      if (!nest && nests.size < 8) {
        nest = new THREE.InstancedMesh(geometry, material, 24);
        nest.name = 'wildlife-nest-prototype';
        for (let i = 0; i < 24; i++) {
          const angle = i / 12 * Math.PI * 2;
          dummy.position.set(Math.sin(angle) * 0.22, i < 12 ? 0.035 : 0.08, Math.cos(angle) * 0.22);
          dummy.rotation.set(Math.PI / 2 + Math.sin(i * 3) * 0.15, angle, Math.PI / 2);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          nest.setMatrixAt(i, dummy.matrix);
        }
        scene.add(nest);
        nests.set(animal.id, nest);
      }
      if (nest) nest.position.set(site.x, site.y, site.z);
    }
    for (const id of nests.keys()) if (!visible.has(id)) remove(id);
  }
  function dispose() {
    for (const id of nests.keys()) remove(id);
    geometry.dispose(); material.dispose();
  }
  return { update, dispose, nests };
}
