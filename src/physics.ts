import { doorOpenLeaf, DOOR_HALF_WIDTH, edgeHeight, FLOOR_HEIGHT, gateOpenLeaf, hatchLidBlocks, isBeam, isDoor, isEdgePiece, isFloorPiece, isGate, isLadder, isPost, isSwingingEdge, pieceBlocks, pieceLocal, type StructuralPiece } from './construction';
import { CAMPFIRE_HEIGHT, CAMPFIRE_RADIUS } from './gameplay';
import { PlanetTangentFrame, planetDistanceMeters } from './planet';
import { storageBodyBlocks, storageRayBlocked } from './systems/storage/collision';

export type SolidBuilding = { kind: string; x: number; z: number; y: number; radius?: number; rotation?: number };

function obstructionHeight(piece: StructuralPiece) {
  const height = edgeHeight(piece.kind);
  return height + (height === 1.15 ? 0 : 0.05);
}

export function structuralPieceBlocks(piece: StructuralPiece, x: number, y: number, z: number, radius = 0.35) {
  if (isGate(piece.kind) && piece.open) return structuralPieceBlocks(gateOpenLeaf(piece), x, y, z, radius);
  if (isDoor(piece.kind) && piece.open) return structuralPieceBlocks(doorOpenLeaf(piece), x, y, z, radius);
  if (isSwingingEdge(piece.kind) && piece.open) return false;
  if (hatchLidBlocks(piece, x, y, z, radius)) return true;
  if (isLadder(piece.kind) || isPost(piece.kind) || isBeam(piece.kind)) return pieceBlocks(piece, x, y, z, radius);
  if (isFloorPiece(piece.kind) || piece.kind === 'roof') {
    if (isFloorPiece(piece.kind)) return false;
    if (piece.kind === 'roof' && y > piece.y - 0.1 && y < piece.y + 0.35) return true;
  }
  if (!isEdgePiece(piece.kind)) return false;
  if (y + 1.45 <= piece.y || y >= piece.y + obstructionHeight(piece)) return false;
  const along = piece.rotation === 0 ? x - piece.x : z - piece.z;
  const across = piece.rotation === 0 ? z - piece.z : x - piece.x;
  if (Math.abs(across) > 0.18 + radius || Math.abs(along) > (isDoor(piece.kind) ? DOOR_HALF_WIDTH : 1) + radius) return false;
  if (piece.kind === 'doorframe') return Math.abs(along) > 0.58 - radius;
  return true;
}

export function buildingBlocks(building: SolidBuilding, x: number, z: number, radius = 0.35, y?: number, height = 1.65) {
  // An explicit radius is a caller-supplied solid obstacle, not a shed model.
  if (building.kind === 'storage' && building.radius === undefined) return storageBodyBlocks(building, x, z, radius, y, height);
  if (building.kind === 'campfire') return (y === undefined || y < building.y + CAMPFIRE_HEIGHT && y + height > building.y)
    && Math.hypot(x - building.x, z - building.z) < CAMPFIRE_RADIUS + radius;
  const size = building.radius ?? (building.kind === 'shelter' ? 2.4 : building.kind === 'storage' ? 1.75 : 1.35);
  return Math.hypot(x - building.x, z - building.z) < size + radius;
}

export function resolveActorMove(
  fromX: number, fromZ: number, nextX: number, nextZ: number,
  y: number, pieces: readonly StructuralPiece[], buildings: readonly SolidBuilding[], radius = 0.35,
) {
  if (pieces.some(piece => structuralPieceBlocks(piece, nextX, y, nextZ, radius))) return { x: fromX, z: fromZ, blocked: true };
  if (buildings.some(building => buildingBlocks(building, nextX, nextZ, radius, y))) return { x: fromX, z: fromZ, blocked: true };
  return { x: nextX, z: nextZ, blocked: false };
}

