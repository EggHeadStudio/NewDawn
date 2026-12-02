import type { StructuralPiece } from '../../construction';
import type { SolidBuilding } from '../../physics';
import {
  combineCollisionQueries, createStructureCollisionQuery, type CollisionQuery,
} from '../../wildlife-collision';
import type { World } from '../../world';

export interface CollisionCacheDependencies {
  structures: readonly StructuralPiece[];
  buildings: readonly SolidBuilding[];
  world(): Pick<World, 'collisionObstacles'>;
  now(): number;
  warn(message: string): void;
  toast(message: string): void;
}

export function createCollisionCache(deps: CollisionCacheDependencies) {
  let dirty = true;
  let structureCollision = createStructureCollisionQuery(deps.structures, deps.buildings);
  let warningAt = -Infinity;

  return {
    get dirty() { return dirty; },
    set dirty(value: boolean) { dirty = value; },
    obstacles(query: CollisionQuery) {
      if (dirty) {
        structureCollision = createStructureCollisionQuery(deps.structures, deps.buildings);
        dirty = false;
      }
      return combineCollisionQueries(query, deps.world().collisionObstacles(query), structureCollision(query));
    },
    reportUnavailable(reason: string) {
      if (deps.now() - warningAt < 10000) return;
      warningAt = deps.now();
      deps.warn(`Movement stopped: collision data ${reason}`);
      deps.toast('Collision area unavailable; movement stopped');
    },
  };
}
