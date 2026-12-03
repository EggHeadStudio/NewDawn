import { isDoor, isEdgePiece, type StructuralPiece } from './construction';

export type RoadKind = 'dirt' | 'gravel' | 'stone' | 'paving';

export interface RoadSegment {
  id: string;
  kind: RoadKind;
  x: number;
  z: number;
  height: number;
  rotation: number;
  width: number;
}

export const roadCosts: Record<RoadKind, { wood: number; stone: number }> = {
  dirt: { wood: 0, stone: 0 },
  gravel: { wood: 0, stone: 2 },
  stone: { wood: 0, stone: 4 },
  paving: { wood: 0, stone: 4 },
};

export function pavingBoundary(x: number, z: number, pieces: readonly StructuralPiece[]) {
  const touching: StructuralPiece[] = [];
  for (const piece of pieces) {
    if (piece.x === x && piece.z === z && !isEdgePiece(piece.kind)) return null;
    if (isEdgePiece(piece.kind) && ((piece.rotation === 0 && piece.x === x && Math.abs(piece.z - z) === 1)
      || (piece.rotation === 1 && piece.z === z && Math.abs(piece.x - x) === 1))) touching.push(piece);
  }
  return touching;
}

export function pavingBounds(x: number, z: number, height: number, pieces: readonly StructuralPiece[]) {
  let minX = -1, maxX = 1, minZ = -1, maxZ = 1;
  for (const piece of pavingBoundary(x, z, pieces) ?? []) {
    if (Math.abs(piece.y - height) > 0.25) continue;
    const depth = piece.kind === 'stoneBarrierLow' || piece.kind === 'stoneBarrier'
      || piece.kind === 'woodFenceLow' || piece.kind === 'woodFence' || piece.kind === 'woodGate' ? 0.15
      : piece.kind === 'windowframe' ? 0.12
        : piece.kind === 'stoneWall' || piece.kind === 'doorframe'
          || piece.kind === 'metalFenceLow' || piece.kind === 'metalFence' || piece.kind === 'metalGate' ? 0.1
          : piece.kind === 'porchRailing' ? 0.09 : isDoor(piece.kind) ? 0.065 : 0.08;
    if (piece.rotation === 0) {
      if (piece.z < z) minZ = Math.max(minZ, -1 + depth);
      else maxZ = Math.min(maxZ, 1 - depth);
    } else if (piece.x < x) minX = Math.max(minX, -1 + depth);
    else maxX = Math.min(maxX, 1 - depth);
  }
  return { minX, maxX, minZ, maxZ };
}

export function roadSlots(segments: readonly RoadSegment[]) {
  return new Set(segments.map(segment => `${segment.x},${segment.z}`));
}

export function neighborKind(x: number, z: number, slots: ReadonlySet<string>) {
  return {
    east: slots.has(`${x + 2},${z}`),
    west: slots.has(`${x - 2},${z}`),
    south: slots.has(`${x},${z + 2}`),
    north: slots.has(`${x},${z - 2}`),
  };
}

export function connectionLayout(x: number, z: number, slots: ReadonlySet<string>) {
  const neighbors = neighborKind(x, z, slots);
  const count = Object.values(neighbors).filter(Boolean).length;
  if (count === 0) return { shape: 'endpoint', rotation: 0 };
  if (count === 1) {
    if (neighbors.north) return { shape: 'endpoint', rotation: 0 };
    if (neighbors.east) return { shape: 'endpoint', rotation: Math.PI / 2 };
    if (neighbors.south) return { shape: 'endpoint', rotation: Math.PI };
    return { shape: 'endpoint', rotation: -Math.PI / 2 };
  }
  if (count === 2 && ((neighbors.north && neighbors.south) || (neighbors.east && neighbors.west))) {
    return { shape: 'straight', rotation: neighbors.east ? Math.PI / 2 : 0 };
  }
  if (count === 2) {
    if (neighbors.north && neighbors.east) return { shape: 'corner', rotation: 0 };
    if (neighbors.east && neighbors.south) return { shape: 'corner', rotation: Math.PI / 2 };
    if (neighbors.south && neighbors.west) return { shape: 'corner', rotation: Math.PI };
    return { shape: 'corner', rotation: -Math.PI / 2 };
  }
  return { shape: 'junction', rotation: 0 };
}
