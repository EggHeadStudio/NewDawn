export interface VehicleMotionState {
  driving: boolean;
  vehicleSpeed: number;
  roverSteeringYaw: number;
  accelerateTouch: boolean;
  brakeTouch: boolean;
}

export function createVehicleMotionState(): VehicleMotionState {
  return {
    driving: false,
    vehicleSpeed: 0,
    roverSteeringYaw: 0,
    accelerateTouch: false,
    brakeTouch: false,
  };
}
