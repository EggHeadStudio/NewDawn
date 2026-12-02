import type { Object3D } from 'three';
import { floorSurface, type StructuralPiece } from '../../construction';
import type { VehicleMotionState } from '../../game/vehicle-motion';
import type { RoadSegment } from '../../roads';
import { roverWheelSamplePoints, type RoverFour, type RoverVisual, type RoverWheel } from '../../rover';
import type { World } from '../../world';

export function sampleRoverSurface(
  world: Pick<World, 'heightAt'>, structures: readonly StructuralPiece[], roads: readonly RoadSegment[],
  x: number, z: number, referenceY: number,
) {
  let surface = floorSurface(structures, x, z, referenceY, world.heightAt(x, z));
  for (const road of roads) {
    const height = road.height + 0.035;
    if (Math.abs(x - road.x) <= 1 && Math.abs(z - road.z) <= 1
      && height <= referenceY + 0.55 && height > surface) surface = height;
  }
  return surface;
}

interface RoverVisualRuntimeDependencies {
  readonly vehicle: Pick<Object3D, 'position' | 'rotation'>;
  readonly visual: Pick<RoverVisual, 'reset' | 'update'>;
  readonly motion: Pick<VehicleMotionState, 'roverSteeringYaw' | 'vehicleSpeed'>;
  roverSurfaceAt(x: number, z: number, referenceY: number): number;
}

export function createRoverVisualRuntime(deps: RoverVisualRuntimeDependencies) {
  const wheelKeys: RoverWheel[] = ['frontLeft', 'frontRight', 'rearLeft', 'rearRight'];
  const wheelPoints: RoverFour<{ x: number; z: number }> = {
    frontLeft: { x: 0, z: 0 }, frontRight: { x: 0, z: 0 },
    rearLeft: { x: 0, z: 0 }, rearRight: { x: 0, z: 0 },
  };
  const wheelGround: RoverFour<number> = { frontLeft: 0, frontRight: 0, rearLeft: 0, rearRight: 0 };

  return function updateRoverVisual(dt: number, signedTravel: number, steeringTurn: number, reset = false) {
    const pose = { x: deps.vehicle.position.x, y: deps.vehicle.position.y, z: deps.vehicle.position.z, yaw: deps.vehicle.rotation.y };
    roverWheelSamplePoints(pose, wheelPoints);
    for (const key of wheelKeys) {
      const point = wheelPoints[key];
      wheelGround[key] = deps.roverSurfaceAt(point.x, point.z, pose.y);
    }
    if (reset) deps.visual.reset(pose, wheelGround);
    else deps.visual.update({
      pose, wheelGroundY: wheelGround, steeringYawRad: deps.motion.roverSteeringYaw,
      steeringTurnRad: steeringTurn, signedProjectedTravel: signedTravel, speedMps: deps.motion.vehicleSpeed, dt,
    });
  };
}
