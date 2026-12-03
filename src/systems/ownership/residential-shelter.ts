import {
  edgeHeight, FLOOR_HEIGHT, isDoor, isEdgePiece, isFloorPiece, isRoomWall, isStructuralPiece, isWindow,
  snapPiece, type StructuralPiece,
} from '../../construction';

export const MAX_RESIDENTIAL_PIECES = 10_000;
export const MAX_RESIDENTIAL_CELLS = 512;
const HEIGHT_TOLERANCE = 0.05;

export type ResidentialPosition = { x: number; y: number; z: number };

export interface ResidentialCell {
  x: number;
  z: number;
  floorId: string;
  coverId: string;
  floored: boolean;
  covered: boolean;
}

export interface ResidentialShelter {
  anchorId: string;
  elevation: number;
  cells: ResidentialCell[];
  floorIds: string[];
  coverIds: string[];
  boundaryIds: string[];
  doorIds: string[];
  windowIds: string[];
  pieceIds: string[];
  structurallyComplete: true;
  secure: boolean;
}

export type ResidentialInspection =
  | { status: 'complete'; residence: ResidentialShelter }
  | { status: 'not-residence'; reason: 'no-floor-at-position' | 'on-boundary' | 'open-boundary-or-missing-floor'
    | 'missing-cover' | 'missing-door' | 'missing-glazing' }
  | { status: 'unavailable'; reason: 'invalid-position' | 'invalid-pieces' | 'too-many-pieces'
    | 'ambiguous-geometry' | 'too-large' };

const cellKey = (x: number, z: number) => `${x},${z}`;
const edgeKey = (x: number, z: number, rotation: number) => `${x},${z},${rotation}`;
const sameHeight = (a: number, b: number) => Math.abs(a - b) < HEIGHT_TOLERANCE;
const isInsert = (piece: StructuralPiece) => isDoor(piece.kind) || isWindow(piece.kind);
const sorted = (ids: Set<string>) => [...ids].sort();
const notResidence = (reason: Extract<ResidentialInspection, { status: 'not-residence' }>['reason']): ResidentialInspection =>
  ({ status: 'not-residence', reason });
const unavailable = (reason: Extract<ResidentialInspection, { status: 'unavailable' }>['reason']): ResidentialInspection =>
  ({ status: 'unavailable', reason });

export interface ResidentialIndex {
  surfaces: ReadonlyMap<string, StructuralPiece[]>;
  edges: ReadonlyMap<string, StructuralPiece[]>;
  byId: ReadonlyMap<string, StructuralPiece>;
}

export function indexResidentialShelter(pieces: readonly StructuralPiece[]):
  | { status: 'ready'; index: ResidentialIndex }
  | { status: 'unavailable'; reason: 'invalid-pieces' | 'too-many-pieces' } {
  if (!Array.isArray(pieces)) return { status: 'unavailable', reason: 'invalid-pieces' };
  if (pieces.length > MAX_RESIDENTIAL_PIECES) return { status: 'unavailable', reason: 'too-many-pieces' };
  const surfaces = new Map<string, StructuralPiece[]>();
  const edges = new Map<string, StructuralPiece[]>();
  const byId = new Map<string, StructuralPiece>();
  for (const piece of pieces) {
    if (!isStructuralPiece(piece) || byId.has(piece.id)) return { status: 'unavailable', reason: 'invalid-pieces' };
    byId.set(piece.id, piece);
    if (isFloorPiece(piece.kind) || piece.kind === 'roof') {
      const key = cellKey(piece.x, piece.z);
      const entries = surfaces.get(key) ?? [];
      entries.push(piece);
      surfaces.set(key, entries);
    }
    if (isEdgePiece(piece.kind)) {
      const key = edgeKey(piece.x, piece.z, piece.rotation);
      const entries = edges.get(key) ?? [];
      entries.push(piece);
      edges.set(key, entries);
    }
  }
  return { status: 'ready', index: { surfaces, edges, byId } };
}

export function inspectResidentialShelter(
  pieces: readonly StructuralPiece[], position: ResidentialPosition,
): ResidentialInspection {
  const result = indexResidentialShelter(pieces);
  return result.status === 'ready' ? inspectIndexedResidentialShelter(result.index, position) : result;
}

