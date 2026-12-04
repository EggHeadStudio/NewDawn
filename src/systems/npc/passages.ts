import { isDoor, pieceOffset, type StructuralPiece } from '../../construction';
import { planetDistanceMeters } from '../../planet';
import type { NpcNavigationLink } from './navigation';
import type { NpcTravelPoint } from './vertical-links';
import type { WorkerState } from './workers';

/** Live session operations; mutations must refresh the construction lifecycle. */
export interface NpcPassageOperations {
  allowed(worker: WorkerState, piece: StructuralPiece): boolean;
  operate(worker: WorkerState, piece: StructuralPiece, open: boolean): boolean;
  stance(worker: WorkerState, piece: StructuralPiece, point: NpcTravelPoint): boolean;
}

/** Doors are graph edges, so a single search can combine rooms and ascents. */
export function npcDoorLinks(worker: WorkerState, position: NpcTravelPoint, pieces: readonly StructuralPiece[],
  operations: NpcPassageOperations, clear: (from: NpcTravelPoint, to: NpcTravelPoint) => boolean,
  surface: (x: number, z: number, y: number) => number = (_x, _z, y) => y): NpcNavigationLink[] {
  return pieces.filter(piece => isDoor(piece.kind) && planetDistanceMeters(position, piece) < 48)
    .sort((a, b) => planetDistanceMeters(position, a) - planetDistanceMeters(position, b)).slice(0, 24)
    .flatMap(door => ([-1, 1] as const).flatMap(sign => {
      const point = (along: number, across = 0): NpcTravelPoint => {
        const offset = pieceOffset(door.rotation, across, along * sign);
        const x = door.x + offset.x, z = door.z + offset.z;
        return { x, y: surface(x, z, door.y + 0.18), z };
      };
      // Positive local Z is outside the swept quarter-circle. On the other
      // side, stand beyond the hinge so the actor cannot block its own swing.
      const stance = (side: number) => [1.15, 1.9].flatMap(along => [0, -0.75, 0.75].map(across => point(side * along, across)))
        .find(candidate => operations.stance(worker, door, candidate));
      const before = stance(-1), after = stance(1);
      if (!before || !after) return [];
      const points = [before, point(-0.65), point(0.65), after];
      let opened = false;
      const valid = () => pieces.includes(door) && operations.allowed(worker, door);
      return [{
        id: `door:${door.id}:${sign}`, points, valid,
        usable: () => valid() && operations.stance(worker, door, before) && operations.stance(worker, door, after),
        prepare: () => {
          if (!valid()) return false;
          if (door.open) opened = worker.navigationPassage?.id === door.id;
          else {
            opened = operations.operate(worker, door, true);
            if (!opened) return false;
          }
          const swept = points.every((point, i) => clear(i ? points[i - 1] : point, point));
          if (!swept && opened) operations.operate(worker, door, false);
          return swept;
        },
        clearStep: (from: NpcTravelPoint, to: NpcTravelPoint, recovering = false) =>
          (recovering || valid()) && door.open && clear(from, to),
        finish: () => !opened || !door.open || operations.operate(worker, door, false),
      }];
    }));
}
