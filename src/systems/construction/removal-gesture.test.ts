import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConstructionInputState } from '../../game/construction-input';
import { createPointerInputState } from '../../game/pointer-input';
import type { RemovalTarget } from './removal-picker';
import { createRemovalGesture, type RemovalGestureDependencies } from './removal-gesture';

type Target = RemovalTarget<{ kind: string }>;

function wall(id: string): Target {
  return { category: 'piece', piece: { id, kind: 'wall', x: 0, y: 0, z: 0, level: 0, rotation: 0, open: false } };
}

function pointer(type: string, values: Partial<PointerEvent> = {}): PointerEvent {
  return Object.assign(new Event(type), {
    pointerType: 'touch', pointerId: 1, button: 0, buttons: 1, clientX: 100, clientY: 120,
  }, values) as PointerEvent;
}

function fixture() {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; });
  const pointerInput = createPointerInputState();
  const constructionInput = createConstructionInputState();
  constructionInput.toolMode = 'remove';
  const state: { target: Target | null; blocked: boolean; world: boolean } = {
    target: wall('a'), blocked: false, world: true,
  };
  const deps: RemovalGestureDependencies<{ kind: string }> = {
    canvas: { setPointerCapture: vi.fn() },
    pointerInput, constructionInput,
    setRemovalTarget: vi.fn(),
    aimRemoval: vi.fn(() => state.target),
    pickRemovalTarget: vi.fn(() => state.target),
    dismantleTarget: vi.fn(),
    manualCamera: vi.fn(),
    gameplayBlocked: () => state.blocked,
    removalPointIsWorld: () => state.world,
  };
  const gesture = createRemovalGesture(deps);
  const flush = () => {
    const callback = frames.shift();
    if (!callback) throw new Error('No animation frame queued');
    callback(0);
  };
  return { gesture, pointerInput, constructionInput, state, deps, frames, flush };
}

afterEach(() => vi.unstubAllGlobals());

describe('removal gestures', () => {
  it('highlights a touch before removing the same target two frames later', () => {
    const f = fixture();
    const target = f.state.target;
    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    f.gesture.endRemovalPointer(pointer('pointerup'));
    expect(f.deps.aimRemoval).toHaveBeenCalledTimes(2);
    expect(f.deps.dismantleTarget).not.toHaveBeenCalled();
    f.flush();
    expect(f.deps.dismantleTarget).not.toHaveBeenCalled();
    f.flush();
    expect(f.deps.dismantleTarget).toHaveBeenCalledExactlyOnceWith(target);
  });

  it('refuses a changed target or an invalidated deferred tap', () => {
    const f = fixture();
    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    f.state.target = wall('b');
    f.gesture.endRemovalPointer(pointer('pointerup'));
    expect(f.frames).toHaveLength(0);

    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    f.gesture.endRemovalPointer(pointer('pointerup'));
    f.pointerInput.removalEpoch++;
    f.flush();
    f.flush();
    expect(f.deps.dismantleTarget).not.toHaveBeenCalled();

    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    f.gesture.endRemovalPointer(pointer('pointerup'));
    f.state.target = wall('c');
    f.flush();
    f.flush();
    expect(f.deps.dismantleTarget).not.toHaveBeenCalled();
  });

  it('cancels a tap when blocked, outside the world, or after leaving removal mode', () => {
    const f = fixture();
    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    f.state.blocked = true;
    f.gesture.endRemovalPointer(pointer('pointerup'));
    expect(f.frames).toHaveLength(0);
    expect(f.deps.setRemovalTarget).toHaveBeenCalledWith(null);

    f.state.blocked = false;
    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    f.state.world = false;
    f.gesture.endRemovalPointer(pointer('pointerup'));
    expect(f.frames).toHaveLength(0);

    f.state.world = true;
    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    f.gesture.endRemovalPointer(pointer('pointerup'));
    f.constructionInput.toolMode = 'normal';
    f.flush();
    f.flush();
    expect(f.deps.dismantleTarget).not.toHaveBeenCalled();
  });

  it('cancels pointer cancellation and UI-touch interference', () => {
    const f = fixture();
    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    f.gesture.endRemovalPointer(pointer('pointercancel'));
    expect(f.pointerInput.removalGesture).toBeNull();
    expect(f.frames).toHaveLength(0);
    expect(f.deps.setRemovalTarget).toHaveBeenCalledWith(null);

    f.pointerInput.uiTouchPointers.add(7);
    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    expect(f.pointerInput.removalGesture).toBeNull();
    expect(f.pointerInput.cameraPointers.get(1)).toEqual({ x: 100, y: 120 });
    f.gesture.endRemovalPointer(pointer('pointerup'));
    expect(f.deps.dismantleTarget).not.toHaveBeenCalled();
  });

  it('rechecks blocking and world hit after a tap and invalidates on a new touch', () => {
    const f = fixture();
    for (const invalidate of [
      () => { f.state.blocked = true; },
      () => { f.state.world = false; },
      () => { f.gesture.beginRemovalPointer(pointer('pointerdown', { pointerId: 2 })); },
    ]) {
      f.state.blocked = false;
      f.state.world = true;
      f.gesture.beginRemovalPointer(pointer('pointerdown'));
      f.gesture.endRemovalPointer(pointer('pointerup'));
      invalidate();
      f.flush();
      f.flush();
      expect(f.deps.dismantleTarget).not.toHaveBeenCalled();
    }
  });

  it('turns touch drags and multiple contacts into camera gestures, not removal', () => {
    const f = fixture();
    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    expect(f.gesture.moveRemovalPointer(pointer('pointermove', { clientX: 115 }))).toBe(false);
    expect(f.pointerInput.cameraPointers.get(1)).toEqual({ x: 100, y: 120 });
    expect(f.pointerInput.removalGesture).toBeNull();
    f.gesture.endRemovalPointer(pointer('pointerup', { clientX: 115 }));
    expect(f.frames).toHaveLength(0);

    f.gesture.beginRemovalPointer(pointer('pointerdown'));
    f.gesture.moveRemovalPointer(pointer('pointermove', { clientX: 103 }));
    f.gesture.beginRemovalPointer(pointer('pointerdown', { pointerId: 2, clientX: 140 }));
    expect(f.pointerInput.cameraPointers.get(1)).toEqual({ x: 103, y: 120 });
    expect(f.pointerInput.cameraPointers.get(2)).toEqual({ x: 140, y: 120 });
    expect(f.pointerInput.removalGesture).toBeNull();
    expect(f.deps.manualCamera).toHaveBeenCalledTimes(2);
    expect(f.deps.dismantleTarget).not.toHaveBeenCalled();
  });
});