// The index is a structural snapshot; rebuild it after geometry changes.
export function inspectIndexedResidentialShelter(
  index: ResidentialIndex, position: ResidentialPosition,
): ResidentialInspection {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y) || !Number.isFinite(position.z)) {
    return unavailable('invalid-position');
  }
  const { surfaces, edges } = index;
  const start = snapPiece('floor', position.x, position.z, 0);
  const startingFloors = (surfaces.get(cellKey(start.x, start.z)) ?? []).filter(piece =>
    isFloorPiece(piece.kind) && position.y >= piece.y && position.y < piece.y + FLOOR_HEIGHT);
  if (!startingFloors.length) return notResidence('no-floor-at-position');
  if (startingFloors.length > 1) return unavailable('ambiguous-geometry');
  const base = startingFloors[0].y;
  const dx = position.x - start.x, dz = position.z - start.z;
  const boundaryAt = (x: number, z: number, rotation: 0 | 1) =>
    (edges.get(edgeKey(x, z, rotation)) ?? []).some(piece => isRoomWall(piece.kind) && sameHeight(piece.y, base));
  if ((1 - Math.abs(dx) < 0.1 && boundaryAt(start.x + Math.sign(dx), start.z, 1))
    || (1 - Math.abs(dz) < 0.1 && boundaryAt(start.x, start.z + Math.sign(dz), 0))) {
    return notResidence('on-boundary');
  }

  const floorsAt = (x: number, z: number) => (surfaces.get(cellKey(x, z)) ?? [])
    .filter(piece => isFloorPiece(piece.kind) && sameHeight(piece.y, base));
  const coversAt = (x: number, z: number) => (surfaces.get(cellKey(x, z)) ?? [])
    .filter(piece => piece.kind === 'roof' ? sameHeight(piece.y, base)
      : isFloorPiece(piece.kind) && sameHeight(piece.y, base + FLOOR_HEIGHT));

  let minHeight = base;
  let maxHeight = base;
  const aligned = (height: number) => {
    minHeight = Math.min(minHeight, height);
    maxHeight = Math.max(maxHeight, height);
    // Height matching is not transitive; refuse a drifting or ambiguous shell.
    return maxHeight - minHeight < HEIGHT_TOLERANCE;
  };
  const cells: ResidentialCell[] = [];
  const floorIds = new Set<string>(), coverIds = new Set<string>(), boundaryIds = new Set<string>();
  const doorIds = new Set<string>(), windowIds = new Set<string>();
  let anchor: StructuralPiece | undefined;
  let secure = true;
  const queue = [start];
  const seen = new Set([cellKey(start.x, start.z)]);
  const inspectedEdges = new Set<string>();

  for (let i = 0; i < queue.length; i++) {
    const { x, z } = queue[i];
    const floors = floorsAt(x, z);
    if (!floors.length) return notResidence('open-boundary-or-missing-floor');
    if (floors.length > 1) return unavailable('ambiguous-geometry');
    const floor = floors[0];
    const covers = coversAt(x, z);
    if (!covers.length) return notResidence('missing-cover');
    if (covers.length > 1) return unavailable('ambiguous-geometry');
    const cover = covers[0];
    if (!aligned(floor.y) || !aligned(cover.kind === 'roof' ? cover.y : cover.y - FLOOR_HEIGHT)) {
      return unavailable('ambiguous-geometry');
    }
    const floored = floor.kind !== 'hatch' || !floor.open;
    const covered = cover.kind !== 'hatch' || !cover.open;
    secure &&= floored && covered;
    cells.push({ x, z, floorId: floor.id, coverId: cover.id, floored, covered });
    floorIds.add(floor.id);
    coverIds.add(cover.id);
    if (!anchor || floor.id < anchor.id) anchor = floor;

    for (const next of [
      { x: x + 2, z, edgeX: x + 1, edgeZ: z, rotation: 1 },
      { x: x - 2, z, edgeX: x - 1, edgeZ: z, rotation: 1 },
      { x, z: z + 2, edgeX: x, edgeZ: z + 1, rotation: 0 },
      { x, z: z - 2, edgeX: x, edgeZ: z - 1, rotation: 0 },
    ]) {
      const key = edgeKey(next.edgeX, next.edgeZ, next.rotation);
      inspectedEdges.add(key);
      const entries = edges.get(key) ?? [];
      const walls = entries.filter(piece => isRoomWall(piece.kind) && sameHeight(piece.y, base));
      if (walls.length > 1) return unavailable('ambiguous-geometry');
      if (!walls.length) {
        if (entries.some(piece => isInsert(piece) && sameHeight(piece.y, base))) {
          return unavailable('ambiguous-geometry');
        }
        const key = cellKey(next.x, next.z);
        if (seen.has(key)) continue;
        const neighbors = floorsAt(next.x, next.z);
        if (!neighbors.length) return notResidence('open-boundary-or-missing-floor');
        if (neighbors.length > 1) return unavailable('ambiguous-geometry');
        if (queue.length >= MAX_RESIDENTIAL_CELLS) return unavailable('too-large');
        seen.add(key);
        queue.push({ x: next.x, z: next.z });
        continue;
      }

      const wall = walls[0];
      const overlaps = entries.filter(piece => piece !== wall && sameHeight(piece.y, wall.y));
      if (overlaps.some(piece => !isInsert(piece))
        || entries.some(piece => isInsert(piece) && sameHeight(piece.y, base) && !sameHeight(piece.y, wall.y))) {
        return unavailable('ambiguous-geometry');
      }
      if (!aligned(wall.y)) return unavailable('ambiguous-geometry');
      boundaryIds.add(wall.id);
      const doors = overlaps.filter(piece => isDoor(piece.kind));
      const windows = overlaps.filter(piece => isWindow(piece.kind));
      if (wall.kind === 'doorframe') {
        if (doors.length > 1 || windows.length) return unavailable('ambiguous-geometry');
        if (!doors.length) return notResidence('missing-door');
        if (!aligned(doors[0].y)) return unavailable('ambiguous-geometry');
        doorIds.add(doors[0].id);
        secure &&= !doors[0].open;
      } else if (wall.kind === 'windowframe') {
        if (windows.length > 1 || doors.length) return unavailable('ambiguous-geometry');
        if (!windows.length) return notResidence('missing-glazing');
        if (!aligned(windows[0].y)) return unavailable('ambiguous-geometry');
        windowIds.add(windows[0].id);
      } else if (doors.length || windows.length) {
        return unavailable('ambiguous-geometry');
      }
    }
  }

  // Fail closed on surfaces or edges that intersect the room at another height.
  for (const cell of cells) {
    for (const surface of surfaces.get(cellKey(cell.x, cell.z)) ?? []) {
      if (surface.id === cell.floorId || surface.id === cell.coverId) continue;
      const height = surface.kind === 'roof' ? surface.y + FLOOR_HEIGHT : surface.y;
      if (height > minHeight - HEIGHT_TOLERANCE && height < maxHeight + FLOOR_HEIGHT + HEIGHT_TOLERANCE) {
        return unavailable('ambiguous-geometry');
      }
    }
  }
  for (const key of inspectedEdges) {
    for (const edge of edges.get(key) ?? []) {
      if ((!isRoomWall(edge.kind) && !isInsert(edge))
        || boundaryIds.has(edge.id) || doorIds.has(edge.id) || windowIds.has(edge.id)) continue;
      if (edge.y < maxHeight + FLOOR_HEIGHT - HEIGHT_TOLERANCE
        && edge.y + edgeHeight(edge.kind) > minHeight + HEIGHT_TOLERANCE) {
        return unavailable('ambiguous-geometry');
      }
    }
  }

  if (!anchor) return unavailable('ambiguous-geometry');
  cells.sort((a, b) => a.x - b.x || a.z - b.z);
  const pieceIds = new Set([...floorIds, ...coverIds, ...boundaryIds, ...doorIds, ...windowIds]);
  return {
    status: 'complete',
    residence: {
      anchorId: anchor.id, elevation: anchor.y, cells,
      floorIds: sorted(floorIds), coverIds: sorted(coverIds), boundaryIds: sorted(boundaryIds),
      doorIds: sorted(doorIds), windowIds: sorted(windowIds), pieceIds: sorted(pieceIds),
      structurallyComplete: true, secure,
    },
  };
}

export function findResidentialShelter(pieces: readonly StructuralPiece[], position: ResidentialPosition) {
  const result = inspectResidentialShelter(pieces, position);
  return result.status === 'complete' ? result.residence : undefined;
}
