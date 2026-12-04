import { describe, expect, it, vi } from 'vitest';
import { isStructuralPiece, type StructuralPiece } from '../../construction';
import { strikeStructure } from '../construction/damage';
import { createStructureFire } from './spread';

const wall = (x: number, kind: StructuralPiece['kind'] = 'wall'): StructuralPiece =>
  ({ id: `${kind}-${x}`, kind, x, y: 1, z: 0, level: 0, rotation: 1, open: false });

describe('structural fire', () => {
  it('spreads from campfire through adjacent wood, not from a safe post or through stone', () => {
    const first = wall(1), second = wall(2), remote = wall(11), barrier = wall(14, 'stoneWall'), behind = wall(15);
    const structures = [first, second, remote, barrier, behind];
    const buildings = [{ kind: 'campfire', x: 0, y: 1, z: 0, lit: true },
      { kind: 'torchpost', x: 10, y: 1, z: 0, lit: true }, { kind: 'campfire', x: 13.5, y: 1, z: 0, lit: true }];
    const fire = createStructureFire({
      structures, buildings, playerPosition: () => ({ x: 8, y: 1, z: 3 }), heightAt: () => 1,
      damage: (piece, force) => strikeStructure(structures, piece, force, () => 1), unableToBurn: vi.fn(),
    });
    fire.update(2.9);
    expect(first.damage).toBeUndefined();
    fire.update(0.11);
    expect(first).toMatchObject({ burning: true, damage: 24 });
    expect(isStructuralPiece(JSON.parse(JSON.stringify(first)))).toBe(true);
    expect(second.burning).toBeUndefined();
    buildings[0].lit = false;
    fire.update(3);
    expect(second).toMatchObject({ burning: true, damage: 24 });
    expect(remote.damage).toBeUndefined();
    expect(barrier.damage).toBeUndefined();
    expect(behind.damage).toBeUndefined();
    for (let i = 0; i < 5; i++) fire.update(3);
    expect(structures).toEqual([remote, barrier, behind]);
  });
});
