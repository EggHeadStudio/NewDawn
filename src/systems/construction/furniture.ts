import type { PieceKind, StructuralPiece } from '../../construction';

export function isFurniture(kind: PieceKind) {
  return kind === 'woodTable' || kind === 'woodBench';
}

export function furnitureFloor(piece: StructuralPiece, pieces: readonly StructuralPiece[]) {
  return pieces.find(floor => (floor.kind === 'floor' || floor.kind === 'stoneFloor')
    && floor.x === piece.x && floor.z === piece.z && Math.abs(floor.y - piece.y) < 0.05);
}
