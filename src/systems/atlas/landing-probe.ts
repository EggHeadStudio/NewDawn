import type { Object3D } from 'three';
import type { LandingProbe } from '../../atlas-landing';
import {
  FLOOR_HEIGHT, floorBlocksBody, floorSurface, hatchBlocksBody, isFloorPiece, isLadder, pieceBlocks,
  type StructuralPiece,
} from '../../construction';
import { geographicDistanceMeters, moveGeographic, type GeographicPosition } from '../../geography';
import {
  geographicToPlanetPosition, nearestPlanetPosition, planetCoordinates, planetDistanceMeters,
  planetPositionToGeographic,
} from '../../planet';
import { STATION_RADIUS, type ServiceStation } from '../../service-station';
import type { WildlifeCollision } from '../../wildlife-collision';
import type { World } from '../../world';

export interface AtlasLandingDependencies {
  readonly world: Pick<World, 'heightAt'>;
  readonly player: Pick<Object3D, 'position'>;
  readonly structures: readonly StructuralPiece[];
  readonly serviceStation: Pick<ServiceStation, 'x' | 'z'> | null;
  readonly vehicle: Pick<Object3D, 'position'>;
  readonly npc: Pick<Object3D, 'position'>;
  readonly wildlifeCollision: Pick<WildlifeCollision, 'moveBody'>;
  readonly waterLevel: number;
  readonly surfaceSwimY: number;
  workerEntries(): readonly { actor: Pick<Object3D, 'position'>; state: { health?: number } }[];
}

export function createAtlasLandingProbe(deps: AtlasLandingDependencies) {
  return (destination: GeographicPosition, returning: boolean) => {
    const nearbyPieces = deps.structures.filter(piece =>
      geographicDistanceMeters(destination, planetPositionToGeographic(piece.x, piece.z)) <= 15);
    return (position: GeographicPosition): LandingProbe => {
      const raw = geographicToPlanetPosition(position.latitude, position.longitude);
      const point = nearestPlanetPosition(raw.x, raw.z, deps.player.position.x, deps.player.position.z);
      const ground = deps.world.heightAt(point.x, point.z);
      if (!Number.isFinite(ground)) return { status: 'unavailable' };
      const projectedPieces = nearbyPieces.map(piece => {
        const projected = nearestPlanetPosition(piece.x, piece.z, point.x, point.z);
        let rotation = piece.rotation;
        if (planetCoordinates(piece.x, piece.z).reflected !== planetCoordinates(projected.x, projected.z).reflected
          && (piece.kind === 'stairs' || piece.kind === 'hatch' || isLadder(piece.kind))) {
          if (rotation === 0) rotation = 2;
          else if (rotation === 2) rotation = 0;
        }
        return { ...piece, ...projected, rotation };
      });
      const referenceY = returning ? destination.altitude : ground;
      const support = floorSurface(projectedPieces, point.x, point.z, referenceY, ground);
      const elevatedReturn = returning && support > ground + 0.1 && Math.abs(support - destination.altitude) < 0.35;
      const water = !elevatedReturn && ground < deps.waterLevel - 1.2;
      const altitude = water ? deps.surfaceSwimY : support;
      const body = { x: point.x, y: altitude, z: point.z };
      if (!water && !elevatedReturn) {
        for (const bearing of [0, 90, 180, 270]) {
          const neighbor = moveGeographic(position, bearing, 0.45);
          const projected = geographicToPlanetPosition(neighbor.latitude, neighbor.longitude);
          const nearby = nearestPlanetPosition(projected.x, projected.z, point.x, point.z);
          const height = deps.world.heightAt(nearby.x, nearby.z);
          if (!Number.isFinite(height)) return { status: 'unavailable' };
          if (Math.abs(height - ground) > 0.8) return { status: 'blocked' };
        }
      }
      if (projectedPieces.some(piece => pieceBlocks(piece, point.x, altitude, point.z, 0.35)
        || hatchBlocksBody(piece, point.x, altitude, point.z, 1.8)
        || floorBlocksBody(piece, body, 1.8)
        || ((isFloorPiece(piece.kind) || piece.kind === 'roof')
          && !(piece.kind === 'hatch' && piece.open)
          && Math.abs(point.x - piece.x) < 1.3 && Math.abs(point.z - piece.z) < 1.3
          && (piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT : piece.y) > altitude + 0.02
          && (piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT : piece.y) < altitude + 1.8))) {
        return { status: 'blocked' };
      }
      if (deps.serviceStation && planetDistanceMeters(deps.serviceStation, point) < STATION_RADIUS + 0.6) {
        return { status: 'blocked' };
      }
      if (planetDistanceMeters(deps.vehicle.position, point) < 2.6
        && Math.abs(deps.vehicle.position.y - altitude) < 2.5) {
        return { status: 'blocked' };
      }
      if ((planetDistanceMeters(deps.npc.position, point) < 0.8 && Math.abs(deps.npc.position.y - altitude) < 1.8)
        || deps.workerEntries().some(({ actor, state }) => (state.health ?? 100) > 0
          && planetDistanceMeters(actor.position, point) < 0.8 && Math.abs(actor.position.y - altitude) < 1.8)) {
        return { status: 'blocked' };
      }
      const pose = { position: { ...point, geographic: position }, bottomY: altitude };
      const collision = deps.wildlifeCollision.moveBody({
        body: { id: 'player', pose, radius: 0.35, height: 1.8 },
        to: pose, dt: 0,
      });
      if (collision.status === 'incomplete') return { status: 'unavailable' };
      if (collision.status !== 'clear') return { status: 'blocked' };
      return { status: 'clear', surface: { altitude, water } };
    };
  };
}
