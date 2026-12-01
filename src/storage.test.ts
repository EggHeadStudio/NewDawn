import { describe, expect, it } from 'vitest';
import { emptyMinerals } from './economy';
import { PACK_CAPACITY, POCKET_CAPACITY, STORAGE_CAPACITY, canRemoveBackpack, carryingCapacity, depositAll, emptyStock, packStock, stockKeys, stockRoom, stockTotal, takeAll, transferStock } from './storage';

describe('pack and storage resources', () => {
  it('uses pockets without a backpack and refuses removal above the pocket limit, including legacy overflow', () => {
    const pack = { ...emptyStock(), wood: 39, coal: 1 };
    expect(carryingCapacity(false)).toBe(40);
    expect(carryingCapacity(true)).toBe(120);
    expect(canRemoveBackpack(pack)).toBe(true);
    pack.glass = 1;
    expect(canRemoveBackpack(pack)).toBe(false);
    pack.wood = 500;
    expect(canRemoveBackpack(pack)).toBe(false);
    expect(stockRoom(pack, carryingCapacity(false))).toBe(0);
    expect(pack.wood).toBe(500);
  });

  it('takes all that fits into pockets, then finishes into a worn backpack without changing resource types', () => {
    const pack = { ...emptyStock(), wood: 35 };
    const storage = { ...emptyStock(), coal: 7, copperOre: 4, glass: 2, throwingStones: 3 };
    expect(takeAll(storage, pack, POCKET_CAPACITY)).toBe(5);
    expect(pack).toMatchObject({ wood: 35, coal: 5, copperOre: 0 });
    expect(storage).toMatchObject({ coal: 2, copperOre: 4 });
    expect(takeAll(storage, pack, POCKET_CAPACITY)).toBe(0);
    expect(takeAll(storage, pack, PACK_CAPACITY)).toBe(11);
    expect(pack).toMatchObject({ coal: 7, copperOre: 4, glass: 2, throwingStones: 3 });
    expect(stockTotal(storage)).toBe(0);
  });

  it('never splits integer materials into fractions when a fractional basic-resource inventory leaves limited room', () => {
    const pack = { ...emptyStock(), food: 39.5 };
    const storage = { ...emptyStock(), coal: 2, throwingStones: 1 };
    expect(transferStock(storage, pack, 'coal', 1, POCKET_CAPACITY)).toBe(0);
    expect(takeAll(storage, pack, POCKET_CAPACITY)).toBe(0);
    storage.water = 1;
    expect(takeAll(storage, pack, POCKET_CAPACITY)).toBe(0.5);
    expect(pack).toMatchObject({ food: 39.5, water: 0.5, coal: 0, throwingStones: 0 });
    expect(storage).toMatchObject({ water: 0.5, coal: 2, throwingStones: 1 });
  });
  it('counts basic resources, all minerals, manufactured materials and separate throwing ammunition', () => {
    const pack = packStock({ wood: 10, stone: 4, food: 3, water: 2 },
      { ...emptyMinerals(), coal: 5, clay: 2 }, { iron: 2, copper: 1, glass: 1 }, 4);
    expect(stockTotal(pack)).toBe(34);
  });

  it('limits withdrawals to pack space and deposits to storage space without losing the rest', () => {
    const pack = { ...emptyStock(), wood: PACK_CAPACITY - 1 };
    const storage = { ...emptyStock(), coal: 5 };
    expect(transferStock(storage, pack, 'coal', 5, PACK_CAPACITY)).toBe(1);
    expect(pack.coal).toBe(1);
    expect(storage.coal).toBe(4);
    expect(transferStock(storage, pack, 'coal', 1, PACK_CAPACITY)).toBe(0);
    const nearlyFull = { ...emptyStock(), wood: STORAGE_CAPACITY - 2 };
    expect(depositAll(pack, nearlyFull)).toBe(2);
    expect(stockTotal(pack) + stockTotal(storage) + stockTotal(nearlyFull)).toBe(PACK_CAPACITY - 1 + 5 + STORAGE_CAPACITY - 2);
  });

  it('accepts deposits beyond the old 600-unit limit and preserves overflow when full', () => {
    const storage = { ...emptyStock(), wood: 600, stone: 100 };
    const pack = { ...emptyStock(), wood: 120 };
    expect(depositAll(pack, storage)).toBe(120);
    expect(stockTotal(storage)).toBe(820);
    expect(stockTotal(pack)).toBe(0);
    storage.stone = STORAGE_CAPACITY - storage.wood - 1;
    pack.wood = 5;
    expect(depositAll(pack, storage)).toBe(1);
    expect(pack.wood).toBe(4);
    expect(stockTotal(storage)).toBe(STORAGE_CAPACITY);
  });

  it('preserves every resource through bulk deposit, JSON reload and withdrawal', () => {
    const pack = emptyStock();
    stockKeys.forEach((key, i) => { pack[key] = i + 1; });
    const expected = { ...pack };
    let storage = emptyStock();
    expect(depositAll(pack, storage)).toBe(stockTotal(expected));
    expect(stockTotal(pack)).toBe(0);
    storage = JSON.parse(JSON.stringify(storage));
    for (const key of stockKeys) transferStock(storage, pack, key, storage[key], PACK_CAPACITY);
    expect(pack).toEqual(expected);
    expect(stockTotal(storage)).toBe(0);
  });

  it('allows legacy overflow to be deposited without clamping, and never withdraws into an overfull pack', () => {
    const pack = { ...emptyStock(), wood: 500, food: 3.5 };
    const storage = { ...emptyStock(), stone: 1 };
    expect(stockRoom(pack, PACK_CAPACITY)).toBe(0);
    expect(transferStock(storage, pack, 'stone', 1, PACK_CAPACITY)).toBe(0);
    expect(depositAll(pack, storage)).toBe(503.5);
    expect(storage).toMatchObject({ wood: 500, food: 3.5, stone: 1 });
    expect(pack.wood).toBe(0);
  });
});