export function resolvePlanetActorMove(
  fromX: number, fromZ: number, nextX: number, nextZ: number,
  y: number, pieces: readonly StructuralPiece[], buildings: readonly SolidBuilding[], radius = 0.35,
) {
  // Storage render geometry is still projected, like the active construction
  // renderer. Do not silently reinterpret its wall dimensions as tangent metres.
  if (buildings.some(building => building.kind === 'storage' && building.radius === undefined && buildingBlocks(building, nextX, nextZ, radius, y))) {
    return { x: fromX, z: fromZ, blocked: true };
  }
  const origin = { x: fromX, z: fromZ };
  const destination = { x: nextX, z: nextZ };
  const frame = new PlanetTangentFrame(origin);
  const target = frame.toLocal(destination);
  const travelDistance = planetDistanceMeters(origin, destination);
  const distanceTolerance = 0.01;
  const localPieces = pieces.flatMap(piece => {
    const extent = isSwingingEdge(piece.kind) && piece.open ? 2.3 : 1.5;
    if (planetDistanceMeters(origin, piece) > travelDistance + radius + extent + distanceTolerance) return [];
    const offset = frame.toLocal(piece);
    if (Math.hypot(offset.x - target.x, offset.z - target.z) > radius + extent) return [];
    return [{ ...piece, x: offset.x, z: offset.z }];
  });
  const localBuildings = buildings.flatMap(building => {
    if (building.kind === 'storage' && building.radius === undefined) return [];
    const size = building.radius ?? (building.kind === 'shelter' ? 2.4 : building.kind === 'storage' ? 1.75 : 1.35);
    if (planetDistanceMeters(origin, building) > travelDistance + size + radius + distanceTolerance) return [];
    const offset = frame.toLocal(building);
    if (Math.hypot(offset.x - target.x, offset.z - target.z) > size + radius) return [];
    return [{ ...building, x: offset.x, z: offset.z }];
  });
  const resolved = resolveActorMove(0, 0, target.x, target.z, y, localPieces, localBuildings, radius);
  return resolved.blocked ? { x: fromX, z: fromZ, blocked: true } : { x: nextX, z: nextZ, blocked: false };
}

function segmentDistanceSquared(ax: number, az: number, bx: number, bz: number, px: number, pz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq === 0) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSq));
  const qx = ax + t * dx;
  const qz = az + t * dz;
  return (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
}

