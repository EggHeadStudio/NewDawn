import { Vector2 } from 'three';
import { defaultCameraSettings, type CameraSettings } from '../camera';

export interface CameraInputState {
  cameraAngle: number;
  cameraSettings: CameraSettings;
  cameraPitch: number;
  manualCameraUntil: number;
  mouseSensitivity: number;
  invertMouse: boolean;
  legacyCamera: boolean;
  pointerLockUnavailable: boolean;
  lastPointerUnlock: number;
  movementBasis: number;
  cameraReady: boolean;
  previousInput: Vector2;
}

export function createCameraInputState(canvas: { requestPointerLock?: HTMLCanvasElement['requestPointerLock'] }): CameraInputState {
  const cameraAngle = 0.78;
  return {
    cameraAngle,
    cameraSettings: { ...defaultCameraSettings },
    cameraPitch: 0.48,
    manualCameraUntil: 0,
    mouseSensitivity: 1,
    invertMouse: false,
    legacyCamera: false,
    pointerLockUnavailable: typeof canvas.requestPointerLock !== 'function',
    lastPointerUnlock: -Infinity,
    movementBasis: cameraAngle,
    cameraReady: false,
    previousInput: new Vector2(),
  };
}
