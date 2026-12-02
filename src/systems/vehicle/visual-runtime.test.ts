import { Group } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { createVehicleMotionState } from '../../game/vehicle-motion';
import type { RoadSegment } from '../../roads';
import type { RoverVisual } from '../../rover';
import { createRoverVisualRuntime, sampleRoverSurface } from './visual-runtime';

describe('rover visual integration', () => {
  it('chooses reachable floor and road support without climbing to a high road', () => {
    const world = { heightAt: () => 1 };
    const floor: StructuralPiece = { id: 'floor', kind: 'floor', x: 0, y: 1.2, z: 0, level: 0, rotation: 0, open: false };
    const road: RoadSegment = { id: 'road', kind: 'stone', x: 0, z: 0, height: 1.4, rotation: 0, width: 2 };
    expect(sampleRoverSurface(world, [floor], [road], 0, 0, 1)).toBeCloseTo(1.435);
    road.height = 2;
    expect(sampleRoverSurface(world, [floor], [road], 0, 0, 1)).toBeCloseTo(1.38);
    expect(sampleRoverSurface(world, [floor], [road], 3, 0, 1)).toBe(1);
  });

  it('samples four wheels before reset and forwards live steering and travel on update', () => {
    const vehicle = new Group();
    vehicle.position.set(10, 4, 20);
    vehicle.rotation.y = 0.5;
    const motion = createVehicleMotionState();
    motion.roverSteeringYaw = 0.2;
    motion.vehicleSpeed = 4;
    const visual = { reset: vi.fn<RoverVisual['reset']>(), update: vi.fn<RoverVisual['update']>() };
    const samples: Array<{ x: number; z: number; y: number }> = [];
    const update = createRoverVisualRuntime({
      vehicle, visual, motion,
      roverSurfaceAt: (x, z, y) => { samples.push({ x, z, y }); return 10 + samples.length; },
    });

    update(0, 0, 0, true);
    expect(samples).toHaveLength(4);
    expect(samples.every(sample => sample.y === 4)).toBe(true);
    expect(visual.reset).toHaveBeenCalledWith(
      { x: 10, y: 4, z: 20, yaw: 0.5 },
      { frontLeft: 11, frontRight: 12, rearLeft: 13, rearRight: 14 },
    );
    const ground = visual.reset.mock.calls[0][1];
    update(0.2, -1, 0.3);
    expect(samples).toHaveLength(8);
    expect(visual.update).toHaveBeenCalledWith({
      pose: { x: 10, y: 4, z: 20, yaw: 0.5 },
      wheelGroundY: { frontLeft: 15, frontRight: 16, rearLeft: 17, rearRight: 18 },
      steeringYawRad: 0.2, steeringTurnRad: 0.3, signedProjectedTravel: -1, speedMps: 4, dt: 0.2,
    });
    expect(visual.update.mock.calls[0][0].wheelGroundY).toBe(ground);
  });
});
