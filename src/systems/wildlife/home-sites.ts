import { Box3, Mesh, Raycaster, Vector3, type Object3D } from 'three';
import { planetDistanceMeters } from '../../planet';
import type { AnimalState } from '../../wildlife';
import type { World } from '../../world';
import type { WildlifeHomeSite } from './homes';

interface HomeSiteDependencies {
  world(): Pick<World, 'findNearest' | 'heightAt' | 'treeHarvestState'>;
  toProjected(position: Vector3): { x: number; y: number; z: number };
  now?(): number;
}
/** Only horizontal wood surfaces on a real, standing loaded tree support a nest. */
export function createWildlifeHomeSites(deps: HomeSiteDependencies) {
  const cached = new Map<string, { tree?: Object3D; site?: WildlifeHomeSite; next: number }>();
  const ray = new Raycaster();
  const down = new Vector3(0, -1, 0);
  let previousWorld = deps.world();
  function resolve(animal: AnimalState): WildlifeHomeSite | undefined {
    if (animal.species !== 'bird' || animal.health <= 0) return;
    const world = deps.world();
    if (world !== previousWorld) { cached.clear(); previousWorld = world; }
    const now = deps.now?.() ?? performance.now();
    const previous = cached.get(animal.id);
    if (previous?.tree && (!previous.tree.parent || world.treeHarvestState(previous.tree)?.phase !== undefined
      && world.treeHarvestState(previous.tree)?.phase !== 'standing')) {
      cached.delete(animal.id);
    } else if (previous && now < previous.next) return previous.site;
    if (cached.size >= 16 && !cached.has(animal.id)) return;
    const entry: { tree?: Object3D; site?: WildlifeHomeSite; next: number } = { next: now + 5000 };
    cached.set(animal.id, entry);
    const tree = world.findNearest(animal.homeX, animal.homeZ, 20, 'wood');
    if (!tree) return;
    const harvest = world.treeHarvestState(tree);
    if (harvest && harvest.phase !== 'standing') return;
    tree.updateWorldMatrix(true, true);
    const meshes: Mesh[] = [];
    tree.traverse(object => {
      if (!(object instanceof Mesh) || !object.visible) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (/branch|trunk|bark/i.test(object.name) || materials.some(material => /bark|trunk|branch/i.test(material.name))) meshes.push(object);
    });
    if (!meshes.length || meshes.length > 32) return;
    const origin = tree.getWorldPosition(new Vector3());
    const bounds = new Box3().setFromObject(tree);
    if (!Number.isFinite(bounds.max.y)) return;
    for (const radius of [0.65, 1.3, 1.9]) for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      ray.set(new Vector3(origin.x + Math.cos(angle) * radius, bounds.max.y + 0.5,
        origin.z + Math.sin(angle) * radius), down);
      ray.far = Math.min(20, bounds.max.y - bounds.min.y + 1);
      for (const hit of ray.intersectObjects(meshes, false)) {
        if (!hit.face || hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y < 0.5) continue;
        const point = deps.toProjected(hit.point);
        const ground = world.heightAt(point.x, point.z);
        if (![point.x, point.y, point.z, ground].every(Number.isFinite) || point.y < ground + 2 || point.y > ground + 12) continue;
        if ([...cached.entries()].some(([id, other]) => id !== animal.id && other.site
          && planetDistanceMeters(other.site, point) < 1)) continue;
        animal.homeX = point.x;
        animal.homeZ = point.z;
        entry.tree = tree;
        entry.site = { ...point, y: point.y + 0.02, kind: 'nest' };
        return entry.site;
      }
    }
  }
  return { resolve, reset() { cached.clear(); } };
}
