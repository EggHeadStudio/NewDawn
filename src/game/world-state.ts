import type { ServiceStation } from '../service-station';
import type { AnimalState } from '../wildlife';
import type { World } from '../world';

export interface WorldRuntimeState {
  seed: number;
  world: World;
  serviceStation: ServiceStation | null;
  wildlife: AnimalState[];
}

export function createWorldRuntimeState(seed: number, world: World): WorldRuntimeState {
  return { seed, world, serviceStation: null, wildlife: [] };
}
