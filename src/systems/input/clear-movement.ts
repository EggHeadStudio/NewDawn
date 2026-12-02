import type { Vector2 } from 'three';
import type { PlayerMotionState } from '../../game/player-motion';
import type { PointerInputState } from '../../game/pointer-input';
import type { VehicleMotionState } from '../../game/vehicle-motion';

interface ClearMovementDependencies {
  playerMotion: PlayerMotionState;
  vehicleMotion: VehicleMotionState;
  pointerInput: PointerInputState;
  keys: Set<string>;
  move: Pick<Vector2, 'set'>;
  joystick: { reset(): void };
  touchActions: { reset(): void };
  canvas: Pick<HTMLCanvasElement, 'hasPointerCapture' | 'releasePointerCapture'>;
  setRemovalTarget(target: null): void;
}

export function createClearMovement(deps: ClearMovementDependencies) {
  const { playerMotion, keys, move, joystick, vehicleMotion, pointerInput, setRemovalTarget, canvas, touchActions } = deps;
  return function clearMovement() {
    playerMotion.pendingGroundJump = null;
    keys.clear();
    move.set(0, 0);
    joystick.reset();
    vehicleMotion.accelerateTouch = false;
    vehicleMotion.brakeTouch = false;
    const pointers = new Set([...pointerInput.cameraPointers.keys(), ...pointerInput.toolPointers]);
    if (pointerInput.placementTouch) pointers.add(pointerInput.placementTouch.id);
    if (pointerInput.removalGesture) pointers.add(pointerInput.removalGesture.id);
    pointerInput.cameraPointers.clear();
    pointerInput.toolPointers.clear();
    pointerInput.placementTouch = null;
    pointerInput.removalGesture = null;
    pointerInput.removalMouseAim = null;
    pointerInput.removalEpoch++;
    setRemovalTarget(null);
    pointerInput.leftClickStart = null;
    for (const pointer of pointers) if (canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    touchActions.reset();
  };
}
