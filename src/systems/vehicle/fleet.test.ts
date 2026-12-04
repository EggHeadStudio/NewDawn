import { describe, expect, it } from 'vitest';
import { World, safeSpawn } from '../../world';
import { findParkedRovers } from './fleet';

describe('reserve rover placement', () => {
  it('places repeatable, separated dry rovers along exploration routes without loading terrain meshes', () => {
    const seed = 1847;
    const world = new World(seed);
    try {
      const spawn = safeSpawn(seed)!;
      const loaded = [...world.group.children];
      const result = findParkedRovers(seed, spawn, world);
      expect(result.length).toBeGreaterThanOrEqual(4);
      expect(findParkedRovers(seed, spawn, world)).toEqual(result);
      for (const [index, rover] of result.entries()) {
        expect(Math.hypot(rover.x - spawn.x, rover.z - spawn.z)).toBeGreaterThan(86);
        expect(rover.y).toBeGreaterThan(0.35);
        for (const other of result.slice(index + 1)) expect(Math.hypot(rover.x - other.x, rover.z - other.z)).toBeGreaterThanOrEqual(64);
      }
      expect(world.group.children).toEqual(loaded);
    } finally { world.dispose(); }
  });

  it('does not spawn a rover on flooded, steep or occupied terrain', () => {
    const spawn = { x: 0, z: 0 };
    const open = { complete: true, obstacles: [] } as const;
    expect(findParkedRovers(12, spawn, { heightAt: () => 0, collisionObstacles: () => open })).toEqual([]);
    expect(findParkedRovers(12, spawn, { heightAt: x => 100 + x, collisionObstacles: () => open })).toEqual([]);
    expect(findParkedRovers(12, spawn, { heightAt: () => 2, collisionObstacles: () => ({ complete: false, reason: 'overflow' }) })).toEqual([]);
  });
});
