import type { ConstructionInputState } from '../../game/construction-input';
import type { PointerInputState } from '../../game/pointer-input';

interface UiTouchGuardDependencies {
  canvas: EventTarget;
  pointerInput: PointerInputState;
  constructionInput: ConstructionInputState;
  clearRemovalTarget(): void;
}

export function installUiTouchGuard(deps: UiTouchGuardDependencies) {
  let suppressTouchClick = false;
  document.addEventListener('pointerdown', event => {
    suppressTouchClick = false;
    if (event.pointerType === 'touch' && event.target !== deps.canvas) deps.pointerInput.uiTouchPointers.add(event.pointerId);
    if (deps.constructionInput.toolMode === 'remove' && event.target !== deps.canvas && deps.pointerInput.removalGesture) {
      deps.pointerInput.removalGesture.dragged = true;
      deps.pointerInput.removalEpoch++;
      (0, deps.clearRemovalTarget)();
    }
  }, true);
  for (const name of ['pointerup', 'pointercancel'] as const) {
    document.addEventListener(name, event => deps.pointerInput.uiTouchPointers.delete(event.pointerId), true);
  }
  document.addEventListener('click', event => {
    if (event.detail > 0 && suppressTouchClick) {
      suppressTouchClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  return () => { suppressTouchClick = true; };
}
