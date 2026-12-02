import * as THREE from 'three';
import { MAX_BUILD_LEVEL, MIN_BUILD_LEVEL, isEdgePiece, isLadder } from '../../construction';
import type { ConstructionInputState } from '../../game/construction-input';
import type { PlayerMotionState } from '../../game/player-motion';
import type { PointerInputState } from '../../game/pointer-input';
import type { GameSessionState } from '../../game/session';
import type { VehicleMotionState } from '../../game/vehicle-motion';
import { isPieceKind } from '../ui/panels/build';

interface BuildControlDependencies {
  readonly input: ConstructionInputState;
  readonly session: GameSessionState;
  readonly playerMotion: PlayerMotionState;
  readonly vehicleMotion: VehicleMotionState;
  readonly pointerInput: PointerInputState;
  readonly buildPreview: { readonly ghost: THREE.Group | null };
  readonly buildAim: THREE.Vector2;
  readonly actionA: Pick<HTMLElement, 'setAttribute'>;
  gatherHint: string;
  gatherHintTimer: number;
  gameplayBlocked(): boolean;
  exitToolModes(): void;
  setToolHub(open: boolean): void;
  closeResourceDetails(): void;
  releasePointerLock(): void;
  clearMovement(): void;
  showCatalogPath(path: string): void;
  removeGhost(): void;
  updateBuildTarget(x: number, z: number): void;
  toast(message: string): void;
}

export function createBuildControls(deps: BuildControlDependencies) {
  const {
    input: constructionInput, session: gameSession, playerMotion, vehicleMotion, pointerInput,
    buildPreview, buildAim, actionA, gameplayBlocked, exitToolModes, setToolHub, closeResourceDetails,
    releasePointerLock, clearMovement, showCatalogPath, removeGhost, updateBuildTarget, toast,
  } = deps;

  function toggleBuild() {
    if (!gameSession.gameStarted || vehicleMotion.driving || gameplayBlocked() || playerMotion.climbing) return;
    if (playerMotion.prone || playerMotion.proneBlend >= 0.05) { toast('Stand up first'); return; }
    if (constructionInput.buildMode) { cancelBuild(); return; }
    if (constructionInput.toolMode !== 'normal') exitToolModes();
    setToolHub(false);
    closeResourceDetails();
    releasePointerLock();
    constructionInput.buildMode = true;
    document.querySelector('#craftPanel')!.classList.add('hidden');
    document.querySelector('#npcPanel')!.classList.add('hidden');
    document.querySelector('#hud')!.classList.add('building');
    document.querySelector('#actionA span')!.textContent = 'Place';
    actionA.setAttribute('aria-label', 'Place building');
    deps.gatherHint = 'gather';
    deps.gatherHintTimer = 0;
    document.querySelector('#actionB span')!.textContent = 'Cancel';
    showBuildCatalog();
  }

  function showBuildCatalog() {
    if (!constructionInput.buildMode || gameplayBlocked()) return;
    clearMovement();
    showCatalogPath('');
    document.querySelector('#buildPanel')!.classList.remove('hidden');
    document.querySelector('#placementToolbar')!.classList.add('hidden');
    if (buildPreview.ghost) buildPreview.ghost.visible = false;
  }

  function cancelBuild() {
    constructionInput.buildMode = false;
    clearMovement();
    pointerInput.placementTouch = null;
    pointerInput.cameraPointers.clear();
    pointerInput.leftClickStart = null;
    document.querySelector('#buildPanel')!.classList.add('hidden');
    document.querySelector('#placementToolbar')!.classList.add('hidden');
    document.querySelector('#hud')!.classList.remove('building');
    document.querySelector('#actionA span')!.textContent = 'Gather';
    actionA.setAttribute('aria-label', 'Primary action');
    deps.gatherHintTimer = 0;
    document.querySelector('#actionB span')!.textContent = 'Interact';
    removeGhost();
  }

  function rotateBuild() {
    if (gameplayBlocked() || !buildPreview.ghost) return;
    constructionInput.buildRotation += Math.PI / 2;
    if (isPieceKind(constructionInput.buildKind) && (isLadder(constructionInput.buildKind) || constructionInput.buildKind === 'hatch')) {
      const direction = Math.round(constructionInput.buildRotation / (Math.PI / 2)) % 4;
      toast((isLadder(constructionInput.buildKind)
        ? ['Ladder exit north', 'Ladder exit east', 'Ladder exit south', 'Ladder exit west']
        : ['Hatch hinge south', 'Hatch hinge west', 'Hatch hinge north', 'Hatch hinge east'])[direction]);
    }
    if (isPieceKind(constructionInput.buildKind) && isEdgePiece(constructionInput.buildKind)) constructionInput.manualBuildOrientation = true;
    if (isPieceKind(constructionInput.buildKind)) updateBuildTarget(buildAim.x, buildAim.y);
  }

  function changeFloor(delta: number) {
    if (gameplayBlocked() || !buildPreview.ghost || !isPieceKind(constructionInput.buildKind)) return;
    constructionInput.buildLevel = THREE.MathUtils.clamp(constructionInput.buildLevel + delta, MIN_BUILD_LEVEL, MAX_BUILD_LEVEL);
    document.querySelector('#floorLevel')!.textContent = `LEVEL ${constructionInput.buildLevel}`;
    updateBuildTarget(buildAim.x, buildAim.y);
  }

  return { toggleBuild, showBuildCatalog, cancelBuild, rotateBuild, changeFloor };
}
