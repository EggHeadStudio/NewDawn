import { describe, expect, it, vi } from 'vitest';
import { createCameraInputState } from './camera-input';

describe('shared camera input state', () => {
  it('creates independent input settings and reports missing pointer lock', () => {
    const supported = createCameraInputState({ requestPointerLock: vi.fn(async () => {}) });
    const fallback = createCameraInputState({});
    expect(supported.pointerLockUnavailable).toBe(false);
    expect(fallback.pointerLockUnavailable).toBe(true);
    expect(supported.movementBasis).toBe(supported.cameraAngle);
    const originalDistance = fallback.cameraSettings.distance;
    supported.cameraSettings.distance = originalDistance - 1;
    supported.cameraReady = true;
    supported.previousInput.set(1, 0);
    expect(fallback.cameraSettings.distance).toBe(originalDistance);
    expect(fallback.cameraReady).toBe(false);
    expect(fallback.previousInput.length()).toBe(0);
  });
});
