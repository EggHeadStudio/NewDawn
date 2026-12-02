import { describe, expect, it } from 'vitest';
import { createVehicleMotionState } from './vehicle-motion';

describe('shared vehicle motion state', () => {
  it('keeps steering, speed and touch controls independent between sessions', () => {
    const active = createVehicleMotionState();
    const other = createVehicleMotionState();
    active.driving = true;
    active.vehicleSpeed = 4;
    active.roverSteeringYaw = 0.5;
    active.accelerateTouch = true;
    active.brakeTouch = true;
    expect(other).toEqual({ driving: false, vehicleSpeed: 0, roverSteeringYaw: 0, accelerateTouch: false, brakeTouch: false });
  });
});
