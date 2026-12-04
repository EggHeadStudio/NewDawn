import { isDoor, isFloorPiece, isWindow, pieceCosts, pieceIronCost, type StructuralPiece } from '../../construction';
import { buildingCosts, type BuildingKind } from '../../gameplay';
import { supportRemovalProblem } from './support';

export type ConstructionMaterial = 'wood' | 'stone' | 'metal' | 'glass' | 'unknown';

/** Classify the load-bearing surface, not paint or a name substring. */
export function structuralMaterial(piece: Pick<StructuralPiece, 'kind' | 'roofCover'>): ConstructionMaterial {
  if (pieceIronCost(piece.kind)) return 'metal';
  if (pieceCosts[piece.kind].stone || piece.roofCover === 'clay') return 'stone';
  if (piece.kind === 'window') return 'glass';
  return pieceCosts[piece.kind].wood ? 'wood' : 'unknown';
}

export function buildingMaterial(building: { kind: string }): ConstructionMaterial {
  if (!Object.hasOwn(buildingCosts, building.kind)) return 'unknown';
  const cost = buildingCosts[building.kind as BuildingKind];
  return cost.stone ? 'stone' : cost.wood ? 'wood' : 'unknown';
}

function damageResistance(piece: StructuralPiece) {
  const material = structuralMaterial(piece);
  return material === 'metal' ? 4 : material === 'stone' ? 3 : material === 'glass' ? 0.6 : 1;
}

function planCollapse(target: StructuralPiece, structures: readonly StructuralPiece[], heightAt: (x: number, z: number) => number) {
  const removed = new Set([target]);
  let frontier = [target];
  while (frontier.length) {
    const remaining = structures.filter(piece => !removed.has(piece));
    const next = new Set<StructuralPiece>();
    for (const piece of frontier) {
      if (supportRemovalProblem(piece, structures, remaining, heightAt, dependent => next.add(dependent))) return null;
      if (piece.kind === 'doorframe' || piece.kind === 'windowframe' || isFloorPiece(piece.kind)) {
        for (const candidate of remaining) {
          if (candidate.x !== piece.x || candidate.z !== piece.z || Math.abs(candidate.y - piece.y) >= 0.05) continue;
          if ((candidate.rotation === piece.rotation && ((piece.kind === 'doorframe' && isDoor(candidate.kind))
            || (piece.kind === 'windowframe' && isWindow(candidate.kind))))
            || (isFloorPiece(piece.kind) && candidate.kind === 'roof' && candidate.automatic
              && !remaining.some(floor => isFloorPiece(floor.kind) && floor.x === piece.x && floor.z === piece.z
                && Math.abs(floor.y - piece.y) < 0.05))) next.add(candidate);
        }
      }
    }
    frontier = [...next];
    frontier.forEach(piece => removed.add(piece));
  }
  return removed;
}

export function strikeStructure(
  structures: StructuralPiece[], target: StructuralPiece, force: number, heightAt: (x: number, z: number) => number,
): { status: 'missed' | 'blocked' } | { status: 'damaged'; damage: number } | { status: 'destroyed'; removed: Set<StructuralPiece> } {
  if (!structures.includes(target) || !Number.isFinite(force) || force <= 0) return { status: 'missed' };
  const damage = (target.damage ?? 0) + Math.max(1, Math.round(force / damageResistance(target)));
  if (damage < 100) {
    target.damage = damage;
    return { status: 'damaged', damage };
  }
  const removed = planCollapse(target, structures, heightAt);
  if (!removed) return { status: 'blocked' };
  structures.splice(0, structures.length, ...structures.filter(piece => !removed.has(piece)));
  return { status: 'destroyed', removed };
}
