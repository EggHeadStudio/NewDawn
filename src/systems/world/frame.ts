import { MathUtils, type Object3D, type Vector3 } from 'three';
import { geographicDistanceMeters, transportBearing, type GeographicPosition } from '../../geography';
import { bearingToProjectedAngle, geographicToPlanetPosition, nearestPlanetPosition, planetDistanceMeters, projectedAngleToBearing } from '../../planet';
import type { PlanetaryProjectile } from '../../planetary-projectile';
import type { PlanetaryRuntimeFrame } from '../../runtime-frame';

type FrameProjectile = {
  mesh: Pick<Object3D, 'position'>;
  motion: Pick<PlanetaryProjectile, 'rebase'>;
};

interface WorldFrameDependencies {
  readonly runtimeFrame: Pick<PlanetaryRuntimeFrame, 'tangent' | 'relocate' | 'updateRenderOrigin'>;
  readonly renderOrigin: Vector3;
  readonly scene: Pick<Object3D, 'position'>;
  readonly player: Pick<Object3D, 'position'>;
  readonly playerGeographic: GeographicPosition;
  readonly thrownStones: readonly FrameProjectile[];
  readonly enemyProjectiles: readonly FrameProjectile[];
}

export function projectGeographicPosition(position: GeographicPosition, reference: Vector3) {
  const projected = geographicToPlanetPosition(position.latitude, position.longitude);
  return nearestPlanetPosition(projected.x, projected.z, reference.x, reference.z);
}

export function worldDistance(a: Vector3, b: Vector3) {
  return Math.hypot(planetDistanceMeters(a, b), a.y - b.y);
}

export function transportAngle(angle: number, start: GeographicPosition, destination: GeographicPosition) {
  const bearing = transportBearing(start, destination, MathUtils.radToDeg(angle));
  return MathUtils.degToRad(bearing);
}

export function transportProjectedAngle(angle: number, start: GeographicPosition, destination: GeographicPosition,
  reference: { x: number; z: number } = geographicToPlanetPosition(start.latitude, start.longitude)) {
  const from = geographicToPlanetPosition(start.latitude, start.longitude);
  const origin = nearestPlanetPosition(from.x, from.z, reference.x, reference.z);
  const to = geographicToPlanetPosition(destination.latitude, destination.longitude);
  const endpoint = nearestPlanetPosition(to.x, to.z, origin.x, origin.z);
  return bearingToProjectedAngle(endpoint, transportBearing(start, destination, projectedAngleToBearing(origin, angle)));
}

export function createWorldFrameRuntime(deps: WorldFrameDependencies) {
  function updateRuntimeFrame() {
    if (geographicDistanceMeters(deps.runtimeFrame.tangent.origin, deps.playerGeographic) < 24) return;
    const next = deps.runtimeFrame.relocate(deps.player.position);
    for (const projectile of deps.thrownStones) {
      if (planetDistanceMeters(projectile.mesh.position, deps.player.position) < 1000) projectile.motion.rebase(next);
    }
    for (const projectile of deps.enemyProjectiles) {
      if (planetDistanceMeters(projectile.mesh.position, deps.player.position) < 1000) projectile.motion.rebase(next);
    }
  }

  function rebaseWorld() {
    deps.runtimeFrame.updateRenderOrigin(deps.player.position);
    deps.scene.position.set(-deps.renderOrigin.x, 0, -deps.renderOrigin.z);
  }

  return { updateRuntimeFrame, rebaseWorld };
}
