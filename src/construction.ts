import { canAfford, spend, type Cost, type Inventory } from './gameplay';
import { PLANET_WIDTH } from './planet';
import { isWorkerId, type WorkerId } from './systems/npc/workers';
import { isFurniture } from './systems/construction/furniture';
import { isShelterGuest, type ShelterGuest } from './systems/ownership/guest-state';

export type PieceKind = 'floor' | 'stoneFloor' | 'wall' | 'stoneWall' | 'halfWall' | 'porchRailing'
  | 'woodFenceLow' | 'woodFence' | 'metalFenceLow' | 'metalFence' | 'woodGate' | 'metalGate' | 'stoneBarrierLow' | 'stoneBarrier'
  | 'doorframe' | 'door' | 'metalDoor' | 'windowframe' | 'window' | 'reinforcedWindow' | 'roof' | 'stairs' | 'hatch'
  | 'woodLadder' | 'metalLadder' | 'woodPost' | 'metalPost' | 'woodBeam' | 'metalBeam'
  | 'woodTable' | 'woodBench' | 'wallLight' | 'ceilingLight';
export type PieceRotation = 0 | 1 | 2 | 3;
export type RoofStyle = 'flat' | 'gable' | 'single';
export type RoofShape = { style: 'gable' | 'single'; axis: 0 | 1; heights: [number, number, number] };
export type StructureOwner = 'player' | 'vacant' | 'taru' | WorkerId;

export function isStructureOwner(value: unknown): value is StructureOwner {
  return value === 'player' || value === 'vacant' || value === 'taru' || isWorkerId(value);
}

export interface StructuralPiece {
  id: string;
  kind: PieceKind;
  x: number;
  z: number;
  y: number;
  level: number;
  rotation: PieceRotation;
  open: boolean;
  automatic?: boolean;
  roofShape?: RoofShape;
  roofCover?: 'clay';
  owner?: StructureOwner;
  shelterGuest?: ShelterGuest;
  damage?: number;
  burning?: true;
}

export const FLOOR_HEIGHT = 2.4;
export const MIN_BUILD_LEVEL = -3;
export const MAX_BUILD_LEVEL = 8;
export const pieceCosts: Record<PieceKind, Cost> = {
  floor: { wood: 2 },
  stoneFloor: { stone: 4 },
  wall: { wood: 2 },
  stoneWall: { stone: 4 },
  halfWall: { wood: 2 },
  porchRailing: { wood: 2 },
  woodFenceLow: { wood: 2 },
  woodFence: { wood: 4 },
  metalFenceLow: {},
  metalFence: {},
  woodGate: { wood: 4 },
  metalGate: {},
  stoneBarrierLow: { stone: 2 },
  stoneBarrier: { stone: 4 },
  doorframe: { wood: 2 },
  door: { wood: 2 },
  metalDoor: {},
  windowframe: { wood: 2 },
  window: { wood: 1 },
  reinforcedWindow: {},
  roof: { wood: 2 },
  stairs: { wood: 3 },
  hatch: { wood: 3 },
  woodLadder: { wood: 4 },
  metalLadder: {},
  woodPost: { wood: 2 },
  woodBeam: { wood: 2 },
  metalPost: {},
  metalBeam: {},
  woodTable: { wood: 4 },
  woodBench: { wood: 2 },
  wallLight: { stone: 3 },
  ceilingLight: { stone: 3 },
};

export function pieceIronCost(kind: PieceKind) {
  return kind === 'metalFenceLow' || kind === 'metalPost' || kind === 'metalBeam' || kind === 'reinforcedWindow' ? 2
    : kind === 'metalFence' || kind === 'metalLadder' || kind === 'metalGate' || kind === 'metalDoor' ? 4 : 0;
}

export function isLadder(kind: PieceKind) { return kind === 'woodLadder' || kind === 'metalLadder'; }
export function isPost(kind: PieceKind) { return kind === 'woodPost' || kind === 'metalPost'; }
export function isBeam(kind: PieceKind) { return kind === 'woodBeam' || kind === 'metalBeam'; }
export function isGate(kind: PieceKind) { return kind === 'woodGate' || kind === 'metalGate'; }
export function isDoor(kind: PieceKind) { return kind === 'door' || kind === 'metalDoor'; }
export function isWindow(kind: PieceKind) { return kind === 'window' || kind === 'reinforcedWindow'; }
export function isCombustiblePiece(piece: Pick<StructuralPiece, 'kind' | 'roofCover'>) {
  return Boolean(pieceCosts[piece.kind].wood) && !isWindow(piece.kind) && piece.roofCover !== 'clay';
}
export function isSwingingEdge(kind: PieceKind) { return isDoor(kind) || isGate(kind); }
export const DOOR_HALF_WIDTH = 0.725;
export const GATE_HALF_WIDTH = 0.98;

