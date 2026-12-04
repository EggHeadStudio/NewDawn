import { enclosedCells, isFloorPiece, isRoomWall, isWindow, pieceRemovalProblem, removePiece, type StructuralPiece } from './construction';
import { buildingCosts, type BuildingKind, type Cost, type Inventory } from './gameplay';
import { roadCosts, type RoadSegment } from './roads';
import { stockTotal, type ResourceStock } from './storage';
import type { SmeltingJob } from './smelting';
import { supportRemovalProblem } from './systems/construction/support';

export type RemovalRefund = Inventory & { glass: number; iron: number; clay: number };
type RemovalFailure = { ok: false; reason: string };
type RemovalSuccess<T> = { ok: true; refund: RemovalRefund } & T;
export type RemovalPlan<T> = RemovalFailure | RemovalSuccess<T>;

const emptyRefund = (): RemovalRefund => ({ wood: 0, stone: 0, food: 0, water: 0, glass: 0, iron: 0, clay: 0 });

function halfCost(cost: Cost): RemovalRefund {
  const refund = emptyRefund();
  for (const resource of ['wood', 'stone', 'food', 'water'] as const) {
    refund[resource] = Math.floor((cost[resource] ?? 0) / 2);
  }
  return refund;
}

function capacityProblem(refund: RemovalRefund, freeCapacity: number) {
  const amount = refund.wood + refund.stone + refund.food + refund.water + refund.glass + refund.iron + refund.clay;
  return amount > 0 && amount > Math.max(0, freeCapacity) + 1e-8
    ? 'Free space in Pack for returned materials' : null;
}

/**
 * Plan against copies first. Opening a room removes its no-longer-supported
 * automatic roofs, as does removing their last floor. Demolition never buys roofs.
 * Manual roofs remain independent, as in the existing construction model.
 */
export function planPieceRemoval(
  id: string, pieces: readonly StructuralPiece[], freeCapacity: number, heightAt: (x: number, z: number) => number,
): RemovalPlan<{ remaining: StructuralPiece[]; removed: StructuralPiece[] }> {
  const piece = pieces.find(candidate => candidate.id === id);
  if (!piece) return { ok: false, reason: 'Construction no longer exists' };
  const dependency = pieceRemovalProblem(piece, pieces);
  if (dependency) return { ok: false, reason: dependency };
  const remaining = [...pieces];
  const refund = emptyRefund();
  if (!removePiece(id, remaining, refund, refund, refund)) return { ok: false, reason: 'Cannot remove this piece' };
  // A window additionally consumed one whole glass pane. Preserve that pane.
  if (isWindow(piece.kind)) refund.glass = 1;
  if (isFloorPiece(piece.kind) && !remaining.some(other => isFloorPiece(other.kind)
    && other.x === piece.x && other.z === piece.z && Math.abs(other.y - piece.y) < 0.05)) {
    for (const roof of pieces) {
      if (roof.kind === 'roof' && roof.automatic && roof.x === piece.x && roof.z === piece.z
        && Math.abs(roof.y - piece.y) < 0.05 && !removePiece(roof.id, remaining, refund, refund, refund)) {
        return { ok: false, reason: 'Cannot remove this piece' };
      }
    }
  }
  if (isRoomWall(piece.kind)) {
    const automatic = pieces.filter(other => other.kind === 'roof' && other.automatic
      && Math.abs(other.y - piece.y) < 0.05);
    if (automatic.length) {
      const before = enclosedCells(pieces, piece.y);
      const after = enclosedCells(remaining, piece.y);
      // Never remove unrelated, already unsupported roofs in old saves. Only
      // roofs made unsupported by this particular removal are dependencies.
      if (!before || !after) {
        return { ok: false, reason: 'Room is too large to check its automatic roofs' };
      }
      const formerlyEnclosed = new Set(before.map(cell => `${cell.x},${cell.z}`));
      const stillEnclosed = new Set(after.map(cell => `${cell.x},${cell.z}`));
      for (const roof of automatic) {
        const cell = `${roof.x},${roof.z}`;
        if (formerlyEnclosed.has(cell) && !stillEnclosed.has(cell)) removePiece(roof.id, remaining, refund, refund, refund);
      }
    }
  }
  const supportProblem = supportRemovalProblem(piece, pieces, remaining, heightAt);
  if (supportProblem) return { ok: false, reason: supportProblem };
  const capacity = capacityProblem(refund, freeCapacity);
  if (capacity) return { ok: false, reason: capacity };
  const retained = new Set(remaining);
  return { ok: true, remaining, removed: pieces.filter(other => !retained.has(other)), refund };
}

export type RemovableBuilding = {
  kind: BuildingKind;
  contents?: ResourceStock;
  smelting?: SmeltingJob;
  charge?: number;
  damage?: number;
  paintColor?: string;
};

export function buildingRemovalProblem(building: RemovableBuilding) {
  if (building.contents && stockTotal(building.contents) > 0) {
    return 'Empty Storage before removing it';
  }
  if (building.smelting) return 'Wait for smelting to finish before removal';
  if (building.kind === 'battery' && (building.charge ?? 0) > 0) {
    return 'Drain the battery before removing it';
  }
  return undefined;
}

export function planBuildingRemoval(building: RemovableBuilding, freeCapacity: number): RemovalPlan<object> {
  const reason = buildingRemovalProblem(building);
  if (reason) return { ok: false, reason };
  const refund = halfCost(buildingCosts[building.kind]);
  const capacity = capacityProblem(refund, freeCapacity);
  return capacity ? { ok: false, reason: capacity } : { ok: true, refund };
}

export function planRoadRemoval(road: RoadSegment, freeCapacity: number): RemovalPlan<object> {
  const refund = halfCost(roadCosts[road.kind]);
  const capacity = capacityProblem(refund, freeCapacity);
  return capacity ? { ok: false, reason: capacity } : { ok: true, refund };
}

export function applyRemovalRefund(refund: RemovalRefund, inventory: Inventory, ingots: { glass: number; iron: number }, minerals?: { clay: number }) {
  if (refund.clay && !minerals) throw new Error('Clay refund requires mineral inventory');
  for (const resource of ['wood', 'stone', 'food', 'water'] as const) inventory[resource] += refund[resource];
  ingots.glass += refund.glass;
  ingots.iron += refund.iron;
  if (minerals) minerals.clay += refund.clay;
}
