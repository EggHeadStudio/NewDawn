import { isDoor, isFloorPiece, isWindow, pieceCosts, pieceIronCost, type StructuralPiece } from '../../construction';
import { supportRemovalProblem } from './support';

function damageResistance(piece: StructuralPiece) {
  if (pieceIronCost(piece.kind)) return 4;
  if (pieceCosts[piece.kind].stone || piece.roofCover === 'clay') return 3;
  return piece.kind === 'window' ? 0.6 : 1;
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
