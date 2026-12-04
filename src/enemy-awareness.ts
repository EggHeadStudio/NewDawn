import { PlanetTangentFrame, planetDistanceMeters } from './planet';
import { rayIsObstructed, type RayObstructionOptions, type SolidBuilding } from './physics';
import { FLOOR_HEIGHT, isFloorPiece, type StructuralPiece } from './construction';

type Point = { x: number; z: number };
type SightPoint = Point & { y: number };
export type AwarenessMode = 'calm' | 'suspicious' | 'investigating' | 'chasing' | 'searching';
export type EnemyAwareness = { mode: AwarenessMode; target: Point | null; remaining: number };

export function newEnemyAwareness(): EnemyAwareness {
  return { mode: 'calm', target: null, remaining: 0 };
}

export function canDetectPlayer(distance: number, facingDifference: number, daylight: number, lit: boolean, prone: boolean) {
  const visibility = (prone ? 0.55 : 1);
  const range = (13 + 5 * Math.max(0, Math.min(1, daylight)) + (lit ? 4 : 0)) * visibility;
  return distance <= range && (distance < 2 || Math.cos(facingDifference) >= 0.35);
}

export function hearingRange(movement: number, running: boolean, working: boolean, prone = false) {
  if (working) return 16;
  if (movement <= 0.08) return 0;
  if (prone) return 2;
  return running ? 12 : 5;
}

export function advanceEnemyAwareness(state: EnemyAwareness, dt: number,
  observation: { seen: boolean; heard: boolean; position: Point } | null, distanceToTarget: number) {
  if (observation?.seen) {
    state.mode = 'chasing';
    state.target = { ...observation.position };
    state.remaining = 10;
    return;
  }
  if (observation && state.mode === 'chasing') {
    state.mode = 'investigating';
    state.remaining = 10;
  }
  if (observation?.heard) {
    state.target = { ...observation.position };
    if (state.mode === 'calm') {
      state.mode = 'suspicious';
      state.remaining = 0.6;
    } else if (state.mode === 'searching') {
      state.mode = 'investigating';
      state.remaining = 10;
    } else if (state.mode === 'investigating') {
      state.remaining = 10;
    }
  }
  if (state.mode === 'calm' || state.mode === 'chasing') return;
  state.remaining -= dt;
  if (state.mode === 'suspicious' && state.remaining <= 0) {
    state.mode = 'investigating';
    state.remaining = 10;
  } else if (state.mode === 'investigating' && (state.remaining <= 0 || distanceToTarget < 0.9)) {
    state.mode = 'searching';
    state.remaining = 8;
  } else if (state.mode === 'searching' && state.remaining <= 0) {
    state.mode = 'calm';
    state.target = null;
    state.remaining = 0;
  }
}

function surfaceBlocks(end: Point, fromY: number, toY: number, piece: StructuralPiece) {
  let start = 0, finish = 1;
  for (const [delta, center] of [[end.x, piece.x], [end.z, piece.z]]) {
    if (Math.abs(delta) < 1e-9) {
      if (Math.abs(center) > 1) return false;
      continue;
    }
    const a = (center - 1) / delta, b = (center + 1) / delta;
    start = Math.max(start, Math.min(a, b));
    finish = Math.min(finish, Math.max(a, b));
    if (start > finish) return false;
  }
  const points = [start, finish];
  if (piece.roofShape) {
    const delta = piece.roofShape.axis === 0 ? end.x : end.z;
    const center = piece.roofShape.axis === 0 ? piece.x : piece.z;
    if (Math.abs(delta) > 1e-9) {
      const ridge = center / delta;
      if (ridge > start && ridge < finish) points.splice(1, 0, ridge);
    }
  }
  const thickness = isFloorPiece(piece.kind) ? 0.18 : piece.roofShape ? 0.12 : 0.16;
  const distanceFromTop = (t: number) => {
    let top = isFloorPiece(piece.kind) ? piece.y + 0.18 : piece.y + FLOOR_HEIGHT + (piece.roofShape ? 0 : 0.08);
    if (piece.roofShape) {
      const { axis, heights } = piece.roofShape;
      const offset = axis === 0 ? end.x * t - piece.x : end.z * t - piece.z;
      top += offset < 0 ? heights[0] + (heights[1] - heights[0]) * (offset + 1)
        : heights[1] + (heights[2] - heights[1]) * offset;
    }
    return fromY + (toY - fromY) * t - top;
  };
  for (let i = 1; i < points.length; i++) {
    const a = distanceFromTop(points[i - 1]), b = distanceFromTop(points[i]);
    if (Math.min(a, b) <= 0 && Math.max(a, b) >= -thickness) return true;
  }
  return false;
}

export function enemySightBlocked(from: SightPoint, to: SightPoint,
  pieces: readonly StructuralPiece[], buildings: readonly SolidBuilding[],
  heightAt: (x: number, z: number) => number,
  otherObstruction: (x: number, y: number, z: number) => boolean = () => false,
  options: RayObstructionOptions = {}) {
  const frame = new PlanetTangentFrame(from);
  const end = frame.toLocal(to);
  const length = Math.hypot(end.x, end.z);
  const near = (point: Point, margin: number) => planetDistanceMeters(from, point) <= length + margin;
  const localPieces = pieces.filter(piece => near(piece, 2)).map(piece => ({ ...piece, ...frame.toLocal(piece) }));
  const localBuildings = buildings.filter(building => near(building, (building.radius ?? 2.4) + 1))
    .map(building => ({ ...building, ...frame.toLocal(building) }));
  if (rayIsObstructed(0, from.y, 0, end.x, to.y, end.z,
    localPieces.filter(piece => piece.kind !== 'roof'), localBuildings, options)) return true;
  if (localPieces.some(piece => (isFloorPiece(piece.kind) || piece.kind === 'roof') && !(piece.kind === 'hatch' && piece.open)
    && surfaceBlocks(end, from.y, to.y, piece))) return true;
  const steps = Math.max(1, Math.ceil(length / 0.4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const point = frame.toPlanet({ x: end.x * t, z: end.z * t });
    const y = from.y + (to.y - from.y) * t;
    if (heightAt(point.x, point.z) >= y || otherObstruction(point.x, y, point.z)) return true;
  }
  return false;
}
