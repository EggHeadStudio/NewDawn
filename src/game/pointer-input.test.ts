import { describe, expect, it } from 'vitest';
import { createPointerInputState } from './pointer-input';

describe('shared pointer input state', () => {
  it('keeps gesture state and captured pointers independent between sessions', () => {
    const first = createPointerInputState();
    const second = createPointerInputState();
    first.cameraPointers.set(1, { x: 2, y: 3 });
    first.toolPointers.add(2);
    first.uiTouchPointers.add(3);
    first.removalGesture = { id: 4, type: 'touch', x: 1, y: 2, lastX: 1, lastY: 2, target: 'piece:a', dragged: false };
    first.paintAimTarget = 'piece:a';

    expect(second.cameraPointers.size).toBe(0);
    expect(second.toolPointers.size).toBe(0);
    expect(second.uiTouchPointers.size).toBe(0);
    expect(second.removalGesture).toBeNull();
    expect(second.paintAimTarget).toBeNull();
  });
});
