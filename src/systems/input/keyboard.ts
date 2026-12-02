import type { HandTool } from '../../gameplay';
import { isPieceKind, type BuildKind } from '../ui/panels/build';

export interface KeyboardDependencies {
  readonly controlsGuide: { handleKey(event: KeyboardEvent): boolean };
  readonly canvas: HTMLCanvasElement;
  readonly keys: Set<string>;
  readonly ladderHeldKeys: Set<string>;
  readonly gameStarted: boolean;
  readonly driving: boolean;
  readonly buildMode: boolean;
  readonly buildKind: BuildKind;
  readonly toolMode: 'normal' | 'terrain' | 'road' | 'paint' | 'remove';
  readonly lastPointerUnlock: number;
  gameplayBlocked(): boolean;
  togglePause(): void;
  closeAtlas(): void;
  setToolHub(open: boolean): void;
  cancelBuild(): void;
  closeSmelter(): void;
  closeStorage(): void;
  closeStation(): void;
  exitToolModes(): void;
  selectWeapon(weapon: HandTool): void;
  toggleBuild(): void;
  interact(): void;
  placeBuilding(): void;
  gather(): void;
  rotateBuild(): void;
  changeFloor(delta: number): void;
  showMap(): void;
  startJump(): void;
  throwStone(): void;
  pickUpStone(): void;
  swapStoneHand(): void;
  transferHeldStone(): void;
  dropHeldStone(): void;
}

export function createKeyboardInput(deps: KeyboardDependencies) {
  function keydown(event: KeyboardEvent) {
    if (deps.controlsGuide.handleKey(event)) return;
    if (event.code === 'Escape' && deps.gameStarted) {
      if (document.pointerLockElement === deps.canvas) {
        event.preventDefault();
        document.exitPointerLock();
        return;
      }
      if (!document.querySelector('#updatePanel')!.classList.contains('hidden')) return;
      if (!document.querySelector('#atlasPanel')!.classList.contains('hidden')) { deps.closeAtlas(); return; }
      if (!document.querySelector('#toolHub')!.classList.contains('hidden')) { deps.setToolHub(false); return; }
      if (!document.querySelector('#pausePanel')!.classList.contains('hidden')) deps.togglePause();
      else if (!document.querySelector('#buildPanel')!.classList.contains('hidden') || deps.buildMode) deps.cancelBuild();
      else if (!document.querySelector('#craftPanel')!.classList.contains('hidden')) document.querySelector('#craftPanel')!.classList.add('hidden');
      else if (!document.querySelector('#smelterPanel')!.classList.contains('hidden')) deps.closeSmelter();
      else if (!document.querySelector('#storagePanel')!.classList.contains('hidden')) deps.closeStorage();
      else if (!document.querySelector('#stationPanel')!.classList.contains('hidden')) deps.closeStation();
      else if (!document.querySelector('#npcPanel')!.classList.contains('hidden')) document.querySelector('#npcPanel')!.classList.add('hidden');
      else if (!document.querySelector('#ainoPanel')!.classList.contains('hidden')) document.querySelector('#ainoPanel')!.classList.add('hidden');
      else if (!document.querySelector('#residencePanel')!.classList.contains('hidden')) document.querySelector('#residencePanel')!.classList.add('hidden');
      else if (deps.toolMode !== 'normal') deps.exitToolModes();
      else if (performance.now() - deps.lastPointerUnlock > 300) deps.togglePause();
      return;
    }
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement
      || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLElement && event.target.isContentEditable) return;
    if (event.code === 'KeyI' && deps.gameStarted && !document.querySelector('#craftPanel')!.classList.contains('hidden')) {
      document.querySelector('#craftPanel')!.classList.add('hidden');
      return;
    }
    if (!deps.gameStarted || deps.gameplayBlocked()
      || (event.target instanceof HTMLButtonElement && event.target.getClientRects().length > 0
        && ['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code))) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    if (deps.ladderHeldKeys.has(event.code)) return;
    deps.keys.add(event.code);
    if (event.repeat) return;
    const shortcuts: Partial<Record<string, HandTool>> = { Digit1: 'fists', Digit2: 'saw', Digit3: 'axe', Digit4: 'pickaxe' };
    const shortcut = shortcuts[event.code];
    if (shortcut && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (!deps.driving && !deps.buildMode && deps.toolMode === 'normal') deps.selectWeapon(shortcut);
      return;
    }
    if (event.code === 'KeyB') deps.toggleBuild();
    if (event.code === 'KeyI') document.querySelector<HTMLButtonElement>('#inventoryButton')!.click();
    if (event.code === 'KeyE') deps.interact();
    if (event.code === 'Space') deps.buildMode ? deps.placeBuilding() : deps.gather();
    if (event.code === 'KeyR' && deps.buildMode) deps.rotateBuild();
    if (event.code === 'BracketLeft' && deps.buildMode && isPieceKind(deps.buildKind)) deps.changeFloor(-1);
    if (event.code === 'BracketRight' && deps.buildMode && isPieceKind(deps.buildKind)) deps.changeFloor(1);
    if (event.code === 'KeyM') deps.showMap();
    if (event.code === 'KeyV') { if (!deps.buildMode && !deps.gameplayBlocked()) deps.startJump(); }
    if (event.code === 'KeyC') deps.throwStone();
    if (event.code === 'KeyF') deps.pickUpStone();
    if (event.code === 'KeyG') deps.swapStoneHand();
    if (event.code === 'KeyH') deps.transferHeldStone();
    if (event.code === 'KeyJ') deps.dropHeldStone();
  }
  function keyup(event: KeyboardEvent) {
    deps.keys.delete(event.code);
    deps.ladderHeldKeys.delete(event.code);
  }
  return { keydown, keyup };
}
