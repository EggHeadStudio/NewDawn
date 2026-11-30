import { FLOOR_HEIGHT, floorBlocksBody, isLadder, pieceBlocks, pieceOffset, type StructuralPiece } from './construction';

export type LadderPoint = { x: number; y: number; z: number };
export const LADDER_LANE = 0.35;
export const LADDER_TOP_EXIT = 1.08;
export const LADDER_SPEED = 1.15;

export function ladderPoint(ladder: StructuralPiece, along: number, across = 0) {
  const offset = pieceOffset(ladder.rotation, across, along);
  return { x: ladder.x + offset.x, z: ladder.z + offset.z };
}

/** Conservative projected collision: pitched roofs are enclosed by their full bounding slab. */
export function ladderPointBlocked(point: LadderPoint, pieces: readonly StructuralPiece[], ladder: StructuralPiece) {
  return pieces.some(piece => {
    if (piece.id === ladder.id) return false;
    if (piece.kind === 'stairs') return Math.abs(point.x - piece.x) < 1.3 && Math.abs(point.z - piece.z) < 1.3
      && point.y < piece.y + FLOOR_HEIGHT && point.y + 1.65 > piece.y;
    if (piece.kind === 'roof') {
      const bottom = piece.y + FLOOR_HEIGHT - 0.12;
      const top = piece.y + FLOOR_HEIGHT + Math.max(0, ...(piece.roofShape?.heights ?? [0])) + 0.12;
      return Math.abs(point.x - piece.x) < 1.3 && Math.abs(point.z - piece.z) < 1.3
        && point.y < top && point.y + 1.65 > bottom;
    }
    return pieceBlocks(piece, point.x, point.y, point.z) || pieceBlocks(piece, point.x, point.y + 0.15, point.z)
      || floorBlocksBody(piece, point)
      || (piece.kind === 'hatch' && !piece.open && Math.abs(point.x - piece.x) < 1.28
        && Math.abs(point.z - piece.z) < 1.28 && point.y < piece.y + 0.18 && point.y + 1.65 > piece.y);
  });
}

/** Only a one-cell shaft with an operable hatch and an adjacent landing is supported. */
export function ladderPassageProblem(ladder: StructuralPiece, pieces: readonly StructuralPiece[], requireOpen = true) {
  if (!isLadder(ladder.kind)) return 'No ladder';
  const hatch = pieces.find(piece => piece.kind === 'hatch' && piece.x === ladder.x && piece.z === ladder.z
    && Math.abs(piece.y - ladder.y - FLOOR_HEIGHT) < 0.05);
  if (!hatch) return 'Build a hatch above the ladder';
  if (requireOpen && !hatch.open) return 'Open the hatch first';
  const exit = ladderPoint(ladder, 2);
  const landing = pieces.find(piece => (piece.kind === 'floor' || piece.kind === 'stoneFloor')
    && piece.x === exit.x && piece.z === exit.z && Math.abs(piece.y - hatch.y) < 0.05);
  if (!landing) return 'Build a floor on the ladder exit side';
  // The hatch may be closed during placement; simulate it open for clearance.
  const clearance = requireOpen ? pieces : pieces.map(piece => piece === hatch ? { ...piece, open: true } : piece);
  for (let i = 0; i <= 24; i++) {
    const point = { ...ladderPoint(ladder, LADDER_LANE), y: ladder.y + 0.18 + i * FLOOR_HEIGHT / 24 };
    if (ladderPointBlocked(point, clearance, ladder)) return 'Ladder passage is blocked';
  }
  for (let i = 0; i <= 8; i++) {
    const point = { ...ladderPoint(ladder, LADDER_LANE + (LADDER_TOP_EXIT - LADDER_LANE) * i / 8),
      y: ladder.y + FLOOR_HEIGHT + 0.18 };
    if (ladderPointBlocked(point, clearance, ladder)) return 'Ladder landing is blocked';
  }
  return null;
}
