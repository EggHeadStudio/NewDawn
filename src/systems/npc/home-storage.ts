import { isFloorPiece, type StructuralPiece } from '../../construction';
import { planetDistanceMeters } from '../../planet';
import { inspectIndexedResidenceOwnership } from '../ownership/residence-ownership';
import { indexResidentialShelter } from '../ownership/residential-shelter';
import type { NpcProductionStore } from './production';
import type { WorkerState } from './workers';

/**
 * An existing paid standalone Storage serves a completed owned home when it is
 * on the same level, within 8 m of its floor. No stock/ownership is fabricated.
 * undefined = no local completed home; null = home exists but has no owned store.
 */
export function npcHomeStorage(worker: WorkerState, structures: readonly StructuralPiece[],
  stores: readonly NpcProductionStore[]): NpcProductionStore | null | undefined {
  const floors = structures.filter(piece => isFloorPiece(piece.kind) && piece.owner === worker.id
    && planetDistanceMeters(worker, piece) < 48).sort((a, b) => planetDistanceMeters(worker, a) - planetDistanceMeters(worker, b)).slice(0, 64);
  if (!floors.length) return undefined;
  const indexed = indexResidentialShelter(structures);
  if (indexed.status !== 'ready') return null;
  const inspected = new Set<string>(), homeIds = new Set<string>();
  for (const floor of floors) {
    if (inspected.has(floor.id)) continue;
    const property = inspectIndexedResidenceOwnership(indexed.index, { ...floor, y: floor.y + 0.18 });
    if (property.status !== 'complete') continue;
    for (const id of property.residence.floorIds) {
      inspected.add(id);
      if (property.owner === worker.id) homeIds.add(id);
    }
  }
  const homes = floors.filter(floor => homeIds.has(floor.id));
  if (!homes.length) return undefined;
  return stores.filter(store => store.kind === 'storage' && store.owner === worker.id && store.contents
    && planetDistanceMeters(worker, store) < 48
    && homes.some(floor => Math.abs(store.y - floor.y - 0.18) < 0.5 && planetDistanceMeters(floor, store) <= 8))
    .sort((a, b) => Math.min(...homes.map(floor => planetDistanceMeters(floor, a)))
      - Math.min(...homes.map(floor => planetDistanceMeters(floor, b))))[0] ?? null;
}
