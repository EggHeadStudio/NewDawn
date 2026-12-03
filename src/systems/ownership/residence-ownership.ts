import { FLOOR_HEIGHT, type StructuralPiece, type StructureOwner } from '../../construction';
import type { WorkerState } from '../npc/workers';
import {
  indexResidentialShelter, inspectIndexedResidentialShelter, MAX_RESIDENTIAL_CELLS,
  type ResidentialIndex, type ResidentialPosition, type ResidentialShelter,
} from './residential-shelter';

const MAX_PROPERTY_ROOMS = 64;
export const DEFAULT_TRUST = 30;
export const HOME_GIFT_TRUST = 40;

export type HomeRecipient = Pick<WorkerState, 'id' | 'health' | 'grudgeSeconds' | 'trust'> | {
  id: 'taru';
  health?: number;
  grudgeSeconds?: number;
  trust?: number;
};

export interface ResidenceProperty {
  rooms: ResidentialShelter[];
  floorIds: string[];
  secure: boolean;
}

export type ResidenceOwnership =
  | { status: 'complete'; owner: StructureOwner | null; residence: ResidenceProperty }
  | { status: 'not-residence'; reason: string }
  | { status: 'unavailable'; reason: string }
  | { status: 'conflict' };

function connectedProperty(
  index: ResidentialIndex, start: ResidentialShelter,
): { status: 'complete'; residence: ResidenceProperty } | { status: 'unavailable'; reason: string } {
  const { byId } = index;
  const rooms = [start];
  const floorIds = new Set(start.floorIds);
  const inspected = new Set<string>();
  const destinations = (room: ResidentialShelter): ResidentialPosition[] => {
    const result: ResidentialPosition[] = [];
    for (const id of room.doorIds) {
      const door = byId.get(id)!;
      if (door.rotation === 0) {
        result.push({ x: door.x, y: room.elevation + 0.18, z: door.z - 1 });
        result.push({ x: door.x, y: room.elevation + 0.18, z: door.z + 1 });
      } else {
        result.push({ x: door.x - 1, y: room.elevation + 0.18, z: door.z });
        result.push({ x: door.x + 1, y: room.elevation + 0.18, z: door.z });
      }
    }
    for (const id of room.floorIds) {
      const floor = byId.get(id)!;
      if (floor.kind === 'hatch') result.push({ x: floor.x, y: floor.y - FLOOR_HEIGHT + 0.18, z: floor.z });
    }
    for (const id of room.coverIds) {
      const cover = byId.get(id)!;
      if (cover.kind === 'hatch') result.push({ x: cover.x, y: cover.y + 0.18, z: cover.z });
    }
    return result;
  };
  for (let i = 0; i < rooms.length; i++) {
    for (const position of destinations(rooms[i])) {
      const key = `${position.x},${position.y},${position.z}`;
      if (inspected.has(key)) continue;
      inspected.add(key);
      const found = inspectIndexedResidentialShelter(index, position);
      if (found.status === 'unavailable') return found;
      if (found.status !== 'complete' || found.residence.floorIds.some(id => floorIds.has(id))) continue;
      if (rooms.length >= MAX_PROPERTY_ROOMS || floorIds.size + found.residence.floorIds.length > MAX_RESIDENTIAL_CELLS) {
        return { status: 'unavailable', reason: 'too-large' };
      }
      rooms.push(found.residence);
      found.residence.floorIds.forEach(id => floorIds.add(id));
    }
  }

  const contains = (x: number, z: number, y: number) => rooms.some(room =>
    Math.abs(room.elevation - y) < 0.05 && room.cells.some(cell => cell.x === x && cell.z === z));
  const coverIds = new Set(rooms.flatMap(room => room.coverIds));
  let secure = true;
  for (const room of rooms) {
    for (const id of room.doorIds) {
      const door = byId.get(id)!;
      if (!door.open) continue;
      const internal = door.rotation === 0
        ? contains(door.x, door.z - 1, room.elevation) && contains(door.x, door.z + 1, room.elevation)
        : contains(door.x - 1, door.z, room.elevation) && contains(door.x + 1, door.z, room.elevation);
      if (!internal) secure = false;
    }
    for (const id of [...room.floorIds, ...room.coverIds]) {
      const hatch = byId.get(id)!;
      if (hatch.kind === 'hatch' && hatch.open && (!floorIds.has(id) || !coverIds.has(id))) secure = false;
    }
  }
  return { status: 'complete', residence: { rooms, floorIds: [...floorIds].sort(), secure } };
}

