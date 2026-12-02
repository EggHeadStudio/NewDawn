import { clampCameraPitch } from '../../camera';
import type { PlayerMotionState } from '../../game/player-motion';

export interface MouseLookDependencies {
  canvas: HTMLCanvasElement;
  previousInput: { set(x: number, y: number): unknown };
  playerMotion: Pick<PlayerMotionState, 'climbing'>;
  readonly gameStarted: boolean;
  readonly buildMode: boolean;
  readonly toolMode: 'normal' | 'terrain' | 'road' | 'paint' | 'remove';
  readonly legacyCamera: boolean;
  readonly mouseSensitivity: number;
  readonly invertMouse: boolean;
  readonly gatherHint: string;
  pointerLockUnavailable: boolean;
  lastPointerUnlock: number;
  manualCameraUntil: number;
  cameraAngle: number;
  cameraPitch: number;
  gameplayBlocked(): boolean;
  clearMovement(): void;
  toast(message: string): void;
}

export function installMouseLook(deps: MouseLookDependencies) {
  function manualCamera() {
    deps.manualCameraUntil = performance.now() + 2000;
    deps.previousInput.set(0, 0);
  }
  function releasePointerLock() {
    if (document.pointerLockElement === deps.canvas) document.exitPointerLock();
  }
  function requestMouseLook() {
    try {
      const request = deps.canvas.requestPointerLock();
      if (request) void request.catch(error => {
        console.warn('Mouse look could not be activated', error);
        deps.pointerLockUnavailable = true;
        updateCameraHint();
        deps.toast('Mouse look unavailable; use right-drag camera');
      });
    } catch (error) {
      console.warn('Mouse look could not be activated', error);
      deps.pointerLockUnavailable = true;
      updateCameraHint();
      deps.toast('Mouse look unavailable; use right-drag camera');
    }
  }
  function updateCameraHint(action?: string) {
    const hint = document.querySelector('#controlsHint')!;
    if (deps.playerMotion.climbing) {
      hint.textContent = 'Climbing · W/S or joystick up/down · reload returns to starting landing';
      return;
    }
    if (deps.toolMode === 'remove') {
      hint.textContent = 'REMOVE MODE · Point and click · Right-drag camera · Esc exits';
      return;
    }
    const text = document.pointerLockElement === deps.canvas
      ? 'MOUSE LOOK ACTIVE · Right-click releases cursor · WASD move · E interact · Space gather · B build'
      : deps.legacyCamera || deps.pointerLockUnavailable
        ? 'Right-drag camera · WASD move · E interact · Space gather · B build'
        : 'Click or right-click world for mouse look · WASD move · E interact · Space gather · B build';
    const primary = text.replace('Space gather', `Space ${deps.gatherHint}`);
    hint.textContent = action ? primary.replace('E interact', `E ${action}`) : primary;
  }
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === deps.canvas && (!deps.gameStarted || deps.gameplayBlocked() || deps.buildMode || deps.toolMode !== 'normal' || deps.legacyCamera)) {
      releasePointerLock();
    } else if (document.pointerLockElement !== deps.canvas) {
      deps.lastPointerUnlock = performance.now();
      deps.clearMovement();
    }
    updateCameraHint();
  });
  document.addEventListener('pointerlockerror', () => {
    deps.pointerLockUnavailable = true;
    updateCameraHint();
    deps.toast('Mouse look unavailable; use right-drag camera');
  });
  document.addEventListener('mousemove', event => {
    if (document.pointerLockElement !== deps.canvas || deps.gameplayBlocked() || deps.buildMode) return;
    deps.cameraAngle -= event.movementX * 0.006 * deps.mouseSensitivity;
    deps.cameraPitch = clampCameraPitch(deps.cameraPitch + event.movementY * 0.004 * deps.mouseSensitivity * (deps.invertMouse ? -1 : 1));
    manualCamera();
  });
  return { manualCamera, releasePointerLock, requestMouseLook, updateCameraHint };
}
