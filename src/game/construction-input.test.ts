import { describe, expect, it } from 'vitest';
import { createConstructionInputState } from './construction-input';

describe('shared construction input state', () => {
  it('keeps build and paint changes isolated between independent sessions', () => {
    const active = createConstructionInputState();
    const other = createConstructionInputState();
    active.buildMode = true;
    active.buildKind = 'wall';
    active.buildRotation = Math.PI / 2;
    active.toolMode = 'paint';
    active.paintErase = true;
    expect(other.buildMode).toBe(false);
    expect(other.buildKind).not.toBe(active.buildKind);
    expect(other.buildRotation).not.toBe(active.buildRotation);
    expect(other.toolMode).not.toBe(active.toolMode);
    expect(other.paintErase).toBe(false);
  });
});
