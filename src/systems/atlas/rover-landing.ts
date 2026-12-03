import { FLOOR_HEIGHT, isFloorPiece, type StructuralPiece } from '../../construction';
import { geographicDistanceMeters, moveGeographic, type GeographicPosition } from '../../geography';
import { geographicToPlanetPosition, nearestPlanetPosition, planetDistanceMeters, planetPositionToGeographic } from '../../planet';
import { ROVER_DIMENSIONS } from '../../rover';
import { STATION_RADIUS, type ServiceStation } from '../../service-station';
import type { WildlifeCollision } from '../../wildlife-collision';
import type { World } from '../../world';
import type { Object3D } from 'three';

type RoverLanding = { status: 'clear'; position: GeographicPosition; x: number; z: number }
  | { status: 'blocked' | 'unavailable' };

interface RoverLandingDependencies {
  readonly world: Pick<World, 'heightAt'>;
  readonly structures: readonly StructuralPiece[];
  readonly serviceStation: Pick<ServiceStation, 'x' | 'z'> | null;
  readonly npc: Pick<Object3D, 'position'>;
  readonly wildlifeCollision: Pick<WildlifeCollision, 'moveBody'>;
  workerEntries(): readonly { actor: Pick<Object3D, 'position'>; state: { health?: number } }[];
}

// Includes the driver's two-metre eastward exit and the player's collision radius.
const RADIUS = Math.max(2.4, Math.hypot(ROVER_DIMENSIONS.halfLength, ROVER_DIMENSIONS.halfWidth));

export function createRoverLanding(deps: RoverLandingDependencies) {
  return (landing: GeographicPosition, reference: { x: number; z: number }): RoverLanding => {
    const nearby = deps.structures.filter(piece =>
      geographicDistanceMeters(landing, planetPositionToGeographic(piece.x, piece.z)) <= 20);
    for (const distance of [4, 6, 8, 10, 12]) {
      for (let bearing = 0; bearing < 360; bearing += 45) {
        const candidate = moveGeographic(landing, bearing, distance);
        const raw = geographicToPlanetPosition(candidate.latitude, candidate.longitude);
        const point = nearestPlanetPosition(raw.x, raw.z, reference.x, reference.z);
        const height = deps.world.heightAt(point.x, point.z);
        if (!Number.isFinite(height)) return { status: 'unavailable' };
        if (height <= 0.15) continue;
        let safe = true;
        for (let angle = 0; angle < 360; angle += 45) {
          const sample = moveGeographic(candidate, angle, RADIUS);
          const rawSample = geographicToPlanetPosition(sample.latitude, sample.longitude);
          const projected = nearestPlanetPosition(rawSample.x, rawSample.z, point.x, point.z);
          const sampleHeight = deps.world.heightAt(projected.x, projected.z);
          if (!Number.isFinite(sampleHeight)) return { status: 'unavailable' };
          if (sampleHeight <= 0.15 || Math.abs(sampleHeight - height) > 0.6) { safe = false; break; }
        }
        if (!safe) continue;
        if (nearby.some(piece => {
          const projected = nearestPlanetPosition(piece.x, piece.z, point.x, point.z);
          if (Math.abs(projected.x - point.x) > RADIUS + 1 || Math.abs(projected.z - point.z) > RADIUS + 1) return false;
          const surface = piece.kind === 'roof' ? piece.y + FLOOR_HEIGHT : piece.y;
          return (isFloorPiece(piece.kind) || piece.kind === 'roof')
            && surface > height + 0.1 && surface < height + 2.5;
        })) continue;
        if (deps.serviceStation && planetDistanceMeters(deps.serviceStation, point) < STATION_RADIUS + RADIUS) continue;
        if ([deps.npc, ...deps.workerEntries().filter(entry => (entry.state.health ?? 100) > 0).map(entry => entry.actor)]
          .some(actor => planetDistanceMeters(actor.position, point) < RADIUS + 0.8
            && Math.abs(actor.position.y - height) < 2.5)) continue;
        const position = { ...candidate, altitude: height };
        const pose = { position: { ...point, geographic: position }, bottomY: height };
        const collision = deps.wildlifeCollision.moveBody({
          body: { id: 'rover', pose, radius: RADIUS, height: 2.5 }, to: pose, dt: 0,
        });
        if (collision.status === 'incomplete') return { status: 'unavailable' };
        if (collision.status === 'clear') return { status: 'clear', position, ...point };
      }
    }
    return { status: 'blocked' };
  };
}
