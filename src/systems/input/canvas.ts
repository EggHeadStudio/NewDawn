import type { Group } from 'three';
import { clampCameraDistance, clampCameraPitch } from '../../camera';
import type { CameraInputState } from '../../game/camera-input';
import type { ConstructionInputState } from '../../game/construction-input';
import type { PointerInputState } from '../../game/pointer-input';
import type { GameSessionState } from '../../game/session';
import { removalTargetKey, type RemovalTarget } from '../construction/removal-picker';

export interface CanvasInputDependencies<T extends { kind: string }> {
  canvas: HTMLCanvasElement;
  gameSession: GameSessionState;
  constructionInput: ConstructionInputState;
  pointerInput: PointerInputState;
  cameraInput: CameraInputState;
  buildPreview: { readonly ghost: Group | null };
  catalog: readonly { kind: string; name: string }[];
  gameplayBlocked(): boolean;
  pointerOverHud(x: number, y: number): boolean;
  beginRemovalPointer(event: PointerEvent): void;
  moveRemovalPointer(event: PointerEvent): boolean;
  endRemovalPointer(event: PointerEvent): void;
  applyTerrainAtClient(x: number, y: number): void;
  placeRoadAtClient(x: number, y: number): void;
  pickRemovalTarget(x: number, y: number): RemovalTarget<T> | null;
  paintTarget(target: RemovalTarget<T>): void;
  setRemovalTarget(target: RemovalTarget<T> | null): void;
  releasePointerLock(): void;
  requestMouseLook(): void;
  manualCamera(): void;
  aimBuilding(x: number, y: number): void;
  placeBuilding(): void;
  cancelBuild(): void;
}

