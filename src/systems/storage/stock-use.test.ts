import { describe, expect, it } from 'vitest';
import { emptyStock, takeAll } from '../../storage';
import { isStorageOwnership } from './ownership';
import { reinforceStorage, storageCapacity, storageShelfCost, storageUseTarget, type StorageStockRecord } from './stock-use';
import { PlanetTangentFrame } from '../../planet';

describe('paid expanded Storage stock', () => {
  it('retains the old capacity, charges exact pack materials, then accepts real extra goods', () => {
    const record: StorageStockRecord = { owner: 'player' };
    const stock = { ...emptyStock(), stone: 2400 };
    const pack = { ...emptyStock(), wood: 12, iron: 4, stone: 30 };
    expect(storageCapacity(record)).toBe(2400);
    expect(takeAll(pack, stock, storageCapacity(record))).toBe(0);
    expect(reinforceStorage(record, pack)).toBe(true);
    expect(record.storageShelves).toBe(1);
    expect(pack).toMatchObject({ wood: 0, iron: 0, stone: 30 });
    expect(takeAll(pack, stock, storageCapacity(record))).toBe(30);
    expect(stock.stone).toBe(2430);
    const restored = structuredClone(record);
    expect(storageCapacity(restored)).toBe(3600);
    expect(storageShelfCost(restored)).toEqual({ wood: 24, iron: 8 });
    Object.assign(pack, { wood: 24, iron: 8 });
    expect(reinforceStorage(restored, pack)).toBe(true);
    expect(storageCapacity(restored)).toBe(4800);
    expect(reinforceStorage(restored, pack)).toBe(false);
    expect(stock.stone).toBe(2430);
  });

  it('does not mutate stock or capacity on insufficient payment or somebody else’s property', () => {
    for (const owner of ['aino', 'vacant', 'taru'] as const) {
      const record = { owner }, pack = { ...emptyStock(), wood: 40, iron: 20 };
      expect(reinforceStorage(record, pack)).toBe(false);
      expect(pack.wood).toBe(40);
      expect(storageCapacity(record)).toBe(2400);
    }
    const legacy = {}, pack = { ...emptyStock(), wood: 12, iron: 3 };
    expect(reinforceStorage(legacy, pack)).toBe(false);
    expect(pack).toMatchObject({ wood: 12, iron: 3 });
  });

  it('validates optional saved shelving without changing old records', () => {
    expect(isStorageOwnership({ kind: 'storage' })).toBe(true);
    for (const storageShelves of [1, 2]) expect(isStorageOwnership({ kind: 'storage', storageShelves })).toBe(true);
    for (const storageShelves of [0, 3, 1.5, '1', null, NaN]) expect(isStorageOwnership({ kind: 'storage', storageShelves })).toBe(false);
    expect(isStorageOwnership({ kind: 'lamp', storageShelves: 1 })).toBe(false);
  });

  it('directs side/back approaches through the rotated doorway, then into the aisle', () => {
    for (const rotation of [0, Math.PI / 2, Math.PI]) {
      const record = { x: 0, y: 3, z: 0, rotation };
      const frame = new PlanetTangentFrame(record);
      const entrance = storageUseTarget(record, { x: -3, z: -3 });
      const local = frame.toLocal(entrance);
      expect(local.x).toBeCloseTo(Math.sin(rotation) * 2.2, 4);
      expect(local.z).toBeCloseTo(Math.cos(rotation) * 2.2, 4);
      const next = storageUseTarget(record, entrance);
      expect(frame.toLocal(next).x).toBeCloseTo(0, 4);
      expect(frame.toLocal(next).z).toBeCloseTo(0, 4);
    }
  });
});
