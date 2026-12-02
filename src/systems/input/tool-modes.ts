import type { ConstructionInputState } from '../../game/construction-input';
import type { PlayerMotionState } from '../../game/player-motion';
import type { GameSessionState } from '../../game/session';
import type { VehicleMotionState } from '../../game/vehicle-motion';
import { paintColors } from '../../paint';

interface ToolModeDependencies {
  readonly input: ConstructionInputState;
  readonly session: GameSessionState;
  readonly playerMotion: PlayerMotionState;
  readonly vehicleMotion: VehicleMotionState;
  readonly canvas: Pick<HTMLCanvasElement, 'hasPointerCapture' | 'releasePointerCapture'>;
  readonly toolPointers: Set<number>;
  readonly actionB: Pick<HTMLElement, 'setAttribute'>;
  gatherHintTimer: number;
  clearPaintGesture(): void;
  clearMovement(): void;
  clearRemovalFeedback(): void;
  updateCameraHint(): void;
  closeResourceDetails(): void;
  releasePointerLock(): void;
  cancelBuild(): void;
  gameplayBlocked(): boolean;
  setToolHub(open: boolean): void;
  clearRemovalTarget(): void;
  toast(message: string): void;
}

export function createToolModes(deps: ToolModeDependencies) {
  function clearToolPointers() {
    const pointers = [...deps.toolPointers];
    deps.toolPointers.clear();
    for (const pointer of pointers) if (deps.canvas.hasPointerCapture(pointer)) deps.canvas.releasePointerCapture(pointer);
  }

  function exitToolModes() {
    clearToolPointers();
    const removing = deps.input.toolMode === 'remove';
    if (deps.input.toolMode === 'paint') {
      (0, deps.clearPaintGesture)();
      (0, deps.clearMovement)();
    }
    if (removing) {
      (0, deps.clearMovement)();
      (0, deps.clearRemovalFeedback)();
    }
    deps.input.toolMode = 'normal';
    document.querySelector('#terrainToolbar')!.classList.add('hidden');
    document.querySelector('#roadToolbar')!.classList.add('hidden');
    document.querySelector('#paintToolbar')!.classList.add('hidden');
    document.querySelector('#removeToolbar')!.classList.add('hidden');
    document.querySelector('#hud')!.classList.remove('building');
    document.querySelector('#hud')!.classList.remove('removing');
    document.querySelector('#toolHubRemove')!.setAttribute('aria-pressed', 'false');
    if (removing) {
      document.querySelector('#actionB span')!.textContent = 'Interact';
      deps.actionB.setAttribute('aria-label', 'Interact');
      deps.gatherHintTimer = 0;
    }
    (0, deps.updateCameraHint)();
  }

  function enterTerrainTool() {
    if (!deps.session.gameStarted || deps.vehicleMotion.driving || deps.playerMotion.climbing) return;
    if (deps.playerMotion.prone || deps.playerMotion.proneBlend >= 0.05) { (0, deps.toast)('Stand up first'); return; }
    exitToolModes();
    clearToolPointers();
    (0, deps.closeResourceDetails)();
    (0, deps.releasePointerLock)();
    deps.input.toolMode = 'terrain';
    document.querySelector('#roadToolbar')!.classList.add('hidden');
    document.querySelector('#paintToolbar')!.classList.add('hidden');
    document.querySelector('#terrainToolbar')!.classList.remove('hidden');
    (0, deps.toast)('Terrain tool active');
  }

  function enterRoadTool() {
    if (!deps.session.gameStarted || deps.vehicleMotion.driving || deps.playerMotion.climbing) return;
    if (deps.playerMotion.prone || deps.playerMotion.proneBlend >= 0.05) { (0, deps.toast)('Stand up first'); return; }
    exitToolModes();
    clearToolPointers();
    (0, deps.closeResourceDetails)();
    (0, deps.releasePointerLock)();
    deps.input.toolMode = 'road';
    document.querySelector('#terrainToolbar')!.classList.add('hidden');
    document.querySelector('#paintToolbar')!.classList.add('hidden');
    document.querySelector('#roadToolbar')!.classList.remove('hidden');
    (0, deps.toast)('Road tool active');
  }

  function enterPaintTool() {
    if (!deps.session.gameStarted || deps.vehicleMotion.driving || deps.playerMotion.climbing) return;
    if (deps.playerMotion.prone || deps.playerMotion.proneBlend >= 0.05) { (0, deps.toast)('Stand up first'); return; }
    exitToolModes();
    clearToolPointers();
    (0, deps.closeResourceDetails)();
    (0, deps.releasePointerLock)();
    deps.input.toolMode = 'paint';
    document.querySelector('#terrainToolbar')!.classList.add('hidden');
    document.querySelector('#roadToolbar')!.classList.add('hidden');
    document.querySelector('#paintToolbar')!.classList.remove('hidden');
    updatePaintSelection();
    setPaintPalette(true);
    (0, deps.toast)('Paint tool active');
  }

  function updatePaintSelection() {
    document.querySelectorAll<HTMLButtonElement>('[data-paint], #paintErase').forEach(button => {
      const selected = deps.input.paintErase ? button.id === 'paintErase' : button.dataset.paint === deps.input.paintPreset;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    document.querySelector('#paintPalette')!.textContent = deps.input.paintErase ? 'ORIGINAL · COLORS' : `${paintColors[deps.input.paintPreset].label} · COLORS`;
  }

  function setPaintPalette(expanded: boolean) {
    const toolbar = document.querySelector<HTMLElement>('#paintToolbar')!;
    toolbar.classList.toggle('palette-collapsed', !expanded);
    toolbar.scrollTop = 0;
    document.querySelector('#paintPalette')!.setAttribute('aria-expanded', String(expanded));
  }

  function enterRemoveTool() {
    if (!deps.session.gameStarted || deps.vehicleMotion.driving || deps.playerMotion.climbing || deps.session.paused || deps.session.updatePending) return;
    if (deps.playerMotion.prone || deps.playerMotion.proneBlend >= 0.05) { (0, deps.toast)('Stand up first'); return; }
    if (deps.input.buildMode) (0, deps.cancelBuild)();
    else if ((0, deps.gameplayBlocked)()) return;
    exitToolModes();
    (0, deps.clearMovement)();
    (0, deps.setToolHub)(false);
    (0, deps.closeResourceDetails)();
    (0, deps.releasePointerLock)();
    deps.input.toolMode = 'remove';
    (0, deps.clearRemovalFeedback)();
    document.querySelector('#hud')!.classList.add('removing');
    document.querySelector('#removeToolbar')!.classList.remove('hidden');
    document.querySelector('#toolHubRemove')!.setAttribute('aria-pressed', 'true');
    document.querySelector('#actionB span')!.textContent = 'Exit';
    deps.actionB.setAttribute('aria-label', 'Exit removal mode');
    (0, deps.clearRemovalTarget)();
    (0, deps.updateCameraHint)();
  }

  return { exitToolModes, enterTerrainTool, enterRoadTool, enterPaintTool, updatePaintSelection, setPaintPalette, enterRemoveTool };
}
