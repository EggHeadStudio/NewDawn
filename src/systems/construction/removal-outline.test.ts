import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildingRadius } from '../../gameplay';
import { positionRemovalOutline } from './removal-outline';

describe('removal outline placement', () => {
  it('uses a building model bounds or the legacy empty-model fallback', () => {
    const outline = new THREE.Group();
    outline.visible = false;
    const model = new THREE.Group();
    const record = { kind: 'storage' as const, x: 7, y: 2, z: 9 };
    positionRemovalOutline(outline, { category: 'building', model, record }, new THREE.Vector3(100, 0, 0));
    expect(outline.visible).toBe(true);
    expect(outline.position.toArray()).toEqual([7, 3, 9]);
    expect(outline.scale.toArray()).toEqual([buildingRadius('storage') * 2, 2, buildingRadius('storage') * 2]);

    model.add(new THREE.Mesh(new THREE.BoxGeometry(2, 4, 6), new THREE.MeshBasicMaterial()));
    model.position.set(1, 2, 3);
    positionRemovalOutline(outline, { category: 'building', model, record }, new THREE.Vector3(100, 0, 0));
    expect(outline.position.toArray()).toEqual([101, 2, 3]);
    expect(outline.scale.toArray()).toEqual([2.08, 4.08, 6.08]);
  });

  it('positions road and open-door highlights independently of the previous target', () => {
    const outline = new THREE.Group();
    const origin = new THREE.Vector3();
    const road = { id: 'road', kind: 'dirt' as const, x: 3, z: 5, height: 2, rotation: Math.PI / 2, width: 2 };
    positionRemovalOutline(outline, { category: 'road', road }, origin);
    expect(outline.position.toArray()).toEqual([3, 2.07, 5]);
    expect(outline.scale.toArray()).toEqual([2.05, 0.12, 2.05]);
    expect(outline.rotation.y).toBe(Math.PI / 2);

    const door = { id: 'door', kind: 'door' as const, x: 10, y: 0, z: 4, level: 0, rotation: 0 as const, open: true };
    positionRemovalOutline(outline, { category: 'piece', piece: door }, origin);
    expect(outline.position.x).toBeCloseTo(9.275);
    expect(outline.position.z).toBeCloseTo(3.275);
    expect(outline.rotation.y).toBe(Math.PI / 2);
    expect(outline.scale.x).toBe(1.55);
    expect(outline.scale.z).toBe(0.26);
  });
});