export function installCanvasInput<T extends { kind: string }>(deps: CanvasInputDependencies<T>) {
  const {
    canvas, gameSession, constructionInput, pointerInput, cameraInput, buildPreview, catalog,
    gameplayBlocked, pointerOverHud, beginRemovalPointer, moveRemovalPointer, endRemovalPointer,
    applyTerrainAtClient, placeRoadAtClient, pickRemovalTarget, paintTarget, setRemovalTarget,
    releasePointerLock, requestMouseLook, manualCamera, aimBuilding, placeBuilding, cancelBuild,
  } = deps;

  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('pointerdown', event => {
    if (!gameSession.gameStarted || gameplayBlocked() || pointerOverHud(event.clientX, event.clientY)) return;
    if (constructionInput.toolMode === 'remove') {
      beginRemovalPointer(event);
      return;
    }
    if (constructionInput.toolMode !== 'normal') {
      if (constructionInput.toolMode === 'terrain') {
        applyTerrainAtClient(event.clientX, event.clientY);
        if (event.pointerType !== 'mouse') { pointerInput.toolPointers.add(event.pointerId); canvas.setPointerCapture(event.pointerId); }
      } else if (constructionInput.toolMode === 'road') {
        placeRoadAtClient(event.clientX, event.clientY);
        if (event.pointerType !== 'mouse') { pointerInput.toolPointers.add(event.pointerId); canvas.setPointerCapture(event.pointerId); }
      } else if (constructionInput.toolMode === 'paint') {
        if (event.pointerType === 'mouse' && event.button !== 0) {
          if (event.button === 2) {
            pointerInput.cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            canvas.setPointerCapture(event.pointerId);
          }
        } else {
          const target = pickRemovalTarget(event.clientX, event.clientY);
          pointerInput.paintGesture = { id: event.pointerId, x: event.clientX, y: event.clientY,
            target: target ? removalTargetKey(target) : null, dragged: false };
          canvas.setPointerCapture(event.pointerId);
        }
      }
      return;
    }
    if (event.pointerType === 'mouse' && !constructionInput.buildMode && !cameraInput.legacyCamera && !cameraInput.pointerLockUnavailable
      && (event.button === 0 || event.button === 2)) {
      if (document.pointerLockElement === canvas) {
        if (event.button === 2) releasePointerLock();
      } else requestMouseLook();
      return;
    }
    if (event.pointerType === 'mouse' && event.button === 0) {
      if (buildPreview.ghost) pointerInput.leftClickStart = { x: event.clientX, y: event.clientY };
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 2) return;
    if (event.pointerType === 'mouse' && !constructionInput.buildMode && !cameraInput.legacyCamera && !cameraInput.pointerLockUnavailable) return;
    if (event.pointerType !== 'mouse' && buildPreview.ghost && pointerInput.cameraPointers.size === 0) {
      if (!pointerInput.placementTouch) {
        pointerInput.placementTouch = { id: event.pointerId, x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
        aimBuilding(event.clientX, event.clientY - 55);
        return;
      }
      pointerInput.cameraPointers.set(pointerInput.placementTouch.id, { x: pointerInput.placementTouch.x, y: pointerInput.placementTouch.y });
      pointerInput.placementTouch = null;
    } else if (event.pointerType !== 'mouse' && event.clientX < innerWidth / 2 && pointerInput.cameraPointers.size === 0) return;
    pointerInput.rightDragDistance = 0;
    pointerInput.cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
    manualCamera();
  });
  canvas.addEventListener('pointermove', event => {
    if (gameplayBlocked()) return;
    if (constructionInput.toolMode === 'remove' && moveRemovalPointer(event)) return;
    if (constructionInput.toolMode === 'paint' && event.pointerType === 'mouse' && !event.buttons) {
      const target = pickRemovalTarget(event.clientX, event.clientY);
      pointerInput.paintAimTarget = target ? removalTargetKey(target) : null;
      document.querySelector('#paintStatus')!.textContent = target
        ? target.category === 'road' ? 'Roads cannot be painted'
          : `Target: ${catalog.find(item => item.kind === (target.category === 'piece' ? target.piece.kind : target.record.kind))?.name ?? 'Construction'}`
        : 'Aim at your construction';
    }
    const toolPointerActive = event.pointerType === 'mouse' ? Boolean(event.buttons & 1) : pointerInput.toolPointers.has(event.pointerId);
    if (constructionInput.toolMode === 'terrain' && toolPointerActive) applyTerrainAtClient(event.clientX, event.clientY);
    if (constructionInput.toolMode === 'road' && toolPointerActive) placeRoadAtClient(event.clientX, event.clientY);
    if (constructionInput.toolMode === 'paint' && pointerInput.paintGesture?.id === event.pointerId && !pointerInput.paintGesture.dragged
      && Math.hypot(event.clientX - pointerInput.paintGesture.x, event.clientY - pointerInput.paintGesture.y) > (event.pointerType === 'mouse' ? 5 : 10)) {
      pointerInput.paintGesture.dragged = true;
      pointerInput.cameraPointers.set(event.pointerId, { x: pointerInput.paintGesture.x, y: pointerInput.paintGesture.y });
    }
    if (pointerInput.placementTouch?.id === event.pointerId) {
      pointerInput.placementTouch.x = event.clientX;
      pointerInput.placementTouch.y = event.clientY;
      aimBuilding(event.clientX, event.clientY - 55);
      return;
    }
    const previous = pointerInput.cameraPointers.get(event.pointerId);
    if (!previous) {
      if (event.pointerType === 'mouse' && buildPreview.ghost && !gameplayBlocked()) aimBuilding(event.clientX, event.clientY);
      return;
    }
    const points = [...pointerInput.cameraPointers.values()];
    const before = points.length === 2 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    pointerInput.rightDragDistance += Math.hypot(dx, dy);
    pointerInput.cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointerInput.cameraPointers.size === 2) {
      const updated = [...pointerInput.cameraPointers.values()];
      const after = Math.hypot(updated[0].x - updated[1].x, updated[0].y - updated[1].y);
      cameraInput.cameraSettings.distance = clampCameraDistance(cameraInput.cameraSettings.distance - (after - before) * 0.045);
      (document.querySelector('#cameraDistance') as HTMLInputElement).value = String(cameraInput.cameraSettings.distance);
      if (constructionInput.buildMode) {
        cameraInput.cameraAngle -= dx * 0.003 * cameraInput.cameraSettings.rotationSpeed;
        cameraInput.cameraPitch = clampCameraPitch(cameraInput.cameraPitch + dy * 0.002 * cameraInput.cameraSettings.rotationSpeed);
      }
    } else if (!constructionInput.buildMode || event.pointerType === 'mouse') {
      cameraInput.cameraAngle -= dx * 0.006 * cameraInput.cameraSettings.rotationSpeed;
      cameraInput.cameraPitch = clampCameraPitch(cameraInput.cameraPitch + dy * 0.004 * cameraInput.cameraSettings.rotationSpeed);
    }
    manualCamera();
  });
  function endCameraPointer(event: PointerEvent) {
    if (constructionInput.toolMode === 'remove') {
      endRemovalPointer(event);
      return;
    }
    if (constructionInput.toolMode === 'paint' && pointerInput.paintGesture?.id === event.pointerId) {
      const gesture = pointerInput.paintGesture;
      pointerInput.paintGesture = null;
      if (event.type === 'pointerup' && !gameplayBlocked() && !gesture.dragged
        && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) <= (event.pointerType === 'mouse' ? 5 : 10)) {
        const target = pickRemovalTarget(event.clientX, event.clientY);
        if (target && removalTargetKey(target) === gesture.target) paintTarget(target);
        else document.querySelector('#paintStatus')!.textContent = 'Aim at your construction';
      }
    }
    pointerInput.toolPointers.delete(event.pointerId);
    if (pointerInput.placementTouch?.id === event.pointerId) pointerInput.placementTouch = null;
    const wasCamera = pointerInput.cameraPointers.delete(event.pointerId);
    if (event.type !== 'pointerup' || gameplayBlocked()) { pointerInput.leftClickStart = null; return; }
    if (wasCamera && event.pointerType === 'mouse' && event.button === 2 && pointerInput.rightDragDistance < 5 && constructionInput.buildMode) cancelBuild();
    if (event.pointerType === 'mouse' && event.button === 0 && pointerInput.leftClickStart && buildPreview.ghost
      && Math.hypot(event.clientX - pointerInput.leftClickStart.x, event.clientY - pointerInput.leftClickStart.y) < 5) {
      aimBuilding(event.clientX, event.clientY);
      placeBuilding();
    }
    pointerInput.leftClickStart = null;
  }
  canvas.addEventListener('pointerup', endCameraPointer);
  canvas.addEventListener('pointercancel', endCameraPointer);
  canvas.addEventListener('lostpointercapture', endCameraPointer);
  canvas.addEventListener('pointerleave', event => {
    if (constructionInput.toolMode === 'remove' && event.pointerType === 'mouse' && !pointerInput.removalGesture && !pointerInput.cameraPointers.has(event.pointerId)) {
      pointerInput.removalMouseAim = null;
      setRemovalTarget(null);
    }
  });
  canvas.addEventListener('wheel', event => {
    if (!gameSession.gameStarted || gameplayBlocked()) return;
    event.preventDefault();
    cameraInput.cameraSettings.distance = clampCameraDistance(cameraInput.cameraSettings.distance + event.deltaY * 0.012);
    (document.querySelector('#cameraDistance') as HTMLInputElement).value = String(cameraInput.cameraSettings.distance);
  }, { passive: false });
}
