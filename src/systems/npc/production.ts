import { movePlanetPosition, planetDistanceMeters } from '../../planet';
import { emptyStock, isResourceStock, stockKeys, stockRoom, stockTotal, transferStock, type ResourceStock } from '../../storage';
import { distillWater } from '../../survival';
import { storageCapacity, storageUseTarget, type StorageStockRecord } from '../storage/stock-use';
import type { NpcTaskPoint } from './home-builder';
import type { WorkerState } from './workers';

export const NPC_JOB_CAPACITY = 12;
export const NPC_DISTILL_SECONDS = 3;
export interface NpcProductionState {
  role: 'water-carrier';
  /** Counted goods remain here through orders, job changes, death and Continue. */
  cargo: ResourceStock;
  workSeconds: number;
  paused?: boolean;
}
export function isNpcProductionState(value: unknown): value is NpcProductionState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const state = value as NpcProductionState;
  return state.role === 'water-carrier' && isResourceStock(state.cargo)
    && Object.values(state.cargo).every(Number.isInteger) && stockTotal(state.cargo) <= NPC_JOB_CAPACITY
    && Number.isFinite(state.workSeconds) && state.workSeconds >= 0 && state.workSeconds <= NPC_DISTILL_SECONDS
    && (state.paused === undefined || typeof state.paused === 'boolean');
}
export const newNpcProduction = (): NpcProductionState => ({ role: 'water-carrier', cargo: emptyStock(), workSeconds: 0 });
export type NpcProductionStore = StorageStockRecord & NpcTaskPoint & { kind: string; contents?: ResourceStock; rotation?: number };
export interface NpcProductionDependencies {
  stores(): readonly NpcProductionStore[];
  /** null means an owned home has no authorized store; do not divert its output. */
  homeStore?(worker: WorkerState): NpcProductionStore | null | undefined;
  nearWater(point: NpcTaskPoint): boolean;
  surface(x: number, z: number, y: number): number;
  reached(worker: WorkerState, from: NpcTaskPoint, target: NpcTaskPoint): boolean;
  changed(): void;
}

/** Reuses the existing 1 wood -> 1 water distillation recipe, never a free yield.
 * The worker must visit owned stock, reach a dry shoreline, then deliver output.
 */
export function createNpcProduction(deps: NpcProductionDependencies) {
  const shores = new WeakMap<WorkerState, NpcTaskPoint>();
  const shoreRetry = new WeakMap<WorkerState, number>();
  const authorized = (worker: WorkerState, store: NpcProductionStore) => deps.stores().includes(store)
    && store.kind === 'storage' && store.owner === worker.id && !!store.contents;
  const reachedStore = (worker: WorkerState, position: NpcTaskPoint, store: NpcProductionStore) =>
    planetDistanceMeters(position, store) < 1.35 && Math.abs(position.y - store.y) < 0.4
    && deps.reached(worker, position, storageUseTarget(store, position));
  return {
    /** Return counted tools/materials/products before settling for the night.
     * A full or revoked store retains cargo and yields to shelter, never deletes it.
     */
    deliverHome(worker: WorkerState, position: NpcTaskPoint) {
      if (!worker.production || !stockTotal(worker.production.cargo)) return null;
      const store = deps.homeStore?.(worker);
      if (!store || !authorized(worker, store) || stockRoom(store.contents!, storageCapacity(store)) < 1) return null;
      if (reachedStore(worker, position, store)) {
        // Existing stores may contain fractional player resources; job stacks
        // remain whole units even when only a fractional shelf gap remains.
        const capacity = storageCapacity(store);
        const moved = stockKeys.reduce((total, key) => total + transferStock(worker.production!.cargo, store.contents!, key,
          Math.min(worker.production!.cargo[key], Math.floor(stockRoom(store.contents!, capacity))), capacity), 0);
        if (moved) { worker.production.workSeconds = 0; deps.changed(); }
        return { activity: 'delivering' as const };
      }
      return { activity: 'delivering' as const, destination: storageUseTarget(store, position) };
    },
    update(worker: WorkerState, position: NpcTaskPoint, dt: number) {
      const job = worker.production;
      if (!job || job.paused || !Number.isFinite(dt) || dt <= 0) return null;
      shoreRetry.set(worker, Math.max(0, (shoreRetry.get(worker) ?? 0) - Math.min(dt, 0.1)));
      const stores = deps.stores().filter(store => store.kind === 'storage' && store.owner === worker.id
        && store.contents && planetDistanceMeters(position, store) < 40);
      const delivering = job.cargo.water > 0;
      const home = delivering ? deps.homeStore?.(worker) : undefined;
      const store = home === null ? undefined : home !== undefined
        ? (authorized(worker, home) && stockRoom(home.contents!, storageCapacity(home)) >= 1 ? home : undefined)
        : stores.filter(store => delivering ? stockRoom(store.contents!, storageCapacity(store)) >= 1 : store.contents!.wood >= 1)
        .sort((a, b) => planetDistanceMeters(position, a) - planetDistanceMeters(position, b))[0];
      if (delivering || job.cargo.wood < 1) {
        if (!store) return { activity: 'waiting' as const };
        const destination = storageUseTarget(store, position);
        if (reachedStore(worker, position, store)) {
          const amount = delivering
            ? transferStock(job.cargo, store.contents!, 'water', job.cargo.water, storageCapacity(store))
            : transferStock(store.contents!, job.cargo, 'wood', 3, NPC_JOB_CAPACITY);
          if (amount > 0) deps.changed();
          return { activity: delivering ? 'delivering' as const : 'gathering' as const };
        }
        return { activity: delivering ? 'delivering' as const : 'gathering' as const, destination };
      }
      let shore = shores.get(worker);
      // Coarse regional samples may select the opposite bank. Stop on the
      // first actually reached dry bank instead of walking into shallow water
      // while pursuing that cached sample. Use the same live shore/reach rules.
      if (position.y > 0.6 && deps.nearWater(position) && deps.reached(worker, position, position)) {
        shore = { ...position };
        shores.set(worker, shore);
      }
      if (!shore || !deps.nearWater(shore) || planetDistanceMeters(position, shore) > 40) {
        if ((shoreRetry.get(worker) ?? 0) > 0) return { activity: 'waiting' as const };
        shore = undefined;
        // Bound each task's search to 49 dry samples and the existing 40 m region.
        for (const radius of [0, 6, 12, 18, 24]) {
          for (let bearing = 0; bearing < (radius ? 360 : 1); bearing += 30) {
            const point = movePlanetPosition(position, bearing, radius);
            const y = deps.surface(point.x, point.z, position.y);
            const candidate = { x: point.x, y, z: point.z };
            if (Number.isFinite(y) && y > 0.6 && deps.nearWater(candidate)) { shore = candidate; break; }
          }
          if (shore) break;
        }
        if (shore) shores.set(worker, shore);
        else shoreRetry.set(worker, 5);
      }
      if (!shore) return { activity: 'waiting' as const };
      if (!deps.reached(worker, position, shore)) {
        // Time spent walking is never production time.
        job.workSeconds = 0;
        return { activity: 'gathering' as const, destination: shore };
      }
      job.workSeconds = Math.min(NPC_DISTILL_SECONDS, job.workSeconds + Math.min(dt, 0.1));
      if (job.workSeconds >= NPC_DISTILL_SECONDS && distillWater(job.cargo, deps.nearWater(position))) {
        job.workSeconds = 0;
        deps.changed();
      }
      return { activity: 'gathering' as const };
    },
  };
}
