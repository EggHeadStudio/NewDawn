import type { StructuralPiece } from '../../construction';
import { isWorkerId, type WorkerId, type WorkerState } from '../npc/workers';
import { DEFAULT_TRUST, inspectIndexedResidenceOwnership, type ResidenceProperty } from './residence-ownership';
import { indexResidentialShelter, type ResidentialIndex, type ResidentialPosition } from './residential-shelter';
import { isShelterGuest, SHELTER_STAY_SECONDS, SHELTER_TRUST } from './guest-state';

export type ShelterVisitor = Pick<WorkerState, 'id' | 'health' | 'grudgeSeconds' | 'order' | 'trust'>;
export interface ShelterDestination extends ResidentialPosition {
  floorId: string;
  invitationFloorId?: string;
}

const willing = (person: ShelterVisitor) => (person.health ?? 100) > 0
  && (person.grudgeSeconds ?? 0) <= 0 && person.order !== 'follow';
const positionAt = (floor: StructuralPiece): ResidentialPosition => ({ x: floor.x, y: floor.y + 0.18, z: floor.z });
const inProperty = (property: ResidenceProperty, position: ResidentialPosition) =>
  Number.isFinite(position.x) && Number.isFinite(position.y) && Number.isFinite(position.z)
  && property.rooms.some(room => Math.abs(position.y - (room.elevation + 0.18)) <= 0.3
    && room.cells.some(cell => Math.abs(position.x - cell.x) <= 0.7 && Math.abs(position.z - cell.z) <= 0.7
      && cell.floored && cell.covered));

function prepare(pieces: readonly StructuralPiece[]) {
  const indexed = indexResidentialShelter(pieces);
  const guests = new Map<WorkerId, StructuralPiece[]>();
  for (const piece of pieces) {
    if (!isShelterGuest(piece.shelterGuest)) continue;
    const id = piece.shelterGuest?.workerId;
    if (!id) continue;
    const entries = guests.get(id) ?? [];
    entries.push(piece);
    guests.set(id, entries);
  }
  return { indexed, guests };
}
type GuestIndex = ReturnType<typeof prepare>;

function invitation(index: ResidentialIndex, person: ShelterVisitor, floors: readonly StructuralPiece[]) {
  if (floors.length !== 1) return;
  const floor = floors[0];
  const found = inspectIndexedResidenceOwnership(index, positionAt(floor));
  if (found.status !== 'complete' || found.owner !== 'player' || !found.residence.secure) return;
  // Merging two occupied homes must not silently promise the same space twice.
  if (found.residence.floorIds.filter(id => index.byId.get(id)?.shelterGuest).length !== 1) return;
  return { floor, property: found.residence };
}

/** Mutates a proposal only. The caller must persist it before publishing success. */
export function inviteShelterGuest(
  pieces: StructuralPiece[], hostPosition: ResidentialPosition, person: ShelterVisitor,
) {
  if (!willing(person)) return { status: 'guest-refused' } as const;
  const indexed = indexResidentialShelter(pieces);
  if (indexed.status !== 'ready') return indexed;
  const found = inspectIndexedResidenceOwnership(indexed.index, hostPosition);
  if (found.status !== 'complete') return found;
  if (found.owner !== 'player') return { status: 'not-player-owned' } as const;
  if (!found.residence.secure) return { status: 'unsafe-shelter' } as const;
  if (pieces.some(piece => piece.shelterGuest?.workerId === person.id)) return { status: 'already-invited' } as const;
  if (found.residence.floorIds.some(id => indexed.index.byId.get(id)?.shelterGuest)) return { status: 'shelter-occupied' } as const;
  // Use one stable floor as the persisted reservation; no new global save collection.
  const floor = indexed.index.byId.get(found.residence.floorIds[0])!;
  floor.shelterGuest = { workerId: person.id, shelteredSeconds: 0 };
  return { status: 'invited', floorId: floor.id } as const;
}

/** Pure selection. Caller still checks live terrain, collisions, threats and routes. */
export function invitedShelterDestination(
  pieces: readonly StructuralPiece[], person: ShelterVisitor,
  canOccupy: (position: ResidentialPosition) => boolean,
): ShelterDestination | undefined {
  return indexedDestination(prepare(pieces), person, canOccupy);
}

