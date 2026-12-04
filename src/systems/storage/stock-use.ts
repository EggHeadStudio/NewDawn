import type { StructureOwner } from '../../construction';
import { PlanetTangentFrame } from '../../planet';
import { STORAGE_CAPACITY, type ResourceStock } from '../../storage';

export interface StorageStockRecord {
  storageShelves?: 1 | 2;
  owner?: StructureOwner;
}

/** Optional reinforcement preserves legacy capacity and the existing footprint. */
export function storageCapacity(record: StorageStockRecord) {
  return STORAGE_CAPACITY + (record.storageShelves ?? 0) * 1200;
}

export function storageShelfCost(record: StorageStockRecord) {
  return record.storageShelves === 2 ? null : { wood: 12 * ((record.storageShelves ?? 0) + 1), iron: 4 * ((record.storageShelves ?? 0) + 1) };
}

/** Atomic pack payment; callers still own physical reach, presentation and save. */
export function reinforceStorage(record: StorageStockRecord, pack: ResourceStock): boolean {
  const cost = storageShelfCost(record);
  if (!cost || (record.owner !== undefined && record.owner !== 'player')
    || !Number.isFinite(pack.wood) || !Number.isFinite(pack.iron) || pack.wood < cost.wood || pack.iron < cost.iron) return false;
  pack.wood -= cost.wood;
  pack.iron -= cost.iron;
  record.storageShelves = record.storageShelves === 1 ? 2 : 1;
  return true;
}

/** Approach the real open doorway before targeting the usable centre aisle. */
export function storageUseTarget(record: { x: number; y: number; z: number; rotation?: number }, from: { x: number; z: number }) {
  const frame = new PlanetTangentFrame(record);
  const local = frame.toLocal(from), yaw = record.rotation ?? 0;
  const x = local.x * Math.cos(yaw) - local.z * Math.sin(yaw);
  const z = local.x * Math.sin(yaw) + local.z * Math.cos(yaw);
  const inAisle = Math.abs(x) < 0.3 && z > -0.65 && z < 2.45;
  const forward = inAisle ? 0 : 2.2;
  return { ...frame.toPlanet({ x: Math.sin(yaw) * forward, z: Math.cos(yaw) * forward }), y: record.y };
}
