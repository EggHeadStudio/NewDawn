import { isDoor, isFloorPiece, pieceOffset, type StructuralPiece } from '../../construction';
import { planetDistanceMeters } from '../../planet';
import { inspectResidenceOwnership, type ResidenceProperty } from '../ownership/residence-ownership';
import type { NpcTaskPoint } from './home-builder';
import { createNpcInteriorRoutes } from './interior-route';
import type { WorkerState } from './workers';

interface ShelterRoute {
  target: NpcTaskPoint;
  doorId: string;
  outside: NpcTaskPoint;
  passage: NpcTaskPoint;
  inside: NpcTaskPoint;
  phase: 'approach' | 'cross' | 'enter' | 'close' | 'rest' | 'align-exit' | 'exit';
}
export interface NpcShelterRouteDependencies {
  structures(): StructuralPiece[];
  position(worker: WorkerState): NpcTaskPoint | null;
  canOccupy(worker: WorkerState, point: NpcTaskPoint): boolean;
  canOperate(worker: WorkerState, door: StructuralPiece): boolean;
  swingClear(worker: WorkerState, door: StructuralPiece, workerAt?: NpcTaskPoint): boolean;
  changed(): void;
}

/** Small local entrance protocol, not global pathfinding or authorization by proximity. */
export function createNpcShelterRoutes(deps: NpcShelterRouteDependencies) {
  const routes = new Map<string, ShelterRoute>();
  const interior = createNpcInteriorRoutes(deps);
  const reached = (a: NpcTaskPoint, b: NpcTaskPoint, distance = 0.3) =>
    planetDistanceMeters(a, b) < distance && Math.abs(a.y - b.y) < 0.5;
  const contains = (property: ResidenceProperty, point: NpcTaskPoint) => property.rooms.some(room =>
    Math.abs(room.elevation - point.y) < 0.35 && room.cells.some(cell => cell.floored && cell.covered
      && Math.abs(cell.x - point.x) <= 0.7 && Math.abs(cell.z - point.z) <= 0.7));

  function inspect(worker: WorkerState, target: NpcTaskPoint, leaving = false) {
    const pieces = deps.structures();
    const found = inspectResidenceOwnership(pieces, target);
    if (found.status !== 'complete') return null;
    const authorized = found.owner === worker.id || (found.owner === 'player'
      && (leaving || worker.order !== 'follow') && found.residence.floorIds.some(id =>
        pieces.find(piece => piece.id === id)?.shelterGuest?.workerId === worker.id));
    return authorized ? found.residence : null;
  }

  function start(worker: WorkerState, target: NpcTaskPoint, position: NpcTaskPoint, leaving = false): ShelterRoute | null {
    const property = inspect(worker, target, leaving);
    if (!property) return null;
    const pieces = deps.structures();
    const cells = property.rooms.flatMap(room => room.cells.map(cell => ({ ...cell, y: room.elevation, room })));
    const doors = [...new Set(property.rooms.flatMap(room => room.doorIds))]
      .map(id => pieces.find(piece => piece.id === id)!).filter(piece => piece && isDoor(piece.kind));
    const candidates: ShelterRoute[] = [];
    for (const door of doors) for (const insideSign of [-1, 1]) {
      const offset = pieceOffset(door.rotation, 0, insideSign);
      const insideCell = cells.find(cell => cell.x === door.x + offset.x && cell.z === door.z + offset.z
        && Math.abs(cell.y - door.y) < 0.05);
      const outsideCell = cells.find(cell => cell.x === door.x - offset.x && cell.z === door.z - offset.z
        && Math.abs(cell.y - door.y) < 0.05);
      if (!insideCell || outsideCell) continue;
      const outer = pieceOffset(door.rotation, 0, -insideSign * 1.9);
      const outside = { x: door.x + outer.x, y: door.y + 0.18, z: door.z + outer.z };
      const passage = { x: door.x + offset.x * 0.8, y: door.y + 0.18, z: door.z + offset.z * 0.8 };
      if (!deps.canOccupy(worker, outside) || !deps.canOccupy(worker, passage)) continue;
      // Move clear of the swept leaf *inside* the room before closing.
      const insideCandidates = insideCell.room.cells.flatMap(cell => [-0.5, 0, 0.5].flatMap(dx => [-0.5, 0, 0.5].map(dz => ({
        x: cell.x + dx, y: insideCell.room.elevation + 0.18, z: cell.z + dz,
      })))).filter(point => planetDistanceMeters(point, door) < 2.5 && deps.canOccupy(worker, point)
        && deps.swingClear(worker, door, point));
      insideCandidates.sort((a, b) => planetDistanceMeters(a, target) - planetDistanceMeters(b, target));
      const inside = insideCandidates[0];
      if (!inside) continue;
      candidates.push({ target, doorId: door.id, outside, passage, inside, phase: contains(property, position) ? 'close' : 'approach' });
    }
    candidates.sort((a, b) => {
      // Secure an already open entrance before opening yet another one.
      const openPriority = leaving ? 0 : Number(Boolean(pieces.find(piece => piece.id === b.doorId)?.open))
        - Number(Boolean(pieces.find(piece => piece.id === a.doorId)?.open));
      return openPriority || planetDistanceMeters(position, a.outside) - planetDistanceMeters(position, b.outside);
    });
    return candidates[0] ?? null;
  }

  function destination(worker: WorkerState, proposed: NpcTaskPoint | null): NpcTaskPoint | null {
    const position = deps.position(worker);
    if (!position || (worker.health ?? 100) <= 0 || (worker.grudgeSeconds ?? 0) > 0) return null;
    let route = routes.get(worker.id);
    if (route && (!inspect(worker, route.target) || (proposed && planetDistanceMeters(proposed, route.target) > 0.5))) {
      routes.delete(worker.id);
      interior.forget(worker.id);
      route = undefined;
    }
    if (!route && proposed) {
      route = start(worker, proposed, position) ?? undefined;
      if (route) routes.set(worker.id, route);
    }
    if (!route) return null;
    const door = deps.structures().find(piece => piece.id === route!.doorId && isDoor(piece.kind));
    if (!door) { routes.delete(worker.id); interior.forget(worker.id); return null; }
    const property = inspect(worker, route.target);
    if (!property) { routes.delete(worker.id); interior.forget(worker.id); return null; }
    if (route.phase === 'approach') {
      if (contains(property, position)) route.phase = 'close';
      else if (!reached(position, route.outside)) return route.outside;
      else if (!door.open) {
        if (!deps.canOperate(worker, door) || !deps.swingClear(worker, door)) return route.outside;
        door.open = true;
        deps.changed();
        route.phase = 'cross';
      } else route.phase = 'cross';
    }
    if (route.phase === 'cross') {
      // Cross on the door's centreline before moving sideways to clear its swing.
      if (!reached(position, route.passage, 0.15)) return route.passage;
      route.phase = 'enter';
    }
    if (route.phase === 'enter' || route.phase === 'close') {
      if (route.phase === 'enter' || door.open || property.rooms.length === 1) {
        const waypoint = interior.waypoint(worker, property, position, route.passage, 'rest');
        if (waypoint) return waypoint;
        if (!reached(position, route.inside)) return route.inside;
      }
      if (door.open) {
        if (!deps.canOperate(worker, door) || !deps.swingClear(worker, door)) return route.inside;
        door.open = false;
        deps.changed();
      }
      route.phase = 'rest';
    }
    // A changed/opened entrance suspends resting until it can be secured again.
    if (route.phase === 'rest' && door.open) { route.phase = 'close'; return route.inside; }
    if (route.phase === 'rest' && !property.secure) {
      const unsecured = start(worker, route.target, position);
      if (unsecured && unsecured.doorId !== door.id
        && deps.structures().find(piece => piece.id === unsecured.doorId)?.open) {
        routes.set(worker.id, unsecured);
        return destination(worker, proposed);
      }
    }
    return interior.waypoint(worker, property, position, route.target, 'rest') ?? route.target;
  }

  function exit(worker: WorkerState, toward?: NpcTaskPoint): NpcTaskPoint | null {
    const position = deps.position(worker);
    if (!position || (worker.health ?? 100) <= 0 || (worker.grudgeSeconds ?? 0) > 0) return null;
    let route = routes.get(worker.id);
    if (!route) {
      const floor = deps.structures().find(piece => isFloorPiece(piece.kind)
        && (piece.owner === worker.id || piece.shelterGuest?.workerId === worker.id)
        && Math.abs(piece.y - position.y) < 0.5 && planetDistanceMeters(piece, position) < 2.2);
      if (!floor) return null;
      route = start(worker, { x: floor.x, y: floor.y + 0.18, z: floor.z }, position, true) ?? undefined;
      if (!route) return null;
      routes.set(worker.id, route);
    }
    const property = inspect(worker, route.target, true);
    const door = deps.structures().find(piece => piece.id === route!.doorId && isDoor(piece.kind));
    if (!property || !door || (toward && contains(property, toward))) {
      routes.delete(worker.id);
      interior.forget(worker.id);
      return null;
    }
    if (route.phase !== 'align-exit' && route.phase !== 'exit') {
      if (!contains(property, position) && !door.open) { routes.delete(worker.id); interior.forget(worker.id); return null; }
      route.phase = contains(property, position) ? 'align-exit' : 'exit';
    }
    if (route.phase === 'align-exit') {
      const waypoint = interior.waypoint(worker, property, position, route.passage, 'exit');
      if (waypoint) return waypoint;
      if (!door.open) {
        if (!deps.canOperate(worker, door) || !deps.swingClear(worker, door)) return route.inside;
        door.open = true;
        deps.changed();
      }
      if (!reached(position, route.passage, 0.15)) return route.passage;
      route.phase = 'exit';
    }
    if (!reached(position, route.outside)) return route.outside;
    if (door.open) {
      if (!deps.canOperate(worker, door) || !deps.swingClear(worker, door)) return route.outside;
      door.open = false;
      deps.changed();
    }
    routes.delete(worker.id);
    interior.forget(worker.id);
    return null;
  }
  /** Ordinary work/follow goals use the same permission and door protocol. */
  function goalWaypoint(worker: WorkerState, target: NpcTaskPoint): NpcTaskPoint | null {
    const position = deps.position(worker);
    if (!position || (worker.health ?? 100) <= 0 || (worker.grudgeSeconds ?? 0) > 0) return null;
    if (Math.abs(position.y - target.y) > 0.5) return null;
    const targetProperty = inspect(worker, target);
    if (targetProperty) {
      // Door centreline positions intentionally are not room interiors. Keep
      // the already authorized transition alive until its clearance phase.
      if (contains(targetProperty, position) || interior.pending(worker.id)) {
        return interior.waypoint(worker, targetProperty, position, target, 'rest');
      }
      return destination(worker, target);
    }
    return exit(worker, target);
  }
  return {
    destination, exit, goalWaypoint,
    pending: (id: string) => {
      const route = routes.get(id);
      return !!route && (route.phase !== 'rest' || interior.pending(id));
    },
    reset() { routes.clear(); interior.reset(); },
  };
}