function segmentsTouch(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number) {
  const cross = (x1: number, z1: number, x2: number, z2: number) => x1 * z2 - z1 * x2;
  const denominator = cross(bx - ax, bz - az, dx - cx, dz - cz);
  if (Math.abs(denominator) > 1e-9) {
    const t = cross(cx - ax, cz - az, dx - cx, dz - cz) / denominator;
    const u = cross(cx - ax, cz - az, bx - ax, bz - az) / denominator;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  const tolerance = 0.01;
  return segmentDistanceSquared(ax, az, bx, bz, cx, cz) <= tolerance
    || segmentDistanceSquared(ax, az, bx, bz, dx, dz) <= tolerance
    || segmentDistanceSquared(cx, cz, dx, dz, ax, az) <= tolerance
    || segmentDistanceSquared(cx, cz, dx, dz, bx, bz) <= tolerance;
}

function segmentIntersectsBox(from: [number, number, number], to: [number, number, number], bounds: number[][]) {
  let start = 0, end = 1;
  for (let axis = 0; axis < 3; axis++) {
    const delta = to[axis] - from[axis];
    const [min, max] = bounds[axis];
    if (Math.abs(delta) < 1e-9) {
      if (from[axis] < min || from[axis] > max) return false;
      continue;
    }
    const a = (min - from[axis]) / delta, b = (max - from[axis]) / delta;
    start = Math.max(start, Math.min(a, b));
    end = Math.min(end, Math.max(a, b));
    if (start > end) return false;
  }
  return true;
}

function segmentIntersectsHatch(from: [number, number, number], to: [number, number, number], piece: StructuralPiece) {
  const a = pieceLocal(piece, from[0], from[2]), b = pieceLocal(piece, to[0], to[2]);
  return segmentIntersectsBox([a.x, from[1], a.z], [b.x, to[1], b.z], piece.open
    ? [[-0.98, 0.98], [piece.y, piece.y + 1.96], [-1.07, -0.89]]
    : [[-0.98, 0.98], [piece.y, piece.y + 0.18], [-0.98, 0.98]]);
}

/** Physical is the default for projectiles, melee and existing callers. */
export type RayObstructionOptions = { purpose?: 'vision' | 'physical' };

export function rayIsObstructed(
  fromX: number, fromY: number, fromZ: number,
  toX: number, toY: number, toZ: number,
  pieces: readonly StructuralPiece[], buildings: readonly SolidBuilding[],
  options: RayObstructionOptions = {},
) {
  for (const original of pieces) {
    const piece = original.open && isGate(original.kind) ? gateOpenLeaf(original)
      : original.open && isDoor(original.kind) ? doorOpenLeaf(original) : original;
    if (isPost(piece.kind) || isBeam(piece.kind)) {
      const post = isPost(piece.kind);
      const halfX = post || piece.rotation === 1 ? 0.12 : 1;
      const halfZ = post || piece.rotation === 0 ? 0.12 : 1;
      if (segmentIntersectsBox([fromX, fromY, fromZ], [toX, toY, toZ], [
        [piece.x - halfX, piece.x + halfX],
        [piece.y + (post ? 0 : FLOOR_HEIGHT - 0.24), piece.y + FLOOR_HEIGHT],
        [piece.z - halfZ, piece.z + halfZ],
      ])) return true;
      continue;
    }
    if (piece.kind === 'hatch') {
      if (segmentIntersectsHatch([fromX, fromY, fromZ], [toX, toY, toZ], piece)) return true;
      continue;
    }
    if (isSwingingEdge(piece.kind) && piece.open) continue;
    if (!isEdgePiece(piece.kind) && piece.kind !== 'roof') continue;
    if (piece.kind === 'roof' && Math.min(fromY, toY) >= piece.y + 0.25) continue;
    if (Math.max(fromY, toY) < piece.y - 0.1 || Math.min(fromY, toY) > piece.y + obstructionHeight(piece)) continue;
    if (options.purpose === 'vision'
      && (piece.kind === 'windowframe' || piece.kind === 'window' || piece.kind === 'reinforcedWindow')) {
      const a = pieceLocal(piece, fromX, fromZ), b = pieceLocal(piece, toX, toZ);
      const delta = b.z - a.z;
      if (Math.abs(delta) > 1e-9) {
        const t = -a.z / delta;
        const x = a.x + (b.x - a.x) * t;
        const y = fromY + (toY - fromY) * t - piece.y;
        // Conservative shared aperture: exclude the sill, lintel and jambs.
        // Reinforcement bars remain opaque; only their glazed gaps transmit.
        const bar = piece.kind === 'reinforcedWindow'
          && ([-0.4, 0, 0.4].some(barX => Math.abs(x - barX) <= 0.03) || Math.abs(y - 1.43) <= 0.03);
        if (t >= 0 && t <= 1 && Math.abs(x) < 0.62 && y > 0.92 && y < 1.82 && !bar) continue;
      }
    }
    const along = piece.rotation === 0 ? piece.x : piece.z;
    const across = piece.rotation === 0 ? piece.z : piece.x;
    const spans = piece.kind === 'doorframe'
      ? [[along - 1, along - 0.58], [along + 0.58, along + 1]]
      : [[along - (isDoor(piece.kind) ? DOOR_HALF_WIDTH : 1), along + (isDoor(piece.kind) ? DOOR_HALF_WIDTH : 1)]];
    if (spans.some(([a, b]) => piece.rotation === 0
      ? segmentsTouch(fromX, fromZ, toX, toZ, a, across, b, across)
      : segmentsTouch(fromX, fromZ, toX, toZ, across, a, across, b))) return true;
  }
  return buildings.some(building => {
    if (building.kind === 'campfire' || building.kind === 'torchpost') {
      const radius = building.kind === 'campfire' ? CAMPFIRE_RADIUS : 0.19;
      const height = building.kind === 'campfire' ? CAMPFIRE_HEIGHT : 1.78;
      return segmentIntersectsBox([fromX, fromY, fromZ], [toX, toY, toZ], [
        [building.x - radius, building.x + radius], [building.y, building.y + height],
        [building.z - radius, building.z + radius],
      ]);
    }
    return building.kind === 'storage' && building.radius === undefined
      ? storageRayBlocked(building, { x: fromX, y: fromY, z: fromZ }, { x: toX, y: toY, z: toZ })
      : segmentDistanceSquared(fromX, fromZ, toX, toZ, building.x, building.z) < (building.radius ?? 1.8) ** 2;
  });
}
