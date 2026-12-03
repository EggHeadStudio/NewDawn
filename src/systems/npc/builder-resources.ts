import type { World } from '../../world';
import { planetDistanceMeters } from '../../planet';
import type { WorkerId, WorkerState } from './workers';
import type { BuilderMaterial } from './home-state';
import type { NpcBuilderResources, NpcBuilderResourceTarget, NpcTaskPoint } from './home-builder';

export interface NpcBuilderSupply extends NpcTaskPoint {
  id: string;
  /** Player/private stock is never implicitly made public. */
  owner: WorkerId | 'public';
  stock: Partial<Record<BuilderMaterial | 'saw', number>>;
}
type BuilderWorld = Pick<World, 'findNearest' | 'resourcePosition' | 'resourceDistance'
  | 'treeHarvestState' | 'workTree' | 'gatherNearest'>;

/** Adapter debits actual world depletion/tree-harvest records or authorized finite supplies. */
export function createNpcBuilderResources(world: BuilderWorld,
  supplies: () => readonly NpcBuilderSupply[] = () => []): NpcBuilderResources {
  const allowed = (supply: NpcBuilderSupply, worker: WorkerState) => supply.owner === 'public' || supply.owner === worker.id;
  return {
    find(worker, material) {
      const candidates: NpcBuilderResourceTarget[] = [];
      for (const supply of supplies()) {
        const stock = supply.stock[material] ?? 0;
        if (!allowed(supply, worker) || !Number.isInteger(stock) || stock < 1
          || planetDistanceMeters(worker, supply) > 40) continue;
        candidates.push({ id: `supply:${supply.id}`, position: supply, material, amount: material === 'saw' || material === 'glass' ? 1 : Math.min(3, stock) });
      }
      if (material === 'wood' || material === 'stone') {
        const object = world.findNearest(worker.x, worker.z, 40, material);
        if (object && (material !== 'wood' || worker.equipment?.saw || world.treeHarvestState(object)?.phase === 'logs')) {
          const harvest = material === 'wood' ? world.treeHarvestState(object) : undefined;
          candidates.push({ id: `world:${material}:${object.userData.resourceId ?? object.uuid}`, position: world.resourcePosition(object), material,
            amount: material === 'wood' ? (harvest?.phase === 'logs' ? Math.min(3, harvest.remaining) : 3) : 2 });
        }
      }
      return candidates.sort((a, b) => planetDistanceMeters(worker, a.position) - planetDistanceMeters(worker, b.position))[0] ?? null;
    },
    collect(worker, target) {
      if (planetDistanceMeters(worker, target.position) > 1.35) return { amount: 0, changed: false };
      if (target.id.startsWith('supply:')) {
        const supply = supplies().find(item => `supply:${item.id}` === target.id && allowed(item, worker)
          && planetDistanceMeters(worker, item) <= 1.35);
        const stock = supply?.stock[target.material] ?? 0;
        if (!supply || !Number.isInteger(stock) || stock < 1) return { amount: 0, changed: false };
        const amount = Math.min(stock, target.amount);
        supply.stock[target.material] = stock - amount;
        return { amount, changed: true };
      }
      if (target.material === 'wood') {
        const object = world.findNearest(worker.x, worker.z, 1.4, 'wood');
        if (!object || world.resourceDistance(object, worker.x, worker.z) > 1.35) return { amount: 0, changed: false };
        // Never bypass staged saw/fall/log collection with gatherNearest('wood').
        const result = world.workTree(object, Boolean(worker.equipment?.saw), worker);
        return { amount: result?.kind === 'collected' ? result.amount : 0,
          changed: !!result && ['felling', 'felled', 'sawing', 'cut', 'collected'].includes(result.kind) };
      }
      if (target.material === 'stone') {
        const result = world.gatherNearest(worker.x, worker.z, 1.4, 'stone');
        return { amount: result?.resource === 'stone' ? 2 : 0, changed: Boolean(result) };
      }
      return { amount: 0, changed: false };
    },
  };
}