function indexedDestination(
  prepared: GuestIndex, person: ShelterVisitor, canOccupy: (position: ResidentialPosition) => boolean,
): ShelterDestination | undefined {
  if (!willing(person)) return;
  const { indexed, guests } = prepared;
  if (indexed.status !== 'ready') return;
  const found = invitation(indexed.index, person, guests.get(person.id) ?? []);
  if (!found) return;
  for (const room of found.property.rooms) for (const cell of room.cells) {
    if (!cell.floored || !cell.covered) continue;
    const position = { x: cell.x, y: room.elevation + 0.18, z: cell.z };
    if (canOccupy(position)) return { ...position, floorId: cell.floorId, invitationFloorId: found.floor.id };
  }
}

/** An owned closed home can also be offered as refuge, without changing orders. */
export function safeShelterDestination(
  pieces: readonly StructuralPiece[], person: ShelterVisitor, canOccupy: (position: ResidentialPosition) => boolean,
): ShelterDestination | undefined {
  return indexedSafeDestination(prepare(pieces), person, canOccupy);
}

function indexedSafeDestination(
  prepared: GuestIndex, person: ShelterVisitor, canOccupy: (position: ResidentialPosition) => boolean,
): ShelterDestination | undefined {
  if ((person.health ?? 100) <= 0 || (person.grudgeSeconds ?? 0) > 0) return;
  const { indexed } = prepared;
  if (indexed.status !== 'ready') return;
  const inspected = new Set<string>();
  for (const floor of indexed.index.byId.values()) {
    if (floor.owner !== person.id || inspected.has(floor.id)) continue;
    const found = inspectIndexedResidenceOwnership(indexed.index, positionAt(floor));
    if (found.status !== 'complete') continue;
    found.residence.floorIds.forEach(id => inspected.add(id));
    if (found.owner !== person.id || !found.residence.secure) continue;
    for (const room of found.residence.rooms) for (const cell of room.cells) {
      const position = { x: cell.x, y: room.elevation + 0.18, z: cell.z };
      if (cell.floored && cell.covered && canOccupy(position)) {
        return { ...position, floorId: cell.floorId };
      }
    }
  }
  return indexedDestination(prepared, person, canOccupy);
}

/**
 * Fixed-step active time only (<=1 s); no offline/fast-forward credit. Requires a
 * verified safe actor inside the closed home at night AND the following dawn.
 * Completion raises trust to the existing recruitment threshold, never recruits
 * or supplies food/materials. Persist structures and actor trust in one snapshot.
 */
export function advanceShelterGuestStay(
  pieces: StructuralPiece[], person: ShelterVisitor, position: ResidentialPosition,
  clock: { day: number; minute: number }, dt: number, safe: boolean,
) {
  return advanceIndexedStay(prepare(pieces), person, position, clock, dt, safe);
}

function advanceIndexedStay(
  prepared: GuestIndex, person: ShelterVisitor, position: ResidentialPosition,
  clock: { day: number; minute: number }, dt: number, safe: boolean,
) {
  if (!Number.isFinite(dt) || dt < 0 || dt > 1 || !Number.isSafeInteger(clock.day) || clock.day < 1
    || !Number.isFinite(clock.minute) || clock.minute < 0 || clock.minute >= 1440) {
    throw new RangeError('Guest stays require a valid calendar and fixed active step');
  }
  const floors = prepared.guests.get(person.id) ?? [];
  if (floors.length !== 1) {
    let changed = false;
    for (const floor of floors) {
      const guest = floor.shelterGuest!;
      if (!guest.welcomed && (guest.shelteredSeconds !== 0 || guest.night !== undefined)) {
        guest.shelteredSeconds = 0; delete guest.night; changed = true;
      }
    }
    return { changed, welcomed: false };
  }
  const guest = floors[0].shelterGuest!;
  if (guest.welcomed) return { changed: false, welcomed: false };
  const before = JSON.stringify(guest);
  const { indexed } = prepared;
  const found = indexed.status === 'ready' && willing(person) && safe ? invitation(indexed.index, person, floors) : undefined;
  if (!found || !inProperty(found.property, position)) {
    guest.shelteredSeconds = 0;
    delete guest.night;
  } else if (clock.minute >= 1200 || clock.minute < 360) {
    const night = clock.minute >= 1200 ? clock.day : clock.day - 1;
    if (guest.night !== night) { guest.shelteredSeconds = 0; guest.night = night; }
    guest.shelteredSeconds = Math.min(SHELTER_STAY_SECONDS, guest.shelteredSeconds + dt);
  } else if (guest.night === clock.day - 1 && guest.shelteredSeconds >= SHELTER_STAY_SECONDS) {
    guest.welcomed = true;
    person.trust = Math.max(person.trust ?? DEFAULT_TRUST, SHELTER_TRUST);
    return { changed: true, welcomed: true };
  } else {
    guest.shelteredSeconds = 0;
    delete guest.night;
  }
  return { changed: before !== JSON.stringify(guest), welcomed: false };
}