/** Rotate the local +z exit axis exactly as the rendered quarter-turn. */
export function pieceOffset(rotation: PieceRotation, x: number, z: number) {
  return rotation === 0 ? { x, z } : rotation === 1 ? { x: z, z: -x }
    : rotation === 2 ? { x: -x, z: -z } : { x: -z, z: x };
}

export function pieceLocal(piece: StructuralPiece, x: number, z: number) {
  const dx = x - piece.x, dz = z - piece.z;
  return pieceOffset(((4 - piece.rotation) % 4) as PieceRotation, dx, dz);
}

export function gateOpenLeaf(piece: StructuralPiece): StructuralPiece {
  const offset = pieceOffset(piece.rotation, -GATE_HALF_WIDTH, -GATE_HALF_WIDTH);
  return { ...piece, x: piece.x + offset.x, z: piece.z + offset.z,
    rotation: ((piece.rotation + 1) % 2) as PieceRotation, open: false };
}

export function doorOpenLeaf(piece: StructuralPiece): StructuralPiece {
  const offset = pieceOffset(piece.rotation, -DOOR_HALF_WIDTH, -DOOR_HALF_WIDTH);
  return { ...piece, x: piece.x + offset.x, z: piece.z + offset.z,
    rotation: ((piece.rotation + 1) % 2) as PieceRotation, open: false };
}

export function isEdgePiece(kind: PieceKind) {
  return kind === 'wall' || kind === 'stoneWall' || kind === 'halfWall' || kind === 'porchRailing'
    || kind === 'woodFenceLow' || kind === 'woodFence' || kind === 'metalFenceLow' || kind === 'metalFence' || isGate(kind)
    || kind === 'stoneBarrierLow' || kind === 'stoneBarrier'
    || kind === 'doorframe' || isDoor(kind) || kind === 'windowframe' || isWindow(kind);
}

export function isFloorPiece(kind: PieceKind) {
  return kind === 'floor' || kind === 'stoneFloor' || kind === 'hatch';
}

export function isBoundaryPiece(kind: PieceKind) {
  return kind === 'woodFenceLow' || kind === 'woodFence' || kind === 'metalFenceLow' || kind === 'metalFence' || isGate(kind)
    || kind === 'stoneBarrierLow' || kind === 'stoneBarrier';
}

export function boundaryGroundIsSupported(piece: StructuralPiece, groundHeights: readonly number[]) {
  return !isBoundaryPiece(piece.kind) || groundHeights.every(height => Math.abs(height - piece.y) <= 0.25);
}

export function excavatedPlacementClear(piece: StructuralPiece, heightAt: (x: number, z: number) => number) {
  if (piece.level >= 0) return true;
  const offsets = [-1, -0.5, 0, 0.5, 1];
  const across = isEdgePiece(piece.kind) ? [-0.1, 0, 0.1] : offsets;
  return offsets.every(along => across.every(side => {
    const offset = isEdgePiece(piece.kind)
      ? piece.rotation === 0 ? { x: along, z: side } : { x: side, z: along }
      : { x: along, z: side };
    return heightAt(piece.x + offset.x, piece.z + offset.z) <= piece.y + 0.1;
  }));
}

export function isRoomWall(kind: PieceKind) {
  return kind === 'wall' || kind === 'stoneWall' || kind === 'doorframe' || kind === 'windowframe';
}

export function edgeHeight(kind: PieceKind) {
  return kind === 'halfWall' || kind === 'porchRailing' || kind === 'woodFenceLow'
    || kind === 'metalFenceLow' || kind === 'stoneBarrierLow' || isGate(kind) ? 1.15 : 2.3;
}

