import { isStructureOwner, type StructureOwner } from '../../construction';

/** Optional for legacy saves; new player-built Storage records an explicit owner. */
export interface StorageOwnership { owner?: StructureOwner }

export function isStorageOwnership(value: unknown): value is StorageOwnership {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (record.owner === undefined || (record.kind === 'storage' && isStructureOwner(record.owner)))
    && (record.storageShelves === undefined || (record.kind === 'storage' && (record.storageShelves === 1 || record.storageShelves === 2)));
}
