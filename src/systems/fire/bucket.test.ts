import { describe, expect, it } from 'vitest';
import type { StructuralPiece } from '../../construction';
import { quenchNearbyFire, type BucketState } from './bucket';

describe('quenching fires', () => {
  it('keeps the water charge behind cover, consumes it on the reachable fire and retains charring', () => {
    const bucket: BucketState = { load: 'water' };
    const from = { x: 0, y: 1.9, z: 0 };
    const wall = { id: 'target', kind: 'wall', x: 2, z: 0, y: 1, rotation: 1, level: 0, open: false, burning: true, damage: 24 } satisfies StructuralPiece;
    const shield = { ...wall, id: 'shield', kind: 'stoneWall', x: 1, burning: undefined, damage: undefined } satisfies StructuralPiece;
    const post = { kind: 'torchpost', x: -1, y: 1, z: 0, lit: true };
    expect(quenchNearbyFire(bucket, from, [wall, shield], [post], () => 1)).toBe(false);
    expect(bucket.load).toBe('water');
    expect(quenchNearbyFire(bucket, from, [wall], [post], () => 1)).toBe(true);
    expect(bucket.load).toBe('empty');
    expect(wall.burning).toBeUndefined();
    expect(wall.damage).toBe(24);
    expect(post.lit).toBe(true);
  });
});
