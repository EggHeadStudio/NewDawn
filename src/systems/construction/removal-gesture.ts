import type { ConstructionInputState } from '../../game/construction-input';
import type { PointerInputState } from '../../game/pointer-input';
import { removalTargetKey, type RemovalTarget } from './removal-picker';

export interface RemovalGestureDependencies<T> {
  canvas: Pick<HTMLCanvasElement, 'setPointerCapture'>;
  pointerInput: PointerInputState;
  constructionInput: ConstructionInputState;
  setRemovalTarget(target: RemovalTarget<T> | null): void;
  aimRemoval(x: number, y: number): RemovalTarget<T> | null;
  pickRemovalTarget(x: number, y: number): RemovalTarget<T> | null;
  dismantleTarget(target: RemovalTarget<T>): void;
  manualCamera(): void;
  gameplayBlocked(): boolean;
  removalPointIsWorld(x: number, y: number): boolean;
}

export function createRemovalGesture<T>(deps: RemovalGestureDependencies<T>) {
  const {
    canvas, pointerInput, constructionInput, setRemovalTarget, aimRemoval, pickRemovalTarget,
    dismantleTarget, manualCamera, gameplayBlocked, removalPointIsWorld,
  } = deps;

  function beginRemovalPointer(event: PointerEvent) {
    if (event.pointerType === 'mouse' && event.button === 2) {
      pointerInput.removalEpoch++;
      pointerInput.removalGesture = null;
      setRemovalTarget(null);
      pointerInput.rightDragDistance = 0;
      pointerInput.cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
      manualCamera();
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (pointerInput.cameraPointers.size || pointerInput.removalGesture || (event.pointerType !== 'mouse' && pointerInput.uiTouchPointers.size)) {
      if (event.pointerType === 'mouse') return;
      if (pointerInput.removalGesture) {
        pointerInput.cameraPointers.set(pointerInput.removalGesture.id, { x: pointerInput.removalGesture.lastX, y: pointerInput.removalGesture.lastY });
        pointerInput.removalGesture = null;
      }
      pointerInput.removalEpoch++;
      setRemovalTarget(null);
      pointerInput.cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
      manualCamera();
      return;
    }
    pointerInput.removalEpoch++;
    if (event.pointerType === 'mouse') pointerInput.removalMouseAim = { x: event.clientX, y: event.clientY };
    const target = aimRemoval(event.clientX, event.clientY);
    pointerInput.removalGesture = { id: event.pointerId, type: event.pointerType, x: event.clientX, y: event.clientY,
      lastX: event.clientX, lastY: event.clientY, target: target ? removalTargetKey(target) : null, dragged: false };
    canvas.setPointerCapture(event.pointerId);
  }

  /** Returns false when the existing camera-drag handler should process the move. */
  function moveRemovalPointer(event: PointerEvent) {
    if (pointerInput.removalGesture?.id === event.pointerId) {
      pointerInput.removalGesture.lastX = event.clientX;
      pointerInput.removalGesture.lastY = event.clientY;
      const distance = Math.hypot(event.clientX - pointerInput.removalGesture.x, event.clientY - pointerInput.removalGesture.y);
      if (distance > (event.pointerType === 'mouse' ? 5 : 10)) {
        if (event.pointerType !== 'mouse') {
          pointerInput.cameraPointers.set(event.pointerId, { x: pointerInput.removalGesture.x, y: pointerInput.removalGesture.y });
          pointerInput.removalGesture = null;
          pointerInput.removalEpoch++;
          setRemovalTarget(null);
          manualCamera();
          return false;
        }
        pointerInput.removalGesture.dragged = true;
        setRemovalTarget(null);
      }
      return true;
    }
    if (pointerInput.cameraPointers.has(event.pointerId)) return false;
    if (event.pointerType === 'mouse' && !event.buttons) {
      pointerInput.removalMouseAim = { x: event.clientX, y: event.clientY };
      aimRemoval(event.clientX, event.clientY);
    }
    return true;
  }

  function endRemovalPointer(event: PointerEvent) {
    const gesture = pointerInput.removalGesture?.id === event.pointerId ? pointerInput.removalGesture : null;
    if (gesture) pointerInput.removalGesture = null;
    pointerInput.cameraPointers.delete(event.pointerId);
    if (!gesture) return;
    const movement = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
    if (event.type !== 'pointerup' || gameplayBlocked() || gesture.dragged
      || movement > (gesture.type === 'mouse' ? 5 : 10) || !gesture.target
      || !removalPointIsWorld(event.clientX, event.clientY)) {
      pointerInput.removalEpoch++;
      setRemovalTarget(null);
      return;
    }
    const target = aimRemoval(event.clientX, event.clientY);
    if (!target || removalTargetKey(target) !== gesture.target) return;
    const epoch = ++pointerInput.removalEpoch;
    const x = event.clientX, y = event.clientY, key = gesture.target;
    // A touch displays the highlight for a rendered frame before its one-tap action.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (epoch !== pointerInput.removalEpoch || constructionInput.toolMode !== 'remove' || gameplayBlocked() || !removalPointIsWorld(x, y)) return;
      const current = pickRemovalTarget(x, y);
      if (current && removalTargetKey(current) === key) dismantleTarget(current);
    }));
  }

  return { beginRemovalPointer, moveRemovalPointer, endRemovalPointer };
}