interface GuestRuntimeDependencies {
  readonly structures: StructuralPiece[];
  readonly revision?: number;
  visitor(workerId: WorkerId): { person: ShelterVisitor; position: ResidentialPosition; safe: boolean } | undefined;
  /** Must verify finite terrain, body clearance and threats in the active frame. */
  canOccupy(workerId: WorkerId, position: ResidentialPosition): boolean;
}

/** Parent-facing ID API: shared query index per active step; stays tick at 1 Hz. */
export function createShelterGuestRuntime(deps: GuestRuntimeDependencies) {
  let elapsed = 0;
  let cached: GuestIndex | undefined;
  let cachedPieces: StructuralPiece[] | undefined;
  let cachedRevision: number | undefined;
  let cachedLength = -1;
  function current() {
    if (!cached || cachedPieces !== deps.structures || cachedRevision !== deps.revision || cachedLength !== deps.structures.length) {
      cached = prepare(deps.structures);
      cachedPieces = deps.structures;
      cachedRevision = deps.revision;
      cachedLength = deps.structures.length;
    }
    return cached;
  }
  return {
    destinationFor(workerId: string) {
      if (!isWorkerId(workerId)) return;
      const visitor = deps.visitor(workerId);
      if (!visitor || visitor.person.id !== workerId) return;
      return indexedDestination(current(), visitor.person, position => deps.canOccupy(workerId, position));
    },
    safeDestinationFor(workerId: string) {
      if (!isWorkerId(workerId)) return;
      const visitor = deps.visitor(workerId);
      if (!visitor || visitor.person.id !== workerId) return;
      return indexedSafeDestination(current(), visitor.person, position => deps.canOccupy(workerId, position));
    },
    update(dt: number, clock: { day: number; minute: number }) {
      if (!Number.isFinite(dt) || dt < 0 || dt > 1) throw new RangeError('Guest runtime requires fixed active steps');
      cached = undefined; // Includes newly saved invitations and door/ownership changes.
      elapsed += dt;
      if (elapsed < 1 - 1e-8) return { changed: false, welcomed: [] as WorkerId[] };
      elapsed = 0;
      const prepared = current();
      let changed = false;
      const welcomed: WorkerId[] = [];
      for (const [workerId, floors] of prepared.guests) {
        const visitor = deps.visitor(workerId);
        if (!visitor || visitor.person.id !== workerId) {
          // Dead/missing/inactive actors earn nothing and cannot bridge a gap.
          for (const floor of floors) {
            const guest = floor.shelterGuest!;
            if (!guest.welcomed && (guest.shelteredSeconds !== 0 || guest.night !== undefined)) {
              guest.shelteredSeconds = 0; delete guest.night; changed = true;
            }
          }
          continue;
        }
        const result = advanceIndexedStay(prepared, visitor.person, visitor.position, clock, 1, visitor.safe);
        changed ||= result.changed;
        if (result.welcomed) welcomed.push(workerId);
      }
      return { changed, welcomed };
    },
    reset() { elapsed = 0; cached = undefined; },
  };
}
