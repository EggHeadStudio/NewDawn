import { FLOOR_HEIGHT, isCombustiblePiece, isFloorPiece, type StructuralPiece } from '../../construction';
import { enemySightBlocked } from '../../enemy-awareness';
import type { SolidBuilding } from '../../physics';
import { planetDistanceMeters } from '../../planet';
import type { strikeStructure } from '../construction/damage';

type Point = { x: number; y: number; z: number };
type Fixture = SolidBuilding & { lit?: boolean };
export const STRUCTURE_FLAME_LIMIT = 4;
const TICK_SECONDS = 3;
const SPREAD_RADIUS = 1.65;

export function structureFirePoint(piece: StructuralPiece): Point {
  return {
    x: piece.x, z: piece.z,
    y: piece.y + (piece.kind === 'roof' || piece.kind === 'woodBeam' ? FLOOR_HEIGHT : isFloorPiece(piece.kind) ? 0.26 : 0.5),
  };
}

interface FireSpreadDependencies {
  readonly structures: readonly StructuralPiece[];
  readonly buildings: readonly Fixture[];
  playerPosition(): Point;
  heightAt(x: number, z: number): number;
  damage(piece: StructuralPiece, force: number): ReturnType<typeof strikeStructure>;
  unableToBurn(piece: StructuralPiece): void;
}

export function createStructureFire(deps: FireSpreadDependencies) {
  let untilTick = TICK_SECONDS;
  let blocked = new WeakSet<StructuralPiece>();
  return {
    reset() { untilTick = TICK_SECONDS; blocked = new WeakSet(); },
    update(dt: number) {
      untilTick -= dt;
      if (untilTick > 0) return;
      untilTick = TICK_SECONDS;
      const player = deps.playerPosition();
      const local = (point: Point) => planetDistanceMeters(player, point) < 24 && Math.abs(player.y - point.y) < 9;
      const burning = deps.structures.filter(piece => piece.burning && local(piece)).slice(0, STRUCTURE_FLAME_LIMIT);
      const sources = [...burning.map(piece => ({ point: structureFirePoint(piece), piece, fixture: undefined })),
        ...deps.buildings.filter(fixture => fixture.kind === 'campfire' && fixture.lit && local(fixture))
          .slice(0, STRUCTURE_FLAME_LIMIT).map(fixture => ({
            point: { x: fixture.x, y: fixture.y + 0.5, z: fixture.z }, piece: undefined, fixture,
          }))];
      if (!sources.length) return;
      const candidates = burning.length < STRUCTURE_FLAME_LIMIT
        ? deps.structures.filter(piece => !piece.burning && !blocked.has(piece) && isCombustiblePiece(piece) && local(piece)) : [];
      let ignition: StructuralPiece | undefined;
      let closest = SPREAD_RADIUS;
      for (const { point, piece: source, fixture } of sources) {
        for (const piece of candidates) {
          const end = structureFirePoint(piece);
          const distance = Math.hypot(planetDistanceMeters(point, end), point.y - end.y);
          if (distance >= closest) continue;
          if (distance > 0.02 && enemySightBlocked(point, end,
            deps.structures.filter(other => other !== piece && other !== source),
            deps.buildings.filter(other => other !== fixture), deps.heightAt)) continue;
          closest = distance;
          ignition = piece;
        }
      }
      if (ignition) burning.push(ignition);
      for (const piece of burning) {
        if (!deps.structures.includes(piece)) continue;
        piece.burning = true;
        const result = deps.damage(piece, 24);
        if (result.status === 'blocked' || result.status === 'missed') {
          delete piece.burning;
          blocked.add(piece);
          deps.unableToBurn(piece);
        }
      }
    },
  };
}