export function inspectResidenceOwnership(
  pieces: readonly StructuralPiece[], position: ResidentialPosition,
): ResidenceOwnership {
  const indexed = indexResidentialShelter(pieces);
  if (indexed.status !== 'ready') return indexed;
  return inspectIndexedResidenceOwnership(indexed.index, position);
}

export function inspectIndexedResidenceOwnership(index: ResidentialIndex, position: ResidentialPosition): ResidenceOwnership {
  const first = inspectIndexedResidentialShelter(index, position);
  if (first.status !== 'complete') return first;
  const property = connectedProperty(index, first.residence);
  if (property.status !== 'complete') return property;
  const owners = new Set(property.residence.floorIds.map(id => index.byId.get(id)!.owner)
    .filter((owner): owner is StructureOwner => owner !== undefined));
  if (owners.size > 1) return { status: 'conflict' };
  return { status: 'complete', owner: owners.values().next().value ?? null, residence: property.residence };
}

function assignOwner(pieces: StructuralPiece[], property: ResidenceProperty, owner: StructureOwner) {
  const floors = new Set(property.floorIds);
  for (const piece of pieces) if (floors.has(piece.id)) {
    piece.owner = owner;
    if (owner !== 'player') delete piece.shelterGuest;
  }
}

export function reconcileResidenceOwnership(pieces: StructuralPiece[], position: ResidentialPosition) {
  const found = inspectResidenceOwnership(pieces, position);
  if (found.status !== 'complete' || found.owner === null) return found;
  assignOwner(pieces, found.residence, found.owner);
  return found;
}

export function claimResidence(pieces: StructuralPiece[], position: ResidentialPosition) {
  const found = inspectResidenceOwnership(pieces, position);
  if (found.status !== 'complete') return found;
  if (found.owner !== null && found.owner !== 'vacant') {
    return { status: found.owner === 'player' ? 'already-owned' : 'owned-by-someone-else' } as const;
  }
  assignOwner(pieces, found.residence, 'player');
  return { status: 'claimed', residence: found.residence } as const;
}

export function giftResidence(
  pieces: StructuralPiece[], player: ResidentialPosition, recipient: HomeRecipient, position: ResidentialPosition,
  admission?: { canSettle?(workerId: string, point: { x: number; z: number }): boolean },
) {
  const indexed = indexResidentialShelter(pieces);
  if (indexed.status !== 'ready') return indexed;
  const found = inspectIndexedResidenceOwnership(indexed.index, player);
  if (found.status !== 'complete') return found;
  if (found.owner !== 'player') return { status: 'not-player-owned' } as const;
  if ((recipient.health ?? 100) <= 0 || (recipient.grudgeSeconds ?? 0) > 0) return { status: 'recipient-refused' } as const;
  const target = inspectIndexedResidentialShelter(indexed.index, position);
  if (target.status !== 'complete' || !target.residence.floorIds.some(id => found.residence.floorIds.includes(id))) {
    return { status: 'recipient-not-inside' } as const;
  }
  if (admission?.canSettle && !admission.canSettle(recipient.id, position)) return { status: 'admission-refused' } as const;
  assignOwner(pieces, found.residence, recipient.id);
  recipient.trust = Math.min(100, (recipient.trust ?? DEFAULT_TRUST) + HOME_GIFT_TRUST);
  return { status: 'gifted', residence: found.residence, trust: recipient.trust } as const;
}

export function vacateDeadOwner(pieces: StructuralPiece[], person: HomeRecipient) {
  if ((person.health ?? 100) > 0) return false;
  let changed = false;
  for (const piece of pieces) {
    if (piece.owner !== person.id) continue;
    piece.owner = 'vacant';
    changed = true;
  }
  return changed;
}
