import { FLOOR_HEIGHT, isEdgePiece, isFloorPiece, type StructuralPiece } from '../../construction';
import { inspectIndexedResidenceOwnership } from './residence-ownership';
import { indexResidentialShelter, type ResidentialPosition } from './residential-shelter';

interface ResidenceRuntimeDependencies {
  readonly structures: StructuralPiece[];
  readonly revision: number;
  readonly playerPosition: ResidentialPosition;
}

export function createResidenceRuntime(deps: ResidenceRuntimeDependencies) {
  let residenceIndexRevision = -1;
  let residenceIndex: ReturnType<typeof indexResidentialShelter> | null = null;
  let indexedPieces: StructuralPiece[] | undefined;
  let indexedLength = -1;

  function currentResidenceIndex() {
    if (!residenceIndex || residenceIndexRevision !== deps.revision
      || indexedPieces !== deps.structures || indexedLength !== deps.structures.length) {
      residenceIndex = indexResidentialShelter(deps.structures);
      residenceIndexRevision = deps.revision;
      indexedPieces = deps.structures;
      indexedLength = deps.structures.length;
    }
    return residenceIndex;
  }

  function currentResidence() {
    const indexed = currentResidenceIndex();
    return indexed.status === 'ready'
      ? inspectIndexedResidenceOwnership(indexed.index, deps.playerPosition) : indexed;
  }

  function propagateNearbyOwnership(
    piece: StructuralPiece, indexed = currentResidenceIndex(), inspectedFloors?: Set<string>,
  ) {
    if (indexed.status !== 'ready') return false;
    const positions = isEdgePiece(piece.kind)
      ? piece.rotation === 0
        ? [{ x: piece.x, z: piece.z - 1 }, { x: piece.x, z: piece.z + 1 }]
        : [{ x: piece.x - 1, z: piece.z }, { x: piece.x + 1, z: piece.z }]
      : [{ x: piece.x, z: piece.z }];
    const heights = piece.kind === 'hatch' ? [piece.y - FLOOR_HEIGHT, piece.y, piece.y + FLOOR_HEIGHT]
      : isFloorPiece(piece.kind) ? [piece.y - FLOOR_HEIGHT, piece.y] : [piece.y];
    let changed = false;
    let hasOwner: boolean | undefined;
    for (const position of positions) for (const height of heights) {
      const floor = indexed.index.surfaces.get(`${position.x},${position.z}`)?.find(candidate =>
        isFloorPiece(candidate.kind) && Math.abs(candidate.y - height) < 0.05);
      if (floor && inspectedFloors?.has(floor.id)) continue;
      hasOwner ??= deps.structures.some(candidate => candidate.owner !== undefined);
      if (!hasOwner) return false;
      const found = inspectIndexedResidenceOwnership(indexed.index, { ...position, y: height + 0.18 });
      if (found.status !== 'complete') continue;
      for (const id of found.residence.floorIds) {
        inspectedFloors?.add(id);
        const floor = indexed.index.byId.get(id)!;
        if (found.owner !== null && floor.owner !== found.owner) { floor.owner = found.owner; changed = true; }
      }
    }
    return changed;
  }

  return { currentResidenceIndex, currentResidence, propagateNearbyOwnership };
}