export function snapPiece(kind: PieceKind, x: number, z: number, rotation: PieceRotation) {
  if (isPost(kind)) return { x: Math.round((x - 1) / 2) * 2 + 1, z: Math.round((z - 1) / 2) * 2 + 1 };
  if (isBeam(kind)) return rotation === 0
    ? { x: Math.round(x / 2) * 2, z: Math.round((z - 1) / 2) * 2 + 1 }
    : { x: Math.round((x - 1) / 2) * 2 + 1, z: Math.round(z / 2) * 2 };
  if (!isEdgePiece(kind) && kind !== 'wallLight') return { x: Math.round(x / 2) * 2, z: Math.round(z / 2) * 2 };
  return rotation % 2 === 0
    ? { x: Math.round(x / 2) * 2, z: Math.round((z - 1) / 2) * 2 + 1 }
    : { x: Math.round((x - 1) / 2) * 2 + 1, z: Math.round(z / 2) * 2 };
}

function sameSlot(a: StructuralPiece, b: StructuralPiece) {
  return a.x === b.x && a.z === b.z && Math.abs(a.y - b.y) < 0.05
    && (!isEdgePiece(a.kind) || !isEdgePiece(b.kind) || a.rotation === b.rotation);
}

export function suggestFloorEdge(x: number, z: number, level: number, pieces: readonly StructuralPiece[]) {
  const floors = pieces.filter(piece => isFloorPiece(piece.kind) && piece.level === level);
  const candidates: Array<{ x: number; z: number; y: number; rotation: PieceRotation; distance: number; occupied: boolean }> = [];
  for (const floor of floors) {
    for (const edge of [
      { x: floor.x, z: floor.z - 1, rotation: 0 as const, dx: 0, dz: -2 },
      { x: floor.x, z: floor.z + 1, rotation: 0 as const, dx: 0, dz: 2 },
      { x: floor.x - 1, z: floor.z, rotation: 1 as const, dx: -2, dz: 0 },
      { x: floor.x + 1, z: floor.z, rotation: 1 as const, dx: 2, dz: 0 },
    ]) {
      if (floors.some(other => other.x === floor.x + edge.dx && other.z === floor.z + edge.dz
        && Math.abs(other.y - floor.y) < 0.05)) continue;
      const distance = Math.hypot(x - edge.x, z - edge.z);
      if (distance > 1.35) continue;
      const occupied = pieces.some(piece => isEdgePiece(piece.kind)
        && piece.x === edge.x && piece.z === edge.z && piece.rotation === edge.rotation && Math.abs(piece.y - floor.y) < 0.05);
      candidates.push({ x: edge.x, z: edge.z, y: floor.y, rotation: edge.rotation, distance, occupied });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance || Number(a.occupied) - Number(b.occupied)
    || a.rotation - b.rotation || a.x - b.x || a.z - b.z || a.y - b.y);
  return candidates[0];
}

export function replacementTarget(piece: StructuralPiece, pieces: readonly StructuralPiece[]) {
  const replaceable: PieceKind[] = ['wall', 'doorframe', 'windowframe'];
  return replaceable.includes(piece.kind)
    ? pieces.find(other => replaceable.includes(other.kind) && other.kind !== piece.kind && sameSlot(piece, other))
    : undefined;
}

export function replacementProblem(piece: StructuralPiece, pieces: readonly StructuralPiece[], inventory: Inventory, metals?: { iron: number }) {
  const previous = replacementTarget(piece, pieces);
  if (!previous) return pieceProblem(piece, pieces, inventory, metals);
  if (previous.kind === 'wall' && pieces.some(other => other.kind === 'wallLight' && sameSlot(previous, other))) {
    return 'Remove the light before replacing its wall';
  }
  if (previous.kind === 'doorframe' && pieces.some(other => isDoor(other.kind) && sameSlot(previous, other))) {
    return 'Remove the door before replacing its frame';
  }
  if (previous.kind === 'windowframe' && pieces.some(other => isWindow(other.kind) && sameSlot(previous, other))) {
    return 'Remove the glass before replacing its frame';
  }
  const available = { ...inventory };
  for (const resource of Object.keys(pieceCosts[previous.kind]) as Array<keyof Inventory>) {
    available[resource] += Math.floor((pieceCosts[previous.kind][resource] ?? 0) / 2);
  }
  return pieceProblem(piece, pieces.filter(other => other !== previous), available, metals);
}

export function replacePiece(piece: StructuralPiece, pieces: StructuralPiece[], inventory: Inventory) {
  const previous = replacementTarget(piece, pieces);
  if (!previous || replacementProblem(piece, pieces, inventory)) return false;
  const nextInventory = { ...inventory };
  for (const resource of Object.keys(pieceCosts[previous.kind]) as Array<keyof Inventory>) {
    nextInventory[resource] += Math.floor((pieceCosts[previous.kind][resource] ?? 0) / 2);
  }
  if (!spend(nextInventory, pieceCosts[piece.kind])) return false;
  pieces[pieces.indexOf(previous)] = { ...piece, id: previous.id };
  Object.assign(inventory, nextInventory);
  return true;
}

export function pieceProblem(piece: StructuralPiece, pieces: readonly StructuralPiece[], inventory: Inventory, metals?: { iron: number }) {
  const slot = pieces.filter(other => sameSlot(piece, other));
  if (piece.kind === 'wallLight' && !slot.some(other => (other.kind === 'wall' || other.kind === 'stoneWall')
    && other.rotation === piece.rotation % 2)) return 'Build a solid wall for the light';
  if (piece.kind === 'ceilingLight' && !slot.some(other => other.kind === 'roof' && !other.automatic)) {
    return 'Place a manual roof tile for the light';
  }
  if (pieces.some(other => other.roofShape && piece.y >= other.y + FLOOR_HEIGHT - 0.05
    && piece.y < other.y + FLOOR_HEIGHT + 1.2 && Math.abs(piece.x - other.x) <= 1 && Math.abs(piece.z - other.z) <= 1)) {
    return 'Remove the pitched roof before building above it';
  }
  if ((piece.kind === 'roof' || isFloorPiece(piece.kind)) && pieces.some(other =>
    other.x === piece.x && other.z === piece.z
    && ((isFloorPiece(piece.kind) && isFloorPiece(other.kind) && Math.abs(piece.y - other.y) < 0.05)
      || (piece.kind === 'roof' && isFloorPiece(other.kind) && Math.abs(piece.y + FLOOR_HEIGHT - other.y) < 0.05)
      || (isFloorPiece(piece.kind) && other.kind === 'roof' && Math.abs(other.y + FLOOR_HEIGHT - piece.y) < 0.05)))) return 'A floor or roof already occupies this height';
  if ((isLadder(piece.kind) || piece.kind === 'stairs') && slot.some(other => isLadder(other.kind) || other.kind === 'stairs')) {
    return 'Remove the stairs or ladder first';
  }
  if (isDoor(piece.kind) && !slot.some(other => other.kind === 'doorframe')) return 'Build a door frame first';
  if (isWindow(piece.kind) && !slot.some(other => other.kind === 'windowframe')) return 'Build a window frame first';
  if (slot.some(other => {
    if ((isFurniture(piece.kind) && (isFurniture(other.kind) || isLadder(other.kind) || other.kind === 'stairs'))
      || (isFurniture(other.kind) && (isLadder(piece.kind) || piece.kind === 'stairs'))) return true;
    if (isGate(piece.kind) || isGate(other.kind)) return isEdgePiece(piece.kind) && isEdgePiece(other.kind);
    if (isDoor(piece.kind) || isDoor(other.kind) || isWindow(piece.kind) || isWindow(other.kind)) {
      return (isDoor(piece.kind) && isDoor(other.kind)) || (isWindow(piece.kind) && isWindow(other.kind));
    }
    if (isEdgePiece(piece.kind) && isEdgePiece(other.kind)) return true;
    if ((isPost(piece.kind) && isPost(other.kind)) || (isBeam(piece.kind) && isBeam(other.kind))) return true;
    return piece.kind === other.kind;
  })) return 'That slot is occupied';
  if (!canAfford(inventory, pieceCosts[piece.kind])) return 'Not enough resources';
  const iron = pieceIronCost(piece.kind);
  if (iron && (!metals || metals.iron < iron)) return `Need ${iron} iron ingots`;
  return null;
}

export function addPiece(piece: StructuralPiece, pieces: StructuralPiece[], inventory: Inventory, metals?: { iron: number }) {
  if (pieceProblem(piece, pieces, inventory, metals) || !spend(inventory, pieceCosts[piece.kind])) return false;
  if (metals) metals.iron -= pieceIronCost(piece.kind);
  pieces.push(piece);
  return true;
}

export function pieceRemovalProblem(piece: StructuralPiece, pieces: readonly StructuralPiece[]) {
  if (piece.kind === 'doorframe' && pieces.some(other => isDoor(other.kind) && sameSlot(piece, other))) {
    return 'Remove the door before its frame';
  }
  if (piece.kind === 'windowframe' && pieces.some(other => isWindow(other.kind) && sameSlot(piece, other))) {
    return 'Remove the glass before its frame';
  }
  return null;
}

export function removePiece(id: string, pieces: StructuralPiece[], inventory: Inventory, metals?: { iron: number }, minerals?: { clay: number }) {
  const index = pieces.findIndex(piece => piece.id === id);
  if (index < 0) return false;
  const piece = pieces[index];
  if ((pieceIronCost(piece.kind) && !metals) || (piece.roofCover === 'clay' && !minerals)) return false;
  if (pieceRemovalProblem(piece, pieces)) return false;
  pieces.splice(index, 1);
  for (const resource of Object.keys(pieceCosts[piece.kind]) as Array<keyof Inventory>) {
    inventory[resource] += Math.floor((pieceCosts[piece.kind][resource] ?? 0) / 2);
  }
  if (metals) metals.iron += Math.floor(pieceIronCost(piece.kind) / 2);
  if (minerals && piece.roofCover === 'clay') minerals.clay++;
  return true;
}

export function pieceBlocks(piece: StructuralPiece, x: number, y: number, z: number, radius = 0.3) {
  if (isGate(piece.kind) && piece.open) return pieceBlocks(gateOpenLeaf(piece), x, y, z, radius);
  if (isDoor(piece.kind) && piece.open) return pieceBlocks(doorOpenLeaf(piece), x, y, z, radius);
  if (hatchLidBlocks(piece, x, y, z, radius)) return true;
  if (isPost(piece.kind)) return y + 1.5 > piece.y && y < piece.y + FLOOR_HEIGHT
    && Math.abs(x - piece.x) < 0.12 + radius && Math.abs(z - piece.z) < 0.12 + radius;
  if (isBeam(piece.kind)) {
    const along = piece.rotation === 0 ? x - piece.x : z - piece.z;
    const across = piece.rotation === 0 ? z - piece.z : x - piece.x;
    return y + 1.5 > piece.y + FLOOR_HEIGHT - 0.24 && y < piece.y + FLOOR_HEIGHT
      && Math.abs(along) < 1 + radius && Math.abs(across) < 0.12 + radius;
  }
  if (isLadder(piece.kind)) {
    const local = pieceLocal(piece, x, z);
    return y + 1.5 > piece.y && y < piece.y + 2.58 - 1e-5
      && Math.abs(local.x) < 0.35 + radius && Math.abs(local.z - 0.78) < 0.05 + radius;
  }
  if (!isEdgePiece(piece.kind) || (isSwingingEdge(piece.kind) && piece.open) || y + 1.5 <= piece.y || y >= piece.y + edgeHeight(piece.kind)) return false;
  const along = piece.rotation === 0 ? x - piece.x : z - piece.z;
  const across = piece.rotation === 0 ? z - piece.z : x - piece.x;
  if (Math.abs(across) >= 0.1 + radius || Math.abs(along) >= (isDoor(piece.kind) ? DOOR_HALF_WIDTH : 1) + radius) return false;
  if (piece.kind === 'doorframe') return Math.abs(along) > 0.65 - radius;
  return true;
}

export function hatchLidBlocks(piece: StructuralPiece, x: number, y: number, z: number, radius = 0.3) {
  const local = pieceLocal(piece, x, z);
  return piece.kind === 'hatch' && piece.open && y + 1.5 > piece.y && y < piece.y + 1.96
    && Math.abs(local.x) < 0.98 + radius && Math.abs(local.z + 0.98) < 0.09 + radius;
}

export function floorSurface(pieces: readonly StructuralPiece[], x: number, z: number, y: number, ground: number, radius = 0) {
  let surface = ground;
  for (const piece of pieces) {
    if ((!isFloorPiece(piece.kind) && piece.kind !== 'stairs') || (piece.kind === 'hatch' && piece.open)
      || Math.abs(x - piece.x) > 1 + radius || Math.abs(z - piece.z) > 1 + radius) continue;
    const along = piece.rotation === 0 ? z - piece.z : piece.rotation === 1 ? x - piece.x
      : piece.rotation === 2 ? piece.z - z : piece.x - x;
    const rise = piece.kind === 'stairs' ? Math.max(0, Math.min(1, (along + 1) / 2)) * FLOOR_HEIGHT : 0;
    const top = piece.y + 0.18 + rise;
    if (top <= y + 0.55 && top > surface) surface = top;
  }
  return surface;
}

export function hatchBlocksBody(piece: StructuralPiece, x: number, y: number, z: number, height = 1.65) {
  return piece.kind === 'hatch' && !piece.open && Math.abs(x - piece.x) < 0.98 && Math.abs(z - piece.z) < 0.98
    && y < piece.y + 0.18 - 1e-5 && y + height > piece.y;
}

export function hatchCeiling(pieces: readonly StructuralPiece[], x: number, z: number, fromY: number, toY: number, height = 1.65) {
  if (toY <= fromY) return undefined;
  return pieces.filter(piece => piece.kind === 'hatch' && !piece.open
    && Math.abs(x - piece.x) < 0.98 && Math.abs(z - piece.z) < 0.98
    && fromY + height <= piece.y && toY + height > piece.y)
    .reduce<number | undefined>((lowest, piece) => lowest === undefined ? piece.y - height : Math.min(lowest, piece.y - height), undefined);
}

type PlayerPosition = { x: number; y: number; z: number };
const floorBodyRadius = 0.3;

function isSolidFloor(piece: StructuralPiece) {
  return piece.kind === 'floor' || piece.kind === 'stoneFloor';
}

/** Projected player capsule against the horizontal floor slab, not roof geometry. */
export function floorBlocksBody(piece: StructuralPiece, position: PlayerPosition, height = 1.65) {
  return isSolidFloor(piece) && Math.abs(position.x - piece.x) < 0.98 + floorBodyRadius
    && Math.abs(position.z - piece.z) < 0.98 + floorBodyRadius
    && position.y < piece.y + 0.18 - 1e-6 && position.y + height > piece.y + 1e-6;
}

export function workerFloorBlocksMove(pieces: readonly StructuralPiece[], from: PlayerPosition, to: PlayerPosition) {
  return pieces.some(piece => {
    if ((!isFloorPiece(piece.kind) && piece.kind !== 'stairs')
      || piece.y >= to.y + 1.8 || piece.y + FLOOR_HEIGHT <= to.y) return false;
    if ((piece.kind === 'floor' || piece.kind === 'stoneFloor') && to.y >= piece.y + 0.18 - 1e-6) return false;
    const depth = (position: PlayerPosition) => Math.min(
      1.35 - Math.abs(position.x - piece.x), 1.35 - Math.abs(position.z - piece.z));
    const toDepth = depth(to);
    if (toDepth <= 0) return false;
    if (piece.y >= from.y + 1.8 || piece.y + FLOOR_HEIGHT <= from.y) return true;
    const fromDepth = depth(from);
    return fromDepth <= 0 || toDepth > fromDepth + 1e-6;
  });
}

/**
 * The top of an existing stair meets the edge of the next cell's floor.
 * The capsule can overlap that edge while its feet follow the actual stair;
 * this does not permit crossing a floor above the stair's own cell.
 */
function stairMeetsFloor(pieces: readonly StructuralPiece[], floor: StructuralPiece, position: PlayerPosition) {
  return pieces.some(stair => {
    if (stair.kind !== 'stairs' || Math.abs(stair.y + FLOOR_HEIGHT - floor.y) > 0.05) return false;
    const dx = stair.rotation === 1 ? 1 : stair.rotation === 3 ? -1 : 0;
    const dz = stair.rotation === 0 ? 1 : stair.rotation === 2 ? -1 : 0;
    if (floor.x !== stair.x + dx * 2 || floor.z !== stair.z + dz * 2) return false;
    const along = (position.x - stair.x) * dx + (position.z - stair.z) * dz;
    const across = (position.x - stair.x) * dz - (position.z - stair.z) * dx;
    const stairTop = stair.y + 0.18 + Math.max(0, Math.min(1, (along + 1) / 2)) * FLOOR_HEIGHT;
    return along >= 0.6 && along <= 1.001 && Math.abs(across) <= 1
      && Math.abs(position.y - stairTop) < 0.06;
  });
}

/** Stop new side or stair-driven entry, but permit an old embedded save to move out. */
export function floorBlocksMove(pieces: readonly StructuralPiece[], from: PlayerPosition, to: PlayerPosition, grounded = false) {
  return pieces.some(piece => {
    if (!isSolidFloor(piece)) return false;
    const within = Math.abs(to.x - piece.x) < 0.98 + floorBodyRadius
      && Math.abs(to.z - piece.z) < 0.98 + floorBodyRadius;
    if (!within) return false;
    // Stepping down past the visible edge is an exit from above, not side entry.
    if (from.y >= piece.y + 0.18 - 1e-6 && to.y < from.y
      && (Math.abs(to.x - piece.x) > 1 || Math.abs(to.z - piece.z) > 1)) return false;
    // A grounded walker can step onto a nearby slab by the existing 0.55 m step limit.
    // Airborne players cannot use this to enter the side of an upper floor.
    if (grounded && from.y >= piece.y + 0.18 - 0.55 && from.y <= piece.y + 0.18 + 1e-6
      && to.y >= from.y - 0.1 && (Math.abs(to.x - piece.x) > 1 || Math.abs(to.z - piece.z) > 1)) return false;
    const crosses = to.y > from.y && from.y + 1.65 <= piece.y + 1e-6
      && to.y + 1.65 > piece.y && from.y < piece.y + 0.18;
    if (!crosses && !floorBlocksBody(piece, to)) return false;
    if (stairMeetsFloor(pieces, piece, to)) return false;
    if (crosses) return true;
    if (!floorBlocksBody(piece, from)) return true;
    const depth = (position: PlayerPosition) => Math.min(
      0.98 + floorBodyRadius - Math.abs(position.x - piece.x),
      0.98 + floorBodyRadius - Math.abs(position.z - piece.z));
    // An old save embedded in a slab may leave, but not move deeper into it.
    return depth(to) >= depth(from) - 1e-6;
  });
}

/** First underside reached by an upward movement; hatch behavior remains unchanged. */
export function floorCeiling(pieces: readonly StructuralPiece[], x: number, z: number, fromY: number, toY: number, height = 1.65) {
  let lowest = hatchCeiling(pieces, x, z, fromY, toY, height);
  if (toY <= fromY) return lowest;
  for (const piece of pieces) {
    const beam = isBeam(piece.kind);
    const halfX = beam && piece.rotation === 1 ? 0.12 : beam ? 1 : 0.98;
    const halfZ = beam && piece.rotation === 0 ? 0.12 : beam ? 1 : 0.98;
    const underside = beam ? piece.y + FLOOR_HEIGHT - 0.24 : piece.y;
    if ((!beam && !isSolidFloor(piece)) || Math.abs(x - piece.x) >= halfX + floorBodyRadius
      || Math.abs(z - piece.z) >= halfZ + floorBodyRadius
      || fromY + height > underside + 1e-6 || toY + height <= underside) continue;
    const ceiling = underside - height;
    if (lowest === undefined || ceiling < lowest) lowest = ceiling;
  }
  return lowest;
}

export function isStructuralPiece(value: unknown): value is StructuralPiece {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const p = value as Record<string, unknown>;
  if (typeof p.id !== 'string' || p.id.length < 1 || p.id.length > 100
    || typeof p.kind !== 'string' || !Object.hasOwn(pieceCosts, p.kind)
    || typeof p.x !== 'number' || !Number.isInteger(p.x) || Math.abs(p.x) > PLANET_WIDTH * 2
    || typeof p.z !== 'number' || !Number.isInteger(p.z) || Math.abs(p.z) > PLANET_WIDTH * 2
    || typeof p.y !== 'number' || !Number.isFinite(p.y) || Math.abs(p.y) > 10000
    || typeof p.level !== 'number' || !Number.isInteger(p.level) || p.level < MIN_BUILD_LEVEL || p.level > MAX_BUILD_LEVEL
    || (p.rotation !== 0 && p.rotation !== 1 && p.rotation !== 2 && p.rotation !== 3)
    || ((isEdgePiece(p.kind as PieceKind) || isBeam(p.kind as PieceKind)) && p.rotation !== 0 && p.rotation !== 1)
    || (!isEdgePiece(p.kind as PieceKind) && p.kind !== 'stairs' && p.kind !== 'hatch'
      && !isBeam(p.kind as PieceKind) && !isLadder(p.kind as PieceKind) && !isFurniture(p.kind as PieceKind)
      && p.kind !== 'wallLight' && p.rotation !== 0) || typeof p.open !== 'boolean'
    || (!isSwingingEdge(p.kind as PieceKind) && p.kind !== 'hatch' && p.open)
    || (p.owner !== undefined && (!isFloorPiece(p.kind as PieceKind) || !isStructureOwner(p.owner)))
    || (p.shelterGuest !== undefined && (!isFloorPiece(p.kind as PieceKind) || p.owner !== 'player'
      || !isShelterGuest(p.shelterGuest)))
    || (p.roofCover !== undefined && (p.kind !== 'roof' || p.roofCover !== 'clay'))
    || (p.damage !== undefined && (typeof p.damage !== 'number' || !Number.isInteger(p.damage) || p.damage < 1 || p.damage >= 100))
    || (p.burning !== undefined && (p.burning !== true || p.damage === undefined
      || !isCombustiblePiece({ kind: p.kind as PieceKind, roofCover: p.roofCover as StructuralPiece['roofCover'] })))
    || (p.automatic !== undefined && (p.kind !== 'roof' || typeof p.automatic !== 'boolean'))) return false;
  if (p.roofShape !== undefined) {
    if (p.kind !== 'roof' || !p.automatic || typeof p.roofShape !== 'object' || p.roofShape === null || Array.isArray(p.roofShape)) return false;
    const shape = p.roofShape as Record<string, unknown>;
    const heights = shape.heights;
    if ((shape.style !== 'gable' && shape.style !== 'single') || (shape.axis !== 0 && shape.axis !== 1)
      || !Array.isArray(heights) || heights.length !== 3
      || ![0, 1, 2].every(index => typeof heights[index] === 'number' && Number.isFinite(heights[index]) && heights[index] >= 0 && heights[index] <= 1.2)) return false;
  }
  const snapped = snapPiece(p.kind as PieceKind, p.x, p.z, p.rotation);
  return snapped.x === p.x && snapped.z === p.z;
}

export function enclosedCells(pieces: readonly StructuralPiece[], y: number) {
  const walls = pieces.filter(piece => isRoomWall(piece.kind) && Math.abs(piece.y - y) < 0.05);
  if (!walls.length) return [];
  const edges = new Set(walls.map(piece => `${piece.x},${piece.z},${piece.rotation}`));
  const minX = Math.floor(Math.min(...walls.map(piece => piece.x)) / 2) * 2 - 4;
  const maxX = Math.ceil(Math.max(...walls.map(piece => piece.x)) / 2) * 2 + 4;
  const minZ = Math.floor(Math.min(...walls.map(piece => piece.z)) / 2) * 2 - 4;
  const maxZ = Math.ceil(Math.max(...walls.map(piece => piece.z)) / 2) * 2 + 4;
  if ((maxX - minX) * (maxZ - minZ) > 16384) return null;
  const key = (x: number, z: number) => `${x},${z}`;
  const outside = new Set<string>([key(minX, minZ)]);
  const queue = [{ x: minX, z: minZ }];
  for (let i = 0; i < queue.length; i++) {
    const { x, z } = queue[i];
    const neighbors = [
      { x: x + 2, z, edge: `${x + 1},${z},1` },
      { x: x - 2, z, edge: `${x - 1},${z},1` },
      { x, z: z + 2, edge: `${x},${z + 1},0` },
      { x, z: z - 2, edge: `${x},${z - 1},0` },
    ];
    for (const next of neighbors) {
      const id = key(next.x, next.z);
      if (next.x < minX || next.x > maxX || next.z < minZ || next.z > maxZ || edges.has(next.edge) || outside.has(id)) continue;
      outside.add(id);
      queue.push({ x: next.x, z: next.z });
    }
  }
  const enclosed: Array<{ x: number; z: number }> = [];
  for (let x = minX; x <= maxX; x += 2) {
    for (let z = minZ; z <= maxZ; z += 2) if (!outside.has(key(x, z))) enclosed.push({ x, z });
  }
  return enclosed;
}
