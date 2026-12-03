import { describe, expect, it } from 'vitest';
import { findLocalDetour } from './navigation';

describe('local NPC detours', () => {
  it('only accepts routes whose two legs are both clear', () => {
    const calls: Array<{ from: { x: number; z: number }; to: { x: number; z: number } }> = [];
    const result = findLocalDetour({ x: 0, z: 2 }, { x: 0, z: -4 }, (from, to) => {
      calls.push({ from, to });
      const crossesWall = (from.z > 0) !== (to.z > 0) && Math.abs(from.x + (to.x - from.x) * from.z / (from.z - to.z)) < 1.4;
      return !crossesWall;
    });
    expect(result).not.toBeNull();
    expect(Math.abs(result!.x)).toBeGreaterThan(1.4);
    expect(calls.length).toBeLessThanOrEqual(24);
  });

  it('returns no route when collision cannot be verified', () => {
    expect(findLocalDetour({ x: 0, z: 0 }, { x: 0, z: 10 }, () => false)).toBeNull();
  });
});
