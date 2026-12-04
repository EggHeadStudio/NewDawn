import { FLOOR_HEIGHT, floorBlocksMove, floorSurface, hatchBlocksBody, isFloorPiece, isLadder,
  pieceOffset, type StructuralPiece } from '../../construction';
import { LADDER_LANE, LADDER_TOP_EXIT, ladderPassageProblem, ladderPoint, ladderPointBlocked } from '../../ladder';
import { planetDistanceMeters } from '../../planet';
import { createPlacementSupportChecker } from '../construction/support';
import { inspectResidenceOwnership } from '../ownership/residence-ownership';
import type { NpcNavigationLink } from './navigation';

export interface NpcTravelPoint { x: number; y: number; z: number }
export interface NpcVerticalDependencies {
  structures(): readonly StructuralPiece[];
  revision(): number;
  ground(x: number, z: number): number;
  /** Full shared static/dynamic sweep, never includeStatic:false. */
  clear(from: NpcTravelPoint, to: NpcTravelPoint): boolean;
  passage?: { allowed(piece: StructuralPiece): boolean; operate(piece: StructuralPiece, open: boolean): boolean;
    opened?(piece: StructuralPiece): boolean };
}

/** Reuses player ramp/slab, ladder shaft, hatch and structural support rules. */
export function createNpcVerticalLinks(deps: NpcVerticalDependencies) {
  const support = createPlacementSupportChecker();
  function authorized(id: string, floor: StructuralPiece) {
    if (floor.owner === undefined || floor.owner === 'vacant' || floor.owner === id) return true;
    if (floor.owner !== 'player') return false;
    if (floor.shelterGuest?.workerId === id) return true;
    const property = inspectResidenceOwnership(deps.structures(), { ...floor, y: floor.y + 0.18 });
    return property.status === 'complete' && property.owner === 'player'
      && property.residence.floorIds.some(key => deps.structures().find(piece => piece.id === key)?.shelterGuest?.workerId === id);
  }
  function supported(piece: StructuralPiece) {
    return support(piece, deps.structures(), deps.revision(), deps.ground) === null;
  }
  function pointClear(ascent: StructuralPiece, from: NpcTravelPoint, to: NpcTravelPoint) {
    const pieces = deps.structures();
    const count = Math.max(1, Math.ceil(Math.hypot(planetDistanceMeters(from, to), to.y - from.y) / 0.08));
    if (count > 64) return false;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const point = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t };
      const ground = deps.ground(point.x, point.z);
      if (!Number.isFinite(ground) || ground > point.y + 0.25
        || pieces.some(piece => hatchBlocksBody(piece, point.x, point.y, point.z, 1.8))) return false;
      if (isLadder(ascent.kind)) {
        if (ladderPointBlocked(point, pieces, ascent)) return false;
      } else {
        const previous = i ? { x: from.x + (to.x - from.x) * (i - 1) / count,
          y: from.y + (to.y - from.y) * (i - 1) / count, z: from.z + (to.z - from.z) * (i - 1) / count } : point;
        if (floorBlocksMove(pieces, previous, point, true)) return false;
        const expected = floorSurface(pieces, point.x, point.z, point.y, ground);
        if (Math.abs(expected - point.y) > 0.28) return false;
      }
    }
    return deps.clear(from, to);
  }
  function links(person: string, position: NpcTravelPoint, handsFree = true): NpcNavigationLink[] {
    const pieces = deps.structures();
    const ascents = pieces.filter(piece => (piece.kind === 'stairs' || isLadder(piece.kind))
      && planetDistanceMeters(piece, position) < 48).sort((a, b) => planetDistanceMeters(a, position) - planetDistanceMeters(b, position)).slice(0, 12);
    return ascents.flatMap(ascent => {
      if (isLadder(ascent.kind) && !handsFree) return [];
      const topOffset = pieceOffset(ascent.rotation, 0, 2);
      const landing = pieces.find(piece => (piece.kind === 'floor' || piece.kind === 'stoneFloor')
        && piece.x === ascent.x + topOffset.x && piece.z === ascent.z + topOffset.z
        && Math.abs(piece.y - ascent.y - FLOOR_HEIGHT) < 0.05);
      if (!landing) return [];
      const hatch = isLadder(ascent.kind) ? pieces.find(piece => piece.kind === 'hatch'
        && piece.x === ascent.x && piece.z === ascent.z && Math.abs(piece.y - landing.y) < 0.05) : undefined;
      const foundations = pieces.filter(piece => isFloorPiece(piece.kind) && piece.x === ascent.x && piece.z === ascent.z
        && Math.abs(piece.y - ascent.y) < 0.05);
      const points: NpcTravelPoint[] = isLadder(ascent.kind)
        ? Array.from({ length: 25 }, (_, i) => ({ ...ladderPoint(ascent, LADDER_LANE), y: ascent.y + 0.18 + i * FLOOR_HEIGHT / 24 }))
          .concat(Array.from({ length: 8 }, (_, i) => ({ ...ladderPoint(ascent, LADDER_LANE + (LADDER_TOP_EXIT - LADDER_LANE) * (i + 1) / 8),
            y: landing.y + 0.18 })))
        : [-1.1, ...Array.from({ length: 25 }, (_, i) => -1 + i * 2 / 24), 1.1].map(along => {
          const offset = pieceOffset(ascent.rotation, 0, along);
          return { x: ascent.x + offset.x, z: ascent.z + offset.z,
            y: ascent.y + 0.18 + Math.max(0, Math.min(1, (along + 1) / 2)) * FLOOR_HEIGHT };
        });
      if (ascent.kind === 'stairs') {
        const offset = pieceOffset(ascent.rotation, 0, -1.5);
        const point = { x: ascent.x + offset.x, z: ascent.z + offset.z };
        points.unshift({ ...point, y: floorSurface(pieces, point.x, point.z, ascent.y + 0.18, deps.ground(point.x, point.z), 0.35) });
      }
      function allowed() {
        if (!landing) return false;
        const live = deps.structures();
        return live.includes(ascent) && live.includes(landing) && authorized(person, landing)
          && foundations.every(floor => live.includes(floor) && authorized(person, floor) && !(floor.kind === 'hatch' && floor.open))
          && supported(ascent) && supported(landing)
          && (!hatch || (live.includes(hatch) && authorized(person, hatch) && supported(hatch)
            && (!deps.passage || deps.passage.allowed(hatch))))
          && (!isLadder(ascent.kind) || ladderPassageProblem(ascent, live, !deps.passage) === null);
      }
      const swept = () => points.every((point, i) => pointClear(ascent, i ? points[i - 1] : point, point));
      const usable = () => allowed() && (hatch && !hatch.open && deps.passage ? true : swept());
      const makeLink = (id: string, route: NpcTravelPoint[]): NpcNavigationLink => {
        let opened = false;
        return { id, points: route, usable, valid: allowed,
          prepare: () => {
            if (!allowed()) return false;
            if (hatch?.open) opened = deps.passage?.opened?.(hatch) ?? false;
            if (hatch && !hatch.open) {
              if (!deps.passage?.operate(hatch, true)) return false;
              opened = true;
            }
            const clear = swept();
            if (!clear && opened && hatch) deps.passage?.operate(hatch, false);
            return clear;
          },
          finish: () => !opened || !hatch?.open || !!deps.passage?.operate(hatch, false),
        };
      };
      return [
        makeLink(`${ascent.id}:up`, points),
        makeLink(`${ascent.id}:down`, [...points].reverse()),
      ];
    });
  }
  return {
    links,
    /** Recheck a short actual step, including access changes mid-transit. */
    clearStep(link: NpcNavigationLink, from: NpcTravelPoint, to: NpcTravelPoint, recovering = false) {
      const id = link.id.slice(0, link.id.lastIndexOf(':'));
      const ascent = deps.structures().find(piece => piece.id === id);
      return !!ascent && (recovering ? supported(ascent) : (link.valid?.() ?? true)) && pointClear(ascent, from, to);
    },
  };
}
