import type { StructuralPiece } from '../../construction';
import { enemySightBlocked } from '../../enemy-awareness';
import type { SolidBuilding } from '../../physics';
import { planetDistanceMeters } from '../../planet';
import { structureFirePoint } from './spread';

export type BucketState = { load: 'none' | 'empty' | 'water' };
type Point = { x: number; y: number; z: number };
type Fixture = SolidBuilding & { lit?: boolean };

export function quenchNearbyFire(
  bucket: BucketState, from: Point, structures: readonly StructuralPiece[], buildings: readonly Fixture[],
  heightAt: (x: number, z: number) => number,
  brush: { flames(): readonly (Point & { id: string })[]; quench(id: string): boolean } | undefined = undefined,
) {
  if (bucket.load !== 'water') return false;
  const targets = [
    ...structures.filter(piece => piece.burning).map(piece => ({
      point: structureFirePoint(piece), piece, fixture: undefined, quench: () => { delete piece.burning; },
    })),
    ...buildings.filter(fixture => fixture.kind === 'campfire' && fixture.lit).map(fixture => ({
      point: { x: fixture.x, y: fixture.y + 0.53, z: fixture.z }, piece: undefined, fixture,
      quench: () => { fixture.lit = false; },
    })),
    ...((brush?.flames() ?? []).map(point => ({
      point, piece: undefined, fixture: undefined, quench: () => { brush?.quench(point.id); },
    }))),
  ].map(target => ({ ...target, distance: Math.hypot(planetDistanceMeters(from, target.point), from.y - target.point.y) }))
    .filter(target => target.distance < 2.5).sort((a, b) => a.distance - b.distance);
  const visible = targets.find(target => !enemySightBlocked(from, target.point,
    structures.filter(piece => piece !== target.piece), buildings.filter(building => building !== target.fixture), heightAt));
  if (!visible) return false;
  visible.quench();
  bucket.load = 'empty';
  return true;
}
