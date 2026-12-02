import { describe, expect, it, vi } from 'vitest';
import type { StructuralPiece } from '../../construction';
import type { CollisionQuery, CollisionQueryResult } from '../../wildlife-collision';
import { createCollisionCache } from './collision-cache';

const query: CollisionQuery = { from: { x: 0, z: -1 }, to: { x: 0, z: 1 }, radius: 0.3, limit: 64 };

describe('world collision cache', () => {
  it('keeps the existing structure snapshot until invalidated and then reflects an opened door', () => {
    const door: StructuralPiece = { id: 'door', kind: 'door', x: 0, z: 0, y: 0, level: 0, rotation: 0, open: false };
    const cache = createCollisionCache({
      structures: [door], buildings: [], world: () => ({ collisionObstacles: () => ({ complete: true, obstacles: [] }) }),
      now: () => 0, warn() {}, toast() {},
    });

    expect(cache.obstacles(query)).toMatchObject({ complete: true, obstacles: [{ id: 'structure:door:0' }] });
    expect(cache.dirty).toBe(false);
    door.open = true;
    expect(cache.obstacles(query)).toMatchObject({ complete: true, obstacles: [{ id: 'structure:door:0' }] });
    cache.dirty = true;
    expect(cache.obstacles(query)).toEqual({ complete: true, obstacles: [] });
    expect(cache.dirty).toBe(false);
  });

  it('uses the replacement terrain query and preserves incomplete results', () => {
    let terrain = { collisionObstacles: (): CollisionQueryResult => ({ complete: false, reason: 'unavailable' }) };
    const cache = createCollisionCache({
      structures: [], buildings: [], world: () => terrain, now: () => 0, warn() {}, toast() {},
    });

    expect(cache.obstacles(query)).toEqual({ complete: false, reason: 'unavailable' });
    terrain = { collisionObstacles: () => ({ complete: true, obstacles: [] }) };
    expect(cache.obstacles(query)).toEqual({ complete: true, obstacles: [] });
  });

  it('throttles repeated collision warnings without hiding the next eligible warning', () => {
    let time = 0;
    const warn = vi.fn();
    const toast = vi.fn();
    const cache = createCollisionCache({
      structures: [], buildings: [], world: () => ({ collisionObstacles: () => ({ complete: true, obstacles: [] }) }),
      now: () => time, warn, toast,
    });

    cache.reportUnavailable('unavailable');
    time = 9999;
    cache.reportUnavailable('overflow');
    expect(warn).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenCalledOnce();
    time = 10000;
    cache.reportUnavailable('overflow');
    expect(warn.mock.calls).toEqual([
      ['Movement stopped: collision data unavailable'],
      ['Movement stopped: collision data overflow'],
    ]);
    expect(toast).toHaveBeenCalledTimes(2);
  });
});
