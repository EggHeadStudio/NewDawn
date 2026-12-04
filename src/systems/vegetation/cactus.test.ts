import { Box3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CactusAssets } from './cactus';

describe('streamed cactus assets', () => {
  it('shares each silhouette, keeps it within the existing collision footprint, and disposes resources once', () => {
    const assets = new CactusAssets();
    const single = assets.create(0);
    const branched = assets.create(2);
    const copy = assets.create(2);
    const singleBounds = new Box3().setFromObject(single);
    const branchBounds = new Box3().setFromObject(branched);
    expect(copy.geometry).toBe(branched.geometry);
    expect(copy.material).toBe(branched.material);
    expect(branchBounds.max.x - branchBounds.min.x).toBeGreaterThan(singleBounds.max.x - singleBounds.min.x);
    expect(singleBounds.max.y).toBeLessThan(branchBounds.max.y * 0.74);
    const positions = branched.geometry.getAttribute('position');
    for (let index = 0; index < positions.count; index++) {
      expect(Math.hypot(positions.getX(index), positions.getZ(index))).toBeLessThanOrEqual(0.5);
    }
    expect(branchBounds.max.y).toBeLessThanOrEqual(1.46);
    const disposeGeometry = vi.spyOn(branched.geometry, 'dispose');
    const disposeMaterial = vi.spyOn(branched.material, 'dispose');
    assets.dispose();
    expect(disposeGeometry).toHaveBeenCalledOnce();
    expect(disposeMaterial).toHaveBeenCalledOnce();
  });
});
