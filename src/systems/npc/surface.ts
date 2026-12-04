import type { Group } from 'three';
import { floorSurface, type StructuralPiece } from '../../construction';
import type { World } from '../../world';
import type { WorkerState } from './workers';

interface WorkerSurfaceDependencies {
  readonly world: Pick<World, 'heightAt'>;
  readonly structures: readonly StructuralPiece[];
}

export function createWorkerSurface(deps: WorkerSurfaceDependencies) {
  function workerSurface(x: number, z: number, fromY: number, ground = deps.world.heightAt(x, z)) {
    return floorSurface(deps.structures, x, z, fromY, ground, 0.35);
  }

  function placeWorkerOnSurface(actor: Group, state: WorkerState) {
    if (state.navigationAnchor) {
      Object.assign(state, state.navigationAnchor);
      delete state.navigationAnchor;
    }
    const ground = deps.world.heightAt(state.x, state.z);
    state.y = workerSurface(state.x, state.z, state.y ?? ground, ground);
    actor.position.set(state.x, state.y, state.z);
  }

  return { workerSurface, placeWorkerOnSurface };
}
