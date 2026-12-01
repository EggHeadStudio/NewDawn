import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createStorage, updateStorageVisual } from './assets';
import { emptyStock, STORAGE_CAPACITY } from './storage';

function counts(root: THREE.Group) {
  return ['storage-wood', 'storage-stone', 'storage-supplies'].map(name => {
    const mesh = root.getObjectByName(name);
    if (!(mesh instanceof THREE.InstancedMesh)) throw new Error(`Missing ${name}`);
    return mesh.count;
  });
}

describe('storage contents visual', () => {
  it('shows bounded, proportional stock and clears removed supplies', () => {
    const storage = createStorage();
    expect(counts(storage)).toEqual([0, 0, 0]);
    updateStorageVisual(storage, { ...emptyStock(), wood: 400, stone: 400, food: 400 });
    expect(counts(storage)).toEqual([3, 3, 3]);
    updateStorageVisual(storage, { ...emptyStock(), wood: STORAGE_CAPACITY });
    expect(counts(storage)).toEqual([18, 0, 0]);
    updateStorageVisual(storage, { ...emptyStock(), water: 1 });
    expect(counts(storage)).toEqual([0, 0, 1]);
    updateStorageVisual(storage, { ...emptyStock(), wood: Number.MIN_VALUE });
    expect(counts(storage)).toEqual([1, 0, 0]);
    updateStorageVisual(storage);
    expect(counts(storage)).toEqual([0, 0, 0]);
  });

  it('handles legacy overflow without allocating more visible objects', () => {
    const storage = createStorage();
    updateStorageVisual(storage, { ...emptyStock(), coal: STORAGE_CAPACITY * 3 });
    expect(counts(storage)).toEqual([0, 18, 0]);
    updateStorageVisual(storage, { ...emptyStock(), wood: 1e308, stone: 1e308 });
    expect(counts(storage)).toEqual([9, 9, 0]);
    updateStorageVisual(storage, { ...emptyStock(), wood: 1e308, stone: 1e308, food: 1e308 });
    expect(counts(storage)).toEqual([6, 6, 6]);
  });
});
