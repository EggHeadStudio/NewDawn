import { isDoor, pieceOffset, type StructuralPiece } from '../../construction';
import { planetDistanceMeters } from '../../planet';
import type { ResidenceProperty } from '../ownership/residence-ownership';
import type { ResidentialShelter } from '../ownership/residential-shelter';
import type { NpcTaskPoint } from './home-builder';
import type { NpcShelterRouteDependencies } from './shelter-route';
import type { WorkerState } from './workers';

type InteriorEdge = { from: number; to: number; door: StructuralPiece; sign: -1 | 1 };
type Transition = {
  id: string;
  goal: string;
  purpose: 'rest' | 'exit';
  phase: 'approach' | 'cross' | 'clear';
  before: NpcTaskPoint;
  passage: NpcTaskPoint;
  after: NpcTaskPoint;
  close: boolean;
};

function roomAt(rooms: readonly ResidentialShelter[], point: NpcTaskPoint) {
  return rooms.findIndex(room => Math.abs(room.elevation - point.y) < 0.35
    && room.cells.some(cell => Math.abs(cell.x - point.x) < 0.99 && Math.abs(cell.z - point.z) < 0.99));
}

function nextDoor(rooms: readonly ResidentialShelter[], pieces: readonly StructuralPiece[], start: number, goal: number): InteriorEdge | undefined {
  const doors = new Map(pieces.filter(piece => isDoor(piece.kind)).map(piece => [piece.id, piece]));
  const queue = [start];
  const first = new Map<number, InteriorEdge>();
  const visited = new Set(queue);
  const side = (door: StructuralPiece, sign: -1 | 1) => {
    const offset = pieceOffset(door.rotation, 0, sign);
    return { x: door.x + offset.x, y: door.y + 0.18, z: door.z + offset.z };
  };
  for (const from of queue) for (const id of rooms[from].doorIds) {
    const door = doors.get(id);
    if (!door) continue;
    for (const sign of [-1, 1] as const) {
      if (roomAt(rooms, side(door, sign === 1 ? -1 : 1)) !== from) continue;
      const to = roomAt(rooms, side(door, sign));
      if (to < 0 || visited.has(to) || !rooms[to].doorIds.includes(id)) continue;
      const edge = first.get(from) ?? { from, to, door, sign };
      if (to === goal) return edge;
      visited.add(to);
      first.set(to, edge);
      queue.push(to);
    }
  }
}

export function createNpcInteriorRoutes(deps: NpcShelterRouteDependencies) {
  const transitions = new Map<string, Transition>();
  const reached = (a: NpcTaskPoint, b: NpcTaskPoint, distance: number) =>
    planetDistanceMeters(a, b) < distance && Math.abs(a.y - b.y) < 0.5;

  function waypoint(worker: WorkerState, property: ResidenceProperty, position: NpcTaskPoint, target: NpcTaskPoint, purpose: Transition['purpose']): NpcTaskPoint | null {
    const { rooms } = property;
    const goal = roomAt(rooms, target);
    if (goal < 0) { transitions.delete(worker.id); return null; }
    // Let the shared spatial planner select explicit ascent links. Returning
    // the actor's current position here used to turn upstairs goals into rest.
    if (Math.abs(position.y - target.y) > 0.5) { transitions.delete(worker.id); return null; }
    let transition = transitions.get(worker.id);
    const pieces = deps.structures();
    if (transition && (transition.goal !== rooms[goal].anchorId || transition.purpose !== purpose
      || rooms.filter(room => room.doorIds.includes(transition!.id)).length !== 2)) {
      transitions.delete(worker.id);
      transition = undefined;
    }
    if (!transition) {
      const start = roomAt(rooms, position);
      if (start < 0 || start === goal) return null;
      const edge = nextDoor(rooms, pieces, start, goal);
      if (!edge) return position;
      const { door, sign, from, to } = edge;
      const point = (forward: number) => {
        const offset = pieceOffset(door.rotation, 0, forward * sign);
        return { x: door.x + offset.x, y: door.y + 0.18, z: door.z + offset.z };
      };
      const passage = point(0.65);
      const stance = (room: ResidentialShelter, toward: NpcTaskPoint) => room.cells
        .flatMap(cell => [-0.5, 0, 0.5].flatMap(dx => [-0.5, 0, 0.5].map(dz => ({ x: cell.x + dx, y: room.elevation + 0.18, z: cell.z + dz }))))
        .filter(candidate => planetDistanceMeters(candidate, door) < 2.25)
        .sort((a, b) => planetDistanceMeters(a, toward) - planetDistanceMeters(b, toward))
        .find(candidate => deps.canOccupy(worker, candidate) && deps.swingClear(worker, door, candidate));
      const before = stance(rooms[from], point(-0.9)), after = stance(rooms[to], point(1.0));
      if (!before || !after || !deps.canOccupy(worker, passage)) return position;
      transition = { id: door.id, goal: rooms[goal].anchorId, purpose, phase: 'approach', before, passage, after, close: !door.open };
      transitions.set(worker.id, transition);
    }
    const door = pieces.find(piece => piece.id === transition!.id && isDoor(piece.kind));
    if (!door) { transitions.delete(worker.id); return position; }
    if (transition.phase === 'approach') {
      if (!reached(position, transition.before, 0.25)) return transition.before;
      if (!door.open) {
        if (!deps.canOperate(worker, door) || !deps.swingClear(worker, door)) return transition.before;
        door.open = true;
        deps.changed();
      }
      transition.phase = 'cross';
    }
    if (transition.phase === 'cross') {
      if (!door.open) { transition.phase = 'approach'; return transition.before; }
      if (!reached(position, transition.passage, 0.17)) return transition.passage;
      transition.phase = 'clear';
    }
    if (!reached(position, transition.after, 0.25)) return transition.after;
    if (transition.close && door.open) {
      if (!deps.canOperate(worker, door) || !deps.swingClear(worker, door)) return transition.after;
      door.open = false;
      deps.changed();
    }
    transitions.delete(worker.id);
    return waypoint(worker, property, position, target, purpose);
  }
  return { waypoint, pending: (id: string) => transitions.has(id), forget: (id: string) => transitions.delete(id), reset: () => transitions.clear() };
}
