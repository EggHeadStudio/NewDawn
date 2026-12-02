import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConstructionInputState } from '../../game/construction-input';
import { createPointerInputState } from '../../game/pointer-input';
import { installUiTouchGuard } from './ui-touch-guard';

function fixture() {
  const listeners = new Map<string, Array<(event: Event) => void>>();
  vi.stubGlobal('document', {
    addEventListener(type: string, listener: (event: Event) => void) {
      const callbacks = listeners.get(type) ?? [];
      callbacks.push(listener);
      listeners.set(type, callbacks);
    },
  });
  const canvas = new EventTarget();
  const pointerInput = createPointerInputState();
  const constructionInput = createConstructionInputState();
  const clearRemovalTarget = vi.fn();
  const suppressClick = installUiTouchGuard({ canvas, pointerInput, constructionInput, clearRemovalTarget });
  const emit = (type: string, target: EventTarget, fields: Record<string, unknown> = {}) => {
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, 'target', { value: target });
    Object.assign(event, fields);
    for (const listener of listeners.get(type) ?? []) listener(event);
    return event;
  };
  return { canvas, pointerInput, constructionInput, clearRemovalTarget, suppressClick, emit };
}

afterEach(() => vi.unstubAllGlobals());

describe('UI touch guard', () => {
  it('tracks UI touches and invalidates a removal gesture without interfering with canvas input', () => {
    const f = fixture();
    f.constructionInput.toolMode = 'remove';
    f.pointerInput.removalGesture = { id: 1, type: 'touch', x: 0, y: 0, lastX: 0, lastY: 0, target: 'wall', dragged: false };
    const ui = new EventTarget();
    f.emit('pointerdown', ui, { pointerType: 'touch', pointerId: 7 });
    expect(f.pointerInput.uiTouchPointers.has(7)).toBe(true);
    expect(f.pointerInput.removalGesture.dragged).toBe(true);
    expect(f.pointerInput.removalEpoch).toBe(1);
    expect(f.clearRemovalTarget).toHaveBeenCalledOnce();
    f.emit('pointerup', ui, { pointerId: 7 });
    expect(f.pointerInput.uiTouchPointers.has(7)).toBe(false);

    f.pointerInput.removalGesture.dragged = false;
    f.emit('pointerdown', f.canvas, { pointerType: 'touch', pointerId: 8 });
    expect(f.pointerInput.uiTouchPointers.has(8)).toBe(false);
    expect(f.pointerInput.removalGesture.dragged).toBe(false);
    expect(f.clearRemovalTarget).toHaveBeenCalledOnce();
    f.emit('pointerdown', ui, { pointerType: 'touch', pointerId: 9 });
    f.emit('pointercancel', ui, { pointerId: 9 });
    expect(f.pointerInput.uiTouchPointers.has(9)).toBe(false);
  });

  it('suppresses only the next physical click and keeps keyboard activation', () => {
    const f = fixture();
    const ui = new EventTarget();
    f.suppressClick();
    expect(f.emit('click', ui, { detail: 0 }).defaultPrevented).toBe(false);
    expect(f.emit('click', ui, { detail: 1 }).defaultPrevented).toBe(true);
    expect(f.emit('click', ui, { detail: 1 }).defaultPrevented).toBe(false);
    f.suppressClick();
    f.emit('pointerdown', ui, { pointerType: 'mouse', pointerId: 1 });
    expect(f.emit('click', ui, { detail: 1 }).defaultPrevented).toBe(false);
  });
});
