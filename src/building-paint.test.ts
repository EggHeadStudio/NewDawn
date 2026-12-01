import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createStorage, updateStorageVisual } from './assets';
import { paintBuilding } from './building-paint';
import { emptyStock } from './storage';

describe('building paint', () => {
  it('colors only the selected structure and restores each original material', () => {
    const first = createStorage();
    const second = createStorage();
    const color = (group: THREE.Group, contents = false) => group.children.filter(child =>
      Boolean(child.userData.storageContents) === contents).map(child =>
      ((child as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString());
    updateStorageVisual(first, { ...emptyStock(), wood: 200, stone: 200 });
    const original = color(first);
    const originalContents = color(first, true);
    paintBuilding(first, '#a94f43');
    expect(color(first).every(value => value === 'a94f43')).toBe(true);
    expect(color(second)).toEqual(original);
    expect(color(first, true)).toEqual(originalContents);
    paintBuilding(first);
    expect(color(first)).toEqual(original);
    expect(color(first, true)).toEqual(originalContents);
  });
});
