import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createStorage } from './assets';
import { paintBuilding } from './building-paint';

describe('building paint', () => {
  it('colors only the selected structure and restores each original material', () => {
    const first = createStorage();
    const second = createStorage();
    const color = (group: THREE.Group) => group.children.map(child =>
      ((child as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString());
    const original = color(first);
    paintBuilding(first, '#a94f43');
    expect(color(first).every(value => value === 'a94f43')).toBe(true);
    expect(color(second)).toEqual(original);
    paintBuilding(first);
    expect(color(first)).toEqual(original);
  });
});
