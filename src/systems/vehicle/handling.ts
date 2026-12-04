import { MathUtils } from 'three';

export function advanceSideslip(previous: number, turn: number, speed: number, grip: number, dt: number) {
  const inertia = MathUtils.clamp((Math.abs(speed) - 0.8) / 4, 0, 1);
  return MathUtils.clamp((previous - turn * inertia) * Math.exp(-grip * dt), -0.6, 0.6);
}
