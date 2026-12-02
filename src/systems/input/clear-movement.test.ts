import { Vector2 } from 'three';
import { describe, expect, it } from 'vitest';
import { createPlayerMotionState } from '../../game/player-motion';
import { createPointerInputState } from '../../game/pointer-input';
import { createVehicleMotionState } from '../../game/vehicle-motion';
import { createClearMovement } from './clear-movement';

describe('clearing movement', () => {
  it('clears movement and invalidates removal before releasing captured pointers', () => {
    const playerMotion = createPlayerMotionState();
    const pointerInput = createPointerInputState();
    const vehicleMotion = createVehicleMotionState();
    const keys = new Set(['KeyW', 'Space']);
    const move = new Vector2(1, -1);
    const calls: string[] = [];
    playerMotion.pendingGroundJump = 10;
    vehicleMotion.accelerateTouch = true;
    vehicleMotion.brakeTouch = true;
    pointerInput.cameraPointers.set(1, { x: 2, y: 3 });
    pointerInput.toolPointers.add(1);
    pointerInput.toolPointers.add(2);
    pointerInput.placementTouch = { id: 3, x: 4, y: 5 };
    pointerInput.removalGesture = { id: 4, type: 'touch', x: 1, y: 1, lastX: 1, lastY: 1, target: 'wall', dragged: false };
    pointerInput.removalMouseAim = { x: 5, y: 6 };
    pointerInput.leftClickStart = { x: 7, y: 8 };
    pointerInput.uiTouchPointers.add(8);
    const clearMovement = createClearMovement({
      playerMotion, pointerInput, vehicleMotion, keys, move,
      joystick: { reset: () => { calls.push('joystick'); } },
      touchActions: { reset: () => { calls.push('touch-actions'); } },
      canvas: {
        hasPointerCapture: id => id === 1 || id === 3,
        releasePointerCapture: id => {
          expect(pointerInput.removalGesture).toBeNull();
          expect(pointerInput.removalEpoch).toBe(1);
          calls.push(`release:${id}`);
        },
      },
      setRemovalTarget: target => { expect(target).toBeNull(); calls.push('target'); },
    });

    clearMovement();
    expect(playerMotion.pendingGroundJump).toBeNull();
    expect(keys.size).toBe(0);
    expect(move.toArray()).toEqual([0, 0]);
    expect(vehicleMotion.accelerateTouch).toBe(false);
    expect(vehicleMotion.brakeTouch).toBe(false);
    expect(pointerInput.cameraPointers.size).toBe(0);
    expect(pointerInput.toolPointers.size).toBe(0);
    expect(pointerInput.placementTouch).toBeNull();
    expect(pointerInput.removalMouseAim).toBeNull();
    expect(pointerInput.leftClickStart).toBeNull();
    expect([...pointerInput.uiTouchPointers]).toEqual([8]);
    expect(calls).toEqual(['joystick', 'target', 'release:1', 'release:3', 'touch-actions']);
  });
});
