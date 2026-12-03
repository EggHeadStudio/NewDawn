import { Box3, InstancedMesh, Matrix4, Mesh, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildingRadius } from '../../gameplay';
import { emptyStock, STORAGE_CAPACITY } from '../../storage';
import { STORAGE_LAYOUT, STORAGE_SOLIDS } from './layout';
import { createStorage, disposeStorageVisual, updateStorageVisual } from './model';
import { isStorageOwnership } from './ownership';

describe('enterable Storage presentation', () => {
  it('keeps the existing placement footprint and a full-height clear doorway and aisle', () => {
    const root = createStorage();
    root.updateMatrixWorld(true);
    const walls = root.getObjectByName('storage-walls')!;
    const frame = root.getObjectByName('storage-frame')!;
    const bounds = new Box3().setFromObject(walls).union(new Box3().setFromObject(frame));
    expect(Math.hypot(Math.max(Math.abs(bounds.min.x), bounds.max.x), Math.max(Math.abs(bounds.min.z), bounds.max.z)))
      .toBeLessThanOrEqual(buildingRadius('storage'));
    expect(bounds.max.y).toBeCloseTo(STORAGE_LAYOUT.wallHeight + STORAGE_LAYOUT.roofThickness);
    expect(STORAGE_LAYOUT.doorHalfWidth * 2).toBeGreaterThan(1.3);
    expect(STORAGE_LAYOUT.doorHeight).toBeGreaterThan(2);
    expect(STORAGE_SOLIDS.filter(solid => solid.role === 'shelf').every(solid =>
      Math.abs(solid.x) - solid.width / 2 > 0.7)).toBe(true);
    disposeStorageVisual(root);
  });

  it('renders no invented stock and keeps every full/overflow stock instance off the walkable aisle', () => {
    const root = createStorage();
    const stock = { ...emptyStock(), wood: STORAGE_CAPACITY * 3, stone: STORAGE_CAPACITY * 3, food: STORAGE_CAPACITY * 3 };
    const before = structuredClone(stock);
    expect(root.children.filter(child => child instanceof InstancedMesh).every(mesh => mesh.count === 0)).toBe(true);
    updateStorageVisual(root, stock);
    expect(stock).toEqual(before);
    const matrix = new Matrix4(), point = new Vector3();
    let total = 0;
    for (const mesh of root.children) {
      if (!(mesh instanceof InstancedMesh)) continue;
      total += mesh.count;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix); point.setFromMatrixPosition(matrix);
        expect(Math.abs(point.x)).toBeCloseTo(0.92);
        expect(Math.abs(point.z)).toBeLessThanOrEqual(0.66);
        expect(point.y).toBeLessThan(1.8);
      }
    }
    expect(total).toBe(18);
    expect(root.children).toHaveLength(5); // Two opaque shell batches + three stock batches.
    let triangles = 0;
    for (const child of root.children) {
      if (!(child instanceof Mesh)) continue;
      const count = child.geometry.index?.count ?? child.geometry.getAttribute('position').count;
      triangles += count / 3 * (child instanceof InstancedMesh ? child.count : 1);
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      expect(materials.every(material => !material.transparent)).toBe(true);
    }
    expect(triangles).toBeLessThan(1200);
    updateStorageVisual(root);
    expect(root.children.filter(child => child instanceof InstancedMesh).every(mesh => mesh.count === 0)).toBe(true);
    disposeStorageVisual(root);
  });

  it('explicitly releases all instance buffers, geometries and materials on cleanup', () => {
    const root = createStorage();
    const geometryDisposals = root.children.filter((child): child is Mesh => child instanceof Mesh)
      .map(mesh => vi.spyOn(mesh.geometry, 'dispose'));
    const instances = root.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh)
      .map(mesh => vi.spyOn(mesh, 'dispose'));
    disposeStorageVisual(root);
    expect(geometryDisposals).toHaveLength(5);
    expect(geometryDisposals.every(spy => spy.mock.calls.length === 1)).toBe(true);
    expect(instances.every(spy => spy.mock.calls.length === 1)).toBe(true);
    expect(root.children).toHaveLength(0);
  });

  it('supports optional validated ownership without imposing it on old stores or other buildings', () => {
    expect(isStorageOwnership({ kind: 'storage' })).toBe(true);
    for (const owner of ['player', 'aino', 'wanderer-62', 'vacant']) {
      expect(isStorageOwnership({ kind: 'storage', owner })).toBe(true);
      expect(isStorageOwnership({ kind: 'lamp', owner })).toBe(false);
    }
    for (const owner of [null, 'missing-worker', 'wanderer-63', 3]) {
      expect(isStorageOwnership({ kind: 'storage', owner })).toBe(false);
    }
  });
});
